import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GeminiRateLimitError,
  MAX_RATE_LIMIT_WAITS,
  parseRateLimit,
  resetRateLimitGate,
  withRateLimitRetry,
} from './geminiRetry';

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

test("a refusal is read for how long to wait and what kind of limit it is", () => {
  assert.deepEqual(parseRateLimit(refusal()), { retryAfterMs: 34_000, daily: false, tokens: false });
  assert.deepEqual(
    parseRateLimit(refusal('GenerateRequestsPerDayPerProjectPerModel-FreeTier')),
    { retryAfterMs: 34_000, daily: true, tokens: false }
  );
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
