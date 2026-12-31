import { test } from 'node:test';
import { pictureSize, pictureSizeOfBase64 } from './imageSize.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { execFileSync, spawnSync } from 'node:child_process';
import { GUIDE_EXTRACTION_SCHEMA } from '../src/services/guideExtraction.ts';
import { stepFrameImage } from '../src/utils/stepPhotos.ts';
import { LOCAL_MODEL_TAG } from '../src/utils/guideMaker.ts';
import {
  extractGuideWithLocalModel,
  boxFromLocal,
  forgivingBox,
  LOCAL_VERDICT_SCHEMA,
  frameCountFor,
  frameTimes,
  localSystemInstruction,
  canPoint,
  checkStepFrames,
  locateModelsLocally,
  videoVocabulary,
  planFrames,
  resetFrameCosts,
  sampleFrames,
} from './localExtraction.ts';
import { askLocalModel, defaultContextFor, findLocalModel, ollamaUrl } from './localModel.ts';
import { isUnnamed, joinParts, linesWithin, partAnswerTokens, partCount, partRanges, screenText, settleIdentity, shortTip, showcaseTimes, spelledAsOnScreen, withoutRepeats } from './localParts.ts';
import { awayFromCuts, cutsNear, detectCuts, settledMoments, shotsWithin } from './videoShots.ts';
import { findWhisperServer, whisperServerRunning } from './whisperServer.ts';
import { canHearCommands, downloadFile, hearClip, parseSrt, readEmbeddedSubtitles, resetTranscriber, transcribeVideo, transcriptText, whisperPrompt } from './transcript.ts';

const GB = 1024 ** 3;

/** A chat request as Ollama receives it. */
interface ChatBody {
  model?: string;
  messages: Array<{ role: string; content: string; images?: Array<string> }>;
  format?: unknown;
  stream?: boolean;
  think?: boolean;
  options?: { temperature: number; num_ctx: number; num_predict: number };
}

const sendJson = (res: http.ServerResponse, status: number, value: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(value));
};

const askPlainly = (baseUrl: string) =>
  askLocalModel({ baseUrl, model: { name: 'm', thinks: false }, messages: [], schema: {}, contextTokens: 8192, answerTokens: 10 });

interface FakeOllama {
  url: string;
  /** Bodies of the chat requests received, in order. */
  chats: Array<ChatBody>;
  /** How many times it was asked what a frame costs. */
  probes: () => number;
  close: () => Promise<void>;
}

