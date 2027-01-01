import test from 'node:test';
import assert from 'node:assert/strict';
import { BUSY_KEY_REST_MS, isKeyResting, OUT_REST_MS, resetKeyRests, withKeyInTurn } from './geminiKeys.ts';
import type { KeyName } from './geminiKeys.ts';
import { GeminiRateLimitError } from './geminiRetry.ts';

const refused = (info: Partial<GeminiRateLimitError['info']> = {}) => new GeminiRateLimitError({ daily: false, tokens: false, ...info });

test('the backup key takes over when the main key is refused, and the main key is rested, not asked again', async () => {
  resetKeyRests();
  let at = 1_000_000;
  const now = () => at;
  const asked: Array<KeyName> = [];
  const tookOver: Array<KeyName> = [];
  const work = async (key: KeyName) => {
    asked.push(key);
    if (key === 'main') {throw refused({ out: true, said: 'spending cap' });}
    return `made on ${key}`;
  };
  const run = () => withKeyInTurn(['main', 'backup'], work, { now, onTakeOver: (key) => tookOver.push(key) });

  assert.equal(await run(), 'made on backup');
  assert.deepEqual(asked, ['main', 'backup']);
  assert.deepEqual(tookOver, ['backup']);
  assert.ok(isKeyResting('main', at));

  // The next video goes straight to the backup: the main key is not asked while it rests.
  assert.equal(await run(), 'made on backup');
  assert.deepEqual(asked, ['main', 'backup', 'backup']);

  // An hour on, the main key is tried again.
  at += OUT_REST_MS + 1;
  await run();
  assert.deepEqual(asked.slice(3), ['main', 'backup']);
});

test('with both keys refused the last refusal is what is reported, and neither is asked until it has rested', async () => {
  resetKeyRests();
  let at = 5_000_000;
  const now = () => at;
  let asked = 0;
  const work = async (key: KeyName): Promise<string> => {
    asked += 1;
    throw refused(key === 'main' ? {} : { out: true, said: 'credit used up' });
  };
  const run = () => withKeyInTurn(['main', 'backup'], work, { now });
  await assert.rejects(run(), (error: unknown) => error instanceof GeminiRateLimitError && error.info.said === 'credit used up');
  assert.equal(asked, 2);
  // Straight away again: nothing is sent, and the same is said.
  await assert.rejects(run(), GeminiRateLimitError);
  assert.equal(asked, 2);
  // An ordinary limit rests a quarter of an hour, a refusal about money an hour.
  at += BUSY_KEY_REST_MS + 1;
  await assert.rejects(run(), GeminiRateLimitError);
  assert.equal(asked, 3);
});

test('a video too large for the minute, and any other failure, is not a reason to change keys', async () => {
  resetKeyRests();
  const asked: Array<KeyName> = [];
  const failing = (error: Error) => withKeyInTurn(['main', 'backup'], async (key) => {
    asked.push(key);
    throw error;
  });
  await assert.rejects(failing(refused({ tokens: true })), GeminiRateLimitError);
  await assert.rejects(failing(new Error('API key not valid')), /not valid/);
  assert.deepEqual(asked, ['main', 'main']);
  assert.ok(!isKeyResting('main'));
  // One key only: as it always was.
  await assert.rejects(withKeyInTurn(['main'], async () => { throw refused({ daily: true }); }), (error: unknown) => error instanceof GeminiRateLimitError && error.info.daily);
  assert.ok(isKeyResting('main'));
});
