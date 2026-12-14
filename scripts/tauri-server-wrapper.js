/**
 * Tauri production server wrapper.
 *
 * Wraps the Next.js standalone server.js with dynamic port allocation.
 * Tries the preferred port first; if busy, lets the OS pick a free one.
 * Emits __PORT__:<number> on stdout so the Tauri shell can read it.
 *
 * This file is copied into the Tauri resources bundle at build time.
 */
const net = require('net');
const { execFile } = require('child_process');
const path = require('path');

const preferredPort = parseInt(process.env.PORT, 10) || 3000;

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.listen(port, '127.0.0.1', () => {
      srv.close(() => resolve(true));
    });
  });
}

async function findFreePort() {
  if (await isPortFree(preferredPort)) return preferredPort;
  // Let the OS pick
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
    srv.once('error', reject);
  });
}

async function main() {
  const port = await findFreePort();

  // Signal the port to Tauri before starting the server (stdout is piped).
  console.log(`__PORT__:${port}`);

  // Set env vars for the standalone server.js
  process.env.PORT = String(port);
  process.env.HOSTNAME = '127.0.0.1';

  // Load and run the standalone server in-process
  const serverPath = path.join(__dirname, 'server.js');
  require(serverPath);
}

main().catch((err) => {
  console.error('[tauri-server-wrapper]', err);
  process.exit(1);
});