/** A stand-in for Ollama: lists models, reports what each can do, and answers chats. */
async function fakeOllama(options: {
  models?: Array<{ name: string; size: number; capabilities: Array<string> }>;
  /** Tokens it says one frame costs, per frame width in pixels of JPEG data. */
  tokensPerFrame?: number;
  /** What it reports as loaded, for the graphics-memory check. */
  loaded?: Array<{ name: string; size: number; size_vram: number }>;
  answer?: (chat: ChatBody, n: number) => string | { status: number; error: string } | { streamError: string } | { thinksForever: true };
}): Promise<FakeOllama> {
  const chats: Array<ChatBody> = [];
  let probes = 0;
  const models = options.models ?? [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString();
    });
    req.on('end', () => {
      const body = (raw ? JSON.parse(raw) : {}) as ChatBody;
      if (req.url === '/api/tags') {
        sendJson(res, 200, { models: models.map(({ name, size }) => ({ name, size })) });
      } else if (req.url === '/api/show') {
        const found = models.find((m) => m.name === body.model);
        if (found) {sendJson(res, 200, { capabilities: found.capabilities });}
        else {sendJson(res, 404, { error: 'model not found' });}
      } else if (req.url === '/api/ps') {
        sendJson(res, 200, { models: options.loaded ?? [] });
      } else if (req.url === '/api/chat' && body.stream === false) {
        // The question "what does this cost?": answered with a count, nothing written.
        probes += 1;
        sendJson(res, 200, { prompt_eval_count: (options.tokensPerFrame ?? 300) + 12, message: { content: '' } });
      } else if (req.url === '/api/chat') {
        chats.push(body);
        const answer = options.answer?.(body, chats.length) ?? '{}';
        if (typeof answer === 'object' && 'status' in answer) {
          sendJson(res, answer.status, { error: answer.error });
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        if (typeof answer === 'object' && 'thinksForever' in answer) {
          const thought = `${JSON.stringify({ message: { content: '', thinking: 'Hmm, let me consider that. '.repeat(40) } })}\n`;
          const timer = setInterval(() => res.write(thought), 5);
          res.on('close', () => clearInterval(timer));
          return;
        }
        if (typeof answer === 'object') {
          res.end(`${JSON.stringify({ error: answer.streamError })}\n`);
          return;
        }
        // Streamed in pieces that do not line up with the lines, as a real answer is.
        const half = Math.ceil(answer.length / 2);
        const lines = `${JSON.stringify({ message: { content: answer.slice(0, half) } })}\n${JSON.stringify({ message: { content: answer.slice(half) }, done: true })}\n`;
        res.write(lines.slice(0, 25));
        res.end(lines.slice(25));
      } else {
        sendJson(res, 404, { error: 'unknown' });
      }
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    chats,
    probes: () => probes,
    close: () => new Promise((resolve) => {
      server.close(() => resolve());
    }),
  };
}

test('Ollama’s address setting is understood in the forms Ollama itself accepts', () => {
  assert.equal(ollamaUrl(''), 'http://127.0.0.1:11434');
  assert.equal(ollamaUrl('0.0.0.0:11434'), 'http://127.0.0.1:11434');
  assert.equal(ollamaUrl('http://gpu-box:11434/'), 'http://gpu-box:11434');
  assert.equal(ollamaUrl('https://example.test'), 'https://example.test');
});

test('the local model is the largest one that reads images and fits comfortably', async () => {
  const ollama = await fakeOllama({
    models: [
      { name: 'text-only:70b', size: 20 * GB, capabilities: ['completion'] },
      { name: 'small-vl:8b', size: 6 * GB, capabilities: ['completion', 'vision'] },
      { name: 'thinker-vl:24b', size: 15 * GB, capabilities: ['completion', 'vision', 'thinking'] },
      { name: 'mid-vl:24b', size: 14 * GB, capabilities: ['completion', 'vision'] },
      { name: 'big-vl:32b', size: 21 * GB, capabilities: ['completion', 'vision'] },
      { name: 'huge-vl:235b', size: 140 * GB, capabilities: ['completion', 'vision'] },
    ],
  });
  try {
    // Not the largest (too big to run well with a long video), and not the one that thinks first.
    assert.deepEqual(await findLocalModel({ baseUrl: ollama.url, wanted: '' }), {
      model: { name: 'mid-vl:24b', thinks: false, sizeBytes: 14 * GB },
    });
    // A named model wins, whatever its size.
    assert.deepEqual(await findLocalModel({ baseUrl: ollama.url, wanted: 'thinker-vl:24b' }), {
      model: { name: 'thinker-vl:24b', thinks: true, sizeBytes: 15 * GB },
    });
    const missing = await findLocalModel({ baseUrl: ollama.url, wanted: 'nope' });
    assert.equal(missing.model, null);
    assert.match(missing.problem ?? '', /ollama pull nope/);
    const blind = await findLocalModel({ baseUrl: ollama.url, wanted: 'text-only:70b' });
    assert.match(blind.problem ?? '', /cannot read images/);
  } finally {
    await ollama.close();
  }

  const onlyHuge = await fakeOllama({
    models: [{ name: 'huge-vl:235b', size: 140 * GB, capabilities: ['vision'] }],
  });
  try {
    assert.equal((await findLocalModel({ baseUrl: onlyHuge.url, wanted: '' })).model?.name, 'huge-vl:235b');
  } finally {
    await onlyHuge.close();
  }

  // A model that thinks is still used when it is all there is.
  const onlyThinker = await fakeOllama({
    models: [{ name: 'thinker-vl:8b', size: 6 * GB, capabilities: ['vision', 'thinking'] }],
  });
  try {
    assert.deepEqual((await findLocalModel({ baseUrl: onlyThinker.url, wanted: '' })).model, { name: 'thinker-vl:8b', thinks: true, sizeBytes: 6 * GB });
  } finally {
    await onlyThinker.close();
  }

  // A main model that cannot say where things are gets a second one for photos, if one is installed.
  const pair = await fakeOllama({
    models: [
      { name: 'mistral-small3.2-agent:24b', size: 15 * GB, capabilities: ['completion', 'vision'] },
      { name: 'qwen3-vl:8b', size: 6 * GB, capabilities: ['completion', 'vision', 'thinking'] },
      { name: 'qwen3-vl:8b-instruct', size: 6.2 * GB, capabilities: ['completion', 'vision'] },
      { name: 'qwen3-vl:32b-instruct', size: 21 * GB, capabilities: ['completion', 'vision'] },
    ],
  });
  try {
    const chosen = await findLocalModel({ baseUrl: pair.url, wanted: 'mistral-small3.2-agent:24b', wantedForPhotos: '' });
    assert.equal(chosen.model?.name, 'mistral-small3.2-agent:24b');
    // The smallest that answers directly: it leaves the most room beside the main model.
    assert.equal(chosen.photoModel?.name, 'qwen3-vl:8b-instruct');
    // One named in OLLAMA_PHOTO_MODEL is used instead.
    const named = await findLocalModel({ baseUrl: pair.url, wanted: 'mistral-small3.2-agent:24b', wantedForPhotos: 'qwen3-vl:32b-instruct' });
    assert.equal(named.photoModel?.name, 'qwen3-vl:32b-instruct');
    // A main model that can point needs no second one.
    const alone = await findLocalModel({ baseUrl: pair.url, wanted: 'qwen3-vl:8b-instruct', wantedForPhotos: '' });
    assert.equal(alone.photoModel, undefined);
  } finally {
    await pair.close();
  }

  const none = await fakeOllama({ models: [{ name: 't', size: GB, capabilities: ['completion'] }] });
  try {
    assert.match((await findLocalModel({ baseUrl: none.url, wanted: '' })).problem ?? '', /no model that can read images/);
  } finally {
    await none.close();
  }
  // Nothing listening at all.
  assert.match((await findLocalModel({ baseUrl: 'http://127.0.0.1:9', wanted: '' })).problem ?? '', /not running/);
});

test('a question to the local model carries the schema and settings, and its streamed answer is joined up', async () => {
  const ollama = await fakeOllama({ answer: () => '{"title":"Blue Marine"}' });
  try {
    const progress: Array<number> = [];
    const answer = await askLocalModel({
      baseUrl: ollama.url,
      model: { name: 'big-vl:30b', thinks: true },
      messages: [{ role: 'user', content: 'hi', images: ['AAAA'] }],
      schema: { type: 'object' },
      contextTokens: 16_384,
      answerTokens: 500,
      onWriting: (n) => progress.push(n),
    });
    assert.equal(answer, '{"title":"Blue Marine"}');
    assert.deepEqual(progress, [12, 23]);
    const sent = ollama.chats[0];
    assert.equal(sent.model, 'big-vl:30b');
    assert.equal(sent.think, false, 'thinking is turned off where the model has it');
    assert.deepEqual(sent.format, { type: 'object' });
    assert.deepEqual(sent.options, { temperature: 0.1, num_ctx: 16_384, num_predict: 500 });
    assert.equal(sent.stream, true);

    await askLocalModel({
      baseUrl: ollama.url, model: { name: 'plain', thinks: false },
      messages: [], schema: {}, contextTokens: 8192, answerTokens: 10,
    });
    assert.ok(!('think' in ollama.chats[1]), 'and not mentioned to a model without it');
  } finally {
    await ollama.close();
  }
});

test('the local model’s failures are reported in its own words', async () => {
  const ask = askPlainly;
  const refused = await fakeOllama({ answer: () => ({ status: 500, error: 'model requires more system memory' }) });
  const midway = await fakeOllama({ answer: () => ({ streamError: 'out of memory' }) });
  const silent = await fakeOllama({ answer: () => '  ' });
  try {
    await assert.rejects(ask(refused.url), /could not answer: model requires more system memory/);
    await assert.rejects(ask(midway.url), /could not answer: out of memory/);
    await assert.rejects(ask(silent.url), /gave no answer/);
  } finally {
    await Promise.all([refused.close(), midway.close(), silent.close()]);
  }
});

test('a model that only thinks is cut off and the fix is named', async () => {
  const ollama = await fakeOllama({ answer: () => ({ thinksForever: true }) });
  try {
    const started = Date.now();
    await assert.rejects(
      askLocalModel({ baseUrl: ollama.url, model: { name: 'thinker-vl:8b', thinks: true }, messages: [], schema: {}, contextTokens: 8192, answerTokens: 10 }),
      /thinker-vl:8b keeps thinking instead of answering.*ollama pull qwen3-vl:8b-instruct/
    );
    assert.ok(Date.now() - started < 3000, 'without waiting for the whole answer');
  } finally {
    await ollama.close();
  }
});

test('subtitles become timed lines, without silence or music markers', () => {
  const srt = [
    '1\r\n00:00:01,500 --> 00:00:04,000\r\nHi, I\'m Duncan.\r\n',
    '2\n00:00:04,000 --> 00:00:09,000\nToday: Macragge Blue,\nthinned two to one.\n',
    '3\n00:00:09,000 --> 00:00:12,000\n[BLANK_AUDIO]\n',
    '4\n00:01:05.250 --> 00:01:08.000\n(music)\n',
    '5\n01:02:03,000 --> 01:02:05,000\nThat is the model finished.\n',
  ].join('\n');
  assert.deepEqual(parseSrt(srt), [
    { seconds: 1.5, text: "Hi, I'm Duncan." },
    { seconds: 4, text: 'Today: Macragge Blue, thinned two to one.' },
    { seconds: 3723, text: 'That is the model finished.' },
  ]);
  assert.deepEqual(parseSrt(''), []);
});

test('the transcript is grouped into timed blocks and trimmed evenly to fit', () => {
  const lines = [
    { seconds: 0, text: 'One.' }, { seconds: 8, text: 'Two.' }, { seconds: 19, text: 'Three.' },
    { seconds: 21, text: 'Four.' }, { seconds: 95, text: 'Five.' },
  ];
  assert.equal(transcriptText(lines, 10_000), '[0:00] One. Two. Three.\n[0:21] Four.\n[1:35] Five.');

  const long = Array.from({ length: 30 }, (_, i) => ({ seconds: i * 30, text: 'word '.repeat(60).trim() }));
  const trimmed = transcriptText(long, 4000);
  assert.ok(trimmed.length <= 4400, `was ${trimmed.length}`);
  assert.equal(trimmed.split('\n').length, 30, 'every part of the video keeps its place');
  assert.match(trimmed, /^\[0:00\] word/);
  assert.match(trimmed, /\[14:30\] word/);
});

test('frames are spread evenly, about one for every 12 seconds, within limits', () => {
  assert.deepEqual(frameTimes(100, 4), [12.5, 37.5, 62.5, 87.5]);
  assert.equal(frameCountFor(60, 48), 16, 'a short video still gets a fair look');
  assert.equal(frameCountFor(360, 48), 30);
  assert.equal(frameCountFor(3600, 48), 48, 'a long one stays within what the model can take in');
});

test('frames are planned to fit the model: full size if there is room, else smaller, else fewer', () => {
  const costs = [{ width: 640, tokensPerFrame: 1000 }, { width: 448, tokensPerFrame: 500 }];
  assert.deepEqual(planFrames(30, 40_000, costs), { width: 640, count: 30, tokens: 30_000 });
  assert.deepEqual(planFrames(30, 20_000, costs), { width: 448, count: 30, tokens: 15_000 });
  assert.deepEqual(planFrames(30, 10_000, costs), { width: 448, count: 20, tokens: 10_000 });
  assert.deepEqual(planFrames(30, 1000, costs), { width: 448, count: 8, tokens: 4000 }, 'never fewer than eight');
  // A model that charges the same whatever the size gains nothing from shrinking.
  const flat = [{ width: 640, tokensPerFrame: 1080 }, { width: 448, tokensPerFrame: 1050 }];
  assert.equal(planFrames(48, 20_000, flat).count, 19);
});

test('a larger model is given less to hold in mind, to stay on the graphics card', () => {
  assert.equal(defaultContextFor({ name: 'small', thinks: false, sizeBytes: 6 * GB }), 65_536);
  assert.equal(defaultContextFor({ name: 'mid', thinks: false, sizeBytes: 15 * GB }), 32_768);
  assert.equal(defaultContextFor({ name: 'big', thinks: false, sizeBytes: 21 * GB }), 16_384);
  assert.equal(defaultContextFor({ name: 'unknown', thinks: false }), 16_384);
});

test('a local model’s box is kept only when it makes sense, with room to spare', () => {
  assert.deepEqual(forgivingBox([200, 300, 800, 700]), [160, 260, 840, 740]);
  assert.deepEqual(forgivingBox([0, 10, 990, 1000]), [0, 0, 1000, 1000]);
  assert.equal(forgivingBox([500, 500, 510, 520]), null, 'a speck is not a miniature');
  assert.equal(forgivingBox([800, 300, 200, 700]), null, 'upside down');
  assert.equal(forgivingBox([Number.NaN, 0, 5, 5]), null);
  assert.equal(forgivingBox(null), null);
});

test('the local brief keeps Gemini’s rules and explains what the model is given', () => {
  const heard = localSystemInstruction(true);
  assert.match(heard, /cannot play the video/);
  assert.match(heard, /transcript of everything said/);
  assert.match(heard, /PAINTS/);
  assert.match(heard, /FINISHED MODEL PHOTOS/);
  assert.doesNotMatch(heard, /Watch and listen/);
  assert.match(localSystemInstruction(false), /there is no transcript/);
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork-local-'));
const clip = path.join(dir, 'clip.mp4');
if (hasFfmpeg) {
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=duration=40:size=1280x720:rate=10',
    '-c:v', 'libx264', '-preset', 'ultrafast', clip,
  ]);
}

test('frames are grabbed small, at the times asked, skipping ones that cannot be read', { skip: !hasFfmpeg }, async () => {
  const frames = await sampleFrames(clip, [5, 20, 35, 500]);
  assert.deepEqual(frames.map((f) => f.seconds), [5, 20, 35]);
  for (const frame of frames) {
    const jpeg = Buffer.from(frame.data, 'base64');
    assert.equal(jpeg.readUInt16BE(0), 0xff_d8, 'a JPEG');
    assert.ok(jpeg.length < 120 * 1024, `small enough to send many: ${jpeg.length}`);
  }
});

const GUIDE = {
  title: 'Intercessor in blue',
  instructor: 'Duncan',
  model: { name: 'Intercessor' },
  faction: { name: 'Ultramarines' },
  paints: [{ name: 'macragge blue', brand: 'Citadel', areaApplied: 'Armour' }],
  steps: [{ title: 'Basecoat', instruction: 'Two thin coats.', paintsUsed: ['Macragge Blue'], timestamp: '0:11' }],
  finishedModelShowcase: [{ timestamp: '0:31', angle: 'Front', caption: 'Finished' }],
};

test('a video is read locally from frames and a transcript, and the guide is built the usual way', { skip: !hasFfmpeg }, async () => {
  resetFrameCosts();
  const ollama = await fakeOllama({ answer: () => JSON.stringify(GUIDE) });
  const progress: Array<string> = [];
  const warnings: Array<string> = [];
  const asked: Array<unknown> = [];
  try {
    const guide = await extractGuideWithLocalModel({
      baseUrl: ollama.url,
      model: { name: 'big-vl:30b', thinks: false },
      filePath: clip,
      source: { fileName: 'intercessor.mp4', mimeType: 'video/mp4', fileSize: 1, libraryContext: 'Paints: Macragge Blue (Citadel)' },
      because: 'Gemini’s daily limit is used up.',
      captureStills: async (showcase) => {
        asked.push(showcase);
        return { images: [] };
      },
      transcribe: async () => [
        { seconds: 2, text: 'Hi, I am Duncan.' },
        { seconds: 11, text: 'Basecoat with Macragge Blue.' },
      ],
      onProgress: (message) => progress.push(message),
      onWarning: (message) => warnings.push(message),
    });

    assert.equal(guide.title, 'Intercessor in blue');
    // The same checks as a Gemini guide: the paint is corrected against the catalogue.
    assert.equal(guide.paints[0].name, 'Macragge Blue');
    assert.ok(guide.tags.includes(LOCAL_MODEL_TAG), 'marked as made on this computer');
    assert.deepEqual(asked, [GUIDE.finishedModelShowcase], 'photos are captured at the moments it chose');

    const sent = ollama.chats[0];
    // The same schema as Gemini's, and held to naming at least two photo moments.
    const format = sent.format as typeof GUIDE_EXTRACTION_SCHEMA & {
      properties: { finishedModelShowcase: { minItems?: number; maxItems?: number } };
    };
    assert.deepEqual(Object.keys(format.properties), Object.keys(GUIDE_EXTRACTION_SCHEMA.properties));
    assert.equal(format.properties.finishedModelShowcase.minItems, 2);
    assert.equal(format.properties.finishedModelShowcase.maxItems, 6);
    assert.ok(format.properties.steps.items.required.includes('timestamp'), 'every step must be timed: its photo is taken from that');
    const frames = sent.messages.filter((m) => m.images);
    // One fewer than the brief alone would leave room for: room is kept for the brief to grow into.
    assert.equal(frames.length, 15);
    assert.equal(frames[0].content, 'Frame 1 of 15, at 0:01.');
    assert.match(frames[14].content, /^Frame 15 of 15, at 0:3\d\.$/);
    assert.ok(frames.every((m) => m.images?.length === 1 && m.images[0].length > 1000));
    assert.equal(sent.messages[0].role, 'system');
    assert.match(sent.messages[0].content, /cannot play the video/);
    const last = sent.messages.at(-1)?.content ?? '';
    assert.match(last, /The video is 0:40 long/);
    assert.match(last, /\[0:02\] Hi, I am Duncan\. Basecoat with Macragge Blue\./);
    assert.match(last, /intercessor\.mp4/);
    assert.match(last, /Paints: Macragge Blue \(Citadel\)/, 'the library summary goes to the local model too');
    assert.match(last, /Citadel paint names, spelled correctly[^]*Balor Brown/, 'and how paint names are really spelled');
    assert.match(sent.messages[0].content, /Give your best reading/);
    assert.match(sent.messages[0].content, /The title is never "Unknown"/);
    assert.match(sent.messages[0].content, /Every step must have a timestamp/);
    assert.match(sent.messages[0].content, /photoTimestamp must be the time of a frame you were shown in which you can see the miniature/);
    assert.ok(format.properties.steps.items.required.includes('photoTimestamp'), 'and say when to photograph it');
    // 16 frames at a measured 300 tokens each, plus the brief, transcript and answer.
    const context = sent.options?.num_ctx ?? 0;
    assert.ok(context >= 12_288 && context <= 20_480, `sized to what is sent, not to the most allowed: ${context}`);
    assert.equal(ollama.probes(), 2, 'the cost of a frame is asked once per size');

    assert.match(progress[0], /Gemini’s daily limit is used up\. Reading the video on this computer with big-vl:30b/);
    assert.match(warnings.join(' '), /Made on this computer with big-vl:30b\. A local model sees only some frames/);
    assert.doesNotMatch(warnings.join(' '), /did not fit/);
  } finally {
    await ollama.close();
  }
});

test('a model whose frames are dear is shown fewer, and one that spills out of graphics memory is called out', { skip: !hasFfmpeg }, async () => {
  resetFrameCosts();
  const ollama = await fakeOllama({
    answer: () => JSON.stringify(GUIDE),
    tokensPerFrame: 1080,
    loaded: [{ name: 'big-vl:32b', size: 30 * GB, size_vram: 22 * GB }],
  });
  const warnings: Array<string> = [];
  try {
    await extractGuideWithLocalModel({
      baseUrl: ollama.url, model: { name: 'big-vl:32b', thinks: false, sizeBytes: 21 * GB }, filePath: clip,
      source: { fileName: 'a.mp4', mimeType: 'video/mp4', fileSize: 1 }, because: '',
      captureStills: async () => ({ images: [] }), transcribe: async () => null,
      onWarning: (message) => warnings.push(message),
    });
    const sent = ollama.chats[0];
    // 16,384 to work with, less the answer and brief: room for eight frames at 1,080 tokens, not sixteen.
    assert.equal(sent.messages.filter((m) => m.images).length, 8);
    assert.equal(sent.options?.num_ctx, 16_384);
    assert.match(warnings[0], /big-vl:32b did not fit in the graphics card’s memory, so it ran slowly/);

    // The measurement is remembered: the next video does not ask again.
    const asked = ollama.probes();
    await extractGuideWithLocalModel({
      baseUrl: ollama.url, model: { name: 'big-vl:32b', thinks: false, sizeBytes: 21 * GB }, filePath: clip,
      source: { fileName: 'b.mp4', mimeType: 'video/mp4', fileSize: 1 }, because: '',
      captureStills: async () => ({ images: [] }), transcribe: async () => null,
    });
    assert.equal(ollama.probes(), asked);
  } finally {
    await ollama.close();
  }
});

test('without speech-to-text the guide is made from pictures alone, and says so', { skip: !hasFfmpeg, timeout: 30_000 }, async () => {
  const ollama = await fakeOllama({ answer: () => JSON.stringify(GUIDE) });
  const warnings: Array<string> = [];
  try {
    await extractGuideWithLocalModel({
      baseUrl: ollama.url, model: { name: 'm', thinks: false }, filePath: clip,
      source: { fileName: 'a.mp4', mimeType: 'video/mp4', fileSize: 1 }, because: '',
      captureStills: async () => ({ images: [], problem: 'No photos.' }),
      transcribe: async () => null,
      onWarning: (message) => warnings.push(message),
    });
    const sent = ollama.chats[0];
    assert.match(sent.messages[0].content, /there is no transcript/);
    assert.match(sent.messages.at(-1)?.content ?? '', /There is no transcript\./);
    assert.deepEqual(warnings.slice(0, 1), ['No photos.']);
    assert.match(warnings[1], /from pictures only \(no speech-to-text tool is installed\)/);

    // A transcriber that breaks is treated the same way, not as a failed video.
    await extractGuideWithLocalModel({
      baseUrl: ollama.url, model: { name: 'm', thinks: false }, filePath: clip,
      source: { fileName: 'a.mp4', mimeType: 'video/mp4', fileSize: 1 }, because: '',
      captureStills: async () => ({ images: [] }),
      transcribe: async () => {
        throw new Error('whisper crashed');
      },
    });
    // Each guide is asked for, then gone through once more for steps missed or merged.
    assert.equal(ollama.chats.length, 4);
  } finally {
    await ollama.close();
  }
});

test('an answer that is cut short is reported plainly', { skip: !hasFfmpeg }, async () => {
  const ollama = await fakeOllama({ answer: () => '{"title":"Half a gui' });
  try {
    await assert.rejects(
      extractGuideWithLocalModel({
        baseUrl: ollama.url, model: { name: 'm', thinks: false }, filePath: clip,
        source: { fileName: 'a.mp4', mimeType: 'video/mp4', fileSize: 1 }, because: '',
        captureStills: async () => ({ images: [] }), transcribe: async () => null,
      }),
      /cut short or garbled/
    );
  } finally {
    await ollama.close();
  }
});

test('a local model\'s box is read left, top, right, bottom, on its own scale', () => {
  // A head at the right of a wide frame: from 60% to 95% across, 5% to 80% down.
  const head = [600, 50, 950, 800];
  const qwen3 = { name: 'qwen3-vl:8b-instruct' };
  // Kept as top, left, bottom, right: a tall box on the right, not a wide band across the bottom.
  assert.deepEqual(boxFromLocal(head, qwen3, null), [50, 600, 800, 950]);
  // Qwen2.5-VL answers in pixels of the picture; so does any answer with a number over 1000.
  const frame = { width: 1280, height: 720 };
  assert.deepEqual(boxFromLocal([768, 36, 1216, 576], { name: 'qwen2.5vl:7b' }, frame), [50, 600, 800, 950]);
  assert.deepEqual(boxFromLocal([768, 36, 1216, 576], qwen3, frame), [50, 600, 800, 950]);
  assert.equal(boxFromLocal([768, 36, 1216, 576], qwen3, null), null, 'pixels of a picture of unknown size say nothing');
  assert.equal(boxFromLocal([1, 2, 3], qwen3, frame), null);
  assert.equal(boxFromLocal('600, 50, 950, 800', qwen3, frame), null);
  assert.equal(boxFromLocal([600, 50, 'wide', 800], qwen3, frame), null);

  // The size of a picture, from its first bytes.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  assert.deepEqual(pictureSize(png), { width: 1, height: 1 });
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00, 0x03, 0x01, 0x22, 0x00]);
  assert.deepEqual(pictureSize(jpeg), { width: 1280, height: 720 });
  assert.equal(pictureSize(Buffer.from('not a picture')), null);
  assert.equal(pictureSizeOfBase64(''), null);
});

