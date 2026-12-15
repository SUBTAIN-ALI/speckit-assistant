/**
 * Production standalone entry point.
 *
 * Sets the Next.js standalone config (inlined at build time) BEFORE requiring
 * the next module, so it skips the webpack-dependent config loader.  Then wraps
 * the request handler in an HTTP server with WebSocket relay + bridge proxy.
 *
 * build-release.sh extracts the nextConfig from the default standalone server.js
 * into standalone-config.json alongside this script.
 */

import * as fs from "fs";
import * as path from "path";
import { createServer, IncomingMessage, ServerResponse } from "http";
import { AddressInfo } from "net";
import { parse } from "url";
import { attachRelay } from "./wsRelay";
import { bridgeProxy } from "./bridgeProxy";

const dir = __dirname;
(process.env as any).NODE_ENV = "production";
process.chdir(dir);

const preferredPort = parseInt(process.env.PORT || "3000", 10);
const hostname = process.env.HOSTNAME || "0.0.0.0";

// Load the config and set it BEFORE requiring next
const configPath = path.join(dir, "standalone-config.json");
let nextConfig: any;
if (fs.existsSync(configPath)) {
  nextConfig = JSON.parse(fs.readFileSync(configPath, "utf-8"));
} else {
  const envConfig = process.env.__NEXT_PRIVATE_STANDALONE_CONFIG;
  if (envConfig) {
    nextConfig = JSON.parse(envConfig);
  } else {
    console.error("No standalone config found.");
    process.exit(1);
  }
}
process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(nextConfig);

// Dynamic require so the env var is set first
// eslint-disable-next-line @typescript-eslint/no-var-requires
const next = require("next") as typeof import("next")["default"];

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

const app = next({ dev: false, hostname, port: preferredPort, dir });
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
    actualPort = await tryListen(server, 0, hostname);
  }

  console.log(`__PORT__:${actualPort}`);
  console.log(`> Spec Rabbit ready on http://${hostname}:${actualPort}`);
  console.log(`> WebSocket relay listening on ws://${hostname}:${actualPort}/ws/agent`);
});
