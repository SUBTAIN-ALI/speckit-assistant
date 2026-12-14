import type { HandlerResult } from "../dispatcher";

export async function handleState(
  _workspacePath: string,
  method: string,
  body: unknown,
): Promise<HandlerResult> {
  // Placeholder — will be wired to the full WorkflowService in a later pass.
  // For now, returns a minimal response so the UI can connect.
  if (method === "GET") {
    return {
      status: 200,
      body: { placeholder: true, message: "State handler not yet wired to WorkflowService" },
    };
  }

  if (method === "POST") {
    return { status: 200, body: { placeholder: true } };
  }

  return { status: 405, body: { error: "Method not allowed" } };
}