test('photos are judged one at a time, and one bad answer does not spoil the rest', async () => {
  const ollama = await fakeOllama({
    answer: (_chat, n) => {
      if (n === 2) {return 'not json';}
      if (n === 3) {return { status: 500, error: 'boom' };}
      if (n === 5) {return JSON.stringify({ found: true, usable: true, finished: true, score: 1, angle: 'Front', caption: 'A title card', bbox_2d: [300, 200, 700, 800] });}
      return JSON.stringify({ found: true, usable: true, finished: true, score: 8, angle: 'Front', caption: 'Blue armour', bbox_2d: [300, 200, 700, 800] });
    },
  });
  try {
    const photo = { mimeType: 'image/jpeg', data: 'AAAA' };
    const located = await locateModelsLocally({
      // A model taught to point at things: its boxes are worth cropping to.
      baseUrl: ollama.url, model: { name: 'qwen3-vl:8b-instruct', thinks: false }, subject: 'Intercessor (Ultramarines)',
      photos: [photo, photo, photo, photo, photo],
    });
    const good = { box: [160, 260, 840, 740], usable: true, score: 8, angle: 'Front', caption: 'Blue armour' };
    // An answer that could not be read is unknown, not a rejection: the photo is kept as captured.
    const nothing = { box: null, usable: false, score: 0, angle: undefined, caption: undefined, unanswered: true };
    // The last one is called usable but scored 1: the score is believed.
    const poor = { ...good, usable: false, score: 0, caption: 'A title card' };
    assert.deepEqual(located, [good, nothing, nothing, good, poor]);
    assert.equal(ollama.chats.length, 5);

    // Other models will write a box down when asked, but cannot really point: the photo is kept whole.
    const [whole] = await locateModelsLocally({
      baseUrl: ollama.url, model: { name: 'mistral-small3.2-agent:24b', thinks: false }, subject: 's', photos: [photo],
    });
    assert.deepEqual(whole, { ...good, box: null });
    assert.ok(canPoint({ name: 'qwen2.5vl:7b' }) && !canPoint({ name: 'gemma3:27b' }) && !canPoint({ name: 'mistral-small3.2:24b' }));
    const sent = ollama.chats[0];
    assert.deepEqual(sent.messages[1], { role: 'user', content: 'This image should show: Intercessor (Ultramarines).', images: ['AAAA'] });
    // It is asked for the box the way it was taught to give one, not the way Gemini does.
    assert.match(sent.messages[0].content, /Give the box as bbox_2d: \[x1, y1, x2, y2\]\.$/);
    assert.ok('bbox_2d' in LOCAL_VERDICT_SCHEMA.properties && !('box_2d' in LOCAL_VERDICT_SCHEMA.properties));
    assert.ok(LOCAL_VERDICT_SCHEMA.required.includes('bbox_2d') && !LOCAL_VERDICT_SCHEMA.required.includes('box_2d'));
  } finally {
    await ollama.close();
  }
});

