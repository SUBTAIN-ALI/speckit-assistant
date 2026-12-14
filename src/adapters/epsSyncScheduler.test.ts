import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initEpsSyncScheduler, requestEpsSync } from './epsSyncScheduler';

describe('epsSyncScheduler', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('collapses multiple rapid calls into a single sync', async () => {
    const fn = vi.fn(async () => {});
    initEpsSyncScheduler(fn);
    requestEpsSync('/ws');
    requestEpsSync('/ws');
    requestEpsSync('/ws');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('/ws');
  });

  it('re-queues when a sync is already running', async () => {
    let resolve: () => void;
    const blocker = new Promise<void>(r => { resolve = r; });
    const fn = vi.fn(async () => { await blocker; });
    initEpsSyncScheduler(fn);
    requestEpsSync('/ws');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(fn).toHaveBeenCalledTimes(1);
    requestEpsSync('/ws');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(fn).toHaveBeenCalledTimes(1);
    resolve!();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
