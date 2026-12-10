import type { PushChannel } from "./messages";

/**
 * Push channel definitions.
 *
 * Push channels are agent-initiated streams that stay open for the lifetime
 * of the WebSocket connection.  The central server subscribes browser SSE
 * connections to the matching channel and re-emits events as-is.
 */

export const PUSH_CHANNELS: Record<PushChannel, { description: string; ssePath: string }> = {
  "state-watch": {
    description: "Chokidar file-watcher on specs/ and .specify/ — emits workflow state diffs",
    ssePath: "/api/state/watch",
  },
  "terminal-stream": {
    description: "PTY output from the persistent workspace shell",
    ssePath: "/api/terminal/stream",
  },
};
