import test from 'node:test';
import assert from 'node:assert/strict';
import { resetTuning, withTuning } from './geminiTuning';
import { resetModelState } from './geminiModels';
import { extractGuideWithGemini } from './geminiExtraction';
import type { GeminiClient } from './geminiExtraction';

const badRequest = (text = 'Invalid JSON payload: unknown field "thinking_level"') =>
  Object.assign(new Error('400 API error occurred'), { status: 400, body: text });

test('speed settings are sent, and dropped for good if a model rejects them', async () => {
  resetTuning();
  const sent: Array<boolean> = [];
  const answer = await withTuning(async (tuned) => {
    sent.push(tuned);
    if (tuned) {throw badRequest();}
    return 'guide';
  });
  assert.equal(answer, 'guide');
  assert.deepEqual(sent, [true, false], 'tried with, then without');

  sent.length = 0;
  await withTuning(async (tuned) => {
    sent.push(tuned);
    return 'guide';
  });
  assert.deepEqual(sent, [false], 'not tried again on the next request');
});

test('other failures are not blamed on the speed settings', async () => {
  for (const error of [
    Object.assign(new Error('400'), { status: 400, body: 'API key not valid' }),
    Object.assign(new Error('429'), { status: 429, body: 'RESOURCE_EXHAUSTED' }),
    Object.assign(new Error('500'), { status: 500 }),
    new Error('network down'),
  ]) {
    resetTuning();
    let calls = 0;
    await assert.rejects(
      withTuning(async () => {
        calls += 1;
        throw error;
      }),
      (thrown: unknown) => thrown === error
    );
    assert.equal(calls, 1, error.message);
    const sent: Array<boolean> = [];
    await withTuning(async (tuned) => {
      sent.push(tuned);
      return 1;
    });
    assert.deepEqual(sent, [true], 'settings still in use afterwards');
  }
});

test('a request that fails either way reports the plain failure and keeps the settings', async () => {
  resetTuning();
  const sent: Array<boolean> = [];
  await assert.rejects(
    withTuning(async (tuned) => {
      sent.push(tuned);
      throw badRequest('Unsupported video codec');
    }),
    /400/
  );
  assert.deepEqual(sent, [true, false]);
  await withTuning(async (tuned) => {
    sent.push(tuned);
    return 1;
  });
  assert.equal(sent.at(-1), true, 'the video was the problem, not the settings');
});

type SentRequest = Parameters<GeminiClient['interactions']['create']>[0];

/** The video part of a request. */
function videoIn(request: SentRequest) {
  const video = request.input.find((part) => part.type === 'video');
  assert.ok(video);
  return video;
}

function recordingGemini(reject: (request: object) => boolean = () => false) {
  resetModelState();
  const requests: Array<SentRequest> = [];
  const ai: GeminiClient = {
    files: {
      upload: async () => ({ name: 'files/1', uri: 'gs://v', state: 'ACTIVE' }),
      get: async () => ({ name: 'files/1', uri: 'gs://v', state: 'ACTIVE' }),
      delete: async () => ({}),
    },
    interactions: {
      create: async (request) => {
        requests.push(request);
        if (reject(request)) {throw badRequest();}
        return { output_text: '{"title":"Blue Marine"}' };
      },
    },
  };
  return { ai, requests };
}

const extract = (ai: GeminiClient, lowDetail = false) =>
  extractGuideWithGemini({
    ai,
    model: 'm',
    onModelReplaced: () => {},
    whereToFixKey: '',
    source: { fileName: 'marine.mp4', mimeType: 'video/mp4', fileSize: 9 },
    video: { mimeType: 'video/mp4', data: 'QUJD' },
    captureStills: async () => ({ images: [] }),
    lowDetail,
  });

test('a normal extraction asks for little reasoning; Quick scan for the least, and fewer frames', async () => {
  resetTuning();
  const normal = recordingGemini();
  await extract(normal.ai);
  assert.deepEqual(normal.requests[0].generation_config, { thinking_level: 'low' });
  assert.equal(videoIn(normal.requests[0]).processing, undefined, 'every frame Gemini normally samples');

  const quick = recordingGemini();
  await extract(quick.ai, true);
  assert.deepEqual(quick.requests[0].generation_config, { thinking_level: 'minimal' });
  assert.deepEqual(videoIn(quick.requests[0]).processing, { type: 'static', fps: 0.5 });
  assert.equal(videoIn(quick.requests[0]).resolution, 'low');
});

test('a model that rejects the settings still produces the guide, without them', async () => {
  resetTuning();
  const fussy = recordingGemini((request) => 'generation_config' in request);
  const guide = await extract(fussy.ai, true);
  assert.equal(guide.title, 'Blue Marine');
  // Refused, sent again without the settings, then the second look, which no longer tries them.
  assert.equal(fussy.requests.length, 3);
  assert.equal(fussy.requests[1].generation_config, undefined);
  assert.equal(videoIn(fussy.requests[1]).processing, undefined);
  assert.equal(videoIn(fussy.requests[1]).resolution, 'low', 'Quick scan keeps its low detail');
  resetTuning();
});
