/**
 * Custom server entry point.
 *
 * Wraps the Next.js request handler with an HTTP server that also supports
 * WebSocket upgrades for the agent bridge relay.  When a local agent is
 * connected, all /api/* requests are proxied through the WebSocket bridge
 * to the agent instead of being handled by the local Next.js adapters.
 *
 * Usage:
 *   node dist/server/index.js          (after `tsc -p tsconfig.server.json`)
 *   or via the CLI: speckit-assistant --server
 */

import { createServer, IncomingMessage, ServerResponse } from "http";
import next from "next";
import { parse } from "url";
import { attachRelay } from "./wsRelay";
import { bridgeProxy } from "./bridgeProxy";

const dev = process.env.NODE_ENV !== "production";
const port = parseInt(process.env.PORT || "3000", 10);
const hostname = process.env.HOSTNAME || "0.0.0.0";

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const parsedUrl = parse(req.url || "/", true);
    const pathname = parsedUrl.pathname || "/";

    // Proxy /api/* through the bridge when an agent is connected,
    // except for /api/bridge/* (admin/status endpoints stay local).
    if (pathname.startsWith("/api/") && !pathname.startsWith("/api/bridge/")) {
      const handled = await bridgeProxy(req, res, parsedUrl);
      if (handled) return;
    }

    handle(req, res, parsedUrl);
  });

  attachRelay(server);

  server.listen(port, () => {
    console.log(`> Speckit Assistant ready on http://${hostname}:${port}`);
    console.log(`> WebSocket relay listening on ws://${hostname}:${port}/ws/agent`);
  });
});
