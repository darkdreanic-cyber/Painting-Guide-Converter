import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { resetModelState } from '../src/services/geminiModels.ts';
import { extractGuideFromFramesWithGemini, framesToSend, resetHeldFramesAnswers, NoTranscriptError, TRANSCRIPT_CHARS, TRANSCRIPT_TRIMMED } from './geminiFrames.ts';
import type { FramesGeminiClient } from './geminiFrames.ts';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork-frames-'));
const clip = path.join(dir, 'clip.mp4');
if (hasFfmpeg) {
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=duration=40:size=640x360:rate=5', '-c:v', 'libx264', '-preset', 'ultrafast', clip]);
}

const GUIDE = {
  title: 'Intercessor in blue',
  instructor: 'Duncan',
  model: { name: 'Intercessor' },
  faction: { name: 'Ultramarines' },
  paints: [{ name: 'Macragge Blue', brand: 'Citadel', areaApplied: 'Armour', evidence: 'spoken' }],
  steps: [{ title: 'Basecoat', instruction: 'Two thin coats.', paintsUsed: ['Macragge Blue'], timestamp: '0:11', photoTimestamp: '0:20' }],
  finishedModelShowcase: [{ timestamp: '0:31', angle: 'Front', caption: 'Finished' }],
};

type Sent = Parameters<FramesGeminiClient['interactions']['create']>[0];

test('how many frames are worth sending', () => {
  assert.equal(framesToSend(60), 24);
  assert.equal(framesToSend(400), 40);
  assert.equal(framesToSend(600), 60);
  // A long video keeps one frame for every half minute, up to two hours' worth.
  assert.equal(framesToSend(3600), 120);
  assert.equal(framesToSend(5400), 180);
  assert.equal(framesToSend(4 * 3600), 240);
});

test('Gemini is sent frames with their times and the transcript, in place of the video', { skip: !hasFfmpeg, timeout: 30_000 }, async () => {
  resetModelState();
  const sent: Array<Sent> = [];
  const ai: FramesGeminiClient = {
    interactions: {
      create: async (request) => {
        sent.push(request);
        return { output_text: JSON.stringify(GUIDE) };
      },
    },
  };
  const warnings: Array<string> = [];
  const captured: Array<unknown> = [];
  const guide = await extractGuideFromFramesWithGemini({
    ai,
    model: 'm',
    onModelReplaced: () => {},
    whereToFixKey: '',
    filePath: clip,
    source: { fileName: 'intercessor.mp4', mimeType: 'video/mp4', fileSize: 1, libraryContext: 'Factions: Ultramarines' },
    captureStills: async (showcase, steps) => {
      captured.push(showcase, steps);
      return { images: [] };
    },
    transcribe: async () => [{ seconds: 2, text: 'Hi, I am Duncan.' }, { seconds: 11, text: 'Basecoat with Macragge Blue.' }],
    onWarning: (message) => warnings.push(message),
  });

  assert.equal(guide.title, 'Intercessor in blue');
  assert.deepEqual(guide.tags.filter((tag) => /model$/.test(tag)), [], 'made by the main model: no stand-in mark');
  assert.deepEqual(captured, [GUIDE.finishedModelShowcase, GUIDE.steps], 'photos are taken from the video as usual');

  const [request] = sent;
  const images = request.input.filter((part) => part.type === 'image');
  const texts = request.input.flatMap((part) => (part.type === 'text' ? [part.text] : []));
  assert.equal(images.length, 24);
  assert.equal(texts[0], 'Frame 1 of 24, at 0:00.');
  assert.equal(request.input[1].type, 'image', 'each picture right after its own time');
  assert.match(texts.at(-1) ?? '', /Transcript:\n\[0:02\] Hi, I am Duncan\. Basecoat with Macragge Blue\./);
  assert.match(texts.at(-1) ?? '', /Factions: Ultramarines/);
  assert.match(request.system_instruction, /cannot play the video/);
  assert.equal(request.input.some((part) => (part as { type: string }).type === 'video'), false);
  assert.match(warnings.at(-1) ?? '', /from a transcript and 24 frames, not the whole video/);
});

test('with nothing said to send, it says so, so that the video itself can be sent instead', { skip: !hasFfmpeg, timeout: 30_000 }, async () => {
  let asked = 0;
  await assert.rejects(
    extractGuideFromFramesWithGemini({
      ai: { interactions: { create: async () => {
        asked += 1;
        return { output_text: '{}' };
      } } },
      model: 'm', onModelReplaced: () => {}, whereToFixKey: '', filePath: clip,
      source: { fileName: 'a.mp4', mimeType: 'video/mp4', fileSize: 1 },
      captureStills: async () => ({ images: [] }),
      transcribe: async () => null,
    }),
    NoTranscriptError
  );
  assert.equal(asked, 0, 'no request is spent on frames alone');
});

