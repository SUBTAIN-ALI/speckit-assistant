import WebSocket from "ws";
import type {
  BridgeMessage,
  BridgeRequest,
  BridgeResponse,
  BridgeStream,
  BridgeStreamEnd,
  AgentHello,
} from "@speckit/protocol";
import { dispatch } from "./dispatcher";
import { startPushChannels, stopPushChannels } from "./pushChannels";
import * as os from "os";

export interface DaemonOptions {
  serverUrl: string;
  token: string;
  workspacePath: string;
}

export function startDaemon(opts: DaemonOptions): { stop: () => void } {
  let ws: WebSocket | null = null;
  let stopped = false;
  let retryDelay = 1_000;
  const MAX_RETRY = 30_000;

  function connect() {
    if (stopped) return;

    console.log(`Connecting to ${opts.serverUrl}...`);
    ws = new WebSocket(opts.serverUrl);

    ws.on("open", () => {
      console.log("Connected to central server.");
      retryDelay = 1_000;

      const hello: AgentHello = {
        type: "agent-hello",
        token: opts.token,
        machineName: os.hostname(),
        workspacePath: opts.workspacePath,
      };
      ws!.send(JSON.stringify(hello));

      startPushChannels(opts.workspacePath, (msg) => {
        if (ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(msg));
        }
      });
    });

    ws.on("message", async (raw) => {
      let msg: BridgeMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === "server-ack") {
        if (msg.ok) {
          console.log("Authenticated. Agent is ready.");
        } else {
          console.error("Authentication failed:", msg.error);
          stopped = true;
          ws?.close();
        }
        return;
      }

      if (msg.type === "request") {
        await handleRequest(msg);
      }
    });

    ws.on("close", () => {
      stopPushChannels();
      if (stopped) return;
      console.log(`Disconnected. Reconnecting in ${retryDelay / 1000}s...`);
      setTimeout(connect, retryDelay);
      retryDelay = Math.min(retryDelay * 2, MAX_RETRY);
    });

    ws.on("error", (err) => {
      console.error("WebSocket error:", err.message);
    });
  }

  async function handleRequest(req: BridgeRequest) {
    try {
      const result = await dispatch(opts.workspacePath, req);

      if (Symbol.asyncIterator in result) {
        for await (const event of result as AsyncIterable<{ event?: string; data: unknown }>) {
          const streamMsg: BridgeStream = {
            type: "stream",
            id: req.id,
            event: event.event,
            data: event.data,
          };
          ws?.send(JSON.stringify(streamMsg));
        }
        const end: BridgeStreamEnd = { type: "stream-end", id: req.id };
        ws?.send(JSON.stringify(end));
      } else {
        const resp = result as { status: number; body?: unknown; headers?: Record<string, string> };
        const response: BridgeResponse = {
          type: "response",
          id: req.id,
          status: resp.status,
          body: resp.body,
          headers: resp.headers,
        };
        ws?.send(JSON.stringify(response));
      }
    } catch (err: any) {
      const errorResp: BridgeResponse = {
        type: "response",
        id: req.id,
        status: 500,
        body: { error: err.message || "Internal agent error" },
      };
      ws?.send(JSON.stringify(errorResp));
    }
  }

  connect();

  return {
    stop() {
      stopped = true;
      stopPushChannels();
      ws?.close();
    },
  };
}
