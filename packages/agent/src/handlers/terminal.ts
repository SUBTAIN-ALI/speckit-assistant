import type { HandlerResult } from "../dispatcher";

export async function handleTerminal(
  _workspacePath: string,
  method: string,
  body: unknown,
): Promise<HandlerResult> {
  // Terminal input and resize are handled here.
  // The terminal stream (output) is a push channel managed by pushChannels.ts.
  // This handler processes user keystrokes and resize events.

  if (method !== "POST") {
    return { status: 405, body: { error: "Method not allowed" } };
  }

  // Placeholder — will be wired to the PTY manager in a later pass.
  return { status: 200, body: { ok: true } };
}
