#!/usr/bin/env node

import { startDaemon } from "./daemon";
import * as path from "path";

function usage() {
  console.log(`
speckit-agent — Local agent for Speckit Assistant

Usage:
  speckit-agent --server <url> --token <token> [--workspace <path>]

Options:
  --server, -s     Central server WebSocket URL (e.g. wss://specrabbit.app/ws/agent)
  --token, -t      Authentication token (shown in the web UI after login)
  --workspace, -w  Project directory (default: current directory)
  --help, -h       Show this help
`);
}

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    }
    if ((arg === "--server" || arg === "-s") && argv[i + 1]) {
      args.server = argv[++i];
    } else if ((arg === "--token" || arg === "-t") && argv[i + 1]) {
      args.token = argv[++i];
    } else if ((arg === "--workspace" || arg === "-w") && argv[i + 1]) {
      args.workspace = argv[++i];
    }
  }
  return args;
}

const args = parseArgs(process.argv);

if (!args.server || !args.token) {
  console.error("Error: --server and --token are required.\n");
  usage();
  process.exit(1);
}

const workspacePath = path.resolve(args.workspace || process.cwd());

console.log(`Speckit Agent starting...`);
console.log(`  Server:    ${args.server}`);
console.log(`  Workspace: ${workspacePath}`);
console.log();

const daemon = startDaemon({
  serverUrl: args.server,
  token: args.token,
  workspacePath,
});

process.on("SIGINT", () => {
  console.log("\nShutting down...");
  daemon.stop();
  process.exit(0);
});

process.on("SIGTERM", () => {
  daemon.stop();
  process.exit(0);
});
