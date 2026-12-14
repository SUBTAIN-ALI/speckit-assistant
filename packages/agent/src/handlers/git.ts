import { execSync } from "child_process";
import type { HandlerResult } from "../dispatcher";

export async function handleGit(
  workspacePath: string,
  method: string,
  body: unknown,
  query?: Record<string, string>,
): Promise<HandlerResult> {
  const opts = { cwd: workspacePath, encoding: "utf-8" as const, timeout: 30_000 };

  if (method === "GET") {
    const action = query?.action;
    try {
      switch (action) {
        case "status": {
          const status = execSync("git status --porcelain", opts);
          const branch = execSync("git branch --show-current", opts).trim();
          return { status: 200, body: { branch, status } };
        }
        case "diff": {
          const file = query?.file;
          const diff = file
            ? execSync(`git diff -- ${file}`, opts)
            : execSync("git diff", opts);
          return { status: 200, body: { diff } };
        }
        case "log": {
          const log = execSync('git log --oneline -20', opts);
          return { status: 200, body: { log } };
        }
        default:
          return { status: 400, body: { error: `Unknown git action: ${action}` } };
      }
    } catch (err: any) {
      return { status: 500, body: { error: err.message } };
    }
  }

  if (method === "POST") {
    // Placeholder for git commit/push — will be wired fully later
    return { status: 200, body: { placeholder: true } };
  }

  return { status: 405, body: { error: "Method not allowed" } };
}