test('a download lands only when it is whole', async () => {
  const body = Buffer.alloc(300_000, 7);
  const server = http.createServer((req, res) => {
    if (req.url === '/missing') {
      res.writeHead(404);
      res.end();
      return;
    }
    if (req.url === '/moved') {
      res.writeHead(302, { Location: '/model.bin' });
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
    res.end(body);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork-download-'));
  const target = path.join(folder, 'nested', 'model.bin');
  try {
    // Model hosts answer with a redirect to where the file really is.
    await downloadFile(`${base}/moved`, target, 100_000);
    assert.equal(fs.statSync(target).size, body.length);

    const short = path.join(folder, 'short.bin');
    await assert.rejects(downloadFile(`${base}/model.bin`, short, 1_000_000), /did not finish downloading/);
    assert.deepEqual(fs.readdirSync(folder), ['nested'], 'nothing half-finished is left behind');

    await assert.rejects(downloadFile(`${base}/missing`, short, 1), /could not be downloaded \(404\)/);
  } finally {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  }
});

test('the transcriber is told what it is likely to hear: the hobby\'s words, then this video\'s own', () => {
  const about = videoVocabulary({
    fileName: 'Citadel_Masterclass Ep.10 - Silver Armour with Blue Undertones.mp4',
    folderPath: 'Tutorials / Stormcast Eternals',
    mimeType: 'video/mp4',
    fileSize: 1,
    libraryContext: 'Instructors: Duncan Rhodes\nFactions: Stormcast Eternals; Ultramarines\nModels: Liberator; Primaris Captain\nPaints: Nuln Oil (Citadel)',
  });
  assert.equal(
    about,
    'Citadel Masterclass Ep.10 - Silver Armour with Blue Undertones. Tutorials / Stormcast Eternals. Stormcast Eternals; Ultramarines. Liberator; Primaris Captain'
  );
  const prompt = whisperPrompt(about);
  assert.match(prompt, /Balor Brown/);
  assert.match(prompt, /This video: Citadel Masterclass Ep\.10 - Silver Armour with Blue Undertones\./);
  // Whisper reads only the end of a long note: this video's words come last and the whole stays short.
  assert.ok(prompt.endsWith('Liberator; Primaris Captain'));
  assert.ok(whisperPrompt('x'.repeat(5000)).length < 900);
  assert.doesNotMatch(whisperPrompt(''), /This video/);
});

test('a longer video is split into parts of a few minutes; a short one is read whole', () => {
  assert.equal(partCount(40, 240), 1);
  assert.equal(partCount(300, 240), 1);
  assert.equal(partCount(600, 240), 3);
  assert.equal(partCount(1200, 240), 5);
  assert.equal(partCount(4 * 3600, 240), 10, 'never more than ten: a very long video gets longer parts');
  // Those longer parts hold more steps, and get the room to write them: in proportion, up to twice.
  assert.equal(partAnswerTokens(240, 240, 4500), 4500);
  assert.equal(partAnswerTokens(200, 240, 4500), 4500, 'never less than the usual');
  assert.equal(partAnswerTokens(360, 240, 4500), 6750);
  assert.equal(partAnswerTokens(720, 240, 4500), 9000, 'a two-hour video\'s twelve-minute parts');
  assert.equal(partAnswerTokens(1440, 240, 4500), 9000, 'never more than twice');
  assert.deepEqual(partRanges(600, 3), [{ start: 0, end: 200 }, { start: 200, end: 400 }, { start: 400, end: 600 }]);

  // The finished model is looked for at the opening and across the closing stretch.
  const looked = showcaseTimes(600);
  assert.equal(looked.length, 14);
  // From 78% of the way through: a long sign-off can push the last good look well before the end.
  assert.deepEqual(looked.slice(0, 4), [6, 18, 30, 468]);
  assert.equal(looked.at(-1), 597);
  assert.ok(showcaseTimes(7200).slice(0, 3).every((t) => t <= 90), 'never far into a long video for its opening');

  // Each part hears what is said in it, and a little either side.
  const spoken = [0, 100, 190, 205, 399, 404, 410].map((seconds) => ({ seconds, text: `at ${seconds}` }));
  assert.deepEqual(linesWithin(spoken, { start: 200, end: 400 }).map((line) => line.seconds), [190, 205, 399, 404]);
});

test('parts are joined in order, with a step that straddles two parts written once', () => {
  const joined = joinParts([
    {
      paints: [{ name: 'Macragge Blue' }],
      steps: [
        { title: 'Basecoat', section: 'Armour', timestamp: '0:10', instruction: 'Two thin coats.', paintsUsed: ['Macragge Blue'] },
        { title: 'Shade the recesses', section: 'Armour', timestamp: '3:05', instruction: 'Start in the recesses.', paintsUsed: ['Nuln Oil'] },
      ],
      finishedModelShowcase: [{ timestamp: '0:04' }],
    },
    {
      paints: [{ name: 'Nuln Oil' }, { name: 'Macragge Blue' }],
      steps: [
        // The same step, picked up where the first part left it, and told more fully.
        { title: 'Shade the Recesses', section: 'Armour', timestamp: '3:22', instruction: 'Run the wash into every recess, then tidy any pooling with a clean brush.', paintsUsed: ['Nuln Oil'], instructorTip: 'Keep it off the flat panels.' },
        { title: 'Edge highlight', section: 'Armour', timestamp: '5:00', instruction: 'Sharpest edges only.', paintsUsed: ['Calgar Blue'] },
      ],
      finishedModelShowcase: [],
    },
    {
      paints: [],
      steps: [
        // Same area and paint as the step before it, within a minute, under another title.
        { title: 'Highlights', section: 'Armour', timestamp: '5:40', instruction: 'x', paintsUsed: ['calgar blue'] },
        // The same area and paint again, but minutes later: a second go, and its own step.
        { title: 'Second highlight', section: 'Armour', timestamp: '8:10', instruction: 'Finer still.', paintsUsed: ['Calgar Blue'] },
        { title: 'Base rim', section: 'Base', timestamp: '9:00', instruction: 'Black.', paintsUsed: ['Abaddon Black'] },
      ],
      finishedModelShowcase: [{ timestamp: '9:40' }, { timestamp: '9:50' }],
    },
  ]);
  assert.deepEqual(joined.steps?.map((step) => `${step.timestamp} ${step.title}`), [
    '0:10 Basecoat', '3:05 Shade the recesses', '5:00 Edge highlight', '8:10 Second highlight', '9:00 Base rim',
  ]);
  const shade = joined.steps?.[1];
  assert.match(shade?.instruction ?? '', /tidy any pooling/, 'the fuller telling is kept');
  assert.equal(shade?.instructorTip, 'Keep it off the flat panels.');
  assert.deepEqual(joined.paints?.map((paint) => paint.name), ['Macragge Blue', 'Nuln Oil', 'Macragge Blue'], 'paints are merged later, with the catalogue');
  // The finished model is at the end and sometimes at the very start: those moments first.
  assert.deepEqual(joined.finishedModelShowcase?.map((moment) => moment.timestamp), ['9:40', '9:50', '0:04']);
});

/** What one part of a video comes back as. */
const part = (title: string, timestamp: string, extra: object = {}) => ({
  paints: [{ name: 'macragge blue', brand: 'Citadel', areaApplied: 'Armour' }],
  steps: [{ title, section: 'Armour', timestamp, instruction: `Do the ${title}.`, paintsUsed: ['Macragge Blue'] }],
  finishedModelShowcase: [],
  ...extra,
});

const longClip = path.join(dir, 'long.mp4');
if (hasFfmpeg) {
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=duration=600:size=160x90:rate=1',
    '-c:v', 'libx264', '-preset', 'ultrafast', longClip,
  ]);
}

test('a longer video is read part by part, each written in full, then what was painted is settled', { skip: !hasFfmpeg, timeout: 30_000 }, async () => {
  resetFrameCosts();
  const ollama = await fakeOllama({
    answer: (chat, n) => {
      const asked = (chat.format as { properties: object }).properties;
      if ('title' in asked) {
        return JSON.stringify({ title: 'Intercessor in blue', instructor: 'Duncan', model: { name: 'Intercessor' }, faction: { name: 'Ultramarines' }, metadata: {}, tags: [] });
      }
      // The look for the finished model, among frames from the opening and the close.
      if ('finishedModelShowcase' in asked && !('steps' in asked)) {
        return JSON.stringify({ finishedModelShowcase: [{ timestamp: '9:57', angle: 'Back', caption: 'Cloak' }, { timestamp: '9:45', angle: 'Front', caption: 'Whole model' }] });
      }
      // The second part comes back garbled the first time it is asked for.
      if (n === 2) {return '{"steps": [';}
      const which = n === 1 ? 1 : n === 3 ? 2 : 3;
      return JSON.stringify(
        which === 1 ? part('Basecoat', '0:20') : which === 2 ? part('Shade', '4:10') : part('Highlight', '8:05', { finishedModelShowcase: [{ timestamp: '9:45', angle: 'Front', caption: 'Done' }] })
      );
    },
  });
  const progress: Array<string> = [];
  const asked: Array<unknown> = [];
  try {
    const guide = await extractGuideWithLocalModel({
      baseUrl: ollama.url,
      model: { name: 'big-vl:24b', thinks: false, sizeBytes: 15 * GB },
      filePath: longClip,
      source: { fileName: 'intercessor.mp4', mimeType: 'video/mp4', fileSize: 1 },
      because: '',
      captureStills: async (showcase, steps) => {
        asked.push(showcase, steps);
        return { images: [] };
      },
      transcribe: async () => [
        { seconds: 15, text: 'Start with the basecoat.' },
        { seconds: 250, text: 'Now the shade.' },
        { seconds: 480, text: 'Finally the highlight.' },
      ],
      onProgress: (message) => progress.push(message),
    });

    assert.equal(guide.title, 'Intercessor in blue');
    assert.equal(guide.faction.name, 'Ultramarines');
    assert.deepEqual(guide.steps.map((step) => `${step.stepNumber} ${step.timestamp} ${step.title}`), ['1 0:20 Basecoat', '2 4:10 Shade', '3 8:05 Highlight']);
    assert.deepEqual(guide.paints.map((paint) => paint.name), ['Macragge Blue'], 'the same paint from every part is one paint');
    // Moments found by looking for the finished model come first; one a part also named is not listed twice.
    assert.deepEqual(asked[0], [{ timestamp: '9:57', angle: 'Back', caption: 'Cloak' }, { timestamp: '9:45', angle: 'Front', caption: 'Whole model' }]);
    assert.equal((asked[1] as Array<object>).length, 3, 'every step goes to be photographed');

    // Three parts (the second asked for twice), a look for the finished model, and one last request.
    // Three parts, the finished model, what was painted, then the three parts gone through again.
    assert.equal(ollama.chats.length, 9);
    const times = (chat: ChatBody) =>
      chat.messages.flatMap((m) => (m.images ? [/at (\d+):(\d+)\.$/.exec(m.content)] : [])).map((at) => Number(at?.[1]) * 60 + Number(at?.[2]));
    const first = times(ollama.chats[0]);
    const last = times(ollama.chats[3]);
    assert.ok(first.length >= 8 && first.every((t) => t < 200), 'the first part sees only its own stretch of video, closely');
    assert.ok(last.every((t) => t >= 400 && t <= 600));
    const text = (chat: ChatBody) => chat.messages.at(-1)?.content ?? '';
    assert.match(text(ollama.chats[0]), /This is part 1 of 3 of the video, from 0:00 to 3:20/);
    assert.match(text(ollama.chats[0]), /Start with the basecoat/);
    assert.doesNotMatch(text(ollama.chats[0]), /Now the shade/);
    assert.match(text(ollama.chats[3]), /Steps written down from the earlier parts, so they are not repeated: Basecoat; Shade\./);
    // The look for the finished model sees the opening and the close, and no transcript.
    const looked = times(ollama.chats[4]);
    assert.equal(looked.length, 14);
    assert.ok(looked.every((t) => t <= 30 || t >= 468), `opening and close only: ${looked.join(',')}`);
    assert.match(text(ollama.chats[4]), /whole model fully painted/);
    assert.doesNotMatch(text(ollama.chats[4]), /Transcript:/);
    // The last request sees the whole transcript and what the parts found.
    assert.match(text(ollama.chats[5]), /The steps have been written down already: Basecoat; Shade; Highlight\./);
    assert.match(text(ollama.chats[5]), /Start with the basecoat[^]*Finally the highlight/);
    // The second look: the same parts again, each with the steps found so far and only its own stretch.
    assert.match(text(ollama.chats[6]), /One paint on one area is one step/);
    assert.match(text(ollama.chats[6]), /Every time you give must be one of the times you were shown\./);
    assert.match(text(ollama.chats[6]), /The guide written from this tutorial has 3 steps/);
    assert.match(text(ollama.chats[6]), /You are shown the video from 0:00 to 3:20 only/);
    assert.match(text(ollama.chats[8]), /Finally the highlight/);
    assert.doesNotMatch(text(ollama.chats[8]), /Start with the basecoat/);
    assert.deepEqual(progress.filter((m) => /^Reading part|^Working out|^Looking for/.test(m) && !/words so far/.test(m)), [
      'Reading part 1 of 3 on this computer with big-vl:24b...',
      'Reading part 2 of 3 on this computer with big-vl:24b...',
      'Reading part 3 of 3 on this computer with big-vl:24b...',
      'Looking for the finished model, on this computer with big-vl:24b...',
      'Working out what was painted, on this computer with big-vl:24b...',
    ]);
  } finally {
    await ollama.close();
  }
});

test('a part that cannot be read is left out with a note, and asking to be quick reads the whole video at once', { skip: !hasFfmpeg, timeout: 30_000 }, async () => {
  resetFrameCosts();
  const ollama = await fakeOllama({
    answer: (chat, n) => {
      const asked = (chat.format as { properties: object }).properties;
      if ('title' in asked) {return JSON.stringify({ ...GUIDE, steps: undefined });}
      // The look for the finished model fails too: the guide is made regardless.
      if ('finishedModelShowcase' in asked && !('steps' in asked)) {return { status: 500, error: 'boom' };}
      // The first part is garbled both times.
      if (n <= 2) {return 'not json';}
      return JSON.stringify({ paints: [], steps: [{ title: `Step from request ${n}`, section: 'x', timestamp: n === 3 ? '4:00' : '8:00', instruction: 'x', paintsUsed: [] }], finishedModelShowcase: [] });
    },
  });
  const warnings: Array<string> = [];
  const run = () =>
    extractGuideWithLocalModel({
      baseUrl: ollama.url, model: { name: 'm', thinks: false, sizeBytes: 6 * GB }, filePath: longClip,
      source: { fileName: 'a.mp4', mimeType: 'video/mp4', fileSize: 1 }, because: '',
      captureStills: async () => ({ images: [] }), transcribe: async () => null,
      onWarning: (message) => warnings.push(message),
    });
  try {
    const guide = await run();
    assert.equal(guide.steps.length, 2);
    assert.match(warnings[0], /^Part 1 of 3 \(0:00 to 3:20\) could not be read, so its steps are missing\./);

    process.env.LOCAL_MODEL_DETAIL = 'quick';
    const before = ollama.chats.length;
    await run();
    assert.equal(ollama.chats.length - before, 2, 'one request for the whole video, and one to go through it again');
  } finally {
    delete process.env.LOCAL_MODEL_DETAIL;
    await ollama.close();
  }
});

test('an instructor\'s tip is kept to a sentence or two, however much the model wrote', () => {
  assert.equal(shortTip('Two thin coats beat one thick coat.'), 'Two thin coats beat one thick coat.');
  assert.equal(shortTip('  Keep it   off the\nflat panels. '), 'Keep it off the flat panels.');
  assert.equal(shortTip(''), undefined);
  assert.equal(shortTip(undefined), undefined);

  const paragraph =
    'Keep the wash off the flat panels. If it pools, lift it with a clean damp brush before it dries. ' +
    'The instructor then goes on to explain at some length how the recesses should be approached from the top of the model downwards, ' +
    'working one armour plate at a time and never going back over an area that has started to dry.';
  assert.equal(shortTip(paragraph), 'Keep the wash off the flat panels. If it pools, lift it with a clean damp brush before it dries.');

  // One sentence too long by itself is cut at a word.
  const runOn = shortTip(`Remember ${'to keep the brush moving and '.repeat(20)}never stop`) ?? '';
  assert.ok(runOn.length <= 221 && runOn.endsWith('…') && !/\s…$/.test(runOn), runOn);
});

test('what the model would not name is filled in from what the file itself says', () => {
  assert.ok(isUnnamed('Unknown') && isUnnamed('unknown faction') && isUnnamed('') && isUnnamed('N/A') && isUnnamed(undefined) && isUnnamed('Not specified'));
  assert.ok(!isUnnamed('Stormcast Eternals') && !isUnnamed('Nonesuch Guard'));

  const source = {
    fileName: 'Citadel_Masterclass Ep.10 - Silver Armour with Blue Undertones.mp4',
    folderPath: 'Tutorials / Stormcast Eternals',
    instructorHint: 'Louise Sugden',
    libraryContext: 'Factions: Stormcast Eternals; Ultramarines\nModels: Liberator; Primaris Captain',
  };
  const settled = settleIdentity(
    { title: 'Unknown - Unknown', instructor: 'Unknown Instructor', model: { name: 'Unknown', scale: '32mm' }, faction: { name: 'Unknown' } },
    source
  );
  assert.equal(settled.title, 'Citadel Masterclass Ep.10 - Silver Armour with Blue Undertones');
  assert.equal(settled.instructor, 'Louise Sugden');
  // The folder names one faction the library already has: that is the faction.
  assert.equal(settled.faction?.name, 'Stormcast Eternals');
  // Nothing names a model the library has: the nameplate says what the video paints, from its title, never "Unknown".
  assert.deepEqual(settled.model, { name: 'Silver Armour with Blue Undertones', scale: '32mm' });

  // What the model did commit to is never overridden.
  const sure = settleIdentity(
    { title: 'Liberator - silver armour', instructor: 'Duncan Rhodes', model: { name: 'Liberator' }, faction: { name: 'Hammers of Sigmar' } },
    source
  );
  assert.deepEqual([sure.title, sure.instructor, sure.model?.name, sure.faction?.name], ['Liberator - silver armour', 'Duncan Rhodes', 'Liberator', 'Hammers of Sigmar']);

  // Two factions in the path is no evidence for either; with nothing to go on, a blank stays a blank.
  const torn = settleIdentity({ title: '', faction: { name: 'Unknown' } }, { ...source, folderPath: 'Stormcast Eternals vs Ultramarines' });
  assert.equal(torn.faction?.name, 'Unknown');
  assert.equal(torn.title, 'Citadel Masterclass Ep.10 - Silver Armour with Blue Undertones');
  assert.equal(settleIdentity({ instructor: 'Unknown' }, { fileName: 'a.mp4' }).instructor, 'Unknown');
});

test('a video\'s own subtitles are used when it carries them, and the transcript is kept for next time', { skip: !hasFfmpeg, timeout: 30_000 }, async () => {
  const srt = path.join(dir, 'subs.srt');
  fs.writeFileSync(
    srt,
    Array.from({ length: 6 }, (_, i) => `${i + 1}\n00:00:${String(i * 5).padStart(2, '0')},000 --> 00:00:${String(i * 5 + 4).padStart(2, '0')},000\n<i>Line ${i + 1}</i> of the tutorial.\n`).join('\n')
  );
  const subtitled = path.join(dir, 'subtitled.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', clip, '-i', srt, '-c', 'copy', '-c:s', 'mov_text', subtitled]);

  const lines = await readEmbeddedSubtitles(subtitled);
  assert.equal(lines?.length, 6);
  assert.deepEqual(lines?.[1], { seconds: 5, text: 'Line 2 of the tutorial.' });
  assert.equal(await readEmbeddedSubtitles(clip), null, 'a video without any is listened to instead');

  // With subtitles there is a transcript even where no speech-to-text tool is installed.
  process.env.BRUSHWORK_TRANSCRIPTS_DIR = path.join(dir, 'transcripts');
  process.env.WHISPER_CLI = path.join(dir, 'no-such-whisper');
  resetTranscriber();
  try {
    const first = await transcribeVideo(subtitled, { cacheKey: 'subtitled.mp4:1:auto', ffmpegPath: 'ffmpeg' });
    assert.equal(first?.length, 6);
    assert.equal(fs.readdirSync(path.join(dir, 'transcripts')).length, 1, 'kept for the next run');
    // The next run does not open the video at all: the file can even be gone.
    const again = await transcribeVideo(path.join(dir, 'gone.mp4'), { cacheKey: 'subtitled.mp4:1:auto' });
    assert.deepEqual(again, first);
    // Another video, or the same name at another size, is another transcript.
    assert.equal((await transcribeVideo(subtitled, { cacheKey: 'other.mp4:2:auto' }))?.length, 6);
    assert.equal(fs.readdirSync(path.join(dir, 'transcripts')).length, 2);
  } finally {
    delete process.env.BRUSHWORK_TRANSCRIPTS_DIR;
    delete process.env.WHISPER_CLI;
    resetTranscriber();
  }
});

