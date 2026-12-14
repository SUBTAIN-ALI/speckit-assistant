/**
 * Centralised API client for all frontend→backend communication.
 *
 * Every component / hook calls the singleton `api` instead of raw `fetch()`.
 * The singleton delegates to a Transport which is currently DirectTransport
 * (plain fetch to the same origin).  Phase 4 adds BridgeTransport that tunnels
 * requests over a WebSocket to the user's local agent.
 */

// ── Types ───────────────────────────────────────────────────────────

export interface SseEvent {
  event: string;
  data: any;
}

export interface Transport {
  /** JSON request → response (mirrors fetch). */
  request(path: string, init?: RequestInit): Promise<Response>;
  /** Whether the transport is currently connected. */
  connected: boolean;
}

// ── DirectTransport (today's behaviour: same-origin fetch) ──────────

class DirectTransport implements Transport {
  connected = true;
  request(path: string, init?: RequestInit): Promise<Response> {
    return fetch(path, init);
  }
}

// ── API client ──────────────────────────────────────────────────────

class ApiClient {
  private transport: Transport;

  constructor(transport?: Transport) {
    this.transport = transport ?? new DirectTransport();
  }

  get connected(): boolean {
    return this.transport.connected;
  }

  setTransport(t: Transport) {
    this.transport = t;
  }

  /** Plain JSON request (GET, POST, PUT, PATCH, DELETE). */
  fetch(path: string, init?: RequestInit): Promise<Response> {
    return this.transport.request(path, init);
  }

  /** Convenience: JSON GET → parsed body. */
  async get<T = any>(path: string): Promise<T> {
    const res = await this.fetch(path);
    if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`);
    return res.json();
  }

  /** Convenience: JSON POST → Response. */
  post(path: string, body?: unknown, init?: RequestInit): Promise<Response> {
    return this.fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...init?.headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      ...init,
    });
  }

  /** Convenience: JSON PUT → Response. */
  put(path: string, body?: unknown): Promise<Response> {
    return this.fetch(path, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  }

  /** Convenience: JSON PATCH → Response. */
  patch(path: string, body?: unknown): Promise<Response> {
    return this.fetch(path, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  }

  /** Convenience: DELETE → Response. */
  delete(path: string, body?: unknown): Promise<Response> {
    return this.fetch(path, {
      method: "DELETE",
      ...(body !== undefined
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
  }

  /**
   * Open an EventSource (SSE push channel).
   * Returns the native EventSource — the caller attaches listeners.
   * When BridgeTransport is active, this will be replaced with a
   * WebSocket-backed EventSource polyfill.
   */
  subscribe(path: string): EventSource {
    return new EventSource(path);
  }
}

// ── Singleton ───────────────────────────────────────────────────────

export const api = new ApiClient();
