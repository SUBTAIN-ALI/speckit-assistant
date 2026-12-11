/**
 * Custom server entry point.
 *
 * Wraps the Next.js request handler with an HTTP server that also supports
 * WebSocket upgrades for the agent bridge relay.  When a local agent is
 * connected, all /api/* requests are proxied through the WebSocket bridge
 * to the agent instead of being handled by the local Next.js adapters.
 *
 * The server supports dynamic port allocation: it tries the preferred port
 * (PORT env or 3000) first, then falls back to OS-assigned (port 0).  The
 * actual port is emitted on stdout as `__PORT__:<number>` so the Tauri shell
 * can read it and navigate the window to the right address.
 *
 * Usage:
 *   node dist/server/index.js          (after `tsc -p tsconfig.server.json`)
 *   or via the CLI: speckit-assistant --server
 */

import { createServer, IncomingMessage, ServerResponse } from "http";
import { AddressInfo } from "net";
import next from "next";
import { parse } from "url";
import { attachRelay } from "./wsRelay";
import { bridgeProxy } from "./bridgeProxy";

const dev = process.env.NODE_ENV !== "production";
const preferredPort = parseInt(process.env.PORT || "3000", 10);
const hostname = process.env.HOSTNAME || "127.0.0.1";

async function tryListen(
  server: ReturnType<typeof createServer>,
  port: number,
  host: string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      const addr = server.address() as AddressInfo;
      resolve(addr.port);
    });
  });
}

const app = next({ dev, hostname, port: preferredPort });
const handle = app.getRequestHandler();

app.prepare().then(async () => {
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const parsedUrl = parse(req.url || "/", true);
    const pathname = parsedUrl.pathname || "/";

    if (pathname.startsWith("/api/") && !pathname.startsWith("/api/bridge/")) {
      const handled = await bridgeProxy(req, res, parsedUrl);
      if (handled) return;
    }

    handle(req, res, parsedUrl);
  });

  attachRelay(server);

  let actualPort: number;
  try {
    actualPort = await tryListen(server, preferredPort, hostname);
  } catch {
    // Preferred port busy — let the OS pick a free one.
    actualPort = await tryListen(server, 0, hostname);
  }

  // Machine-readable line for the Tauri sidecar to detect the port.
  console.log(`__PORT__:${actualPort}`);
  console.log(`> Speckit Assistant ready on http://${hostname}:${actualPort}`);
  console.log(`> WebSocket relay listening on ws://${hostname}:${actualPort}/ws/agent`);
});
