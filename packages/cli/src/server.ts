import { spawn, ChildProcess } from "child_process";
import * as http from "http";
import * as path from "path";
import * as fs from "fs";

export interface ServerResult {
  port: number;
  process: ChildProcess | null;
}

/**
 * Find the custom server entry point. It can live in several places depending
 * on how the CLI was invoked (monorepo dev, npx from project root, etc.).
 */
function findServerScript(workspacePath: string): string | null {
  const candidates = [
    // Monorepo: CLI lives at packages/cli, server at project root
    path.resolve(__dirname, "../../../dist/server/index.js"),
    // Run from project root (npx specrabbit connect)
    path.resolve(workspacePath, "dist/server/index.js"),
    // Standalone Next.js build
    path.resolve(__dirname, "../../../.next/standalone/server.js"),
    path.resolve(workspacePath, ".next/standalone/server.js"),
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function probeLocalServer(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/session`, (res) => {
      res.resume();
      resolve(res.statusCode !== undefined && res.statusCode < 500);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(2000, () => { req.destroy(); resolve(false); });
  });
}

export async function connectToRunningServer(port: number): Promise<ServerResult> {
  const alive = await probeLocalServer(port);
  if (!alive) {
    throw new Error(
      `No Spec Rabbit server found on port ${port}.\n\n` +
        "  Start the server first:\n" +
        "    cd /path/to/speckit-assistant\n" +
        "    pnpm build && pnpm start\n\n" +
        "  Then connect:\n" +
        "    specrabbit connect --port " + port + "\n",
    );
  }
  return { port, process: null };
}

export function startLocalServer(workspacePath: string, relayHostname?: string): Promise<ServerResult> {
  return new Promise((resolve, reject) => {
    const serverScript = findServerScript(workspacePath);

    if (!serverScript) {
      reject(
        new Error(
          "Could not find the Spec Rabbit server.\n\n" +
            "  If the server is already running, use:\n" +
            "    specrabbit connect --port 3000\n\n" +
            "  Or start it from the speckit-assistant project directory:\n" +
            "    cd /path/to/speckit-assistant\n" +
            "    pnpm build && pnpm start\n" +
            "    specrabbit connect\n",
        ),
      );
      return;
    }

    const child = spawn("node", [serverScript], {
      cwd: workspacePath,
      env: {
        ...process.env,
        NODE_ENV: process.env.NODE_ENV || "development",
        PORT: process.env.PORT || "3000",
        HOSTNAME: "127.0.0.1",
        WORKSPACE_PATH: workspacePath,
        ...(relayHostname ? {
          SPECKIT_RELAY_HOST: relayHostname,
          SPECKIT_ALLOWED_HOSTS: relayHostname,
        } : {}),
      },
      stdio: ["pipe", "pipe", "pipe"],
    });

    let resolved = false;

    function onData(data: Buffer) {
      const text = data.toString();
      // Show server output on stderr so it doesn't interfere with CLI output
      process.stderr.write(text);

      const match = text.match(/__PORT__:(\d+)/);
      if (match && !resolved) {
        resolved = true;
        resolve({ port: parseInt(match[1], 10), process: child });
      }
    }

    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);

    child.on("error", (err) => {
      if (!resolved) {
        resolved = true;
        reject(new Error(`Failed to start server: ${err.message}`));
      }
    });

    child.on("exit", (code) => {
      if (!resolved) {
        resolved = true;
        reject(new Error(`Server exited with code ${code} before starting`));
      }
    });

    setTimeout(() => {
      if (!resolved) {
        resolved = true;
        child.kill();
        reject(new Error("Server start timed out (30s)"));
      }
    }, 30_000);
  });
}