const toldStep = (title: string, timestamp: string, instruction: string, paintsUsed: Array<string>, section = 'Armour') => ({ title, timestamp, instruction, paintsUsed, section });

test('a step told more than once is kept once, wherever in the guide the repeats are', () => {
  const steps = withoutRepeats([
    toldStep('Basecoat', '0:20', 'Two thin coats of blue over the armour.', ['Macragge Blue']),
    toldStep('Shade', '2:10', 'Wash the recesses.', ['Nuln Oil']),
    // A later part tells the basecoat again, more fully, under the same name.
    toldStep('Basecoat', '4:05', 'Two thin coats of blue over all the armour panels, letting each dry.', ['Macragge Blue']),
    toldStep('Edge highlight', '5:00', 'Sharpest edges only, with the side of the brush.', ['Calgar Blue']),
    // The model repeats itself outright, twice.
    toldStep('Edge highlight', '5:00', 'Sharpest edges only, with the side of the brush.', ['Calgar Blue']),
    toldStep('Highlight the edges', '5:02', 'Sharpest edges only, with the side of the brush.', ['Calgar Blue']),
    // The same name on another area with another paint is its own step.
    toldStep('Basecoat', '7:30', 'Leadbelcher over the gun casing.', ['Leadbelcher'], 'Weapon'),
    // And so is a second go at the same area with the same paint under another name, minutes on.
    toldStep('Second highlight', '9:10', 'A finer line on the very corners.', ['Calgar Blue']),
  ]);
  assert.deepEqual(steps.map((s) => `${s.timestamp} ${s.title} (${s.section})`), [
    '0:20 Basecoat (Armour)',
    '2:10 Shade (Armour)',
    '5:00 Edge highlight (Armour)',
    '7:30 Basecoat (Weapon)',
    '9:10 Second highlight (Armour)',
  ]);
  assert.match(steps[0].instruction ?? '', /letting each dry/, 'the fuller telling is kept, at the first one\'s place and time');
});

