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

function isDirectory(p: string): boolean {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function listFolders(dir: string) {
  const resolved = path.resolve(dir);
  const entries = fs.readdirSync(resolved, { withFileTypes: true });
  const folders = entries
    .filter(e => !e.name.startsWith(".") && (e.isDirectory() || (e.isSymbolicLink() && isDirectory(path.join(resolved, e.name)))))
    .map(e => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }))
    .slice(0, 1000)
    .map(name => {
      const p = path.join(resolved, name);
      return { name, path: p, specKit: isDirectory(path.join(p, ".specify")) };
    });
  const parent = path.dirname(resolved);
  const home = os.homedir();
  const places = [
    { name: "Home", path: home },
    ...["Projects", "Developer", "Code", "Documents", "Desktop"]
      .map(name => ({ name, path: path.join(home, name) }))
      .filter(p => isDirectory(p.path)),
  ];
  return {
    path: resolved,
    parent: parent === resolved ? null : parent,
    specKit: isDirectory(path.join(resolved, ".specify")),
    folders,
    places,
  };
}

export async function handleWorkspace(
  workspacePath: string,
  method: string,
  body: unknown,
  query?: Record<string, string>,
  requestPath?: string,
): Promise<HandlerResult> {
  // /api/workspace/browse — folder picker
  if (requestPath?.includes("/browse")) {
    const target = query?.path || os.homedir();
    try {
      return { status: 200, body: listFolders(target) };
    } catch (err: any) {
      const denied = err?.code === "EACCES" || err?.code === "EPERM";
      return {
        status: denied ? 403 : 500,
        body: { error: denied ? `Permission denied reading ${target}.` : err.message },
      };
    }
  }

  // /api/workspace/init — placeholder
  if (requestPath?.includes("/init")) {
    return { status: 200, body: { placeholder: true, message: "Init not yet wired in agent" } };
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
