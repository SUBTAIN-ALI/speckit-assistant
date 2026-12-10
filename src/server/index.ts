/**
 * Custom server entry point.
 *
 * Wraps the Next.js request handler with an HTTP server that also supports
 * WebSocket upgrades for the agent bridge relay.
 *
 * Usage:
 *   node dist/server/index.js          (after `tsc -p tsconfig.server.json`)
 *   or via the CLI: speckit-assistant --server
 */

import { createServer } from "http";
import next from "next";
import { parse } from "url";
import { attachRelay } from "./wsRelay";

const dev = process.env.NODE_ENV !== "production";
const port = parseInt(process.env.PORT || "3000", 10);
const hostname = process.env.HOSTNAME || "0.0.0.0";

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url || "/", true);
    handle(req, res, parsedUrl);
  });

  attachRelay(server);

  server.listen(port, () => {
    console.log(`> Speckit Assistant ready on http://${hostname}:${port}`);
    console.log(`> WebSocket relay listening on ws://${hostname}:${port}/ws/agent`);
  });
});
