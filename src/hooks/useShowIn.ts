import { useSyncExternalStore } from 'react';
import type { PaintRangeId } from '../paints/core';
import { RANGES } from '../paints/data/index';

/** What guides' paints are shown in: as written (''), the painter's own shelf, or another maker's range. */
export type ShowIn = '' | 'owned' | PaintRangeId;

const KEY = 'brushwork_codex_show_paints_in';
const listeners = new Set<() => void>();
let chosen: ShowIn | null = null;

function read(): ShowIn {
  if (chosen !== null) {return chosen;}
  try {
    const stored = window.localStorage.getItem(KEY) ?? '';
    chosen = stored === 'owned' || RANGES.some((range) => range.id === stored) ? (stored as ShowIn) : '';
  } catch {
    chosen = '';
  }
  return chosen;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The range every guide's paints are being shown in, remembered in this browser, and a way to change it. */
export function useShowIn(): [ShowIn, (next: ShowIn) => void] {
  const value = useSyncExternalStore(subscribe, read, read);
  return [
    value,
    (next) => {
      chosen = next;
      try {
        window.localStorage.setItem(KEY, next);
      } catch {
        // Private browsing: the choice lasts for this visit.
      }
      for (const listener of listeners) {listener();}
    },
  ];
}
