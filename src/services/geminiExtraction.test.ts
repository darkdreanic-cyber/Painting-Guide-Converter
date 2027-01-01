import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGuideWithGemini, hasHeldAnswer, hasHeldUpload, isHeldAnswer, persistHeldAnswers, resetHeldUploads, videoMimeType } from './geminiExtraction';
import type { GeminiClient, GeminiExtractionOptions, HeldAnswer } from './geminiExtraction';
import { GEMINI_FALLBACK_MODEL } from './guideExtraction';
import { GEMINI_LITE_MODEL, resetModelState } from './geminiModels';
import { BACKUP_MODEL_TAG } from '../utils/guideMaker';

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
  // Which models are spent or unavailable is remembered between requests; each test starts clean.
  resetModelState();
  resetHeldUploads();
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
  // Asked twice: once for the guide, and once more for steps missed or merged.
  assert.deepEqual(gemini.calls, ['upload', 'get', 'get', 'ask m', 'ask m', 'delete']);
  assert.deepEqual(guide.tags, [], 'the main model leaves no mark');
  assert.equal(progress[0], 'Uploading 3.0 MB to Gemini...');
  assert.deepEqual(stages, ['upload', 'process', 'extract', 'check', 'photos']);
  assert.deepEqual(warnings, ['No photos.']);
  assert.deepEqual(showcases, [[{ timestamp: '1:00' }]]);
});

test('Gemini gets the type of the copy it is sent; the guide records the original', async () => {
  const uploaded = fakeGemini();
  const guide = await run(uploaded.ai);
  assert.deepEqual(uploaded.sentVideos, [
    { type: 'video', mime_type: 'video/mp4', uri: 'gs://v' },
    { type: 'video', mime_type: 'video/mp4', uri: 'gs://v' },
  ]);
  assert.equal(guide.sourceVideo.mimeType, 'video/webm');
  assert.equal(guide.sourceVideo.sizeBytes, 9);

  const inline = fakeGemini();
  await run(inline.ai, { video: { mimeType: 'video/mp4', data: 'abc' } });
  assert.deepEqual(inline.calls, ['ask m', 'ask m']);
  assert.deepEqual(inline.sentVideos, [
    { type: 'video', mime_type: 'video/mp4', data: 'abc' },
    { type: 'video', mime_type: 'video/mp4', data: 'abc' },
  ]);
});

test('a missing model is replaced once, and remembered only if the replacement works', async () => {
  const replaced: Array<string> = [];
  const onModelReplaced = (model: string) => replaced.push(model);
  const gemini = fakeGemini({ missingModels: ['m'] });
  await run(gemini.ai, { onModelReplaced });
  assert.deepEqual(replaced, [GEMINI_FALLBACK_MODEL]);

  const none = fakeGemini({ missingModels: ['m', GEMINI_FALLBACK_MODEL, GEMINI_LITE_MODEL] });
  await assert.rejects(run(none.ai, { onModelReplaced }), /is not available for this API key/);
  assert.equal(replaced.length, 1);
  assert.deepEqual(none.calls.filter((c) => c.startsWith('ask')), [
    'ask m',
    `ask ${GEMINI_FALLBACK_MODEL}`,
    `ask ${GEMINI_LITE_MODEL}`,
  ]);
});

test('failures are explained and the upload is still removed', async () => {
  const failed = fakeGemini({ states: ['PROCESSING', 'FAILED'] });
  await assert.rejects(run(failed.ai), /could not process this video/);
  assert.deepEqual(failed.calls, ['upload', 'get', 'delete']);

  const empty = fakeGemini({ answer: '  ' });
  await assert.rejects(run(empty.ai), /gave no answer/);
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
  // The second look watches it the same way: it is a second request on the same allowance.
  assert.equal(quick.sentVideos.length, 2);
  assert.equal((quick.sentVideos[1] as { resolution?: string }).resolution, 'low');

  const normal = fakeGemini();
  await run(normal.ai);
  assert.equal((normal.sentVideos[0] as { resolution?: string }).resolution, undefined);
  assert.equal((normal.sentVideos[1] as { resolution?: string }).resolution, undefined);
});

