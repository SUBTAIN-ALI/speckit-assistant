/**
 * Wire-format messages for the Speckit Agent Bridge.
 *
 * All communication between the central server and a local agent flows
 * as JSON-encoded messages over a single WebSocket.  Every browser-initiated
 * API request becomes a BridgeRequest; the agent replies with either a single
 * BridgeResponse (JSON routes) or a sequence of BridgeStream frames followed
 * by BridgeStreamEnd (SSE routes).  The agent can also push unsolicited events
 * (file-watcher updates, terminal output) via BridgePush.
 */

// ── Request / Response (browser → server → agent → server → browser) ──

export interface BridgeRequest {
  type: "request";
  /** Unique per-request; the agent echoes it on every reply frame. */
  id: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** The API path, e.g. "/api/state" */
  path: string;
  /** Query-string parameters, already parsed. */
  query?: Record<string, string>;
  /** JSON-serialisable request body (POST/PUT/PATCH). */
  body?: unknown;
  /** Selected headers forwarded from the browser (e.g. content-type). */
  headers?: Record<string, string>;
}

export interface BridgeResponse {
  type: "response";
  /** Echoes the request id. */
  id: string;
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

// ── Streaming (SSE-style, for phase runs / chat / terminal / etc.) ──

export interface BridgeStream {
  type: "stream";
  /** Echoes the request id that opened this stream. */
  id: string;
  /** SSE event name, e.g. "message", "log", "cost". */
  event?: string;
  /** SSE data payload (JSON-serialisable). */
  data: unknown;
}

export interface BridgeStreamEnd {
  type: "stream-end";
  /** Echoes the request id. */
  id: string;
}

// ── Push channels (agent-initiated, not tied to a request) ──────────

export type PushChannel = "state-watch" | "terminal-stream";

export interface BridgePush {
  type: "push";
  /** Which long-lived channel this event belongs to. */
  channel: PushChannel;
  /** SSE event name. */
  event?: string;
  data: unknown;
}

// ── Agent → Server lifecycle messages ───────────────────────────────

export interface AgentHello {
  type: "agent-hello";
  /** The token the agent was started with; identifies the user session. */
  token: string;
  /** Human-readable label for this machine (e.g. hostname). */
  machineName?: string;
  /** Current workspace path on the agent machine. */
  workspacePath?: string;
}

export interface AgentGoodbye {
  type: "agent-goodbye";
  reason?: string;
}

// ── Server → Agent control messages ─────────────────────────────────

export interface ServerAck {
  type: "server-ack";
  /** True if the token was accepted. */
  ok: boolean;
  error?: string;
}

// ── Union type ──────────────────────────────────────────────────────

export type BridgeMessage =
  | BridgeRequest
  | BridgeResponse
  | BridgeStream
  | BridgeStreamEnd
  | BridgePush
  | AgentHello
  | AgentGoodbye
  | ServerAck;
