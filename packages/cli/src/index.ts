#!/usr/bin/env node

import * as path from "path";
import { generateSessionId } from "./session";
import { startBridge } from "./bridge";
import { startLocalServer, connectToRunningServer } from "./server";
import { openBrowser, openAppMode } from "./open";
import { startServer, stopServer, downloadApp, getStatus, readConfig } from "./daemon";

const VERSION = "0.2.1";
const DEFAULT_HOST = "https://specrabbit.app";

function usage() {
  console.log(`
  Spec Rabbit CLI v${VERSION}

  Usage:
    specrabbit <command> [options]

  Commands:
    start             Start Spec Rabbit locally (opens in browser)
    stop              Stop the background server
    update            Download or update the app bundle
    status            Show server status
    connect [options] Connect a project to a remote Spec Rabbit instance

  Start Options:
    --no-open         Don't auto-open browser

  Connect Options:
    --host <url>      Web app URL (default: ${DEFAULT_HOST})
    --relay <url>     Relay WebSocket URL (default: derived from host)
    --port <number>   Connect to an already-running local server on this port
    --no-open         Don't auto-open browser
    --workspace, -w   Project directory (default: current directory)

  Global Options:
    --help, -h        Show this help
    --version, -v     Show version
`);
}

function parseArgs(argv: string[]) {
  const args: Record<string, string | boolean> = {};
  let command = "";
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (!command && !arg.startsWith("-")) {
      command = arg;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (arg === "--version" || arg === "-v") {
      args.version = true;
    } else if (arg === "--no-open") {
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
  args._command = command;
  return args;
}

async function cmdStart(args: Record<string, string | boolean>) {
  console.log();
  console.log(`  Spec Rabbit v${VERSION}`);
  console.log();

  const status = getStatus();
  if (status.running && status.port) {
    const url = `http://localhost:${status.port}`;
    console.log(`  ✓ Already running on port ${status.port} (PID ${status.pid})`);
    console.log(`  ${url}`);
    console.log();
    if (!args.noOpen) openBrowser(url);
    return;
  }

  try {
    const result = await startServer();
    console.log(`  ✓ Server running on port ${result.port} (PID ${result.pid})`);
    console.log(`  ${result.url}`);
    console.log();
    if (!args.noOpen) {
      console.log(`  Opening app...`);
      openBrowser(result.url);
    }
    console.log();
    console.log(`  Stop with: specrabbit stop`);
    console.log();
  } catch (err: any) {
    console.error(`  ✗ ${err.message}`);
    process.exit(1);
  }
}

async function cmdStop() {
  console.log();
  const stopped = await stopServer();
  if (stopped) {
    console.log(`  ✓ Spec Rabbit server stopped`);
  } else {
    console.log(`  No running server found`);
  }
  console.log();
}

async function cmdUpdate() {
  console.log();
  console.log(`  Spec Rabbit v${VERSION}`);
  console.log();
  try {
    await downloadApp();
    console.log(`  Restart with: specrabbit stop && specrabbit start`);
    console.log();
  } catch (err: any) {
    console.error(`  ✗ ${err.message}`);
    process.exit(1);
  }
}

function cmdStatus() {
  console.log();
  const status = getStatus();
  console.log(`  Spec Rabbit CLI v${VERSION}`);
  console.log();
  if (status.running) {
    console.log(`  Server:  running`);
    console.log(`  PID:     ${status.pid}`);
    console.log(`  Port:    ${status.port}`);
    console.log(`  URL:     http://localhost:${status.port}`);
  } else {
    console.log(`  Server:  stopped`);
  }
  if (status.version) {
    console.log(`  App:     ${status.version}`);
  } else {
    console.log(`  App:     not downloaded`);
  }
  console.log();
}

async function cmdConnect(args: Record<string, string | boolean>) {
  const hostUrl = (args.host as string) || DEFAULT_HOST;
  const noOpen = !!args.noOpen;
  const workspacePath = path.resolve((args.workspace as string) || process.cwd());
  const sessionId = generateSessionId();

  console.log();
  console.log(`  Spec Rabbit v${VERSION}`);
  console.log(`  Project: ${workspacePath}`);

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

async function main() {
  const args = parseArgs(process.argv);

  if (args.version) {
    console.log(VERSION);
    process.exit(0);
  }

  if (args.help || !args._command) {
    usage();
    process.exit(0);
  }

  switch (args._command) {
    case "start":
      await cmdStart(args);
      break;
    case "stop":
      await cmdStop();
      break;
    case "update":
      await cmdUpdate();
      break;
    case "status":
      cmdStatus();
      break;
    case "connect":
      await cmdConnect(args);
      break;
    default:
      console.error(`  Unknown command: ${args._command}`);
      console.error(`  Run "specrabbit --help" for usage.`);
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