test('photos are taken clear of the cuts between shots', () => {
  const cuts = [20, 40, 41.5];
  assert.equal(awayFromCuts(10, cuts), 10, 'nowhere near a cut: left alone');
  // A cut is just ahead: stay in the shot being aimed at.
  assert.equal(awayFromCuts(19.5, cuts), 18.8);
  // A cut has only just happened: a little further into the new shot.
  assert.equal(awayFromCuts(20.4, cuts), 21.2);
  assert.equal(awayFromCuts(0.2, [0.5]), 0, 'never before the start');
  assert.equal(awayFromCuts(33, []), 33);

  assert.deepEqual(shotsWithin(cuts, 15, 45), [{ start: 15, end: 20 }, { start: 20, end: 40 }, { start: 40, end: 41.5 }, { start: 41.5, end: 45 }]);
  // The middles of the longest shots, in the order they come; a blink of a shot is passed over.
  assert.deepEqual(settledMoments(cuts, 0, 60, 2), [10, 30]);
  assert.deepEqual(settledMoments(cuts, 0, 60, 10), [10, 30, 50.8]);
  assert.equal(settledMoments([], 0, 60, 3), null, 'with too few shots to go by, nothing is claimed');

  // With the shots known, the finished model is looked for inside the longest of them.
  const many = Array.from({ length: 40 }, (_, i) => i * 15 + 7);
  const looked = showcaseTimes(600, many);
  assert.ok(looked.every((t) => t <= 48 || t >= 432), looked.join(','));
  assert.ok(looked.every((t) => many.every((cut) => Math.abs(cut - t) >= 1)), 'never on a cut');
  assert.equal(showcaseTimes(600, [300]).length, 14, 'without enough shots, the fixed points stand');
});

