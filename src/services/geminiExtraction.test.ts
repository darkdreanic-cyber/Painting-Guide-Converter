import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGuideWithGemini, videoMimeType } from './geminiExtraction';
import type { GeminiClient, GeminiExtractionOptions } from './geminiExtraction';
import { GEMINI_FALLBACK_MODEL } from './guideExtraction';

const ANSWER = JSON.stringify({
  title: 'Blue Marine',
  finishedModelShowcase: [{ timestamp: '1:00' }],
});
const UPLOAD = { mimeType: 'video/mp4', file: '/tmp/v', sizeBytes: 3 * 1024 * 1024 };

function fakeGemini({
  states = ['ACTIVE'],
  answer = ANSWER,
  missingModels = [],
}: { states?: Array<string>; answer?: string; missingModels?: Array<string> } = {}) {
  const calls: Array<string> = [];
  const sentVideos: Array<unknown> = [];
  const remaining = [...states];
  const nextFile = () => ({ name: 'files/1', uri: 'gs://v', state: remaining.shift() });
  const ai: GeminiClient = {
    files: {
      upload: async () => {
        calls.push('upload');
        return nextFile();
      },
      get: async () => {
        calls.push('get');
        return nextFile();
      },
      delete: async () => {
        calls.push('delete');
        return {};
      },
    },
    interactions: {
      create: async (request) => {
        calls.push(`ask ${request.model}`);
        sentVideos.push(request.input[0]);
        if (missingModels.includes(request.model)) {
          throw new Error(`models/${request.model} is not found`);
        }
        return { output_text: answer };
      },
    },
  };
  return { ai, calls, sentVideos };
}

function run(ai: GeminiClient, overrides: Partial<GeminiExtractionOptions> = {}) {
  return extractGuideWithGemini({
    ai,
    model: 'm',
    onModelReplaced: () => {},
    whereToFixKey: 'Fix it here.',
    source: { fileName: 'marine.webm', mimeType: 'video/webm', fileSize: 9 },
    video: UPLOAD,
    captureStills: async () => ({ images: [] }),
    pollIntervalMs: 1,
    ...overrides,
  });
}

test('uploads a video, waits for processing, reports progress, and cleans up', async () => {
  const gemini = fakeGemini({ states: ['PROCESSING', 'PROCESSING', 'ACTIVE'] });
  const progress: Array<string> = [];
  const stages: Array<string | undefined> = [];
  const warnings: Array<string> = [];
  const showcases: Array<unknown> = [];
  const guide = await run(gemini.ai, {
    onProgress: (message, stage) => {
      progress.push(message);
      stages.push(stage);
    },
    onWarning: (message) => warnings.push(message),
    captureStills: async (showcase) => {
      showcases.push(showcase);
      return { images: [], problem: 'No photos.' };
    },
  });
  assert.equal(guide.title, 'Blue Marine');
  assert.deepEqual(gemini.calls, ['upload', 'get', 'get', 'ask m', 'delete']);
  assert.equal(progress[0], 'Uploading 3.0 MB to Gemini...');
  assert.deepEqual(stages, ['upload', 'process', 'extract', 'photos']);
  assert.deepEqual(warnings, ['No photos.']);
  assert.deepEqual(showcases, [[{ timestamp: '1:00' }]]);
});

test('Gemini gets the type of the copy it is sent; the guide records the original', async () => {
  const uploaded = fakeGemini();
  const guide = await run(uploaded.ai);
  assert.deepEqual(uploaded.sentVideos, [
    { type: 'video', mime_type: 'video/mp4', uri: 'gs://v' },
  ]);
  assert.equal(guide.sourceVideo.mimeType, 'video/webm');
  assert.equal(guide.sourceVideo.sizeBytes, 9);

  const inline = fakeGemini();
  await run(inline.ai, { video: { mimeType: 'video/mp4', data: 'abc' } });
  assert.deepEqual(inline.calls, ['ask m']);
  assert.deepEqual(inline.sentVideos, [
    { type: 'video', mime_type: 'video/mp4', data: 'abc' },
  ]);
});

test('a missing model is replaced once, and remembered only if the replacement works', async () => {
  const replaced: Array<string> = [];
  const onModelReplaced = (model: string) => replaced.push(model);
  const gemini = fakeGemini({ missingModels: ['m'] });
  await run(gemini.ai, { onModelReplaced });
  assert.deepEqual(replaced, [GEMINI_FALLBACK_MODEL]);

  const none = fakeGemini({ missingModels: ['m', GEMINI_FALLBACK_MODEL] });
  await assert.rejects(
    run(none.ai, { onModelReplaced }),
    new RegExp(`"${GEMINI_FALLBACK_MODEL}" is not available`)
  );
  assert.equal(replaced.length, 1);
});

test('failures are explained and the upload is still removed', async () => {
  const failed = fakeGemini({ states: ['PROCESSING', 'FAILED'] });
  await assert.rejects(run(failed.ai), /could not process this video/);
  assert.deepEqual(failed.calls, ['upload', 'get', 'delete']);

  const empty = fakeGemini({ answer: '  ' });
  await assert.rejects(run(empty.ai), /empty response/);
  assert.equal(empty.calls.at(-1), 'delete');
});

test('cancelling stops the work and removes the upload', async () => {
  const early = fakeGemini();
  await assert.rejects(run(early.ai, { signal: AbortSignal.abort() }), {
    name: 'AbortError',
  });
  assert.deepEqual(early.calls, []);

  const abort = new AbortController();
  const waiting = fakeGemini({ states: ['PROCESSING', 'PROCESSING'] });
  await assert.rejects(
    run(waiting.ai, {
      signal: abort.signal,
      onProgress: (message) => {
        if (message.includes('processing')) {abort.abort();}
      },
    }),
    { name: 'AbortError' }
  );
  assert.deepEqual(waiting.calls, ['upload', 'delete']);
});

test('non-video types fall back to MP4', () => {
  assert.equal(videoMimeType('video/webm'), 'video/webm');
  assert.equal(videoMimeType('application/octet-stream'), 'video/mp4');
  assert.equal(videoMimeType(undefined), 'video/mp4');
});

test('quick scan sends the video at low detail from the start', async () => {
  const quick = fakeGemini();
  await run(quick.ai, { lowDetail: true });
  assert.equal((quick.sentVideos[0] as { resolution?: string }).resolution, 'low');

  const normal = fakeGemini();
  await run(normal.ai);
  assert.equal((normal.sentVideos[0] as { resolution?: string }).resolution, undefined);
});
