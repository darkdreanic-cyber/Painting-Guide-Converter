import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGuideWithGemini, videoMimeType } from './geminiExtraction';
import type { GeminiClient, GeminiExtractionOptions } from './geminiExtraction';

const ANSWER = JSON.stringify({
  title: 'Blue Marine',
  finishedModelShowcase: [{ timestamp: '1:00' }],
});

function fakeGemini(states: Array<string>, answer = ANSWER) {
  const calls: Array<string> = [];
  let sent: unknown;
  const nextFile = () => ({ name: 'files/1', uri: 'gs://v', state: states.shift() });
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
        calls.push('create');
        [sent] = request.input;
        return { output_text: answer };
      },
    },
  };
  return { ai, calls, sentVideo: () => sent };
}

function run(
  ai: GeminiClient,
  video: GeminiExtractionOptions['video'],
  showcases: Array<unknown> = []
) {
  return extractGuideWithGemini({
    ai,
    model: 'm',
    source: { fileName: 'marine.mp4', mimeType: 'video/mp4', fileSize: 3 },
    video,
    captureStills: async (showcase) => {
      showcases.push(showcase);
      return [];
    },
    pollIntervalMs: 1,
  });
}

test('uploads a video, waits for processing, and cleans up', async () => {
  const gemini = fakeGemini(['PROCESSING', 'PROCESSING', 'ACTIVE']);
  const showcases: Array<unknown> = [];
  const guide = await run(gemini.ai, { file: '/tmp/v' }, showcases);
  assert.equal(guide.title, 'Blue Marine');
  assert.deepEqual(gemini.calls, ['upload', 'get', 'get', 'create', 'delete']);
  assert.deepEqual(gemini.sentVideo(), { type: 'video', mime_type: 'video/mp4', uri: 'gs://v' });
  assert.deepEqual(showcases, [[{ timestamp: '1:00' }]]);
});

test('sends small videos inline without uploading', async () => {
  const gemini = fakeGemini([]);
  await run(gemini.ai, { data: 'abc' });
  assert.deepEqual(gemini.calls, ['create']);
  assert.deepEqual(gemini.sentVideo(), { type: 'video', mime_type: 'video/mp4', data: 'abc' });
});

test('failures are explained and the upload is still removed', async () => {
  const failed = fakeGemini(['PROCESSING', 'FAILED']);
  await assert.rejects(run(failed.ai, { file: '/tmp/v' }), /could not process this video/);
  assert.deepEqual(failed.calls, ['upload', 'get', 'delete']);
  const empty = fakeGemini(['ACTIVE'], '  ');
  await assert.rejects(run(empty.ai, { file: '/tmp/v' }), /empty response/);
  assert.equal(empty.calls.at(-1), 'delete');
});

test('non-video types fall back to MP4', () => {
  assert.equal(videoMimeType('video/webm'), 'video/webm');
  assert.equal(videoMimeType('application/octet-stream'), 'video/mp4');
  assert.equal(videoMimeType(undefined), 'video/mp4');
});
