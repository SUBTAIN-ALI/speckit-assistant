"use strict";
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
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const http_1 = require("http");
const url_1 = require("url");
const wsRelay_1 = require("./wsRelay");
const bridgeProxy_1 = require("./bridgeProxy");
const dir = __dirname;
process.env.NODE_ENV = "production";
process.chdir(dir);
const preferredPort = parseInt(process.env.PORT || "3000", 10);
const hostname = process.env.HOSTNAME || "0.0.0.0";
// Load the config and set it BEFORE requiring next
const configPath = path.join(dir, "standalone-config.json");
let nextConfig;
if (fs.existsSync(configPath)) {
    nextConfig = JSON.parse(fs.readFileSync(configPath, "utf-8"));
}
else {
    const envConfig = process.env.__NEXT_PRIVATE_STANDALONE_CONFIG;
    if (envConfig) {
        nextConfig = JSON.parse(envConfig);
    }
    else {
        console.error("No standalone config found.");
        process.exit(1);
    }
}
process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(nextConfig);
// Dynamic require so the env var is set first
// eslint-disable-next-line @typescript-eslint/no-var-requires
const next = require("next");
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
const app = next({ dev: false, hostname, port: preferredPort, dir });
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
        actualPort = await tryListen(server, 0, hostname);
    }
    console.log(`__PORT__:${actualPort}`);
    console.log(`> Spec Rabbit ready on http://${hostname}:${actualPort}`);
    console.log(`> WebSocket relay listening on ws://${hostname}:${actualPort}/ws/agent`);
});
