// Which Gemini model to ask, and what to do when one cannot answer. Free API keys get a
// separate daily allowance for each model, so when one runs out the next can carry on.
// Shared by the server and the browser: no Node-only or DOM-only APIs.
import { GeminiBusyError, GeminiRateLimitError } from './geminiRetry.ts';
import { GEMINI_FALLBACK_MODEL, isModelNotFoundError } from './guideExtraction.ts';

/** The lighter model: a much larger free daily allowance, somewhat less careful. */
export const GEMINI_LITE_MODEL = 'gemini-flash-lite-latest';

const unique = (models: Array<string>) => Array.from(new Set(models.filter(Boolean)));

/** For reading a video or PDF: the configured model first, lighter ones only when it cannot answer. */
export function extractionModels(configured: string): Array<string> {
  return unique([configured, GEMINI_FALLBACK_MODEL, GEMINI_LITE_MODEL]);
}

/**
 * For finding and scoring the model in photos: the lighter model first. It is well up
 * to the job, and it leaves the main model's small daily allowance for reading videos.
 */
export function photoModels(configured: string): Array<string> {
  return unique([GEMINI_LITE_MODEL, configured, GEMINI_FALLBACK_MODEL]);
}

/** Models whose daily allowance is used up, and when it comes back (epoch ms). */
const spentUntil = new Map<string, number>();
/** Models that stayed overloaded through a request's waits, and when to try them again (epoch ms). */
const busyUntil = new Map<string, number>();
/** How long an overloaded model is passed over before it is tried again. */
const BUSY_REST_MS = 3 * 60_000;
/** Models this API key cannot use at all. */
const unavailable = new Set<string>();

/** When Gemini's daily allowances next reset: midnight, Pacific time. */
export function nextDailyReset(now: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hourCycle: 'h23',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(now));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const sinceMidnight = (part('hour') * 3600 + part('minute') * 60 + part('second')) * 1000;
  return now + (24 * 3600 * 1000 - sinceMidnight);
}

export interface ModelChoice<T> {
  value: T;
  /** The model that answered. */
  model: string;
  /** Why it was not the first choice, when it was not. */
  reason?: 'daily-limit' | 'busy' | 'unavailable';
}

/**
 * Asks the first model that can answer. A model that does not exist for this key is
 * skipped for the session; one whose daily allowance is used up is skipped until the
 * allowances reset; one that is overloaded is passed over for a few minutes. Any other
 * failure is the caller's to handle. Throws a daily rate-limit error only when every
 * model's allowance is gone, and a busy error when the rest are overloaded.
 */
export async function askFirstAvailable<T>(
  models: Array<string>,
  ask: (model: string) => PromiseLike<T>,
  now: () => number = Date.now
): Promise<ModelChoice<T>> {
  let reason: ModelChoice<T>['reason'];
  let notFound: Error | undefined;
  let anySpent = false;
  let busy: GeminiBusyError | undefined;
  // An overloaded model is passed over only while another can answer: with none left, it is asked anyway.
  const resting = (model: string) => (busyUntil.get(model) ?? 0) > now();
  const awake = models.filter(
    (model) => !unavailable.has(model) && (spentUntil.get(model) ?? 0) <= now() && !resting(model)
  );
  for (const model of models) {
    if (unavailable.has(model)) {
      reason ??= 'unavailable';
      continue;
    }
    if ((spentUntil.get(model) ?? 0) > now()) {
      anySpent = true;
      reason = 'daily-limit';
      continue;
    }
    if (resting(model) && awake.length > 0) {
      reason ??= 'busy';
      continue;
    }
    try {
      return { value: await ask(model), model, reason };
    } catch (error) {
      if (isModelNotFoundError(error)) {
        unavailable.add(model);
        notFound = error instanceof Error ? error : new Error(String(error));
        reason ??= 'unavailable';
      } else if (error instanceof GeminiRateLimitError && error.info.daily) {
        spentUntil.set(model, nextDailyReset(now()));
        anySpent = true;
        reason = 'daily-limit';
      } else if (error instanceof GeminiBusyError) {
        busyUntil.set(model, now() + BUSY_REST_MS);
        busy = error;
        reason ??= 'busy';
      } else {
        throw error;
      }
    }
  }
  // Overloaded models may answer in a minute, so that is the failure to report when there is one.
  if (busy) {throw busy;}
  if (anySpent) {
    throw new GeminiRateLimitError({ daily: true, tokens: false });
  }
  throw notFound ?? new Error('No Gemini model is available for this API key.');
}

/** True when every one of these models is known to be out of daily allowance, so asking is pointless. */
export function allSpent(models: Array<string>, now: number = Date.now()): boolean {
  const usable = models.filter((model) => !unavailable.has(model));
  return usable.length > 0 && usable.every((model) => (spentUntil.get(model) ?? 0) > now);
}

/** What to tell the user when another model stood in. */
export function standInNote(used: string, wanted: string, reason: 'daily-limit' | 'busy' = 'daily-limit'): string {
  const why = reason === 'busy' ? `${wanted} was overloaded` : `today's allowance for ${wanted} is used up`;
  return `Made with ${used}, because ${why}. It is a lighter model, so check this guide a little more carefully.`;
}

/** For tests: forget which models are spent or unavailable. */
export function resetModelState(): void {
  spentUntil.clear();
  busyUntil.clear();
  unavailable.clear();
}
