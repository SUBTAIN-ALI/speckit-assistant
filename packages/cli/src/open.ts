import { exec, execSync } from "child_process";
import * as fs from "fs";

function chromeAppPaths(): string[] {
  if (process.platform === "darwin") {
    return [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    ];
  }
  if (process.platform === "win32") {
    return [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    ];
  }
  // Linux
  return [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/usr/bin/microsoft-edge",
  ];
}

function findChromiumBrowser(): string | null {
  for (const p of chromeAppPaths()) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function openAppMode(url: string): boolean {
  const browser = findChromiumBrowser();
  if (!browser) return false;

  try {
    if (process.platform === "darwin") {
      exec(`open -a ${JSON.stringify(browser)} --args --app=${JSON.stringify(url)}`);
    } else if (process.platform === "win32") {
      exec(`start "" ${JSON.stringify(browser)} --app=${JSON.stringify(url)}`);
    } else {
      exec(`${JSON.stringify(browser)} --app=${JSON.stringify(url)} &`);
    }
    return true;
  } catch {
    return false;
  }
}

export function openBrowser(url: string): void {
  if (openAppMode(url)) return;

  const cmd =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "start"
        : "xdg-open";
  exec(`${cmd} ${JSON.stringify(url)}`);
}
