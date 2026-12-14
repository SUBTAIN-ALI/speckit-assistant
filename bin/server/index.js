"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const http_1 = require("http");
const next_1 = __importDefault(require("next"));
const url_1 = require("url");
const wsRelay_1 = require("./wsRelay");
const bridgeProxy_1 = require("./bridgeProxy");
const dev = process.env.NODE_ENV !== "production";
const preferredPort = parseInt(process.env.PORT || "3000", 10);
const hostname = process.env.HOSTNAME || "127.0.0.1";
async function tryListen(server, port, host) {
    return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
            server.removeListener("error", reject);
            const addr = server.address();
            resolve(addr.port);
        });
    });
}
const app = (0, next_1.default)({ dev, hostname, port: preferredPort });
const handle = app.getRequestHandler();
app.prepare().then(async () => {
    const server = (0, http_1.createServer)(async (req, res) => {
        const parsedUrl = (0, url_1.parse)(req.url || "/", true);
        const pathname = parsedUrl.pathname || "/";
        if (pathname.startsWith("/api/") && !pathname.startsWith("/api/bridge/")) {
            const handled = await (0, bridgeProxy_1.bridgeProxy)(req, res, parsedUrl);
            if (handled)
                return;
        }
        handle(req, res, parsedUrl);
    });
    (0, wsRelay_1.attachRelay)(server);
    let actualPort;
    try {
        actualPort = await tryListen(server, preferredPort, hostname);
    }
    catch {
        // Preferred port busy — let the OS pick a free one.
        actualPort = await tryListen(server, 0, hostname);
    }
    // Machine-readable line for the Tauri sidecar to detect the port.
    console.log(`__PORT__:${actualPort}`);
    console.log(`> Speckit Assistant ready on http://${hostname}:${actualPort}`);
    console.log(`> WebSocket relay listening on ws://${hostname}:${actualPort}/ws/agent`);
});
