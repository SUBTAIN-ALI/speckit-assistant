/**
 * WebSocket relay for the Speckit Agent Bridge.
 *
 * This module manages the WebSocket connections from local agents and provides
 * functions for the API proxy to send requests through the bridge.
 *
 * Usage: Attach to an HTTP server via `attachRelay(server)`.
 */

import { WebSocketServer, WebSocket } from "ws";
import type { IncomingMessage } from "http";
import type { Server } from "http";
import type {
  BridgeMessage,
  BridgeRequest,
  BridgeResponse,
  BridgeStream,
  BridgeStreamEnd,
  BridgePush,
  AgentHello,
  ServerAck,
} from "@speckit/protocol";

// ── Agent registry ──────────────────────────────────────────────────

interface AgentConnection {
  ws: WebSocket;
  token: string;
  machineName?: string;
  workspacePath?: string;
  connectedAt: number;
  pendingRequests: Map<
    string,
    {
      resolve: (msg: BridgeResponse) => void;
      reject: (err: Error) => void;
      onStream?: (msg: BridgeStream) => void;
      onStreamEnd?: () => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >;
}

// Use globalThis so the agent registry is shared between the custom server
// (dist/server/wsRelay.js) and Next.js API routes (webpack-bundled).
const g = globalThis as unknown as { __speckitAgents?: Map<string, AgentConnection> };
const agents: Map<string, AgentConnection> = (g.__speckitAgents ??= new Map());

/** Look up a connected agent by its token (which is the session ID in web mode). */
export function getAgent(token: string): AgentConnection | undefined {
  return agents.get(token);
}

/** Check if an agent with this token/session ID is connected. */
export function isAgentConnected(token: string): boolean {
  const agent = agents.get(token);
  return !!agent && agent.ws.readyState === WebSocket.OPEN;
}

/** Check if a session ID has a connected agent (alias for route handlers). */
export function isSessionConnected(sessionId: string): boolean {
  return isAgentConnected(sessionId);
}

/** List all connected agents (for debugging/admin). */
export function listAgents(): Array<{
  token: string;
  machineName?: string;
  workspacePath?: string;
  connectedAt: number;
}> {
  return Array.from(agents.values()).map((a) => ({
    token: a.token,
    machineName: a.machineName,
    workspacePath: a.workspacePath,
    connectedAt: a.connectedAt,
  }));
}

// ── Request multiplexing ────────────────────────────────────────────

let reqCounter = 0;

/**
 * Send a request to a local agent and wait for the response.
 * Returns the BridgeResponse or throws on timeout / agent disconnect.
 */
export function sendRequest(
  token: string,
  req: Omit<BridgeRequest, "type" | "id">,
  timeoutMs = 30_000,
): Promise<BridgeResponse> {
  const agent = agents.get(token);
  if (!agent || agent.ws.readyState !== WebSocket.OPEN) {
    return Promise.resolve({
      type: "response",
      id: "",
      status: 502,
      body: { error: "Agent not connected" },
    });
  }

  const id = `r${++reqCounter}`;
  const message: BridgeRequest = { type: "request", id, ...req };

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      agent.pendingRequests.delete(id);
      resolve({
        type: "response",
        id,
        status: 504,
        body: { error: "Agent request timed out" },
      });
    }, timeoutMs);

    agent.pendingRequests.set(id, { resolve, reject, timer });
    agent.ws.send(JSON.stringify(message));
  });
}

/**
 * Send a request that returns an SSE stream.
 * Calls onStream for each BridgeStream frame and onEnd when done.
 */
export function sendStreamRequest(
  token: string,
  req: Omit<BridgeRequest, "type" | "id">,
  onStream: (msg: BridgeStream) => void,
  onEnd: () => void,
  timeoutMs = 300_000,
): { id: string; cancel: () => void } {
  const agent = agents.get(token);
  if (!agent || agent.ws.readyState !== WebSocket.OPEN) {
    onEnd();
    return { id: "", cancel: () => {} };
  }

  const id = `r${++reqCounter}`;
  const message: BridgeRequest = { type: "request", id, ...req };

  const timer = setTimeout(() => {
    agent.pendingRequests.delete(id);
    onEnd();
  }, timeoutMs);

  agent.pendingRequests.set(id, {
    resolve: () => {},
    reject: () => {},
    onStream,
    onStreamEnd: () => {
      clearTimeout(timer);
      agent.pendingRequests.delete(id);
      onEnd();
    },
    timer,
  });

  agent.ws.send(JSON.stringify(message));

  return {
    id,
    cancel: () => {
      clearTimeout(timer);
      agent.pendingRequests.delete(id);
    },
  };
}