/** What Gemini is sent, and what is said about it, for a transcript of so many half-minute stretches. */
const read = async (lines: number) => {
  const sent: Array<Sent> = [];
  const warnings: Array<string> = [];
  await extractGuideFromFramesWithGemini({
    ai: { interactions: { create: async (request) => (sent.push(request), { output_text: JSON.stringify(GUIDE) }) } },
    model: 'm',
    onModelReplaced: () => {},
    whereToFixKey: '',
    filePath: clip,
    source: { fileName: 'long.mp4', mimeType: 'video/mp4', fileSize: 1 },
    captureStills: async () => ({ images: [] }),
    // Each line is a stretch of its own, half a minute apart, ending in a word to look for.
    transcribe: async () => Array.from({ length: lines }, (_, i) => ({ seconds: i * 30, text: `${'word '.repeat(70)}end${i}.` })),
    onWarning: (message) => warnings.push(message),
  });
  const text = sent[0].input.flatMap((part) => (part.type === 'text' ? [part.text] : [])).at(-1) ?? '';
  return { text, warnings };
};

test('a long transcript is sent whole, and one too long even for that is said to have been cut', { skip: !hasFfmpeg, timeout: 30_000 }, async () => {
  resetModelState();
  // An hour and a half of talk: far past the old limit of 60,000 characters, and all of it goes.
  const long = await read(180);
  assert.ok(long.text.length > 60_000 && long.text.length < TRANSCRIPT_CHARS);
  assert.match(long.text, /end0\./);
  assert.match(long.text, /end179\./);
  assert.ok(!long.warnings.includes(TRANSCRIPT_TRIMMED));

  const endless = await read(1000);
  assert.ok(endless.text.length < TRANSCRIPT_CHARS + 2000);
  assert.ok(endless.warnings.includes(TRANSCRIPT_TRIMMED), 'cut, and said so');
});

test('the frames are gone through a second time, by the model chosen for it or else by the writer', { skip: !hasFfmpeg, timeout: 30_000 }, async () => {
  const lenses = { title: 'Lenses', section: 'Lenses', instruction: 'Dot the lenses with Mephiston Red.', paintsUsed: ['Mephiston Red'], timestamp: '0:25', photoTimestamp: '0:26' };
  const make = async (missing: Array<string>) => {
    resetModelState();
    const asked: Array<string> = [];
    const warnings: Array<string> = [];
    const guide = await extractGuideFromFramesWithGemini({
      ai: { interactions: { create: async (request) => {
        const secondLook = request.system_instruction.startsWith('You are checking');
        asked.push(`${secondLook ? 'check' : 'write'} ${request.model}`);
        if (missing.includes(request.model)) {throw new Error(`models/${request.model} is not found`);}
        return { output_text: JSON.stringify(secondLook ? { missed: [{ after: 1, step: lenses }], merged: [], newPaints: [] } : GUIDE) };
      } } },
      model: 'm', standIns: [], secondLookModel: 'checker', modelsChosenUnder: 'Gemini models',
      onModelReplaced: () => {}, whereToFixKey: '', filePath: clip,
      source: { fileName: 'twice.mp4', mimeType: 'video/mp4', fileSize: 1 },
      captureStills: async () => ({ images: [] }),
      transcribe: async () => [{ seconds: 11, text: 'Basecoat with Macragge Blue.' }],
      onWarning: (message) => warnings.push(message),
    });
    return { asked, warnings, guide };
  };

  const chosen = await make([]);
  assert.deepEqual(chosen.asked, ['write m', 'check checker']);
  assert.deepEqual(chosen.guide.steps.map((step) => step.title), ['Basecoat', 'Lenses'], 'what the second look found is in the guide');
  assert.ok(chosen.warnings.includes('A second look added 1 step: read them against the video.'));

  // The model chosen for the second look is not there: the writer makes it, and a note says why.
  const fallen = await make(['checker']);
  assert.deepEqual(fallen.asked, ['write m', 'check checker', 'check m']);
  assert.equal(fallen.guide.steps.length, 2);
  assert.ok(fallen.warnings.some((note) => /“checker” is not a model this API key can use, so “m” did the work\. Choose another under Gemini models/.test(note)));
});

test('a second look the frames could not have is come back for, from the answer already given', { skip: !hasFfmpeg, timeout: 30_000 }, async () => {
  resetModelState();
  resetHeldFramesAnswers();
  const asked: Array<string> = [];
  // The connection drops as the second look is asked for.
  let busy = true;
  const make = () =>
    extractGuideFromFramesWithGemini({
      ai: { interactions: { create: async (request) => {
        const secondLook = request.system_instruction.startsWith('You are checking');
        asked.push(secondLook ? 'check' : 'write');
        if (secondLook && busy) {throw new Error('fetch failed');}
        return { output_text: JSON.stringify(secondLook ? { missed: [], merged: [], newPaints: [] } : GUIDE) };
      } } },
      model: 'm', standIns: [], resumeKey: 'local:frames', onModelReplaced: () => {}, whereToFixKey: '', filePath: clip,
      source: { fileName: 'again.mp4', mimeType: 'video/mp4', fileSize: 1 },
      captureStills: async () => ({ images: [] }),
      transcribe: async () => [{ seconds: 11, text: 'Basecoat with Macragge Blue.' }],
    });
  await assert.rejects(make());
  assert.equal(asked[0], 'write');
  assert.ok(asked.includes('check'));

  busy = false;
  asked.length = 0;
  const guide = await make();
  assert.equal(guide.title, 'Intercessor in blue');
  assert.deepEqual(asked, ['check'], 'the guide is not written again');

  // Its work done, the answer is not kept.
  asked.length = 0;
  await make();
  assert.deepEqual(asked, ['write', 'check']);
});
