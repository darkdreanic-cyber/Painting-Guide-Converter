// Rate limits, handled where the request is made: wait as long as Gemini asks and send
// that one request again, instead of failing the job and starting it over. Shared by the
// server and the browser, so it must stay free of Node-only and DOM-only APIs.

export interface RateLimitInfo {
  /** How long Gemini asked the caller to wait, when it said. */
  retryAfterMs?: number;
  /** The limit is a daily one: waiting a minute will not help. */
  daily: boolean;
  /** The limit is on how much was sent (tokens), not on how many requests. */
  tokens: boolean;
}

/** Thrown once waiting has been tried and Gemini still refuses, or when waiting cannot help. */
export class GeminiRateLimitError extends Error {
  readonly info: RateLimitInfo;

  constructor(info: RateLimitInfo) {
    super(
      info.daily
        ? "Gemini's daily limit for this API key is used up. It resets overnight (Pacific time); a paid key has much higher limits."
        : info.tokens
          ? 'Gemini rate limit reached: this video is too large for the per-minute allowance of this API key, even at low detail. Try a shorter video, or a paid key.'
          : 'Gemini rate limit reached, and it is still busy after waiting. The queue will try again shortly.'
    );
    this.name = 'GeminiRateLimitError';
    this.info = info;
  }
}

function errorText(error: unknown): string {
  const rec = (error ?? {}) as { message?: unknown; body?: unknown };
  const body = typeof rec.body === 'string' ? rec.body : '';
  return `${typeof rec.message === 'string' ? rec.message : String(error)} ${body}`;
}

/** Reads a rate-limit refusal out of a Gemini error, or returns null if it is some other error. */
export function parseRateLimit(error: unknown): RateLimitInfo | null {
  if (error instanceof GeminiRateLimitError) {return error.info;}
  const status = (error as { status?: unknown } | null)?.status;
  const text = errorText(error);
  if (status !== 429 && !/RESOURCE_EXHAUSTED|rate.?limit|exceeded your current quota|\b429\b/i.test(text)) {
    return null;
  }
  const seconds =
    /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(text)?.[1] ?? /retry in ([\d.]+)\s*s/i.exec(text)?.[1];
  return {
    retryAfterMs: seconds === undefined ? undefined : Math.ceil(Number(seconds) * 1000),
    daily: /PerDay|per day|daily/i.test(text),
    tokens: /InputTokens|input_token|TokensPerMinute|token count/i.test(text),
  };
}

/**
 * Passed with every request. The Gemini SDK would otherwise send a rate-limited request
 * again by itself, up to four times within seconds, using up the allowance it is waiting
 * for. It still retries brief network and server faults.
 */
export const SDK_RETRY_CODES = ['408', '409', '5XX'];

/** How every rate-limit wait message starts, so the queue can tell one when it sees it. */
export const RATE_LIMIT_NOTICE = 'Gemini is rate limiting this key.';

/** The words shown while waiting out a rate limit. */
export function waitMessage(waitMs: number, attempt: number): string {
  return `${RATE_LIMIT_NOTICE} Waiting ${Math.round(waitMs / 1000)}s, then carrying on from here (wait ${attempt} of ${MAX_RATE_LIMIT_WAITS})...`;
}

/** How many times one request is sent again after a rate limit before giving up. */
export const MAX_RATE_LIMIT_WAITS = 4;
/** Waits when Gemini does not say how long: 20s, 40s, 60s, 60s. */
const DEFAULT_WAITS_MS = [20_000, 40_000, 60_000, 60_000];
/** No single wait is longer than this; a longer one is a sign to stop and say so. */
const MAX_WAIT_MS = 120_000;

/** How long to wait before try number `attempt` (1-based), with a little room to spare. */
export function rateLimitWaitMs(info: RateLimitInfo, attempt: number): number {
  const asked = info.retryAfterMs ?? DEFAULT_WAITS_MS[Math.min(attempt, DEFAULT_WAITS_MS.length) - 1];
  return Math.min(MAX_WAIT_MS, asked + 1500);
}

/**
 * Once Gemini has said "not before", nothing else should knock either: every request made
 * through here, by any job, waits for the same moment.
 */
let quietUntil = 0;

export interface RateLimitRetryOptions {
  signal?: AbortSignal;
  /** Called before each wait, so the user can see why nothing is moving. */
  onWait?: (waitMs: number, attempt: number) => void;
  /** Fewer for requests the job can do without (photo clean-up). */
  maxWaits?: number;
  /** For tests. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
}

function sleepFor(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Cancelled.'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(Object.assign(new Error('Cancelled.'), { name: 'AbortError' }));
      },
      { once: true }
    );
  });
}

/**
 * Runs one Gemini request. If it is refused for rate limiting, waits and sends the same
 * request again, a few times. Daily limits are not waited on. Other errors pass straight
 * through. Throws GeminiRateLimitError when waiting did not help.
 */
export async function withRateLimitRetry<T>(
  request: () => PromiseLike<T>,
  { signal, onWait, maxWaits = MAX_RATE_LIMIT_WAITS, sleep = sleepFor, now = Date.now }: RateLimitRetryOptions = {}
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    const hold = quietUntil - now();
    if (hold > 0) {await sleep(hold, signal);}
    try {
      return await request();
    } catch (error) {
      const info = parseRateLimit(error);
      if (!info) {throw error;}
      if (info.daily || attempt > maxWaits) {throw new GeminiRateLimitError(info);}
      const waitMs = rateLimitWaitMs(info, attempt);
      quietUntil = Math.max(quietUntil, now() + waitMs);
      onWait?.(waitMs, attempt);
      await sleep(waitMs, signal);
    }
  }
}

/** For tests: forget any "not before" time left by an earlier request. */
export function resetRateLimitGate(): void {
  quietUntil = 0;
}
