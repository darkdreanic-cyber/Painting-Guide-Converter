// Panels that fold shut until wanted, and stay as they were left on this device.
// Paint Index uses it: the paints being looked up come first, and the tallies fold.

const KEY = 'brushwork_codex_open_panels';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** The names of the panels left open here. None, on a first visit or where storage refuses. */
export function openPanels(storage: Storage | undefined): Array<string> {
  try {
    const stored: unknown = JSON.parse(storage?.getItem(KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((name): name is string => typeof name === 'string') : [];
  } catch {
    return [];
  }
}

/** Opens or shuts one panel and remembers it. Returns the panels now open. */
export function setPanelOpen(storage: Storage | undefined, name: string, open: boolean): Array<string> {
  const others = openPanels(storage).filter((each) => each !== name);
  const next = open ? [...others, name] : others;
  try {
    storage?.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private browsing: it lasts for this visit, held by whoever asked.
  }
  return next;
}
