"use strict";
/**
 * Bridge proxy — intercepts /api/* HTTP requests and forwards them through
 * the WebSocket bridge to the connected local agent.
 *
 * Returns `true` if the request was handled (proxied to agent or returned
 * an error), `false` if no agent is connected and the caller should fall
 * through to the local Next.js handler.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.bridgeProxy = bridgeProxy;
const wsRelay_1 = require("./wsRelay");
// SSE routes — these return event streams, not JSON responses.
const SSE_PATHS = new Set([
    "/api/state/watch",
    "/api/terminal/stream",
    "/api/phase",
    "/api/chat",
    "/api/preview",
    "/api/preview/agent",
    "/api/devops/run",
]);
function isSSE(pathname, method) {
    if (SSE_PATHS.has(pathname))
        return true;
    // Phase and chat POST routes stream SSE responses
    if (method === "POST" && (pathname === "/api/phase" || pathname === "/api/chat"))
        return true;
    return false;
}
/** Extract session ID from the sr-session cookie. */
function getSessionFromCookie(req) {
    const cookie = req.headers.cookie;
    if (!cookie)
        return null;
    const match = cookie.match(/(?:^|;\s*)sr-session=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : null;
}
/** Read the first connected agent's token. Fallback for local (desktop) mode. */
function getFirstAgentToken() {
    const all = (0, wsRelay_1.listAgents)();
    return all.length > 0 ? all[0].token : null;
}
/**
 * Resolve the agent token for this request.
 * Web mode: session ID from cookie (the CLI's session ID = the agent token).
 * Local mode: first connected agent (desktop app, one agent per machine).
 */
function resolveAgentToken(req) {
    return getSessionFromCookie(req) || getFirstAgentToken();
}
/** Collect the full request body as a string. */
function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        req.on("data", (chunk) => chunks.push(chunk));
        req.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
        req.on("error", reject);
    });
}
async function bridgeProxy(req, res, parsedUrl) {
    // Requests from the bridge agent itself must not be re-proxied (circular).
    if (req.headers["x-bridge-origin"] === "agent")
        return false;
    const token = resolveAgentToken(req);
    if (!token)
        return false; // No agent → fall through to local Next.js
    const pathname = parsedUrl.pathname || "/";
    const method = (req.method || "GET").toUpperCase();
    // Build query map from parsed URL
    const query = {};
    if (parsedUrl.query) {
        for (const [k, v] of Object.entries(parsedUrl.query)) {
            if (typeof v === "string")
                query[k] = v;
            else if (Array.isArray(v) && v[0])
                query[k] = v[0];
        }
    }
    // Read body for non-GET requests
    let body;
    if (method !== "GET" && method !== "DELETE") {
        const raw = await readBody(req);
        if (raw) {
            try {
                body = JSON.parse(raw);
            }
            catch {
                body = raw;
            }
        }
    }
    const bridgeReq = {
        method,
        path: pathname,
        query: Object.keys(query).length > 0 ? query : undefined,
        body,
    };
    // ── SSE / streaming routes ──────────────────────────────────────
    if (isSSE(pathname, method)) {
        res.writeHead(200, {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        });
        const { cancel } = (0, wsRelay_1.sendStreamRequest)(token, bridgeReq, (stream) => {
            const eventLine = stream.event ? `event: ${stream.event}\n` : "";
            const dataLine = `data: ${JSON.stringify(stream.data)}\n\n`;
            res.write(eventLine + dataLine);
        }, () => {
            res.write("event: done\ndata: {}\n\n");
            res.end();
        });
        // Client disconnected early
        req.on("close", () => { cancel(); });
        return true;
    }
    // ── JSON routes ─────────────────────────────────────────────────
    const response = await (0, wsRelay_1.sendRequest)(token, bridgeReq);
    // If the agent has no handler for this route, fall through to local Next.js
    // so server-side routes (EPS, requirements, chat, etc.) still work.
    if (response.status === 404 && isAgentNotFound(response.body)) {
        return false;
    }
    const statusCode = response.status || 200;
    const responseBody = response.body !== undefined ? JSON.stringify(response.body) : "";
    res.writeHead(statusCode, {
        "Content-Type": "application/json",
        ...(response.headers || {}),
    });
    res.end(responseBody);
    return true;
}
function isAgentNotFound(body) {
    if (!body || typeof body !== "object")
        return false;
    const msg = body.error;
    return typeof msg === "string" && msg.startsWith("No handler for ");
}
