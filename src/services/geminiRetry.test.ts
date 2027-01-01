import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUSY_WAITS_MS,
  GeminiBusyError,
  GeminiRateLimitError,
  isBusyError,
  MAX_RATE_LIMIT_WAITS,
  parseRateLimit,
  rateLimitGate,
  resetRateLimitGate,
  withRateLimitRetry,
} from './geminiRetry';

// A request told to wait leaves a "not before" time behind. Tests that use the real clock
// would otherwise hold up whichever test file runs next.
afterEach(() => resetRateLimitGate());

const QUOTA_BODY = (quotaId: string, delay = '34s') =>
  JSON.stringify({
    error: {
      code: 429,
      message: 'You exceeded your current quota. Please retry in 34.07s.',
      status: 'RESOURCE_EXHAUSTED',
      details: [
        { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId }] },
        { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: delay },
      ],
    },
  });
const refusal = (quotaId = 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', delay?: string) =>
  Object.assign(new Error('429 API error occurred'), { status: 429, body: QUOTA_BODY(quotaId, delay) });

/** A clock that only moves when something sleeps. */
function fakeClock() {
  let time = 1_000_000;
  const slept: Array<number> = [];
  return {
    slept,
    now: () => time,
    sleep: async (ms: number) => {
      slept.push(ms);
      time += ms;
    },
  };
}

/** What a refusal was read as, without Gemini's own words. */
const read = (error: unknown) => {
  const { said: _said, ...info } = parseRateLimit(error) ?? {};
  return info;
};

test("a refusal is read for how long to wait and what kind of limit it is", () => {
  assert.deepEqual(read(refusal()), { retryAfterMs: 34_000, daily: false, tokens: false });
  assert.deepEqual(read(refusal('GenerateRequestsPerDayPerProjectPerModel-FreeTier')), { retryAfterMs: 34_000, daily: true, tokens: false });
  assert.equal(parseRateLimit(refusal('GenerateContentInputTokensPerModelPerMinute-FreeTier'))?.tokens, true);
  // No delay in the body: fall back to the sentence, then to nothing.
  assert.equal(parseRateLimit(new Error('RESOURCE_EXHAUSTED. Please retry in 7.2s.'))?.retryAfterMs, 7200);
  assert.equal(parseRateLimit(Object.assign(new Error('Too many requests'), { status: 429 }))?.retryAfterMs, undefined);
  assert.equal(parseRateLimit(new Error('API key not valid')), null);
  assert.equal(parseRateLimit(Object.assign(new Error('boom'), { status: 500 })), null);
});

test('a rate-limited request waits as long as Gemini asked, then is sent again', async () => {
  resetRateLimitGate();
  const clock = fakeClock();
  const waits: Array<[number, number]> = [];
  let calls = 0;
  const answer = await withRateLimitRetry(
    async () => {
      calls += 1;
      if (calls < 3) {throw refusal();}
      return 'guide';
    },
    { ...clock, onWait: (ms, attempt) => waits.push([ms, attempt]) }
  );
  assert.equal(answer, 'guide');
  assert.equal(calls, 3, 'only the refused request is repeated');
  assert.deepEqual(waits, [[35_500, 1], [35_500, 2]], '34s asked, plus a little room');
});

test('waiting gives up after a few tries, and never starts on a daily limit', async () => {
  resetRateLimitGate();
  let calls = 0;
  await assert.rejects(
    withRateLimitRetry(async () => {
      calls += 1;
      throw refusal();
    }, fakeClock()),
    (error: unknown) => error instanceof GeminiRateLimitError && !error.info.daily
  );
  assert.equal(calls, MAX_RATE_LIMIT_WAITS + 1);

  resetRateLimitGate();
  calls = 0;
  const clock = fakeClock();
  await assert.rejects(
    withRateLimitRetry(async () => {
      calls += 1;
      throw refusal('GenerateRequestsPerDayPerProjectPerModel-FreeTier');
    }, clock),
    /daily limit/
  );
  assert.equal(calls, 1);
  assert.deepEqual(clock.slept, [], 'no point waiting a minute for tomorrow');
});

test('other errors pass straight through, untouched and unrepeated', async () => {
  resetRateLimitGate();
  const boom = new Error('API key not valid');
  let calls = 0;
  await assert.rejects(
    withRateLimitRetry(async () => {
      calls += 1;
      throw boom;
    }, fakeClock()),
    (error: unknown) => error === boom
  );
  assert.equal(calls, 1);
});

test('once one request is told to wait, the next request waits too', async () => {
  resetRateLimitGate();
  const clock = fakeClock();
  let first = 0;
  await withRateLimitRetry(async () => {
    first += 1;
    if (first === 1) {throw refusal(undefined, '50s');}
    return 'ok';
  }, clock);
  // A second request arrives 10s into a fresh 50s refusal from somewhere else.
  await assert.rejects(
    withRateLimitRetry(async () => { throw refusal(undefined, '50s'); }, { ...clock, maxWaits: 0 })
  );
  clock.slept.length = 0;
  await withRateLimitRetry(async () => 'ok', { ...clock, maxWaits: 0 });
  assert.deepEqual(clock.slept, [], 'nothing pending: goes straight out');

  resetRateLimitGate();
  const held = fakeClock();
  const order: Array<string> = [];
  const refusedOnce = withRateLimitRetry(async () => {
    order.push('a');
    if (order.filter((x) => x === 'a').length === 1) {throw refusal(undefined, '50s');}
    return 'a';
  }, held);
  await refusedOnce;
  assert.deepEqual(order, ['a', 'a']);
});

test('photo clean-up can ask for fewer waits, and cancelling stops the wait', async () => {
  resetRateLimitGate();
  let calls = 0;
  await assert.rejects(
    withRateLimitRetry(async () => {
      calls += 1;
      throw refusal();
    }, { ...fakeClock(), maxWaits: 1 }),
    GeminiRateLimitError
  );
  assert.equal(calls, 2);

  resetRateLimitGate();
  const abort = new AbortController();
  const waiting = withRateLimitRetry(async () => { throw refusal(undefined, '100s'); }, { signal: abort.signal });
  await new Promise((resolve) => { setTimeout(resolve, 5); });
  abort.abort();
  await assert.rejects(waiting, { name: 'AbortError' });
  resetRateLimitGate();
});

const overloaded = () =>
  Object.assign(new Error('503 API error occurred'), {
    status: 503,
    body: '{"error":{"code":503,"message":"The model is overloaded. Please try again later.","status":"UNAVAILABLE"}}',
  });

test('an overloaded Gemini is told apart from a broken request', () => {
  assert.ok(isBusyError(overloaded()));
  assert.ok(isBusyError(Object.assign(new Error('x'), { status: 500 })));
  assert.ok(isBusyError(new Error('got status: UNAVAILABLE. The model is overloaded.')));
  assert.ok(isBusyError(new Error('504 DEADLINE_EXCEEDED')));
  assert.ok(isBusyError(new GeminiBusyError()));
  assert.ok(!isBusyError(Object.assign(new Error('API key not valid'), { status: 400 })));
  assert.ok(!isBusyError(refusal()), 'a rate limit is its own thing');
  assert.ok(!isBusyError(new Error('models/x is not found')));
});

test('an overloaded Gemini is waited out in place, and the same request sent again', async () => {
  resetRateLimitGate();
  const clock = fakeClock();
  const waits: Array<[number, number, boolean]> = [];
  let calls = 0;
  const answer = await withRateLimitRetry(
    async () => {
      calls += 1;
      if (calls < 3) {throw overloaded();}
      return 'guide';
    },
    { ...clock, onWait: (ms, attempt, busy) => waits.push([ms, attempt, busy]) }
  );
  assert.equal(answer, 'guide');
  assert.deepEqual(waits, [[BUSY_WAITS_MS[0], 1, true], [BUSY_WAITS_MS[1], 2, true]]);

  // Other requests are not held back: overload is the model's trouble, not the key's.
  const before = clock.slept.length;
  await withRateLimitRetry(async () => 'ok', clock);
  assert.equal(clock.slept.length, before);
});

test('if Gemini stays overloaded, it gives up quickly and says so, in words the queue retries on', async () => {
  resetRateLimitGate();
  const clock = fakeClock();
  let calls = 0;
  await assert.rejects(
    withRateLimitRetry(async () => {
      calls += 1;
      throw overloaded();
    }, clock),
    (error: unknown) => error instanceof GeminiBusyError && /503/.test(error.message) && /try again/.test(error.message)
  );
  assert.equal(calls, BUSY_WAITS_MS.length + 1);
  assert.ok(clock.slept.reduce((a, b) => a + b, 0) <= 30_000, 'under half a minute of waiting before moving on');

  // Overload waits and rate-limit waits are counted separately.
  calls = 0;
  const mixed = await withRateLimitRetry(async () => {
    calls += 1;
    if (calls === 1) {throw overloaded();}
    if (calls <= 1 + MAX_RATE_LIMIT_WAITS) {throw refusal(undefined, '1s');}
    return 'made it';
  }, fakeClock());
  assert.equal(mixed, 'made it');

  // Photo clean-up asks for a single wait.
  calls = 0;
  await assert.rejects(
    withRateLimitRetry(async () => {
      calls += 1;
      throw overloaded();
    }, { ...fakeClock(), maxWaits: 1 }),
    GeminiBusyError
  );
  assert.equal(calls, 2);
});

test('a wait given in minutes and seconds is read whole', () => {
  assert.equal(parseRateLimit(new Error('RESOURCE_EXHAUSTED. Please retry in 1m12.5s.'))?.retryAfterMs, 72_500);
  assert.equal(parseRateLimit(new Error('RESOURCE_EXHAUSTED. Please retry in 2m.'))?.retryAfterMs, 120_000);
  assert.equal(parseRateLimit(new Error('RESOURCE_EXHAUSTED. Please retry in 1h0m3s.'))?.retryAfterMs, 3_603_000);
  assert.equal(parseRateLimit(new Error('RESOURCE_EXHAUSTED. Please retry in a while.'))?.retryAfterMs, undefined);
});

test('a refusal about money is told from a minute\'s limit, and Gemini\'s own words are kept', async () => {
  // Told when to try again: an ordinary limit, though the words mention billing as every quota refusal does.
  assert.equal(parseRateLimit(refusal())?.out, undefined);
  const capped = Object.assign(new Error('{"error":{"code":429,"message":"Your project has exceeded its monthly spending cap.","status":"RESOURCE_EXHAUSTED"}}'), { status: 429 });
  assert.deepEqual(parseRateLimit(capped), { retryAfterMs: undefined, daily: false, tokens: false, out: true, said: 'Your project has exceeded its monthly spending cap.' });
  const unpaid = Object.assign(new Error('{"error":{"code":403,"message":"Billing is not enabled for this project. Enable billing to continue.","status":"PERMISSION_DENIED"}}'), { status: 403 });
  assert.equal(parseRateLimit(unpaid)?.out, true);
  // Some other refusal for another reason is not a limit at all.
  assert.equal(parseRateLimit(Object.assign(new Error('API key not valid. Please pass a valid API key.'), { status: 400 })), null);

  // Out is not waited on: the first refusal is the last request.
  resetRateLimitGate();
  let calls = 0;
  await assert.rejects(
    withRateLimitRetry(async () => {
      calls += 1;
      throw capped;
    }, { sleep: async () => {} }),
    (error: unknown) => error instanceof GeminiRateLimitError && error.info.out === true && /spending cap/.test(error.message)
  );
  assert.equal(calls, 1);

  // Refused through every wait and never told when to try again: counted as out.
  resetRateLimitGate();
  const silent = Object.assign(new Error('Too many requests'), { status: 429 });
  await assert.rejects(
    withRateLimitRetry(async () => { throw silent; }, { sleep: async () => {}, maxWaits: 2 }),
    (error: unknown) => error instanceof GeminiRateLimitError && error.info.out === true
  );
  // Told when, each time: still an ordinary limit when the waits run out.
  resetRateLimitGate();
  await assert.rejects(
    withRateLimitRetry(async () => { throw refusal(); }, { sleep: async () => {}, maxWaits: 2 }),
    (error: unknown) => error instanceof GeminiRateLimitError && error.info.out === undefined
  );
});

test('each key has a gate of its own, and a test can bring one', async () => {
  resetRateLimitGate();
  // The main key is told to wait; a request on the backup key is not held by that.
  const clock = fakeClock();
  let mainCalls = 0;
  await withRateLimitRetry(async () => {
    mainCalls += 1;
    if (mainCalls === 1) {throw refusal();}
    return 'ok';
  }, { sleep: clock.sleep, now: clock.now });
  assert.ok(rateLimitGate().until > 0);
  assert.equal(rateLimitGate('backup').until, 0);
  const waits: Array<number> = [];
  await withRateLimitRetry(async () => 'ok', { gate: rateLimitGate('backup'), sleep: async (ms) => { waits.push(ms); }, now: () => 0 });
  assert.deepEqual(waits, [], 'the backup key did not wait for the main key');
  // A gate of a test's own leaves the shared ones as they were.
  resetRateLimitGate();
  const mine = { until: 0 };
  await assert.rejects(withRateLimitRetry(async () => { throw refusal(); }, { gate: mine, sleep: async () => {}, maxWaits: 1 }));
  assert.ok(mine.until > 0);
  assert.equal(rateLimitGate().until, 0);
});
