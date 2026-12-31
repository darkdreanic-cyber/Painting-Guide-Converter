import { useSyncExternalStore } from 'react';
import { DEFAULT_BENCH_VIEW, rememberBenchView, storedBenchView } from '../utils/benchView';
import type { BenchView } from '../utils/benchView';

const listeners = new Set<() => void>();
/** What is on show now, and whether anyone has chosen it. Read from storage once. */
let held: { view: BenchView; chosen: boolean } | null = null;

const storage = () => (typeof window === 'undefined' ? undefined : window.localStorage);

function read() {
  if (held === null) {
    const stored = storedBenchView(storage());
    held = { view: stored ?? DEFAULT_BENCH_VIEW, chosen: stored !== null };
  }
  return held;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * How the workbench shows a guide's steps, remembered on this device for every guide,
 * with a way to change it. `chosen` is false until the switch has been used once.
 */
export function useBenchView(): { view: BenchView; chosen: boolean; choose: (view: BenchView) => void } {
  const { view, chosen } = useSyncExternalStore(subscribe, read, read);
  return {
    view,
    chosen,
    choose: (next) => {
      held = { view: next, chosen: true };
      rememberBenchView(storage(), next);
      for (const listener of listeners) {listener();}
    },
  };
}
