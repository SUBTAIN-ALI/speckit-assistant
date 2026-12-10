"use strict";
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
const port = parseInt(process.env.PORT || "3000", 10);
const hostname = process.env.HOSTNAME || "0.0.0.0";
const app = (0, next_1.default)({ dev, hostname, port });
const handle = app.getRequestHandler();
app.prepare().then(() => {
    const server = (0, http_1.createServer)(async (req, res) => {
        const parsedUrl = (0, url_1.parse)(req.url || "/", true);
        const pathname = parsedUrl.pathname || "/";
        // Proxy /api/* through the bridge when an agent is connected,
        // except for /api/bridge/* (admin/status endpoints stay local).
        if (pathname.startsWith("/api/") && !pathname.startsWith("/api/bridge/")) {
            const handled = await (0, bridgeProxy_1.bridgeProxy)(req, res, parsedUrl);
            if (handled)
                return;
        }
        handle(req, res, parsedUrl);
    });
    (0, wsRelay_1.attachRelay)(server);
    server.listen(port, () => {
        console.log(`> Speckit Assistant ready on http://${hostname}:${port}`);
        console.log(`> WebSocket relay listening on ws://${hostname}:${port}/ws/agent`);
    });
});