test('when the main model’s daily allowance is used up, a lighter model makes the guide and says so', async () => {
  const gemini = fakeGemini();
  const realCreate = gemini.ai.interactions.create;
  gemini.ai.interactions.create = async (request, options) => {
    if (request.model === 'm') {
      gemini.calls.push('ask m');
      throw Object.assign(new Error('429'), {
        status: 429,
        body: '{"error":{"status":"RESOURCE_EXHAUSTED","details":[{"violations":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}}',
      });
    }
    return realCreate(request, options);
  };
  const warnings: Array<string> = [];
  const replaced: Array<string> = [];
  const guide = await run(gemini.ai, {
    onWarning: (message) => warnings.push(message),
    onModelReplaced: (model) => replaced.push(model),
  });
  assert.equal(guide.title, 'Blue Marine');
  assert.deepEqual(gemini.calls, ['upload', 'ask m', `ask ${GEMINI_FALLBACK_MODEL}`, `ask ${GEMINI_FALLBACK_MODEL}`, 'delete'], 'one upload, no waiting on a daily limit');
  assert.match(warnings.join(' '), new RegExp(`Made with ${GEMINI_FALLBACK_MODEL}, because today's allowance for m is used up`));
  assert.deepEqual(replaced, [], 'the configured model is kept for tomorrow');
  assert.ok(guide.tags.includes(BACKUP_MODEL_TAG), 'marked, so it can be made again by the main model');

  // The next video goes straight to the model that still has allowance.
  gemini.calls.length = 0;
  await extractGuideWithGemini({
    ai: gemini.ai, model: 'm', onModelReplaced: () => {}, whereToFixKey: '',
    source: { fileName: 'next.mp4', mimeType: 'video/mp4', fileSize: 9 },
    video: UPLOAD, captureStills: async () => ({ images: [] }), pollIntervalMs: 1,
  });
  assert.deepEqual(gemini.calls.filter((c) => c.startsWith('ask')), [`ask ${GEMINI_FALLBACK_MODEL}`, `ask ${GEMINI_FALLBACK_MODEL}`]);
});

const overloaded = () =>
  Object.assign(new Error('503 API error occurred'), {
    status: 503,
    body: '{"error":{"code":503,"message":"The model is overloaded.","status":"UNAVAILABLE"}}',
  });

