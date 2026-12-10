import type { BridgeRequest } from "@speckit/protocol";
import { handleWorkspace } from "./handlers/workspace";
import { handleFile } from "./handlers/file";
import { handleState } from "./handlers/state";
import { handleTerminal } from "./handlers/terminal";
import { handleGit } from "./handlers/git";
import { handlePhase } from "./handlers/phase";

export type HandlerResult =
  | { status: number; body?: unknown; headers?: Record<string, string> }
  | AsyncIterable<{ event?: string; data: unknown }>;

export type Handler = (
  workspacePath: string,
  method: string,
  body: unknown,
  query?: Record<string, string>,
) => Promise<HandlerResult>;

interface Route {
  pattern: RegExp;
  handler: Handler;
}

const routes: Route[] = [
  { pattern: /^\/api\/workspace(\/.*)?$/, handler: handleWorkspace },
  { pattern: /^\/api\/file(\/.*)?$/, handler: handleFile },
  { pattern: /^\/api\/state$/, handler: handleState },
  { pattern: /^\/api\/terminal\/input$/, handler: handleTerminal },
  { pattern: /^\/api\/terminal\/resize$/, handler: handleTerminal },
  { pattern: /^\/api\/git$/, handler: handleGit },
  { pattern: /^\/api\/phase$/, handler: handlePhase },
];

export async function dispatch(
  workspacePath: string,
  req: BridgeRequest,
): Promise<HandlerResult> {
  for (const route of routes) {
    if (route.pattern.test(req.path)) {
      return route.handler(workspacePath, req.method, req.body, req.query);
    }
  }
  return { status: 404, body: { error: `No handler for ${req.path}` } };
}
