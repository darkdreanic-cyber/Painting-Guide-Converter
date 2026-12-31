import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGuideWithGemini } from './geminiExtraction.ts';
import type { GeminiClient } from './geminiExtraction.ts';
import { applySecondPass, SECOND_PASS_SCHEMA, SECOND_PASS_SKIPPED, secondPassNote, secondPassPrompt, withSecondPass } from './secondPass.ts';

const step = (timestamp: string, title: string, paintsUsed: Array<string>, section = 'Armour', instruction = `${title} with ${paintsUsed.join(' and ')} over the ${section.toLowerCase()}.`) =>
  ({ stepNumber: 0, section, title, timestamp, photoTimestamp: timestamp, instruction, paintsUsed });

const FIRST = {
  title: 'Blue Marine',
  paints: [{ name: 'Macragge Blue' }, { name: 'Nuln Oil' }, { name: 'Calgar Blue' }, { name: 'Retributor Armour' }],
  steps: [
    step('0:30', 'Basecoat', ['Macragge Blue']),
    step('2:10', 'Shade', ['Nuln Oil']),
    // Two paints on two areas, written as one step.
    step('4:00', 'Highlights and trim', ['Calgar Blue', 'Retributor Armour']),
    step('9:00', 'Base rim', ['Abaddon Black'], 'Base'),
  ],
};
const titles = (guide: { steps?: Array<{ stepNumber?: number; timestamp?: string; title?: string }> }) =>
  (guide.steps ?? []).map((each) => `${each.stepNumber}. ${each.timestamp} ${each.title}`);

test('a step the second look finds missing is added where it falls in the video', () => {
  const { guide, added, split } = applySecondPass(FIRST, {
    // One placed by the step it follows, one before the first, and one with no place given, which goes by its time.
    missed: [
      { after: 3, step: step('6:15', 'Lenses', ['Mephiston Red'], 'Lenses') },
      { after: 0, step: step('0:05', 'Prime', ['Chaos Black'], 'Priming') },
      { step: step('3:00', 'Tidy the edges', ['Macragge Blue']) },
    ],
    merged: [],
    newPaints: [{ name: 'Mephiston Red', brand: 'Citadel' }, { name: 'macragge blue' }],
  });
  assert.deepEqual([added, split], [3, 0]);
  assert.deepEqual(titles(guide), [
    '1. 0:05 Prime', '2. 0:30 Basecoat', '3. 2:10 Shade', '4. 3:00 Tidy the edges', '5. 4:00 Highlights and trim', '6. 6:15 Lenses', '7. 9:00 Base rim',
  ]);
  // Its paint joins the list once; one the guide already has is not listed twice.
  assert.deepEqual(guide.paints?.map((paint) => paint.name), ['Macragge Blue', 'Nuln Oil', 'Calgar Blue', 'Retributor Armour', 'Mephiston Red']);
});

test('a step that holds two is made two, each one paint on one area, in its place', () => {
  const { guide, added, split } = applySecondPass(FIRST, {
    // A step missed just after the merged one goes after its parts.
    missed: [{ after: 3, step: step('6:15', 'Lenses', ['Mephiston Red'], 'Lenses') }],
    merged: [{
      stepNumber: 3,
      steps: [
        // One without a section or a time of its own.
        { title: 'Edge highlight', instruction: 'Sharpest edges only, with the side of the brush.', paintsUsed: ['Calgar Blue'] },
        { ...step('5:20', 'Gold trim', ['Retributor Armour'], 'Trim') },
      ],
    }],
    newPaints: [],
  });
  assert.deepEqual([added, split], [1, 1]);
  assert.deepEqual(titles(guide), ['1. 0:30 Basecoat', '2. 2:10 Shade', '3. 4:00 Edge highlight', '4. 5:20 Gold trim', '5. 6:15 Lenses', '6. 9:00 Base rim']);
  assert.equal(guide.steps?.[2].section, 'Armour', 'a part keeps the whole step\'s area unless it names its own');
  assert.equal(guide.steps?.[3].section, 'Trim');
  assert.deepEqual(guide.steps?.map((each) => each.paintsUsed?.length), [1, 1, 1, 1, 1, 1]);
});

test('a complete guide comes back from the second look unchanged', async () => {
  const firstJson = JSON.stringify(FIRST);
  const empty = JSON.stringify({ missed: [], merged: [], newPaints: [] });
  const notes: Array<string> = [];
  assert.equal(await withSecondPass(firstJson, async () => empty, { onWarning: (note) => notes.push(note) }), firstJson);
  assert.deepEqual(notes, [], 'nothing is said when nothing was found');
  assert.deepEqual(applySecondPass(FIRST, { missed: [], merged: [], newPaints: [] }).guide.steps?.length, 4);
});

test('a second look that answers badly changes nothing', () => {
  const unchanged = (review: unknown) => assert.deepEqual(titles(applySecondPass(FIRST, review).guide), titles(applySecondPass(FIRST, {}).guide));
  unchanged(null);
  unchanged('nonsense');
  // The whole guide sent back as "missing": every step is already there.
  unchanged({ missed: FIRST.steps.map((each, i) => ({ after: i, step: each })) });
  // The same step under its name a few seconds out, and steps with nothing in them.
  unchanged({ missed: [{ after: 2, step: { ...step('2:18', 'shade', ['Nuln Oil']), instruction: 'Wash all the recesses.' } }, { after: 1, step: { title: 'Untold' } }, null, { after: 1 }] });
  // A split that names no such step, or does not divide it.
  unchanged({ merged: [{ stepNumber: 40, steps: [step('1:00', 'A', ['x']), step('1:10', 'B', ['y'])] }, { stepNumber: 1, steps: [step('0:30', 'Basecoat again', ['Macragge Blue'])] }] });
  // New paints alone, with no step that uses them.
  assert.equal(applySecondPass(FIRST, { newPaints: [{ name: 'Stray' }] }).guide.paints?.length, 4);
});

