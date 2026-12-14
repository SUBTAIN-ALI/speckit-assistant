import type { BridgeRequest } from "@speckit/protocol";
import { handleWorkspace } from "./handlers/workspace";
import { handleFile } from "./handlers/file";
import { handleGit } from "./handlers/git";

export type HandlerResult =
  | { status: number; body?: unknown; headers?: Record<string, string> }
  | AsyncIterable<{ event?: string; data: unknown }>;

export type Handler = (
  workspacePath: string,
  method: string,
  body: unknown,
  query?: Record<string, string>,
  requestPath?: string,
) => Promise<HandlerResult>;

interface Route {
  pattern: RegExp;
  handler: Handler;
}

// Only routes that do pure filesystem / exec operations are handled here.
// Everything else returns 404, which makes the server fall through to its
// local Next.js handler (DI-backed services that need the full app).
const routes: Route[] = [
  { pattern: /^\/api\/workspace(\/.*)?$/, handler: handleWorkspace },
  { pattern: /^\/api\/file(\/.*)?$/, handler: handleFile },
  { pattern: /^\/api\/git$/, handler: handleGit },
];

export async function dispatch(
  workspacePath: string,
  req: BridgeRequest,
): Promise<HandlerResult> {
  for (const route of routes) {
    if (route.pattern.test(req.path)) {
      return route.handler(workspacePath, req.method, req.body, req.query, req.path);
    }
  }
  return { status: 404, body: { error: `No handler for ${req.path}` } };
}
