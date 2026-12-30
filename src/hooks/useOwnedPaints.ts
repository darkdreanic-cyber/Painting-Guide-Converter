import { useSyncExternalStore } from 'react';
import { loadOwnedPaints, saveOwnedPaints } from '../utils/paintShopping';

// One shelf for the whole app: the Paint Index ticks paints, the guides read them.
let owned: Set<string> | null = null;
const listeners = new Set<() => void>();

const current = () => (owned ??= loadOwnedPaints());

function change(next: Set<string>) {
  owned = next;
  saveOwnedPaints(next);
  for (const listener of listeners) {listener();}
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export interface OwnedPaints {
  /** The keys of the paints ticked as owned (see ownedKey). */
  owned: Set<string>;
  toggle: (key: string) => void;
  /** Ticks, or unticks, several at once. */
  setMany: (keys: Array<string>, isOwned: boolean) => void;
}

/** The paints the painter has said they own, kept in this browser. */
export function useOwnedPaints(): OwnedPaints {
  const set = useSyncExternalStore(subscribe, current, current);
  return {
    owned: set,
    toggle: (key) => {
      const next = new Set(current());
      if (next.has(key)) {next.delete(key);}
      else {next.add(key);}
      change(next);
    },
    setMany: (keys, isOwned) => {
      const next = new Set(current());
      for (const key of keys) {
        if (isOwned) {next.add(key);}
        else {next.delete(key);}
      }
      change(next);
    },
  };
}
