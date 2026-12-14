import WebSocket from "ws";
import * as http from "http";
import * as https from "https";
import * as fs from "fs";
import * as pathLib from "path";
import * as os from "os";
import type {
  BridgeMessage,
  BridgeRequest,
  BridgeResponse,
  BridgeStream,
  BridgeStreamEnd,
  AgentHello,
} from "@speckit/protocol";

export interface BridgeOptions {
  relayUrl: string;
  sessionId: string;
  proxyBase: string;
  workspacePath: string;
  onConnected: () => void;
  onDisconnected: () => void;
  onError: (err: string) => void;
}

export function startBridge(opts: BridgeOptions): { stop: () => void } {
  let ws: WebSocket | null = null;
  let stopped = false;
  let retryDelay = 1_000;
  const MAX_RETRY = 30_000;

  function connect() {
    if (stopped) return;

    ws = new WebSocket(opts.relayUrl);

    ws.on("open", () => {
      retryDelay = 1_000;

      const hello: AgentHello = {
        type: "agent-hello",
        token: opts.sessionId,
        machineName: os.hostname(),
        workspacePath: opts.workspacePath,
      };
      ws!.send(JSON.stringify(hello));
    });

    ws.on("message", async (raw) => {
      let msg: BridgeMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === "server-ack") {
        if (msg.ok) {
          opts.onConnected();
        } else {
          opts.onError(`Relay rejected session: ${msg.error}`);
          stopped = true;
          ws?.close();
        }
        return;
      }

      if (msg.type === "request") {
        await proxyToLocal(msg);
      }
    });

    ws.on("close", () => {
      if (stopped) return;
      opts.onDisconnected();
      setTimeout(connect, retryDelay);
      retryDelay = Math.min(retryDelay * 2, MAX_RETRY);
    });

    ws.on("error", (err) => {
      opts.onError(err.message);
    });
  }

  // ── Local filesystem handlers ──────────────────────────────────
  // These handle workspace/file requests directly on the CLI machine
  // instead of proxying them to the remote server.

  const EXCLUDED_DIRS = new Set([
    "node_modules", ".git", ".next", "coverage", ".turbo", ".vercel",
  ]);

  function buildFileTree(absDir: string, relDir: string, counter: { n: number }): any[] {
    if (counter.n > 5000) return [];
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(absDir, { withFileTypes: true }); }
    catch { return []; }
    const dirs: any[] = [];
    const files: any[] = [];
    for (const entry of entries) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      if (entry.name.startsWith(".") && entry.name !== ".env") continue;
      counter.n++;
      if (counter.n > 5000) break;
      const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        dirs.push({ name: entry.name, path: relPath, type: "dir",
          children: buildFileTree(pathLib.join(absDir, entry.name), relPath, counter) });
      } else if (entry.isFile()) {
        files.push({ name: entry.name, path: relPath, type: "file" });
      }
    }
    const byName = (a: any, b: any) => a.name.localeCompare(b.name);
    return [...dirs.sort(byName), ...files.sort(byName)];
  }

  function isDir(p: string): boolean {
    try { return fs.statSync(p).isDirectory(); } catch { return false; }
  }

  function listFolders(dirPath: string) {
    const resolved = pathLib.resolve(dirPath);
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(resolved, { withFileTypes: true }); }
    catch {
      const parent = pathLib.dirname(resolved);
      return { path: resolved, parent: parent === resolved ? null : parent, specKit: false, folders: [], places: [] };
    }
    const folders = entries
      .filter(e => !e.name.startsWith(".") && (e.isDirectory() || (e.isSymbolicLink() && isDir(pathLib.join(resolved, e.name)))))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }))
      .slice(0, 1000)
      .map(e => {
        const p = pathLib.join(resolved, e.name);
        return { name: e.name, path: p, specKit: isDir(pathLib.join(p, ".specify")) };
      });
    const parent = pathLib.dirname(resolved);
    const home = os.homedir();
    const places = [
      { name: "Home", path: home },
      ...["Projects", "Developer", "Code", "Documents", "Desktop"]
        .map(name => ({ name, path: pathLib.join(home, name) }))
        .filter(p => isDir(p.path)),
    ];
    return {
      path: resolved,
      parent: parent === resolved ? null : parent,
      specKit: isDir(pathLib.join(resolved, ".specify")),
      folders,
      places,
    };
  }

  function handleLocally(req: BridgeRequest): BridgeResponse | null {
    const pathname = req.path;

    // GET /api/file/tree — project file tree
    if (pathname === "/api/file/tree" && req.method === "GET") {
      if (!fs.existsSync(opts.workspacePath)) {
        return { type: "response", id: req.id, status: 200, body: { tree: [], error: "Workspace not found." } };
      }
      const tree = buildFileTree(opts.workspacePath, "", { n: 0 });
      return { type: "response", id: req.id, status: 200, body: { tree, root: pathLib.basename(opts.workspacePath) } };
    }

    // GET /api/file?path=... — read a file
    if (pathname === "/api/file" && req.method === "GET") {
      const filePath = req.query?.path;
      if (!filePath) {
        return { type: "response", id: req.id, status: 400, body: { error: "Path is required" } };
      }
      try {
        const abs = pathLib.resolve(opts.workspacePath, filePath);
        const content = fs.readFileSync(abs, "utf-8");
        return { type: "response", id: req.id, status: 200, body: { path: filePath, content } };
      } catch (err: any) {
        return { type: "response", id: req.id, status: 500, body: { error: err.message } };
      }
    }

    // GET /api/workspace/browse?path=... — folder picker
    if (pathname === "/api/workspace/browse" && req.method === "GET") {
      const requested = req.query?.path || os.homedir();
      try {
        const result = listFolders(requested);
        return { type: "response", id: req.id, status: 200, body: result };
      } catch (err: any) {
        return { type: "response", id: req.id, status: 500, body: { error: err.message } };
      }
    }

    // GET /api/workspace — current workspace info
    if (pathname === "/api/workspace" && req.method === "GET") {
      const name = pathLib.basename(opts.workspacePath);
      const exists = isDir(opts.workspacePath);
      const current = { path: opts.workspacePath, name, exists, specKit: exists && isDir(pathLib.join(opts.workspacePath, ".specify")) };
      return { type: "response", id: req.id, status: 200, body: { current, recent: [] } };
    }

    return null;
  }

  async function proxyToLocal(req: BridgeRequest) {
    // Try local handlers first
    const localResponse = handleLocally(req);
    if (localResponse) {
      ws?.send(JSON.stringify(localResponse));
      return;
    }

    const url = new URL(req.path, opts.proxyBase);
    if (req.query) {
      for (const [k, v] of Object.entries(req.query)) {
        url.searchParams.set(k, v);
      }
    }

    const body = req.body !== undefined ? JSON.stringify(req.body) : undefined;
    const isHttps = url.protocol === "https:";
    const requestFn = isHttps ? https.request : http.request;

    const httpReq = requestFn(
      url,
      {
        method: req.method,
        headers: {
          "Content-Type": "application/json",
          "X-Bridge-Origin": "agent",
          "Cookie": `sr-session=${opts.sessionId}`,
          ...(body ? { "Content-Length": Buffer.byteLength(body).toString() } : {}),
        },
      },
      (httpRes) => {
        const contentType = httpRes.headers["content-type"] || "";
        const isSSE = contentType.includes("text/event-stream");

        if (isSSE) {
          let buffer = "";
          httpRes.on("data", (chunk: Buffer) => {
            buffer += chunk.toString();
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            let event: string | undefined;
            for (const line of lines) {
              if (line.startsWith("event: ")) {
                event = line.slice(7).trim();
              } else if (line.startsWith("data: ")) {
                const dataStr = line.slice(6);
                let data: unknown;
                try {
                  data = JSON.parse(dataStr);
                } catch {
                  data = dataStr;
                }
                const streamMsg: BridgeStream = {
                  type: "stream",
                  id: req.id,
                  event,
                  data,
                };
                ws?.send(JSON.stringify(streamMsg));
                event = undefined;
              }
            }
          });

          httpRes.on("end", () => {
            const end: BridgeStreamEnd = { type: "stream-end", id: req.id };
            ws?.send(JSON.stringify(end));
          });
        } else {
          const chunks: Buffer[] = [];
          httpRes.on("data", (chunk: Buffer) => chunks.push(chunk));
          httpRes.on("end", () => {
            const raw = Buffer.concat(chunks).toString("utf-8");
            let resBody: unknown;
            try {
              resBody = JSON.parse(raw);
            } catch {
              resBody = raw || undefined;
            }
            const response: BridgeResponse = {
              type: "response",
              id: req.id,
              status: httpRes.statusCode || 200,
              body: resBody,
            };
            ws?.send(JSON.stringify(response));
          });
        }
      },
    );

    httpReq.on("error", (err) => {
      const response: BridgeResponse = {
        type: "response",
        id: req.id,
        status: 502,
        body: { error: `Local server error: ${err.message}` },
      };
      ws?.send(JSON.stringify(response));
    });

    if (body) httpReq.write(body);
    httpReq.end();
  }

  connect();

  return {
    stop() {
      stopped = true;
      ws?.close();
    },
  };
}
