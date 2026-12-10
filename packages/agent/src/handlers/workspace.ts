import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import type { HandlerResult } from "../dispatcher";

const CONFIG_PATH = path.join(os.homedir(), ".speckit-assistant-config.json");

function readConfig(): any {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
  } catch {
    return {};
  }
}

function describeWorkspace(wsPath: string) {
  return {
    path: wsPath,
    name: path.basename(wsPath),
    exists: fs.existsSync(wsPath),
  };
}

export async function handleWorkspace(
  workspacePath: string,
  method: string,
  body: unknown,
  query?: Record<string, string>,
): Promise<HandlerResult> {
  const subpath = query?.subpath || "";

  if (subpath.startsWith("/browse")) {
    const target = query?.path;
    const dir = target || workspacePath;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const folders = entries
        .filter((e) => e.isDirectory() && !e.name.startsWith("."))
        .map((e) => ({
          name: e.name,
          path: path.join(dir, e.name),
        }));
      return {
        status: 200,
        body: { current: dir, folders },
      };
    } catch (err: any) {
      return { status: 500, body: { error: err.message } };
    }
  }

  if (method === "GET") {
    const config = readConfig();
    const current = describeWorkspace(workspacePath);
    const recent = (config.recentWorkspaces || [])
      .filter((p: string) => p !== workspacePath)
      .map(describeWorkspace);
    return { status: 200, body: { current, recent } };
  }

  if (method === "POST") {
    const { path: newPath } = body as { path?: string };
    if (!newPath || !fs.existsSync(newPath)) {
      return { status: 400, body: { error: "Invalid workspace path" } };
    }
    return { status: 200, body: { current: describeWorkspace(newPath) } };
  }

  return { status: 405, body: { error: "Method not allowed" } };
}
