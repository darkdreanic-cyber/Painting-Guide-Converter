import { useCallback, useSyncExternalStore } from 'react';

const KEY = 'brushwork_codex_bench_tips';
const listeners = new Set<() => void>();

/** Whether bench tips are shown on this device. On until switched off. */
export function benchTipsShown(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab switching them off switches them off here too.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/**
 * Whether bench tips are shown, and a way to change it. One setting for the workbench
 * and the guide's page, kept on this device.
 */
export function useBenchTips(): [boolean, (shown: boolean) => void] {
  const shown = useSyncExternalStore(subscribe, benchTipsShown, () => true);
  const set = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(KEY, next ? '1' : '0');
    } catch {
      // Private browsing: nowhere to keep it, so it stays as it was.
    }
    for (const listener of listeners) {listener();}
  }, []);
  return [shown, set];
}
