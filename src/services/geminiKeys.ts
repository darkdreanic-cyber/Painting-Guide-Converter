// Two Gemini API keys: the main one, and a backup that takes over by itself when the
// main one is refused. Shared by the app on this computer and the browser, so it holds
// no key itself: only which is resting, and the order they are tried in.
import { nextDailyReset } from './geminiModels.ts';
import { GeminiRateLimitError } from './geminiRetry.ts';

export type KeyName = 'main' | 'backup';

/** Said on a guide that the backup key made. */
export const BACKUP_KEY_NOTE = 'The main Gemini key was refused, so the backup key made this guide.';

/** How long a key is left alone after a refusal that says nothing of when it ends. */
export const OUT_REST_MS = 60 * 60_000;
/** And after an ordinary rate limit that outlasted every wait. */
export const BUSY_KEY_REST_MS = 15 * 60_000;

/** Keys that have been refused, and when each is tried again (epoch ms), with what it was refused for. */
const resting = new Map<KeyName, { until: number; refusal: GeminiRateLimitError }>();

/** True while a key is being left alone after a refusal. */
export const isKeyResting = (key: KeyName, now = Date.now()): boolean => (resting.get(key)?.until ?? 0) > now;

/** What a resting key was refused for, or null when it is not resting. */
export const restingRefusal = (key: KeyName, now = Date.now()): GeminiRateLimitError | null => {
  const rest = resting.get(key);
  return rest && rest.until > now ? rest.refusal : null;
};

/** Where each key's own count of what its models have used up is kept: see askFirstAvailable. */
export const keyScope = (key: KeyName): string => (key === 'main' ? '' : key);

/** Which key each client talks with, so that what asks through it counts against the right key. */
const clientKeys = new WeakMap<object, KeyName>();

/** Notes which key a client was made for. */
export function markClient<T extends object>(client: T, key: KeyName): T {
  clientKeys.set(client, key);
  return client;
}

/** The scope of the key a client was made for: '' for the main key, and for a client nobody marked. */
export const clientScope = (client: object): string => keyScope(clientKeys.get(client) ?? 'main');

/** For tests, and for a person saying "try now": every key is tried afresh. */
export function resetKeyRests(): void {
  resting.clear();
}

/** How long a key refused this way is left alone. A key is rested, not hammered. */
function restFor(refusal: GeminiRateLimitError, now: number): number {
  if (refusal.info.daily) {return nextDailyReset(now);}
  return now + (refusal.info.out ? OUT_REST_MS : BUSY_KEY_REST_MS);
}

/**
 * Does the work with the first key that is not resting, and moves on to the next when a
 * key is refused for its limit. A video too large for a minute's allowance is not the
 * key's fault and is not passed on. `onTakeOver` is told when a key other than the first
 * held is the one that does the work.
 *
 * With every key refused or resting, the last refusal is thrown: it says whether Gemini
 * is out for now, which is what sends a video to the model on this computer.
 */
export async function withKeyInTurn<T>(
  held: Array<KeyName>,
  work: (key: KeyName) => Promise<T>,
  options: { now?: () => number; signal?: AbortSignal; onTakeOver?: (key: KeyName, refusal: GeminiRateLimitError) => void } = {}
): Promise<T> {
  const now = options.now ?? Date.now;
  let last: GeminiRateLimitError | undefined;
  for (const key of held) {
    const rest = resting.get(key);
    if (rest && rest.until > now()) {
      last ??= rest.refusal;
      continue;
    }
    if (last && key !== held[0]) {options.onTakeOver?.(key, last);}
    try {
      const done = await work(key);
      resting.delete(key);
      return done;
    } catch (error) {
      if (!(error instanceof GeminiRateLimitError) || error.info.tokens || options.signal?.aborted) {throw error;}
      resting.set(key, { until: restFor(error, now()), refusal: error });
      last = error;
    }
  }
  throw last ?? new Error('No Gemini API key is set up.');
}
