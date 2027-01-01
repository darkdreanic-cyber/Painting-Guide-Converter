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
  /**
   * Gemini is out for now and a short wait will not bring it back: a spending cap, credit
   * used up, billing, or refused time after time without saying when to try again.
   */
  out?: boolean;
  /** What Gemini itself said, shortened: so the owner can tell which limit it was. */
  said?: string;
}

/** Thrown once waiting has been tried and Gemini still refuses, or when waiting cannot help. */
export class GeminiRateLimitError extends Error {
  /** Worth another go once the limit has cleared. */
  readonly passing = true;
  readonly info: RateLimitInfo;

  constructor(info: RateLimitInfo) {
    super(
      info.daily
        ? "Gemini's daily limit for this API key is used up. It resets overnight (Pacific time); a paid key has much higher limits."
        : info.out
          ? `Gemini is refusing this API key, and waiting a few minutes will not change that.${info.said ? ` It said: “${info.said}”` : ''}`
        : info.tokens
          ? 'Gemini rate limit reached: this video is too large for the per-minute allowance of this API key, even at low detail. Try a shorter video, or a paid key.'
          : 'Gemini rate limit reached, and it is still busy after waiting. The queue will try again shortly.'
    );
    this.name = 'GeminiRateLimitError';
    this.info = info;
  }
}

/** Thrown when Gemini stayed overloaded or unavailable through every wait. */
export class GeminiBusyError extends Error {
  /** Worth another go: said here, not by the words below. */
  readonly passing = true;
  constructor() {
    super('Gemini is overloaded (503) and stayed that way after waiting. The queue will try again shortly.');
    this.name = 'GeminiBusyError';
  }
}

function errorText(error: unknown): string {
  const rec = (error ?? {}) as { message?: unknown; body?: unknown };
  const body = typeof rec.body === 'string' ? rec.body : '';
  return `${typeof rec.message === 'string' ? rec.message : String(error)} ${body}`;
}

/**
 * Words that mean the key has run out of what was paid for, not of a minute's allowance.
 * Not checked against a real refusal of each kind: the words Gemini used are kept and
 * shown (`said`), so one this misses can be read off the screen and added.
 */
const MONEY = /spend(?:ing)? (?:cap|limit)|prepa(?:y|id)|credits?\b[^.]{0,40}(?:deplet|exhaust|used up|run out|insufficient)|insufficient (?:credit|balance|funds)|billing (?:is )?(?:not enabled|disabled|account)|enable billing/i;

/** Gemini's own words out of an error, on one line and not too long. */
function saidBy(text: string): string {
  const message = /"message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text)?.[1]?.replaceAll(String.raw`\n`, ' ');
  return (message ?? text).replaceAll(/\s+/g, ' ').trim().slice(0, 240);
}

/** Reads a rate-limit refusal out of a Gemini error, or returns null if it is some other error. */
export function parseRateLimit(error: unknown): RateLimitInfo | null {
  if (error instanceof GeminiRateLimitError) {return error.info;}
  const status = (error as { status?: unknown } | null)?.status;
  const text = errorText(error);
  // A refusal about money: no wait clears it, whatever status it comes with.
  const aboutMoney = MONEY.test(text);
  if (status !== 429 && !/RESOURCE_EXHAUSTED|rate.?limit|exceeded your current quota|\b429\b/i.test(text)) {
    return aboutMoney && (status === 400 || status === 403 || /PERMISSION_DENIED|FAILED_PRECONDITION/.test(text))
      ? { daily: false, tokens: false, out: true, said: saidBy(text) }
      : null;
  }
  const field = /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(text)?.[1];
  // In words it can be minutes as well: "retry in 1m12.5s". Read as seconds alone that
  // was no wait at all, and the request went again far too soon.
  const said = /retry in (?:(\d+)\s*h\s*)?(?:(\d+)\s*m\s*)?(?:([\d.]+)\s*s)?/i.exec(text);
  const spoken = said && (said[1] ?? said[2] ?? said[3]) !== undefined
    ? Number(said[1] ?? 0) * 3600 + Number(said[2] ?? 0) * 60 + Number(said[3] ?? 0)
    : undefined;
  const seconds = field === undefined ? spoken : Number(field);
  return {
    retryAfterMs: seconds === undefined ? undefined : Math.ceil(seconds * 1000),
    daily: /PerDay|per day|daily/i.test(text),
    tokens: /InputTokens|input_token|TokensPerMinute|token count/i.test(text),
    // Told when to try again, it is an ordinary limit, whatever else the words say.
    ...(aboutMoney && seconds === undefined ? { out: true } : null),
    said: saidBy(text),
  };
}

/**
 * True for Gemini's "try again later" answers: the model is overloaded or briefly down.
 * Nothing is wrong with the request, so the same request is worth sending again.
 */