test('cuts are found in a real video in a moment', { skip: !hasFfmpeg, timeout: 30_000 }, async () => {
  const threeShots = path.join(dir, 'shots.mp4');
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=10',
    '-f', 'lavfi', '-i', 'smptebars=size=320x180:rate=10',
    '-f', 'lavfi', '-i', 'color=c=white:size=320x180:rate=10',
    '-filter_complex', '[0:v]trim=0:8,setpts=PTS-STARTPTS[a];[1:v]trim=0:8,setpts=PTS-STARTPTS[b];[2:v]trim=0:8,setpts=PTS-STARTPTS[c];[a][b][c]concat=n=3:v=1[v]',
    // Encoded the ordinary way, which starts a new keyframe at each cut.
    '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', threeShots,
  ]);
  const cuts = await detectCuts(threeShots);
  assert.deepEqual(cuts.map((cut) => Math.round(cut)), [8, 16]);

  // Around one moment the cut is found to the frame, however the video was encoded.
  const noKeyframes = path.join(dir, 'shots-plain.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', threeShots, '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '600', noKeyframes]);
  assert.deepEqual(await detectCuts(noKeyframes), [], 'no keyframes at the cuts: the quick look sees none');
  const near = await cutsNear(noKeyframes, 8.6);
  assert.equal(near.length, 1);
  assert.ok(Math.abs(near[0] - 8) < 0.25, `found at ${near[0]}`);
  assert.deepEqual(await cutsNear(noKeyframes, 4), [], 'and none where there is none');
  assert.deepEqual(await detectCuts(path.join(dir, 'no-such-video.mp4')), [], 'a video that cannot be read simply has no known cuts');
});

test('writing read off the screen is gathered once, and paint names are respelled the way the screen has them', () => {
  const texts = screenText([
    { onScreenText: ['BASE: MACRAGGE BLUE', '  Step 1 -  Basecoat ', 7, ''] },
    { onScreenText: ['base: macragge blue', 'Vallejo Bonewhite, thinned 2:1 with water', 'Stormcast Eternals'] },
    { onScreenText: 'not a list' },
  ]);
  assert.deepEqual(texts, ['BASE: MACRAGGE BLUE', 'Step 1 - Basecoat', 'Vallejo Bonewhite, thinned 2:1 with water', 'Stormcast Eternals']);

  // A transcript's spelling is put right from the caption, for any maker's paint.
  assert.equal(spelledAsOnScreen('Vallejo Bonewite', texts), 'Vallejo Bonewhite');
  assert.equal(spelledAsOnScreen('Macrag Blue', texts), 'Macragge Blue', 'and a caption in capitals is written as a name');
  // Already as on screen, nothing like anything on screen, or too short to tell: left alone.
  assert.equal(spelledAsOnScreen('macragge blue', texts), 'macragge blue');
  assert.equal(spelledAsOnScreen('Nuln Oil', texts), 'Nuln Oil');
  assert.equal(spelledAsOnScreen('Blue', texts), 'Blue');

  const joined = joinParts([
    {
      onScreenText: ['Vallejo Bonewhite'],
      paints: [{ name: 'Vallejo Bonewite', brand: 'Vallejo' }, { name: 'Nuln Oil', brand: 'Citadel' }],
      steps: [{ title: 'Bone', section: 'Skulls', timestamp: '0:30', instruction: 'Basecoat.', paintsUsed: ['Vallejo Bonewite'] }],
      finishedModelShowcase: [],
    },
  ]);
  assert.deepEqual(joined.paints?.[0], { name: 'Vallejo Bonewhite', brand: 'Vallejo', evidence: 'on-screen' });
  assert.deepEqual(joined.paints?.[1], { name: 'Nuln Oil', brand: 'Citadel' });
  assert.deepEqual(joined.steps?.[0].paintsUsed, ['Vallejo Bonewhite']);
});

const frame = (timestamp: string) => stepFrameImage(timestamp, 'data:image/jpeg;base64,AAAA');