test('after an overloaded Gemini, the next attempt carries on from the upload instead of sending the video again', async () => {
  const gemini = fakeGemini({ states: ['ACTIVE', 'ACTIVE', 'ACTIVE'] });
  const realCreate = gemini.ai.interactions.create;
  let overloadedNow = true;
  gemini.ai.interactions.create = async (request, options) => {
    if (overloadedNow) {
      gemini.calls.push(`busy ${request.model}`);
      throw overloaded();
    }
    return realCreate(request, options);
  };
  const attempt = (overrides: Partial<GeminiExtractionOptions> = {}) =>
    run(gemini.ai, { resumeKey: 'drive:abc', ...overrides });

  const realSetTimeout = globalThis.setTimeout;
  // Overload waits are real timers; run them at once.
  globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as typeof setTimeout;
  try {
    await assert.rejects(attempt(), /overloaded \(503\)/);
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
  assert.equal(gemini.calls[0], 'upload');
  assert.ok(!gemini.calls.includes('delete'), 'the upload is kept');
  assert.ok(hasHeldUpload('drive:abc'));
  assert.ok(!hasHeldUpload('drive:other'));

  // Gemini has recovered. The second attempt checks the upload is still there and asks.
  overloadedNow = false;
  gemini.calls.length = 0;
  const progress: Array<string> = [];
  const guide = await attempt({ onProgress: (message) => progress.push(message) });
  assert.equal(guide.title, 'Blue Marine');
  assert.deepEqual(gemini.calls, ['get', 'ask m', 'ask m', 'delete'], 'no second upload, and it is cleaned up once used');
  assert.equal(progress[0], 'Carrying on from the earlier upload...');
  assert.ok(!hasHeldUpload('drive:abc'));
});

test('an upload is not kept when keeping it cannot help', async () => {
  // A failure that will not pass by itself.
  const broken = fakeGemini({ answer: '  ' });
  await assert.rejects(run(broken.ai, { resumeKey: 'k1' }), /gave no answer/);
  assert.equal(broken.calls.at(-1), 'delete');
  assert.ok(!hasHeldUpload('k1'));

  // A daily limit will pass: the upload waits for tomorrow.
  const spent = fakeGemini();
  spent.ai.interactions.create = async () => {
    throw Object.assign(new Error('429'), {
      status: 429,
      body: '{"error":{"status":"RESOURCE_EXHAUSTED","details":[{"violations":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}}',
    });
  };
  await assert.rejects(run(spent.ai, { resumeKey: 'k2' }), /daily limit/);
  assert.ok(hasHeldUpload('k2'));
  assert.ok(!spent.calls.includes('delete'));

  // Without a key there is nothing to find it by later, so it is removed as before.
  const anonymous = fakeGemini();
  anonymous.ai.interactions.create = async () => {
    throw Object.assign(new Error('429'), { status: 429, body: 'PerDay quota' });
  };
  await assert.rejects(run(anonymous.ai), /daily limit/);
  assert.equal(anonymous.calls.at(-1), 'delete');

  // Cancelled by the user: nothing is kept.
  const cancelled = fakeGemini();
  const abort = new AbortController();
  cancelled.ai.interactions.create = async () => {
    abort.abort();
    throw Object.assign(new Error('Cancelled.'), { name: 'AbortError' });
  };
  await assert.rejects(run(cancelled.ai, { resumeKey: 'k3', signal: abort.signal }));
  assert.ok(!hasHeldUpload('k3'));
  assert.equal(cancelled.calls.at(-1), 'delete');
});

test('a kept upload that Gemini no longer has is simply uploaded again', async () => {
  const gemini = fakeGemini({ states: ['ACTIVE', 'ACTIVE'] });
  gemini.ai.interactions.create = async () => {
    throw Object.assign(new Error('429'), { status: 429, body: 'PerDay quota' });
  };
  await assert.rejects(run(gemini.ai, { resumeKey: 'k' }), /daily limit/);

  const later = fakeGemini();
  // fakeGemini clears kept uploads, so hold one again against a client that has lost the file.
  later.ai.interactions.create = gemini.ai.interactions.create;
  await assert.rejects(run(later.ai, { resumeKey: 'k' }), /daily limit/);
  const { ai, calls } = later;
  resetModelState();
  ai.files.get = async () => {
    calls.push('get');
    throw new Error('404 file not found');
  };
  ai.interactions.create = async (request) => {
    calls.push(`ask ${request.model}`);
    return { output_text: ANSWER };
  };
  calls.length = 0;
  await run(ai, { resumeKey: 'k' });
  assert.deepEqual(calls, ['get', 'upload', 'ask m', 'ask m', 'delete']);
});

/** A stand-in that answers with a guide, then with a second look that found nothing, and can be made to fail. */
function countingGemini() {
  resetHeldUploads();
  const calls: Array<string> = [];
  const state: { failSecondLook: boolean; beforeFailing?: () => void } = { failSecondLook: false };
  const ai: GeminiClient = {
    files: {
      upload: async () => {
        calls.push('upload');
        return { name: 'files/1', uri: 'gs://v', state: 'ACTIVE' };
      },
      get: async () => {
        calls.push('get');
        return { name: 'files/1', uri: 'gs://v', state: 'ACTIVE' };
      },
      delete: async () => {
        calls.push('delete');
        return {};
      },
    },
    interactions: {
      create: async (request) => {
        const secondLook = request.system_instruction.startsWith('You are checking');
        calls.push(secondLook ? 'check' : 'ask');
        if (secondLook && state.failSecondLook) {
          state.beforeFailing?.();
          const stopped = new Error('Cancelled.');
          stopped.name = 'AbortError';
          throw stopped;
        }
        return { output_text: secondLook ? '{"missed":[],"merged":[],"newPaints":[]}' : '{"title":"Blue Marine","steps":[],"paints":[]}' };
      },
    },
  };
  return { ai, calls, state };
}

test('an answer Gemini has given is kept until its guide is made, and never asked for twice', async () => {
  const gemini = countingGemini();
  let photosFail = true;
  const attempt = (overrides: Partial<GeminiExtractionOptions> = {}) =>
    run(gemini.ai, {
      resumeKey: 'drive:paid',
      keepOnCancel: true,
      captureStills: async () => {
        if (photosFail) {throw new Error('Gemini is temporarily unavailable (503).');}
        return { images: [] };
      },
      ...overrides,
    });

  // Both looks are made, then the photos fail for a reason that will pass.
  await assert.rejects(attempt(), /503/);
  assert.deepEqual(gemini.calls, ['upload', 'ask', 'check']);

  // The next attempt asks nothing and sends nothing: it carries on from the answer.
  photosFail = false;
  gemini.calls.length = 0;
  const progress: Array<string> = [];
  const guide = await attempt({ onProgress: (message) => progress.push(message) });
  assert.equal(guide.title, 'Blue Marine');
  assert.deepEqual(gemini.calls, ['delete'], 'only the upload it no longer needs is cleared away');
  assert.equal(progress[0], 'Carrying on from the answer Gemini already gave...');

  // Its work done, the answer is not kept: the same video made again is asked afresh.
  gemini.calls.length = 0;
  await attempt();
  assert.deepEqual(gemini.calls, ['upload', 'ask', 'check', 'delete']);
});

test('a video stopped between the two looks carries on from the first', async () => {
  const gemini = countingGemini();
  gemini.state.failSecondLook = true;
  const stopped = new AbortController();
  const attempt = (signal?: AbortSignal) => run(gemini.ai, { resumeKey: 'drive:between', keepOnCancel: true, signal });
  // The app is closed as the second look is made.
  gemini.state.beforeFailing = () => stopped.abort();
  await assert.rejects(attempt(stopped.signal));
  assert.deepEqual(gemini.calls, ['upload', 'ask', 'check']);

  gemini.state.failSecondLook = false;
  gemini.calls.length = 0;
  await attempt();
  assert.ok(!gemini.calls.includes('ask'), 'the guide is not asked for again');
  assert.deepEqual(gemini.calls.filter((call) => call === 'check'), ['check'], 'only the second look is made');
  assert.ok(!gemini.calls.includes('upload'), 'and the video is not sent again');
});

test('an answer that cannot be made into a guide is not kept', async () => {
  const gemini = countingGemini();
  const broken: GeminiClient = {
    ...gemini.ai,
    interactions: { create: async () => ({ output_text: 'not json at all' }) },
  };
  await assert.rejects(run(broken, { resumeKey: 'drive:bad' }));
  gemini.calls.length = 0;
  await run(gemini.ai, { resumeKey: 'drive:bad' });
  assert.ok(gemini.calls.includes('ask'), 'asked afresh, not held to the bad answer');
});

test('a second look stopped by an overloaded Gemini is come back for, not skipped', async () => {
  const gemini = countingGemini();
  let busy = true;
  const ai: GeminiClient = {
    ...gemini.ai,
    interactions: {
      create: async (request, options) => {
        if (busy && request.system_instruction.startsWith('You are checking')) {
          gemini.calls.push('check');
          throw overloaded();
        }
        return gemini.ai.interactions.create(request, options);
      },
    },
  };
  const warnings: Array<string> = [];
  const attempt = () => run(ai, { resumeKey: 'drive:overloaded', onWarning: (note) => warnings.push(note) });
  const realSetTimeout = globalThis.setTimeout;
  // Overload waits are real timers; run them at once.
  globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as typeof setTimeout;
  try {
    await assert.rejects(attempt(), /503|unavailable|overloaded/i);
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
  assert.deepEqual(warnings.filter((note) => /second look/i.test(note)), [], 'the guide is not made without its second look');

  busy = false;
  gemini.calls.length = 0;
  const guide = await attempt();
  assert.equal(guide.title, 'Blue Marine');
  assert.ok(!gemini.calls.includes('ask') && !gemini.calls.includes('upload'), 'only the second look is made again');
  assert.deepEqual(gemini.calls.filter((call) => call === 'check'), ['check']);
});

test('a second look that keeps failing does not cost the owner the guide', async () => {
  const gemini = countingGemini();
  const ai: GeminiClient = {
    ...gemini.ai,
    interactions: {
      create: async (request, options) => {
        if (request.system_instruction.startsWith('You are checking')) {throw new Error('fetch failed');}
        return gemini.ai.interactions.create(request, options);
      },
    },
  };
  const warnings: Array<string> = [];
  const quiet = console.warn;
  console.warn = () => {};
  try {
    const attempt = () => run(ai, { resumeKey: 'drive:never', onWarning: (note) => warnings.push(note) });
    // Come back for twice; the third time the guide is made as first written, and says so.
    await assert.rejects(attempt());
    await assert.rejects(attempt());
    const guide = await attempt();
    assert.equal(guide.title, 'Blue Marine');
  } finally {
    console.warn = quiet;
  }
  assert.equal(warnings.filter((note) => /second look/i.test(note)).length, 1);
  assert.equal(gemini.calls.filter((call) => call === 'ask').length, 1, 'and the guide was written only once');
});

test('an answer kept from one model is not handed to an attempt that asks another', async () => {
  const gemini = countingGemini();
  gemini.state.failSecondLook = true;
  const stopped = new AbortController();
  gemini.state.beforeFailing = () => stopped.abort();
  await assert.rejects(run(gemini.ai, { resumeKey: 'local:compared', keepOnCancel: true, signal: stopped.signal, model: 'model-a' }));

  // The same video, scored under another model: its guide must be that model's own.
  gemini.state.failSecondLook = false;
  gemini.calls.length = 0;
  await run(gemini.ai, { resumeKey: 'local:compared', keepOnCancel: true, model: 'model-b' });
  assert.ok(gemini.calls.includes('ask'), 'the guide is written afresh');
});

test('what was said of a guide is said again when it is carried on from its answer', async () => {
  const gemini = countingGemini();
  const lenses = { stepNumber: 0, section: 'Lenses', title: 'Lenses', timestamp: '6:15', photoTimestamp: '6:15', instruction: 'Dot the lenses with Mephiston Red.', paintsUsed: ['Mephiston Red'] };
  const ai: GeminiClient = {
    ...gemini.ai,
    interactions: {
      create: async (request) => ({
        output_text: request.system_instruction.startsWith('You are checking')
          ? JSON.stringify({ missed: [{ after: 0, step: lenses }], merged: [], newPaints: [] })
          : '{"title":"Blue Marine","steps":[],"paints":[]}',
      }),
    },
  };
  let photosFail = true;
  const attempt = async () => {
    const notes: Array<string> = [];
    const made = run(ai, {
      resumeKey: 'drive:noted',
      onWarning: (note) => notes.push(note),
      captureStills: async () => {
        if (photosFail) {throw new Error('Gemini is temporarily unavailable (503).');}
        return { images: [] };
      },
    });
    return { notes, guide: await made.catch(() => null) };
  };
  const first = await attempt();
  assert.equal(first.guide, null);
  assert.deepEqual(first.notes, ['A second look added 1 step: read them against the video.']);

  photosFail = false;
  const second = await attempt();
  assert.equal(second.guide?.steps.length, 1);
  assert.deepEqual(second.notes, first.notes, 'the guide still says a step was added');
});

test('cancelling for good clears away an upload an earlier attempt left', async () => {
  const gemini = countingGemini();
  let photosFail = true;
  const options = {
    resumeKey: 'local:dropped',
    captureStills: async () => {
      if (photosFail) {throw new Error('Gemini is temporarily unavailable (503).');}
      return { images: [] };
    },
  };
  await assert.rejects(run(gemini.ai, options), /503/);
  // Cancelled in the browser before anything is sent: nothing of the video is kept.
  await assert.rejects(run(gemini.ai, { ...options, signal: AbortSignal.abort() }));
  photosFail = false;
  gemini.calls.length = 0;
  await run(gemini.ai, options);
  assert.deepEqual(gemini.calls, ['upload', 'ask', 'check', 'delete']);
});

/** A stand-in that records which model was asked for which look, and can lack some models. */
function namedGemini(missing: Array<string> = []) {
  resetHeldUploads();
  resetModelState();
  const asked: Array<string> = [];
  const ai: GeminiClient = {
    files: { upload: async () => ({}), get: async () => ({}), delete: async () => ({}) },
    interactions: {
      create: async (request) => {
        const secondLook = request.system_instruction.startsWith('You are checking');
        asked.push(`${secondLook ? 'check' : 'write'} ${request.model}`);
        if (missing.includes(request.model)) {throw new Error(`models/${request.model} is not found`);}
        return { output_text: secondLook ? '{"missed":[],"merged":[],"newPaints":[]}' : '{"title":"Blue Marine","steps":[],"paints":[]}' };
      },
    },
  };
  const warnings: Array<string> = [];
  const make = (overrides: Partial<GeminiExtractionOptions> = {}) =>
    run(ai, { video: { mimeType: 'video/mp4', data: 'abc' }, onWarning: (note) => warnings.push(note), ...overrides });
  return { asked, warnings, make };
}

test('the second look can be given a model of its own, and the guide is still the writer\'s', async () => {
  const gemini = namedGemini();
  const guide = await gemini.make({ secondLookModel: 'cheap' });
  assert.deepEqual(gemini.asked, ['write m', 'check cheap']);
  assert.deepEqual(guide.tags, [], 'made by the main model: a lighter one checking the steps does not make it a stand-in\'s guide');
  assert.deepEqual(gemini.warnings, []);
});

test('a model chosen that the key cannot use falls out with a note, and the work goes on', async () => {
  // The second look's own model is not there: whoever wrote the guide makes it.
  const noCheap = namedGemini(['cheap']);
  await noCheap.make({ secondLookModel: 'cheap' });
  assert.deepEqual(noCheap.asked, ['write m', 'check cheap', 'check m']);
  assert.deepEqual(noCheap.warnings, ['“cheap” is not a model this API key can use, so “m” did the work. Choose another under Gemini API key in the sidebar.']);

  // The writer is not there: the first that stands in writes, and says so once.
  const noWriter = namedGemini(['m']);
  const replaced: Array<string> = [];
  // In the local app the button is called something else, and the note names it.
  await noWriter.make({ standIns: ['second', 'third'], modelsChosenUnder: 'Gemini models', onModelReplaced: (model) => replaced.push(model) });
  assert.deepEqual(noWriter.asked, ['write m', 'write second', 'check second']);
  assert.deepEqual(replaced, ['second']);
  assert.deepEqual(noWriter.warnings, ['“m” is not a model this API key can use, so “second” did the work. Choose another under Gemini models in the sidebar.']);
});

test('who stands in is as chosen, and with nobody chosen nobody does', async () => {
  const alone = namedGemini(['m']);
  await assert.rejects(alone.make({ standIns: [] }), /^Error: “m” is not a model this API key can use, and no other was set to take over\. Choose another under Gemini API key in the sidebar\.$/);
  assert.deepEqual(alone.asked, ['write m'], 'no other model was tried');
});

test('an answer kept on disk or in the browser is only trusted when it is one of the app\'s own', () => {
  assert.ok(isHeldAnswer({ first: '{}', standIn: false }));
  assert.ok(isHeldAnswer({ first: '{}', final: '{}', standIn: true, asked: '["m"]', notes: ['A note.'], looks: 1 }));
  // Anything could have been written where answers are kept.
  for (const not of [null, 'text', {}, { first: 1, standIn: false }, { first: '{}' }, { first: '{}', standIn: false, final: 7 }, { first: '{}', standIn: false, notes: [1] }, { first: '{}', standIn: false, asked: {} }, { first: '{}', standIn: false, looks: 'two' }]) {
    assert.equal(isHeldAnswer(not), false, JSON.stringify(not));
  }
});

test('an answer outlasts the app being closed, and the video is known not to need sending', async () => {
  const gemini = countingGemini();
  // Where the app keeps answers between visits.
  let saved: Array<[string, { value: HeldAnswer; until: number }]> = [];
  const storage = { load: () => saved, save: (entries: typeof saved) => { saved = entries; } };
  persistHeldAnswers(storage);
  let photosFail = true;
  const attempt = () =>
    run(gemini.ai, {
      resumeKey: 'drive:kept-on-disk',
      keepOnCancel: true,
      captureStills: async () => {
        if (photosFail) {throw new Error('Gemini is temporarily unavailable (503).');}
        return { images: [] };
      },
    });
  assert.equal(hasHeldAnswer('drive:kept-on-disk'), false);
  await assert.rejects(attempt(), /503/);
  // Both looks are in hand: the video need not be compressed or sent again.
  assert.equal(hasHeldAnswer('drive:kept-on-disk'), true);
  assert.equal(hasHeldAnswer('drive:another'), false);
  assert.deepEqual(saved.map(([key]) => key), ['drive:kept-on-disk']);
  assert.ok(isHeldAnswer(saved[0][1].value) && saved[0][1].value.final !== undefined);

  // The app is closed and opened: what was in memory is gone, what was saved is read back.
  const kept = structuredClone(saved);
  resetHeldUploads();
  assert.equal(hasHeldAnswer('drive:kept-on-disk'), false);
  saved = kept;
  persistHeldAnswers(storage);
  assert.equal(hasHeldAnswer('drive:kept-on-disk'), true);
  photosFail = false;
  gemini.calls.length = 0;
  const guide = await attempt();
  assert.equal(guide.title, 'Blue Marine');
  assert.ok(!gemini.calls.includes('ask') && !gemini.calls.includes('check') && !gemini.calls.includes('upload'), 'nothing was asked or sent again');
  // Made, so no longer kept, on disk either.
  assert.deepEqual(saved, []);
  resetHeldUploads();
});