// ── Push channel subscriptions ──────────────────────────────────────

type PushListener = (msg: BridgePush) => void;
const gPush = globalThis as unknown as { __speckitPushListeners?: Map<string, Set<PushListener>> };
const pushListeners: Map<string, Set<PushListener>> = (gPush.__speckitPushListeners ??= new Map());

/** Subscribe to push events from a specific agent (by token). */
export function subscribePush(token: string, listener: PushListener): () => void {
  if (!pushListeners.has(token)) {
    pushListeners.set(token, new Set());
  }
  pushListeners.get(token)!.add(listener);
  return () => pushListeners.get(token)?.delete(listener);
}

// ── WebSocket server ────────────────────────────────────────────────

export function attachRelay(server: Server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req: IncomingMessage, socket, head) => {
    const url = new URL(req.url || "/", `http://${req.headers.host}`);
    if (url.pathname !== "/ws/agent") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
    let agentToken: string | null = null;

    ws.on("message", (raw) => {
      let msg: BridgeMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      // ── Agent hello (authentication) ──
      if (msg.type === "agent-hello") {
        const hello = msg as AgentHello;
        agentToken = hello.token;

        // For MVP: accept any non-empty token.
        // Production: validate against a user database.
        if (!agentToken) {
          const ack: ServerAck = { type: "server-ack", ok: false, error: "Missing token" };
          ws.send(JSON.stringify(ack));
          ws.close();
          return;
        }

        // If a previous connection exists for this token, close it.
        const existing = agents.get(agentToken);
        if (existing && existing.ws !== ws) {
          existing.ws.close();
        }

        agents.set(agentToken, {
          ws,
          token: agentToken,
          machineName: hello.machineName,
          workspacePath: hello.workspacePath,
          connectedAt: Date.now(),
          pendingRequests: new Map(),
        });

        const ack: ServerAck = { type: "server-ack", ok: true };
        ws.send(JSON.stringify(ack));
        console.log(`Agent connected: ${hello.machineName || "unknown"} (token: ${agentToken.slice(0, 8)}...)`);
        return;
      }

      if (!agentToken) {
        ws.close(4001, "Not authenticated");
        return;
      }

      const agent = agents.get(agentToken);
      if (!agent) return;

      // ── Response to a pending request ──
      if (msg.type === "response") {
        const resp = msg as BridgeResponse;
        const pending = agent.pendingRequests.get(resp.id);
        if (pending) {
          clearTimeout(pending.timer);
          agent.pendingRequests.delete(resp.id);
          pending.resolve(resp);
        }
        return;
      }

      // ── Stream frame ──
      if (msg.type === "stream") {
        const stream = msg as BridgeStream;
        const pending = agent.pendingRequests.get(stream.id);
        pending?.onStream?.(stream);
        return;
      }

      // ── Stream end ──
      if (msg.type === "stream-end") {
        const end = msg as BridgeStreamEnd;
        const pending = agent.pendingRequests.get(end.id);
        pending?.onStreamEnd?.();
        return;
      }

      // ── Push event (agent-initiated) ──
      if (msg.type === "push") {
        const push = msg as BridgePush;
        const listeners = pushListeners.get(agentToken);
        if (listeners) {
          for (const fn of listeners) {
            try { fn(push); } catch { /* ignore */ }
          }
        }
        return;
      }
    });

    ws.on("close", () => {
      if (agentToken) {
        const agent = agents.get(agentToken);
        if (agent?.ws === ws) {
          // Reject all pending requests
          for (const [, pending] of agent.pendingRequests) {
            clearTimeout(pending.timer);
            pending.resolve({
              type: "response",
              id: "",
              status: 502,
              body: { error: "Agent disconnected" },
            });
          }
          agents.delete(agentToken);
          console.log(`Agent disconnected: ${agentToken.slice(0, 8)}...`);
        }
        pushListeners.delete(agentToken);
      }
    });
  });

  console.log("WebSocket relay attached on /ws/agent");
}
