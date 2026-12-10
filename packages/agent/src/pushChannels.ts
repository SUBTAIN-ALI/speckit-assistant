import type { BridgePush } from "@speckit/protocol";

type SendFn = (msg: BridgePush) => void;

let cleanupFns: (() => void)[] = [];

/**
 * Starts the agent-initiated push channels: file watcher (state-watch) and
 * terminal output (terminal-stream).  Both send BridgePush messages through
 * the provided callback whenever they have data.
 */
export function startPushChannels(workspacePath: string, send: SendFn) {
  stopPushChannels();

  // ── State watcher (chokidar on specs/ and .specify/) ──────────────
  try {
    // Dynamic import so the agent works even without chokidar installed
    const chokidar = require("chokidar");
    const watcher = chokidar.watch(
      ["specs", ".specify"].map((d: string) => `${workspacePath}/${d}`),
      { ignoreInitial: true, depth: 5 },
    );

    watcher.on("all", (_event: string, filePath: string) => {
      send({
        type: "push",
        channel: "state-watch",
        event: "update",
        data: { changedFile: filePath },
      });
    });

    cleanupFns.push(() => watcher.close());
  } catch {
    console.warn("chokidar not available — state-watch push channel disabled.");
  }

  // ── Terminal stream (PTY output) ──────────────────────────────────
  // The terminal push channel will be wired to the PTY manager in a later
  // pass.  For now it's a placeholder that the daemon registers but doesn't
  // emit from.
}

export function stopPushChannels() {
  for (const fn of cleanupFns) {
    try { fn(); } catch { /* best effort */ }
  }
  cleanupFns = [];
}
