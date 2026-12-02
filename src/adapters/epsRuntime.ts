import * as fs from 'fs';
import * as path from 'path';
import * as chokidar from 'chokidar';
import { epsService } from './di';
import { getWorkspacePath } from './primary/api/utils';
import { requestEpsSync } from './epsSyncScheduler';

const runtime = globalThis as typeof globalThis & {
  epsTimer?: ReturnType<typeof setInterval>;
  epsTick?: () => Promise<void>;
  epsSyncWatcher?: chokidar.FSWatcher;
};
let running = false;
runtime.epsTick = async () => {
  if (running) return;
  running = true;
  try {
    const ws = getWorkspacePath();
    const state = await epsService.view(ws);
    if (state.enabled && state.configured && !state.authBlocked) await epsService.sync(ws);
  } catch {
    // Detailed errors are persisted by the service and shown in the EPS panel.
  } finally { running = false; }
};
export function startEpsWorker() {
  if (runtime.epsTimer) return;
  runtime.epsTimer = setInterval(() => { void runtime.epsTick?.(); }, 120_000);
  runtime.epsTimer.unref?.();
  void runtime.epsTick?.();

  if (!runtime.epsSyncWatcher) {
    try {
      const ws = getWorkspacePath();
      const specsDir = path.join(ws, 'specs');
      const watchPaths: string[] = [
        path.join(ws, '.specify', '.runtime', 'workflow-state.json'),
      ];
      if (fs.existsSync(specsDir)) watchPaths.push(specsDir);
      const watcher = chokidar.watch(watchPaths, {
        ignoreInitial: true,
        persistent: true,
        ignored: (p: string) => {
          if (watchPaths.includes(p)) return false;
          const stat = fs.statSync(p, { throwIfNoEntry: false });
          if (stat?.isDirectory()) return false;
          return path.basename(p) !== 'tasks.md';
        },
      });
      watcher.on('change', () => requestEpsSync(ws));
      watcher.on('add', () => requestEpsSync(ws));
      runtime.epsSyncWatcher = watcher;
    } catch {
      // Workspace not yet initialized; the 2-minute timer remains as fallback.
    }
  }
}
