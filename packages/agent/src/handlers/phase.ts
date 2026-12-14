import type { HandlerResult } from "../dispatcher";

export async function handlePhase(
  _workspacePath: string,
  method: string,
  body: unknown,
): Promise<HandlerResult> {
  // Placeholder — will be wired to ProcessAgentRunner + WorkflowService.
  // Phase runs are SSE streams; when fully wired, this returns an AsyncIterable.
  if (method !== "POST") {
    return { status: 405, body: { error: "Method not allowed" } };
  }

  return { status: 200, body: { placeholder: true, message: "Phase handler not yet wired" } };
}
