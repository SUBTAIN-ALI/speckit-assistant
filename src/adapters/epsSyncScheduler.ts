const DEBOUNCE_MS = 2_000;

let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let requeue = false;
let syncFn: ((ws: string) => Promise<void>) | undefined;
let lastWs: string | undefined;

export function initEpsSyncScheduler(fn: (ws: string) => Promise<void>) {
  syncFn = fn;
}

export function requestEpsSync(ws: string) {
  if (!syncFn) return;
  lastWs = ws;
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    timer = undefined;
    if (running) { requeue = true; return; }
    running = true;
    try {
      await syncFn!(lastWs!);
    } catch {
      // Errors are persisted by EpsService and shown in the EPS panel.
    } finally {
      running = false;
      if (requeue) {
        requeue = false;
        requestEpsSync(lastWs!);
      }
    }
  }, DEBOUNCE_MS);
}