test('a step photo that does not show the miniature is swapped for a nearby frame that does, or left out', { skip: !hasFfmpeg, timeout: 30_000 }, async () => {
  // Each frame it is shown in turn: the palette, then a miniature; a paint pot three times over;
  // a miniature; and a hand in the way with nothing clearer either side.
  const verdicts = [
    'palette or paint', 'miniature',
    'paint pot', 'paint pot', 'title or text', 'something else',
    'miniature',
    // The last step runs to the end of the video, so only two of its neighbours are within it.
    'hands or tools only', 'something else', 'palette or paint',
  ];
  const ollama = await fakeOllama({ answer: () => JSON.stringify({ shows: verdicts.shift() ?? 'miniature' }) });
  const finished = { id: 'frame_1', dataUrl: 'data:image/jpeg;base64,BBBB', caption: 'Front', source: 'video-frame' as const };
  try {
    const kept = await checkStepFrames(
      [finished, frame('0:05'), frame('0:15'), frame('0:25'), frame('0:30')],
      [{ timestamp: '0:05' }, { timestamp: '0:15' }, { timestamp: '0:25' }, { timestamp: '0:30' }],
      { model: { name: 'qwen3-vl:8b-instruct', thinks: false }, filePath: clip, duration: 40, baseUrl: ollama.url }
    );
    // The finished photo is not this check's business. The first step got a nearby frame,
    // the second (a paint pot, and nothing better) goes without, the third was fine as it
    // was, and the fourth is only doubtful, so it keeps the photo it had.
    assert.deepEqual(kept.map((image) => image.timestamp ?? image.caption), ['Front', '0:05', '0:25', '0:30']);
    assert.equal(kept[3].dataUrl, 'data:image/jpeg;base64,AAAA');
    assert.notEqual(kept[1].dataUrl, 'data:image/jpeg;base64,AAAA', 'a different frame, from a few seconds away');
    assert.ok(kept[1].dataUrl.length > 1000);
    assert.equal(kept[2].dataUrl, 'data:image/jpeg;base64,AAAA');
    assert.equal(ollama.chats.length, 10);
  } finally {
    await ollama.close();
  }
});

test('with whisper-server beside it, the speech model is loaded once and kept for the next command', { skip: process.platform === 'win32' }, async () => {
  const folder = fs.mkdtempSync(path.join(dir, 'whisper-kept-'));
  const cli = path.join(folder, 'whisper-cli');
  const server = path.join(folder, 'whisper-server');
  const log = path.join(folder, 'log.txt');
  // The one-clip program, which must not be needed while the server answers.
  fs.writeFileSync(cli, `#!/bin/sh\nif [ "$1" = "--help" ]; then exit 0; fi\necho cli >> "${log}"\nwhile [ $# -gt 0 ]; do if [ "$1" = "-of" ]; then out="$2"; fi; shift; done\necho "Go back." > "$out.txt"\n`);
  // A stand-in for whisper-server: "loads the model" as it starts, then answers clips. FAIL in the clip makes it die.
  fs.writeFileSync(
    server,
    `#!/usr/bin/env node
const http = require('node:http'); const fs = require('node:fs');
const args = process.argv.slice(2); const port = Number(args[args.indexOf('--port') + 1]);
fs.appendFileSync(${JSON.stringify(log)}, 'loaded ' + args.join(' ') + '\\n');
http.createServer((req, res) => {
  if (req.method !== 'POST') { res.end('ok'); return; }
  const parts = []; req.on('data', (part) => parts.push(part)); req.on('end', () => {
    const body = Buffer.concat(parts).toString('latin1');
    if (body.includes('FAIL')) { process.exit(3); }
    fs.appendFileSync(${JSON.stringify(log)}, 'heard ' + (body.includes('name="response_format"') ? 'json' : '?') + ' ' + (/RIFF[^\\r]*/.exec(body) || [''])[0] + '\\n');
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ text: ' [BLANK_AUDIO] Next step.\\n' }));
  });
}).listen(port, '127.0.0.1');
`
  );
  fs.chmodSync(cli, 0o755);
  fs.chmodSync(server, 0o755);
  const model = path.join(folder, 'speech-model.bin');
  fs.writeFileSync(model, 'model');
  process.env.WHISPER_CLI = cli;
  process.env.WHISPER_MODEL = model;
  resetTranscriber();
  try {
    assert.equal(findWhisperServer(cli), server, 'found beside whisper-cli');
    assert.equal(await hearClip(Buffer.from('RIFF one')), 'Next step.');
    assert.equal(await hearClip(Buffer.from('RIFF two')), 'Next step.');
    assert.equal(whisperServerRunning(), true);
    const lines = fs.readFileSync(log, 'utf8').trim().split('\n');
    assert.equal(lines.filter((line) => line.startsWith('loaded')).length, 1, 'the model was loaded once for both');
    assert.match(lines[0], new RegExp(`^loaded -m ${model} --host 127\\.0\\.0\\.1 --port \\d+ -l en -nt --prompt Next step\\. Go back\\.`));
    assert.deepEqual(lines.slice(1), ['heard json RIFF one', 'heard json RIFF two']);

    // The server dies under a clip: that command is still heard, by the one-clip program, and so are the rest.
    assert.equal(await hearClip(Buffer.from('RIFF FAIL')), 'Go back.');
    assert.equal(await hearClip(Buffer.from('RIFF four')), 'Go back.');
    assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').filter((line) => line === 'cli').length, 2);
    assert.equal(whisperServerRunning(), false);

    // Switched off by name, it is not looked for.
    process.env.WHISPER_SERVER = 'off';
    assert.equal(findWhisperServer(cli), null);
  } finally {
    delete process.env.WHISPER_CLI;
    delete process.env.WHISPER_MODEL;
    delete process.env.WHISPER_SERVER;
    resetTranscriber();
  }
});

test('a spoken command is heard by the whisper.cpp program, and its noise marks are dropped', { skip: process.platform === 'win32' }, async () => {
  // A stand-in program: it writes what it "heard" where it was told to, and records how it was asked.
  const program = path.join(dir, 'whisper-cli');
  const asked = path.join(dir, 'whisper-asked.txt');
  fs.writeFileSync(
    program,
    `#!/bin/sh\nif [ "$1" = "--help" ]; then exit 0; fi\necho "$@" > "${asked}"\nwhile [ $# -gt 0 ]; do if [ "$1" = "-of" ]; then out="$2"; fi; if [ "$1" = "-f" ]; then cp "$2" "${asked}.wav"; fi; shift; done\nprintf ' [BLANK_AUDIO]\\n Next step. (music)\\n' > "$out.txt"\n`
  );
  fs.chmodSync(program, 0o755);
  const model = path.join(dir, 'speech-model.bin');
  fs.writeFileSync(model, 'model');
  process.env.WHISPER_CLI = program;
  process.env.WHISPER_MODEL = model;
  resetTranscriber();
  try {
    assert.equal(await canHearCommands(), true);
    assert.equal(await hearClip(Buffer.from('RIFF....WAVE the sound')), 'Next step.');
    const how = fs.readFileSync(asked, 'utf8');
    assert.match(how, new RegExp(`-m ${model} -f \\S+clip\\.wav -l en --prompt Next step\\. Go back\\.`));
    assert.match(how, /-otxt -of \S+heard -np -nt/);
    assert.equal(fs.readFileSync(`${asked}.wav`, 'utf8'), 'RIFF....WAVE the sound', 'the clip it was sent');
  } finally {
    delete process.env.WHISPER_CLI;
    delete process.env.WHISPER_MODEL;
    resetTranscriber();
  }
  // With no such program there is no hearing, and the app says so rather than failing.
  process.env.WHISPER_CLI = path.join(dir, 'no-such-whisper');
  resetTranscriber();
  try {
    if (!(await canHearCommands())) {assert.equal(await hearClip(Buffer.from('x')), null);}
  } finally {
    delete process.env.WHISPER_CLI;
    resetTranscriber();
  }
});

test('two steps with the same paint on the same area are kept apart unless they are one action told twice', () => {
  const steps = withoutRepeats([
    toldStep('Basecoat the cloak', '2:00', 'Two thin coats of red over the whole cloak, keeping it smooth.', ['Mephiston Red'], 'Cloak'),
    // Another action with the same paint, less than a minute on: its own step.
    toldStep('Glaze the folds', '2:50', 'Thin the red right down and draw it into the deepest folds for shadow.', ['Mephiston Red'], 'Cloak'),
    // The glaze told again in much the same words under another name: one step.
    toldStep('Glazing', '3:10', 'Thin the red right down and draw it into the folds, building the shadow slowly.', ['Mephiston Red'], 'Cloak'),
    toldStep('Edge highlight', '5:00', 'Sharpest edges only.', ['Calgar Blue']),
    // The same name, area and paint twenty minutes on: the painter has come back to it.
    toldStep('Edge highlight', '25:00', 'The same again on the second marine, a little brighter.', ['Calgar Blue']),
  ]);
  assert.deepEqual(steps.map((s) => `${s.timestamp} ${s.title}`), [
    '2:00 Basecoat the cloak', '2:50 Glaze the folds', '5:00 Edge highlight', '25:00 Edge highlight',
  ]);
});
