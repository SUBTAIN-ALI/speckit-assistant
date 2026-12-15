import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import * as net from "net";
import * as http from "http";
import * as https from "https";
import { spawn } from "child_process";

const CONFIG_DIR = path.join(os.homedir(), ".specrabbit");
const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");
const PID_FILE = path.join(CONFIG_DIR, "server.pid");
const APP_DIR = path.join(CONFIG_DIR, "app");
const PREFERRED_PORT = 19840;

// GitHub Release download URL pattern
const RELEASE_BASE = process.env.SPECRABBIT_RELEASE_URL ||
  "https://github.com/SUBTAIN-ALI/speckit-assistant/releases";

interface Config {
  port?: number;
  version?: string;
  lastUpdateCheck?: string;
}

function ensureConfigDir(): void {
  if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR, { recursive: true });
}

export function readConfig(): Config {
  ensureConfigDir();
  if (!fs.existsSync(CONFIG_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf-8"));
  } catch {
    return {};
  }
}

export function writeConfig(config: Config): void {
  ensureConfigDir();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.listen(port, "127.0.0.1", () => {
      srv.close(() => resolve(true));
    });
  });
}

async function findFreePort(preferred: number): Promise<number> {
  if (await isPortFree(preferred)) return preferred;
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
    srv.once("error", reject);
  });
}

