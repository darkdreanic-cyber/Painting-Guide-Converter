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

/**
 * A small, short-lived store. Entries are dropped when taken, when they grow old, or
 * when there are too many, and `discard` is told so that whatever they stand for (a
 * file on disk, an upload) can be cleaned up.
 */
export class HeldWork<T> {
  private readonly entries = new Map<string, { value: T; until: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number,
    private readonly discard: (value: T) => void = () => {},
    private readonly now: () => number = Date.now
  ) {}

  /** Removes and returns what is held for `key`, if it is still fresh. */
  take(key: string | undefined): T | undefined {
    if (!key) {return undefined;}
    this.dropStale();
    const entry = this.entries.get(key);
    this.entries.delete(key);
    return entry?.value;
  }

  has(key: string | undefined): boolean {
    if (!key) {return false;}
    this.dropStale();
    return this.entries.has(key);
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
  }

  /** Drops everything, cleaning up after each entry. */
  clear(): void {
    for (const entry of this.entries.values()) {this.discard(entry.value);}
    this.entries.clear();
  }

  private dropStale(): void {
    for (const [key, entry] of this.entries) {
      if (entry.until <= this.now()) {
        this.entries.delete(key);
        this.discard(entry.value);
      }
    }
  }
}
