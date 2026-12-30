// Work kept from an attempt that failed for a passing reason (Gemini overloaded, a rate
// limit, a dropped connection), so the next attempt starts where that one stopped
// instead of from the beginning. Shared by the server and the browser.
import { GeminiBusyError, GeminiRateLimitError } from './geminiRetry.ts';
import { isRetryableErrorMessage } from './guideExtraction.ts';

/** True for failures worth keeping work for: the same job is likely to succeed later. */
export function isResumableFailure(error: unknown): boolean {
  if (error instanceof GeminiRateLimitError || error instanceof GeminiBusyError) {return true;}
  if ((error as { name?: unknown } | null)?.name === 'AbortError') {return false;}
  return error instanceof Error && isRetryableErrorMessage(error.message);
}

/** Where a store's entries are written, so they outlive the page or the app being closed. */
export interface HeldStorage<T> {
  load: () => Array<[string, { value: T; until: number }]>;
  save: (entries: Array<[string, { value: T; until: number }]>) => void;
}

/**
 * A small, short-lived store of work in hand. Something is put in as soon as it exists
 * (a downloaded file, an upload), taken out when the job it belongs to is finished with
 * it, and otherwise left for the next attempt, including one after a restart when a
 * storage is attached. Entries are also dropped when they grow old or there are too
 * many, and `discard` is told so that whatever they stand for can be cleaned up.
 */
export class HeldWork<T> {
  private readonly entries = new Map<string, { value: T; until: number }>();
  private storage: HeldStorage<T> | undefined;

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number,
    private readonly discard: (value: T) => void = () => {},
    private readonly now: () => number = Date.now
  ) {}

  /** Keeps entries in `storage` from now on, starting with whatever it already holds. */
  attach(storage: HeldStorage<T>): void {
    this.storage = undefined;
    try {
      for (const [key, entry] of storage.load()) {
        if (!this.entries.has(key)) {this.entries.set(key, entry);}
      }
    } catch {
      // Unreadable: start empty. What it pointed at expires by itself.
    }
    this.storage = storage;
    this.dropStale();
    this.persist();
  }

  /** What is held for `key`, left in place. */
  get(key: string | undefined): T | undefined {
    if (!key) {return undefined;}
    this.dropStale();
    return this.entries.get(key)?.value;
  }

  /** Removes and returns what is held for `key`. Cleaning it up is then the caller's job. */
  take(key: string | undefined): T | undefined {
    const value = this.get(key);
    if (key && this.entries.delete(key)) {this.persist();}
    return value;
  }

  has(key: string | undefined): boolean {
    return this.get(key) !== undefined;
  }

  put(key: string, value: T): void {
    const old = this.entries.get(key);
    if (old && old.value !== value) {this.discard(old.value);}
    this.entries.delete(key);
    this.entries.set(key, { value, until: this.now() + this.ttlMs });
    this.dropStale();
    // Oldest first: a Map keeps the order things were put in.
    for (const [oldest, entry] of this.entries) {
      if (this.entries.size <= this.maxEntries) {break;}
      this.entries.delete(oldest);
      this.discard(entry.value);
    }
    this.persist();
  }

  /** Drops everything, cleaning up after each entry. */
  clear(): void {
    for (const entry of this.entries.values()) {this.discard(entry.value);}
    this.entries.clear();
    this.persist();
  }

  private dropStale(): void {
    let dropped = false;
    for (const [key, entry] of this.entries) {
      if (entry.until <= this.now()) {
        this.entries.delete(key);
        this.discard(entry.value);
        dropped = true;
      }
    }
    if (dropped) {this.persist();}
  }

  private persist(): void {
    try {
      this.storage?.save(Array.from(this.entries));
    } catch {
      // Storage full or unavailable: the work is still held for this session.
    }
  }
}