test('the second look is given the steps and paints found so far', () => {
  const prompt = secondPassPrompt(FIRST);
  assert.match(prompt, /has 4 steps/);
  assert.match(prompt, /3\. \[4:00\] Armour \| Highlights and trim \| paints: Calgar Blue, Retributor Armour \|/);
  assert.match(prompt, /Its paints: Macragge Blue, Nuln Oil, Calgar Blue, Retributor Armour\./);
  assert.deepEqual(SECOND_PASS_SCHEMA.required, ['missed', 'merged', 'newPaints']);
});

test('a second look that fails leaves the guide as first written, with a note; a cancelled one stops', async () => {
  const firstJson = JSON.stringify(FIRST);
  const warnings: Array<string> = [];
  const quiet = console.warn;
  console.warn = () => {};
  try {
    for (const ask of [async () => { throw new Error('503 overloaded'); }, async () => '{not json', async () => undefined]) {
      assert.equal(await withSecondPass(firstJson, ask, { onWarning: (message) => warnings.push(message) }), firstJson);
    }
  } finally {
    console.warn = quiet;
  }
  assert.deepEqual(warnings, [SECOND_PASS_SKIPPED, SECOND_PASS_SKIPPED, SECOND_PASS_SKIPPED]);

  const cancelled = AbortSignal.abort();
  await assert.rejects(withSecondPass(firstJson, async () => { throw new Error('stopped'); }, { signal: cancelled }), /stopped/);
});

test('a video is gone through twice, and the guide has what the second look found', async () => {
  const asked: Array<{ system: string; text: string; video: unknown }> = [];
  const review = {
    missed: [{ after: 3, step: step('6:15', 'Lenses', ['Mephiston Red'], 'Lenses') }],
    merged: [{ stepNumber: 3, steps: [step('4:00', 'Edge highlight', ['Calgar Blue']), step('5:20', 'Gold trim', ['Retributor Armour'], 'Trim')] }],
    newPaints: [{ name: 'Mephiston Red', brand: 'Citadel', finish: 'Matte', hexColor: '#9A1115', areaApplied: 'Lenses' }],
  };
  const ai: GeminiClient = {
    files: { upload: async () => ({}), get: async () => ({}), delete: async () => ({}) },
    interactions: {
      create: async (request) => {
        const last = request.input.at(-1) as { text?: string };
        asked.push({ system: request.system_instruction, text: last.text ?? '', video: request.input[0] });
        return { output_text: JSON.stringify(asked.length === 1 ? FIRST : review) };
      },
    },
  };
  const stages: Array<string | undefined> = [];
  const said: Array<string> = [];
  const photographed: Array<unknown> = [];
  const guide = await extractGuideWithGemini({
    ai, model: 'm', onModelReplaced: () => {}, whereToFixKey: '',
    source: { fileName: 'marine.mp4', mimeType: 'video/mp4', fileSize: 9 },
    video: { mimeType: 'video/mp4', data: 'abc' },
    captureStills: async (_showcase, steps) => {
      photographed.push(steps);
      return { images: [] };
    },
    onProgress: (_message, stage) => stages.push(stage),
    onWarning: (note) => said.push(note),
  });
  assert.equal(asked.length, 2);
  assert.deepEqual(said, ['A second look added 1 step and split 1: read them against the video.']);
  assert.match(asked[1].system, /One paint on one area is one step/);
  assert.match(asked[1].text, /has 4 steps/);
  assert.deepEqual(asked[1].video, asked[0].video, 'the same video, looked at again');
  assert.deepEqual(stages.filter(Boolean), ['extract', 'check', 'photos']);
  assert.deepEqual(guide.steps.map((each) => `${each.stepNumber}. ${each.title}`), [
    '1. Basecoat', '2. Shade', '3. Edge highlight', '4. Gold trim', '5. Lenses', '6. Base rim',
  ]);
  // Photos are taken for the steps as they stand after the second look.
  assert.equal((photographed[0] as Array<unknown>).length, 6);
  assert.ok(guide.paints.some((paint) => paint.name === 'Mephiston Red'));
});

test('what the second look changed is said in a line, leaving out the half that is nothing', () => {
  assert.equal(secondPassNote(3, 1), 'A second look added 3 steps and split 1: read them against the video.');
  assert.equal(secondPassNote(1, 0), 'A second look added 1 step: read them against the video.');
  assert.equal(secondPassNote(0, 2), 'A second look split 2: read them against the video.');
  assert.equal(secondPassNote(0, 0), null);
});

test('a look at one part of a video can hand over its count in place of its note', async () => {
  const notes: Array<string> = [];
  const counted: Array<[number, number]> = [];
  const review = JSON.stringify({ missed: [{ after: 3, step: step('6:15', 'Lenses', ['Mephiston Red'], 'Lenses') }], merged: [], newPaints: [] });
  await withSecondPass(JSON.stringify(FIRST), async () => review, { onWarning: (note) => notes.push(note), onChanged: (added, split) => counted.push([added, split]) });
  assert.deepEqual(counted, [[1, 0]]);
  assert.deepEqual(notes, [], 'whoever counts says it once for the whole video');
});