export function isBusyError(error: unknown): boolean {
  if (error instanceof GeminiBusyError) {return true;}
  const status = Number((error as { status?: unknown } | null)?.status);
  if ([500, 502, 503, 504].includes(status)) {return true;}
  return /\bUNAVAILABLE\b|overloaded|\b50[0234]\b.*(unavailable|internal|deadline)|DEADLINE_EXCEEDED/i.test(errorText(error));
}

/**
 * Passed with every request. Left to itself the Gemini SDK sends a refused request
 * again up to four times, silently: for a rate limit that uses up the allowance being
 * waited for, and for an overloaded model it means minutes of nothing visible before
 * the job fails anyway. Both are handled here instead, where the wait can be shown and
 * another model tried. The SDK still retries a timed-out or conflicting request.
 */
export const SDK_RETRY_CODES = ['408', '409'];

/** How every rate-limit wait message starts, so the queue can tell one when it sees it. */
export const RATE_LIMIT_NOTICE = 'Gemini is rate limiting this key.';

/** The words shown while waiting out a rate limit, or an overloaded Gemini. */
export function waitMessage(waitMs: number, attempt: number, busy = false): string {
  const seconds = Math.round(waitMs / 1000);
  return busy
    ? `Gemini is overloaded (503). Waiting ${seconds}s, then carrying on from here (wait ${attempt} of ${BUSY_WAITS_MS.length})...`
    : `${RATE_LIMIT_NOTICE} Waiting ${seconds}s, then carrying on from here (wait ${attempt} of ${MAX_RATE_LIMIT_WAITS})...`;
}

/** Waits when Gemini is overloaded. Short: another model is tried next, which is usually quicker. */
export const BUSY_WAITS_MS = [8000, 20_000];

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
 * on the same key, by any job, waits for the same moment. `until` is that moment (epoch ms).
 */
export interface RateLimitGate {
  until: number;
}

/** One gate for each API key: what one key is told to wait for says nothing of another. */
const gates = new Map<string, RateLimitGate>();

/** The gate every request on a key shares. `scope` names the key: '' for the main one. */
export function rateLimitGate(scope = ''): RateLimitGate {
  let gate = gates.get(scope);
  if (!gate) {gates.set(scope, (gate = { until: 0 }));}
  return gate;
}

export interface RateLimitRetryOptions {
  signal?: AbortSignal;
  /**
   * The gate this request waits at and sets. The main key's, shared by the whole app,
   * when left out; a test gives its own, so that what it leaves set holds up nothing else.
   */
  gate?: RateLimitGate;
  /** Called before each wait, so the user can see why nothing is moving. `busy`: Gemini is overloaded, not rate limiting. */
  onWait?: (waitMs: number, attempt: number, busy: boolean) => void;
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
 * Runs one Gemini request. If it is refused for rate limiting, or Gemini is overloaded,
 * waits and sends the same request again, a few times. Daily limits are not waited on.
 * Other errors pass straight through. Throws GeminiRateLimitError or GeminiBusyError
 * when waiting did not help.
 */
export async function withRateLimitRetry<T>(
  request: () => PromiseLike<T>,
  { signal, onWait, maxWaits = MAX_RATE_LIMIT_WAITS, sleep = sleepFor, now = Date.now, gate = rateLimitGate() }: RateLimitRetryOptions = {}
): Promise<T> {
  let busyWaits = 0;
  let toldWhen = false;
  for (let attempt = 1; ; attempt += 1) {
    const hold = gate.until - now();
    if (hold > 0) {await sleep(hold, signal);}
    try {
      return await request();
    } catch (error) {
      const info = parseRateLimit(error);
      if (!info) {
        if (!isBusyError(error) || signal?.aborted) {throw error;}
        // Overloaded: this model's trouble, not the key's, so other requests are not held back.
        if (busyWaits >= Math.min(BUSY_WAITS_MS.length, maxWaits)) {throw new GeminiBusyError();}
        const waitMs = BUSY_WAITS_MS[busyWaits];
        busyWaits += 1;
        attempt -= 1;
        onWait?.(waitMs, busyWaits, true);
        await sleep(waitMs, signal);
        continue;
      }
      // Refused through every wait without once being told when to try again: out, not busy.
      if (info.retryAfterMs !== undefined) {toldWhen = true;}
      if (info.daily || info.out || attempt > maxWaits) {
        throw new GeminiRateLimitError(attempt > maxWaits && !toldWhen && !info.daily ? { ...info, out: true } : info);
      }
      const waitMs = rateLimitWaitMs(info, attempt);
      gate.until = Math.max(gate.until, now() + waitMs);
      onWait?.(waitMs, attempt, false);
      await sleep(waitMs, signal);
    }
  }
}

/** For tests: forget any "not before" time left by an earlier request. */
export function resetRateLimitGate(): void {
  for (const gate of gates.values()) {gate.until = 0;}
}