function probeServer(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/session`, (res) => {
      res.resume();
      resolve(res.statusCode !== undefined && res.statusCode < 500);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(3000, () => { req.destroy(); resolve(false); });
  });
}

function getRunningPid(): number | null {
  if (!fs.existsSync(PID_FILE)) return null;
  const pid = parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10);
  if (isNaN(pid)) return null;
  try {
    process.kill(pid, 0);
    return pid;
  } catch {
    fs.unlinkSync(PID_FILE);
    return null;
  }
}

function findAppServerScript(): { script: string; cwd: string } | null {
  const candidates = [
    { script: path.join(APP_DIR, "server.js"), cwd: APP_DIR },
    { script: path.join(APP_DIR, "standalone", "server.js"), cwd: path.join(APP_DIR, "standalone") },
    { script: path.join(APP_DIR, ".next", "standalone", "server.js"), cwd: path.join(APP_DIR, ".next", "standalone") },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.script)) return c;
  }
  return null;
}

function findLocalServerScript(): { script: string; cwd: string } | null {
  const projectRoot = path.resolve(__dirname, "../../..");
  const candidates = [
    { script: path.join(projectRoot, "dist/server/index.js"), cwd: projectRoot },
    { script: path.join(projectRoot, ".next/standalone/server.js"), cwd: path.join(projectRoot, ".next/standalone") },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.script)) return c;
  }
  return null;
}

function getPlatformArch(): string {
  const platform = process.platform === "darwin" ? "darwin" :
    process.platform === "win32" ? "win" : "linux";
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  return `${platform}-${arch}`;
}

function httpGet(url: string): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith("https") ? https : http;
    client.get(url, { headers: { "User-Agent": "specrabbit-cli" } }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        httpGet(res.headers.location).then(resolve, reject);
        return;
      }
      const chunks: Buffer[] = [];
      res.on("data", (d: Buffer) => chunks.push(d));
      res.on("end", () => resolve({
        statusCode: res.statusCode || 0,
        headers: res.headers,
        body: Buffer.concat(chunks),
      }));
      res.on("error", reject);
    }).on("error", reject);
  });
}

export async function downloadApp(version?: string): Promise<void> {
  ensureConfigDir();
  const tag = version || "latest";
  const platformArch = getPlatformArch();

  // GitHub "latest" URL uses /releases/latest/download/ not /releases/download/latest/
  const downloadBase = tag === "latest"
    ? `${RELEASE_BASE}/latest/download`
    : `${RELEASE_BASE}/download/${tag}`;

  const urls = [
    `${downloadBase}/specrabbit-${platformArch}.tar.gz`,
    `${downloadBase}/specrabbit-app.tar.gz`,
  ];

  let res: { statusCode: number; headers: http.IncomingHttpHeaders; body: Buffer } | null = null;
  let usedUrl = "";

  for (const url of urls) {
    console.log(`  Trying ${url}...`);
    try {
      const r = await httpGet(url);
      if (r.statusCode === 200) {
        res = r;
        usedUrl = url;
        break;
      }
    } catch { /* try next */ }
  }

  console.log();

  if (!res) {
    throw new Error(`Download failed: no release found for ${tag}`);
  }

  try {

    if (!fs.existsSync(APP_DIR)) fs.mkdirSync(APP_DIR, { recursive: true });

    const tarball = path.join(CONFIG_DIR, "app.tar.gz");
    fs.writeFileSync(tarball, res.body);

    const { execSync } = require("child_process");
    execSync(`tar -xzf ${JSON.stringify(tarball)} --strip-components=1 -C ${JSON.stringify(APP_DIR)}`, { stdio: "pipe" });
    fs.unlinkSync(tarball);

    const config = readConfig();
    config.version = tag;
    writeConfig(config);

    console.log(`  ✓ Downloaded and extracted`);
    console.log();
  } catch (err: any) {
    throw new Error(
      `Failed to download Spec Rabbit: ${err.message}\n\n` +
      "  If this is your first run, make sure a release has been published.\n" +
      "  You can also place the app bundle manually in ~/.specrabbit/app/\n"
    );
  }
}

export async function startServer(): Promise<{ port: number; pid: number; url: string }> {
  const existingPid = getRunningPid();
  if (existingPid) {
    const config = readConfig();
    const port = config.port || PREFERRED_PORT;
    const alive = await probeServer(port);
    if (alive) {
      return { port, pid: existingPid, url: `http://localhost:${port}` };
    }
    try { process.kill(existingPid, "SIGTERM"); } catch { /* noop */ }
    try { fs.unlinkSync(PID_FILE); } catch { /* noop */ }
  }

  let found = findAppServerScript();
  if (!found) {
    found = findLocalServerScript();
  }
  if (!found) {
    throw new Error(
      "App bundle not found.\n\n" +
      "  Run: specrabbit update\n" +
      "  Or place the app in ~/.specrabbit/app/\n"
    );
  }

  const config = readConfig();
  const preferredPort = config.port || PREFERRED_PORT;
  const port = await findFreePort(preferredPort);

  config.port = port;
  writeConfig(config);

  const child = spawn("node", [found.script], {
    cwd: found.cwd,
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
    },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });

  child.unref();

  ensureConfigDir();
  fs.writeFileSync(PID_FILE, String(child.pid));

  // Wait for server to be ready
  const ready = await waitForServer(port, 30_000);
  if (!ready) {
    try { child.kill(); } catch { /* noop */ }
    try { fs.unlinkSync(PID_FILE); } catch { /* noop */ }
    throw new Error("Server failed to start within 30 seconds");
  }

  // Drain stdout/stderr so the detached process doesn't block
  child.stdout?.resume();
  child.stderr?.resume();

  return { port, pid: child.pid!, url: `http://localhost:${port}` };
}

function waitForServer(port: number, timeoutMs: number): Promise<boolean> {
  const start = Date.now();
  return new Promise((resolve) => {
    function check() {
      if (Date.now() - start > timeoutMs) {
        resolve(false);
        return;
      }
      probeServer(port).then((alive) => {
        if (alive) resolve(true);
        else setTimeout(check, 500);
      });
    }
    check();
  });
}

export async function stopServer(): Promise<boolean> {
  const pid = getRunningPid();
  if (!pid) {
    return false;
  }

  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // already dead
  }

  try { fs.unlinkSync(PID_FILE); } catch { /* noop */ }
  return true;
}

export function getStatus(): { running: boolean; pid: number | null; port: number | null; version: string | null } {
  const pid = getRunningPid();
  const config = readConfig();
  return {
    running: pid !== null,
    pid,
    port: pid ? (config.port || null) : null,
    version: config.version || null,
  };
}
