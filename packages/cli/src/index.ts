#!/usr/bin/env node

import * as path from "path";
import { generateSessionId } from "./session";
import { startBridge } from "./bridge";
import { startLocalServer, connectToRunningServer } from "./server";
import { openBrowser } from "./open";

const VERSION = "0.1.7";
const DEFAULT_HOST = "https://specrabbit.app";

function usage() {
  console.log(`
  specrabbit connect — Connect your project to Spec Rabbit web

  Usage:
    specrabbit connect [options]

  Options:
    --host <url>      Web app URL (default: ${DEFAULT_HOST})
    --relay <url>     Relay WebSocket URL (default: derived from host)
    --port <number>   Connect to an already-running local server on this port
    --no-open         Don't auto-open browser
    --workspace, -w   Project directory (default: current directory)
    --help, -h        Show this help
    --version, -v     Show version
`);
}

function parseArgs(argv: string[]) {
  const args: Record<string, string | boolean> = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "connect") continue;
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    }
    if (arg === "--version" || arg === "-v") {
      console.log(VERSION);
      process.exit(0);
    }
    if (arg === "--no-open") {
      args.noOpen = true;
    } else if (arg === "--host" && argv[i + 1]) {
      args.host = argv[++i];
    } else if (arg === "--relay" && argv[i + 1]) {
      args.relay = argv[++i];
    } else if (arg === "--port" && argv[i + 1]) {
      args.port = argv[++i];
    } else if ((arg === "--workspace" || arg === "-w") && argv[i + 1]) {
      args.workspace = argv[++i];
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv);
  const hostUrl = (args.host as string) || DEFAULT_HOST;
  const noOpen = !!args.noOpen;
  const workspacePath = path.resolve((args.workspace as string) || process.cwd());
  const sessionId = generateSessionId();

  console.log();
  console.log(`  Spec Rabbit v${VERSION}`);
  console.log(`  Project: ${workspacePath}`);

  // Extract the hostname from the host URL for SPECKIT_RELAY_HOST
  const relayHostname = new URL(hostUrl).hostname;
  const explicitPort = args.port ? parseInt(args.port as string, 10) : null;
  const isRemoteHost = args.host && hostUrl !== DEFAULT_HOST;

  const defaultPort = parseInt(process.env.PORT || "3000", 10);
  let proxyBase: string;
  let serverProcess: import("child_process").ChildProcess | null = null;

  if (explicitPort) {
    console.log(`  Connecting to local server on port ${explicitPort}...`);
    console.log();
    try {
      const server = await connectToRunningServer(explicitPort);
      proxyBase = `http://127.0.0.1:${server.port}`;
      serverProcess = server.process;
    } catch (err: any) {
      console.error(`  ${err.message}`);
      process.exit(1);
    }
  } else if (isRemoteHost) {
    // Remote host mode: try local server first, fall back to proxying through the remote host
    let foundLocal = false;
    try {
      const server = await startLocalServer(workspacePath, relayHostname);
      proxyBase = `http://127.0.0.1:${server.port}`;
      serverProcess = server.process;
      foundLocal = true;
    } catch {
      try {
        const server = await connectToRunningServer(defaultPort);
        proxyBase = `http://127.0.0.1:${server.port}`;
        serverProcess = server.process;
        foundLocal = true;
      } catch {
        // No local server — proxy API requests to the remote host directly
        proxyBase = hostUrl;
      }
    }
    if (foundLocal) {
      console.log(`  Local server on port ${proxyBase.split(":").pop()}`);
    } else {
      console.log(`  Remote mode — proxying to ${hostUrl}`);
    }
    console.log();
  } else {
    console.log(`  Starting local server...`);
    console.log();
    try {
      const server = await startLocalServer(workspacePath, relayHostname);
      proxyBase = `http://127.0.0.1:${server.port}`;
      serverProcess = server.process;
    } catch {
      try {
        const server = await connectToRunningServer(defaultPort);
        proxyBase = `http://127.0.0.1:${server.port}`;
        serverProcess = server.process;
      } catch (err: any) {
        console.error(`  ${err.message}`);
        process.exit(1);
      }
    }
    console.log(`  Local server on port ${proxyBase!.split(":").pop()}`);
    console.log();
  }

  console.log(`  Connecting to relay...`);
  console.log();

  // When proxying to a local server, use its relay; otherwise derive from the host URL.
  const isLocalProxy = proxyBase.startsWith("http://127.0.0.1") || proxyBase.startsWith("http://localhost");
  const relaySource = isLocalProxy ? proxyBase : hostUrl;
  const sessionUrl = `${isLocalProxy ? proxyBase : hostUrl}/s/${sessionId}`;
  const relayUrl = (args.relay as string) ||
    relaySource.replace(/^https:/, "wss:").replace(/^http:/, "ws:") + "/ws/agent";

  const bridge = startBridge({
    relayUrl,
    sessionId,
    proxyBase,
    workspacePath,
    onConnected: () => {
      console.log(`  ✓ Connected`);
      console.log();

      if (!noOpen) {
        console.log(`  Opening browser...`);
        openBrowser(sessionUrl);
      }

      console.log(`  ${sessionUrl}`);
      console.log();
      console.log(`  Press Ctrl+C to disconnect.`);
      console.log();
    },
    onDisconnected: () => {
      console.log(`  Disconnected from relay. Reconnecting...`);
    },
    onError: (err) => {
      console.error(`  Bridge error: ${err}`);
    },
  });

  function cleanup() {
    console.log("\n  Disconnecting...");
    bridge.stop();
    serverProcess?.kill();
    process.exit(0);
  }

  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
