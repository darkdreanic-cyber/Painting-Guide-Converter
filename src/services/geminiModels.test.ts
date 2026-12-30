import test from 'node:test';
import assert from 'node:assert/strict';
import {
  askFirstAvailable,
  extractionModels,
  GEMINI_LITE_MODEL,
  nextDailyReset,
  photoModels,
  resetModelState,
} from './geminiModels';
import { GeminiRateLimitError } from './geminiRetry';
import { GEMINI_FALLBACK_MODEL } from './guideExtraction';

const daily = () => new GeminiRateLimitError({ daily: true, tokens: false });
const missing = (model: string) => new Error(`models/${model} is not found`);

test('videos try the configured model first; photos try the lighter one first', () => {
  assert.deepEqual(extractionModels('gemini-helium'), ['gemini-helium', GEMINI_FALLBACK_MODEL, GEMINI_LITE_MODEL]);
  assert.deepEqual(extractionModels(GEMINI_FALLBACK_MODEL), [GEMINI_FALLBACK_MODEL, GEMINI_LITE_MODEL], 'no repeats');
  assert.deepEqual(photoModels('gemini-helium'), [GEMINI_LITE_MODEL, 'gemini-helium', GEMINI_FALLBACK_MODEL]);
  assert.deepEqual(photoModels(GEMINI_LITE_MODEL), [GEMINI_LITE_MODEL, GEMINI_FALLBACK_MODEL]);
});

test('when a model’s daily allowance runs out, the next one answers, and the spent one is not asked again that day', async () => {
  resetModelState();
  const asked: Array<string> = [];
  let time = Date.UTC(2026, 11, 30, 20, 0, 0); // noon Pacific
  const ask = async (model: string) => {
    asked.push(model);
    if (model === 'main') {throw daily();}
    return `guide from ${model}`;
  };
  const first = await askFirstAvailable(['main', 'lite'], ask, () => time);
  assert.deepEqual(first, { value: 'guide from lite', model: 'lite', reason: 'daily-limit' });
  assert.deepEqual(asked, ['main', 'lite']);

  asked.length = 0;
  const second = await askFirstAvailable(['main', 'lite'], ask, () => time);
  assert.equal(second.model, 'lite');
  assert.deepEqual(asked, ['lite'], 'no request wasted on the spent model');

  // After midnight Pacific the allowance is back, so the main model is tried again.
  time += 13 * 3600 * 1000;
  asked.length = 0;
  await askFirstAvailable(['main', 'lite'], async (model) => {
    asked.push(model);
    return 'ok';
  }, () => time);
  assert.deepEqual(asked, ['main']);
});

test('only when every model is spent is the day reported as over, without asking again', async () => {
  resetModelState();
  let calls = 0;
  const ask = async () => {
    calls += 1;
    throw daily();
  };
  await assert.rejects(askFirstAvailable(['a', 'b'], ask), (e: unknown) => e instanceof GeminiRateLimitError && e.info.daily);
  assert.equal(calls, 2);
  await assert.rejects(askFirstAvailable(['a', 'b'], ask), /daily limit/);
  assert.equal(calls, 2, 'nothing more is sent once all are known to be spent');
});

test('a model the key cannot use is skipped for good; other failures are not swallowed', async () => {
  resetModelState();
  const asked: Array<string> = [];
  const ask = async (model: string) => {
    asked.push(model);
    if (model === 'ghost') {throw missing(model);}
    return model;
  };
  assert.deepEqual(await askFirstAvailable(['ghost', 'real'], ask), { value: 'real', model: 'real', reason: 'unavailable' });
  await askFirstAvailable(['ghost', 'real'], ask);
  assert.deepEqual(asked, ['ghost', 'real', 'real']);

  resetModelState();
  const boom = new Error('network down');
  let calls = 0;
  await assert.rejects(
    askFirstAvailable(['a', 'b'], async () => {
      calls += 1;
      throw boom;
    }),
    (e: unknown) => e === boom
  );
  assert.equal(calls, 1, 'a real failure is not retried on another model');

  // A per-minute limit is waited out elsewhere; it is no reason to change model.
  const perMinute = new GeminiRateLimitError({ daily: false, tokens: false });
  await assert.rejects(askFirstAvailable(['a', 'b'], async () => { throw perMinute; }), (e: unknown) => e === perMinute);

  resetModelState();
  await assert.rejects(askFirstAvailable(['ghost'], async (m) => { throw missing(m); }), /not found/);
});

test('allowances reset at midnight Pacific, summer and winter', () => {
  // 30 Dec, 20:00 UTC is noon PST: 12 hours to go.
  assert.equal(nextDailyReset(Date.UTC(2026, 11, 30, 20, 0, 0)) - Date.UTC(2026, 11, 30, 20, 0, 0), 12 * 3600 * 1000);
  // 1 Jul, 19:00 UTC is noon PDT: also 12 hours to go.
  assert.equal(nextDailyReset(Date.UTC(2026, 6, 1, 19, 0, 0)) - Date.UTC(2026, 6, 1, 19, 0, 0), 12 * 3600 * 1000);
  // One second before midnight.
  assert.equal(nextDailyReset(Date.UTC(2026, 11, 31, 7, 59, 59)) - Date.UTC(2026, 11, 31, 7, 59, 59), 1000);
});
