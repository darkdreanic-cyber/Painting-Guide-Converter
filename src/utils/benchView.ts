// How the steps are shown at the workbench: the whole guide with the step in hand lit,
// or one step at a time. The last one used is remembered on this device.

export type BenchView = 'whole' | 'one';

export const BENCH_VIEW_KEY = 'brushwork_codex_bench_view';

/** Someone who reads ahead wants the whole guide, so that is what a first visit shows. */
export const DEFAULT_BENCH_VIEW: BenchView = 'whole';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** The view last chosen here, or null when none has been: the hint is shown until one is. */
export function storedBenchView(storage: Storage | undefined): BenchView | null {
  try {
    const stored = storage?.getItem(BENCH_VIEW_KEY);
    return stored === 'whole' || stored === 'one' ? stored : null;
  } catch {
    return null;
  }
}

/** Remembers the view. In private browsing it lasts for the visit only. */
export function rememberBenchView(storage: Storage | undefined, view: BenchView): void {
  try {
    storage?.setItem(BENCH_VIEW_KEY, view);
  } catch {
    // Nothing to do: the choice is still held for this visit.
  }
}
