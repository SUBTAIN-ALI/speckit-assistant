"use strict";
/**
 * WebSocket relay for the Speckit Agent Bridge.
 *
 * This module manages the WebSocket connections from local agents and provides
 * functions for the API proxy to send requests through the bridge.
 *
 * Usage: Attach to an HTTP server via `attachRelay(server)`.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAgent = getAgent;
exports.isAgentConnected = isAgentConnected;
exports.isSessionConnected = isSessionConnected;
exports.listAgents = listAgents;
exports.sendRequest = sendRequest;
exports.sendStreamRequest = sendStreamRequest;
exports.subscribePush = subscribePush;
exports.attachRelay = attachRelay;
const ws_1 = require("ws");
// Use globalThis so the agent registry is shared between the custom server
// (dist/server/wsRelay.js) and Next.js API routes (webpack-bundled).
const g = globalThis;
const agents = (g.__speckitAgents ??= new Map());
/** Look up a connected agent by its token (which is the session ID in web mode). */
function getAgent(token) {
    return agents.get(token);
}
/** Check if an agent with this token/session ID is connected. */
function isAgentConnected(token) {
    const agent = agents.get(token);
    return !!agent && agent.ws.readyState === ws_1.WebSocket.OPEN;
}
/** Check if a session ID has a connected agent (alias for route handlers). */
function isSessionConnected(sessionId) {
    return isAgentConnected(sessionId);
}
/** List all connected agents (for debugging/admin). */
function listAgents() {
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
function sendRequest(token, req, timeoutMs = 30_000) {
    const agent = agents.get(token);
    if (!agent || agent.ws.readyState !== ws_1.WebSocket.OPEN) {
        return Promise.resolve({
            type: "response",
            id: "",
            status: 502,
            body: { error: "Agent not connected" },
        });
    }
    const id = `r${++reqCounter}`;
    const message = { type: "request", id, ...req };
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
function sendStreamRequest(token, req, onStream, onEnd, timeoutMs = 300_000) {
    const agent = agents.get(token);
    if (!agent || agent.ws.readyState !== ws_1.WebSocket.OPEN) {
        onEnd();
        return { id: "", cancel: () => { } };
    }
    const id = `r${++reqCounter}`;
    const message = { type: "request", id, ...req };
    const timer = setTimeout(() => {
        agent.pendingRequests.delete(id);
        onEnd();
    }, timeoutMs);
    agent.pendingRequests.set(id, {
        resolve: () => { },
        reject: () => { },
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
const gPush = globalThis;
const pushListeners = (gPush.__speckitPushListeners ??= new Map());
/** Subscribe to push events from a specific agent (by token). */
function subscribePush(token, listener) {
    if (!pushListeners.has(token)) {
        pushListeners.set(token, new Set());
    }
    pushListeners.get(token).add(listener);
    return () => pushListeners.get(token)?.delete(listener);
}
// ── WebSocket server ────────────────────────────────────────────────
function attachRelay(server) {
    const wss = new ws_1.WebSocketServer({ noServer: true });
    server.on("upgrade", (req, socket, head) => {
        const url = new URL(req.url || "/", `http://${req.headers.host}`);
        if (url.pathname !== "/ws/agent") {
            socket.destroy();
            return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
            wss.emit("connection", ws, req);
        });
    });
    wss.on("connection", (ws, req) => {
        let agentToken = null;
        ws.on("message", (raw) => {
            let msg;
            try {
                msg = JSON.parse(raw.toString());
            }
            catch {
                return;
            }
            // ── Agent hello (authentication) ──
            if (msg.type === "agent-hello") {
                const hello = msg;
                agentToken = hello.token;
                // For MVP: accept any non-empty token.
                // Production: validate against a user database.
                if (!agentToken) {
                    const ack = { type: "server-ack", ok: false, error: "Missing token" };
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
                const ack = { type: "server-ack", ok: true };
                ws.send(JSON.stringify(ack));
                console.log(`Agent connected: ${hello.machineName || "unknown"} (token: ${agentToken.slice(0, 8)}...)`);
                return;
            }
            if (!agentToken) {
                ws.close(4001, "Not authenticated");
                return;
            }
            const agent = agents.get(agentToken);
            if (!agent)
                return;
            // ── Response to a pending request ──
            if (msg.type === "response") {
                const resp = msg;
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
                const stream = msg;
                const pending = agent.pendingRequests.get(stream.id);
                pending?.onStream?.(stream);
                return;
            }
            // ── Stream end ──
            if (msg.type === "stream-end") {
                const end = msg;
                const pending = agent.pendingRequests.get(end.id);
                pending?.onStreamEnd?.();
                return;
            }
            // ── Push event (agent-initiated) ──
            if (msg.type === "push") {
                const push = msg;
                const listeners = pushListeners.get(agentToken);
                if (listeners) {
                    for (const fn of listeners) {
                        try {
                            fn(push);
                        }
                        catch { /* ignore */ }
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
