import test from 'node:test';
import { GeminiBusyError, GeminiRateLimitError } from '../services/geminiRetry';
import { recipesOf } from './recipes';
import { isAppTag } from './reviewNotes';
import assert from 'node:assert/strict';
import type { ExtractionJob, ExtractionStage, PaintingGuide } from '../types/paintingGuide';
import {
  findExistingGuide,
  formatEta,
  isAlreadyQueued,
  isLikelyVideoFile,
  enterStage,
  plannedStages,
  retryDelayMs,
  summarizeQueue,
} from './extractionQueue';
import {
  alternateImage,
  buildGuideFromModelJson,
  buildShowcaseCandidates,
  buildSpareCandidates,
  GUIDE_EXTRACTION_SCHEMA,
  SYSTEM_INSTRUCTION,
  describeGeminiError,
  isAlternateImage,
  isModelNotFoundError,
  isRetryableErrorMessage,
  isWorthRetrying,
  PassingFailure,
  isSpareImage,
  promotedSpareId,
  spareImage,
} from '../services/guideExtraction';
import { buildShoppingList, formatShoppingList } from './paintShopping';
import {
  extractPaintCatalog,
  filterGuides,
  needsReview,
  parseTimestampToSeconds,
  REVIEW_TAG,
  withReviewFlag,
} from './guideDb';

const modelJson = JSON.stringify({
  title: 'Ultramarine Intercessor',
  instructor: 'Tester',
  model: { name: 'Intercessor', unitType: 'Infantry', scale: '28mm', gameSystem: 'Warhammer 40,000' },
  faction: { name: 'Ultramarines', colorSchemeSummary: 'Blue and gold' },
  metadata: { difficulty: 'Beginner', primer: 'Black', brushesAndTools: ['Size 1'], techniques: ['Layering'] },
  paints: [
    { name: 'Macragge Blue', brand: 'Citadel', finish: 'Matte', hexColor: '0d407f', areaApplied: 'Armor' },
    { name: 'Retributor Armour', brand: 'Citadel', finish: 'Metallic', hexColor: '#C39E5A', areaApplied: 'Trim' },
  ],
  steps: [
    { stepNumber: 7, section: 'Armor', title: 'Basecoat', instruction: 'Two thin coats.', paintsUsed: ['Macragge Blue'] },
    { stepNumber: 9, section: 'Trim', title: 'Gold', instruction: 'Pick out the trim.', paintsUsed: ['Retributor Armour'] },
  ],
  finishedModelShowcase: [{ timestamp: '0:04', angle: 'Front', caption: 'Front view' }],
  tags: ['blue'],
});

function makeGuide(overrides: Partial<PaintingGuide['sourceVideo']> = {}, id = 'g1'): PaintingGuide {
  const guide = buildGuideFromModelJson(
    modelJson,
    { fileName: 'armor.mp4', mimeType: 'video/mp4', fileSize: 1000, ...overrides },
    []
  );
  return { ...guide, id, sourceVideo: { ...guide.sourceVideo, ...overrides } };
}

test('model JSON becomes a clean guide', () => {
  const guide = buildGuideFromModelJson(
    modelJson,
    { fileName: 'armor.mp4', mimeType: 'video/mp4', fileSize: 1234, folderPath: 'Tutorials', driveFileId: 'drive123' },
    []
  );
  assert.equal(guide.title, 'Ultramarine Intercessor');
  assert.deepEqual(guide.steps.map((s) => s.stepNumber), [1, 2], 'steps are renumbered from 1');
  assert.equal(guide.paints[0].hexColor.toUpperCase(), '#31437B', 'hex colours are normalised');
  assert.equal(guide.sourceVideo.sizeBytes, 1234);
  assert.equal(guide.sourceVideo.driveFileId, 'drive123');
  assert.equal(guide.finishedImages.length, 0);
});

test('sparse model JSON falls back to safe defaults instead of throwing', () => {
  const guide = buildGuideFromModelJson(
    JSON.stringify({ paints: 'nope', steps: null }),
    { fileName: 'My Video.mp4', mimeType: 'video/mp4', fileSize: 1, instructorHint: 'Duncan' },
    []
  );
  assert.equal(guide.title, 'My Video');
  assert.equal(guide.instructor, 'Duncan');
  assert.deepEqual(guide.paints, []);
  assert.deepEqual(guide.steps, []);
  assert.throws(() => buildGuideFromModelJson('not json', { fileName: 'x', mimeType: 'video/mp4', fileSize: 1 }, []));
});

test('showcase timestamps are kept within the video, capped at six, and fall back to a closing frame', () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ timestamp: `0:0${i}`, angle: 'Front', caption: 'c' }));
  assert.equal(buildShowcaseCandidates(many, 60).length, 6);
  // Ones that cannot be read do not use up the six.
  assert.equal(buildShowcaseCandidates([{ timestamp: 'soon' }, null, { timestamp: '9:99:99:99x' }, ...many], 60).length, 6);
  assert.equal(buildShowcaseCandidates([{ timestamp: '1:00', angle: '', caption: '' }], 60)[0].seconds, 59.5);
  // A moment after the end was never in the video: the closing shot is looked for instead of the end card.
  const pastTheEnd = buildShowcaseCandidates([{ timestamp: '5:00', angle: '', caption: '' }], 100);
  assert.deepEqual(pastTheEnd.map((c) => c.seconds), [92]);
  const fallback = buildShowcaseCandidates([{ timestamp: 'at the end' }], 100);
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].seconds, 92);
  assert.deepEqual(buildShowcaseCandidates(undefined, null), []);
});

test('timestamps written loosely by a model still parse', () => {
  assert.equal(parseTimestampToSeconds('1:20-1:35'), 80);
  assert.equal(parseTimestampToSeconds('[02:05]'), 125);
  assert.equal(parseTimestampToSeconds('95s'), 95);
  assert.equal(parseTimestampToSeconds('~0:07.5'), 7.5);
  assert.equal(parseTimestampToSeconds('near the end'), null);
  assert.equal(parseTimestampToSeconds(''), null);
  // A time written as a clock is taken before another number beside it.
  assert.equal(parseTimestampToSeconds('Frame 12 of 40, at 4:35'), 275);
  assert.equal(parseTimestampToSeconds('Part 2, 1:02:05'), 3725);
  // Time spelt out.
  assert.equal(parseTimestampToSeconds('4m35s'), 275);
  assert.equal(parseTimestampToSeconds('4 min 35 sec'), 275);
  assert.equal(parseTimestampToSeconds('1h 2m 5s'), 3725);
  assert.equal(parseTimestampToSeconds('12 minutes in'), 720);
  assert.equal(parseTimestampToSeconds('12 models'), 12);
});

const err = (status: number, body = '') =>
  Object.assign(new Error(`${status} API error occurred`), { status, body });

test('Gemini errors are translated and classified', () => {
  const where = 'Check the key.';
  assert.match(describeGeminiError(err(400, '{"error":{"message":"API key not valid. Please pass a valid API key."}}'), 'm', where).message, /rejected the API key.*Check the key/);
  assert.match(describeGeminiError(err(404), 'gemini-x', where).message, /"gemini-x" is not available/);
  assert.match(describeGeminiError(err(429), 'm', where).message, /rate limit/i);
  assert.match(describeGeminiError(err(503), 'm', where).message, /not answering at the moment/);
  assert.match(describeGeminiError(err(400, '{"error":{"message":"Unsupported video codec"}}'), 'm', where).message, /Unsupported video codec/);
  const abort = Object.assign(new Error('x'), { name: 'AbortError' });
  assert.equal(describeGeminiError(abort, 'm', where), abort, 'cancellation passes through untouched');

  assert.ok(isModelNotFoundError(err(404)));
  assert.ok(!isModelNotFoundError(err(400, 'API key not valid')));
  assert.ok(isRetryableErrorMessage('Gemini rate limit reached (429).'));
  assert.ok(isRetryableErrorMessage('Gemini is temporarily unavailable (503).'));
  assert.ok(!isRetryableErrorMessage('Gemini rejected the API key.'));
  assert.ok(!isRetryableErrorMessage('Gemini could not process this video file format.'));
});

test('duplicate detection matches Drive ids, or local name plus exact size', () => {
  const drive = makeGuide({ driveFileId: 'abc', fileName: 'a.mp4' }, 'g-drive');
  const local = makeGuide({ fileName: 'Armor.MP4', sizeBytes: 500 }, 'g-local');
  const guides = [drive, local];
  assert.equal(findExistingGuide(guides, { driveFileId: 'abc', fileName: 'renamed.mp4' })?.id, 'g-drive');
  assert.equal(findExistingGuide(guides, { driveFileId: 'zzz', fileName: 'a.mp4' }), undefined);
  assert.equal(findExistingGuide(guides, { fileName: 'armor.mp4', sizeBytes: 500 })?.id, 'g-local');
  assert.equal(findExistingGuide(guides, { fileName: 'armor.mp4', sizeBytes: 501 }), undefined, 'same name, different file');
  assert.equal(findExistingGuide(guides, { fileName: 'a.mp4', sizeBytes: 1000 }), undefined, 'local file never matches a Drive guide');

  const jobs: Array<ExtractionJob> = [
    { id: '1', fileName: 'x.mp4', sizeBytes: 5, status: 'queued', message: '' },
    { id: '2', fileName: 'y.mp4', sizeBytes: 5, status: 'error', message: '' },
    { id: '3', fileId: 'abc', fileName: 'd.mp4', status: 'analyzing', message: '' },
  ];
  assert.ok(isAlreadyQueued(jobs, { fileName: 'X.mp4', sizeBytes: 5 }));
  assert.ok(!isAlreadyQueued(jobs, { fileName: 'y.mp4', sizeBytes: 5 }), 'a failed job does not block re-adding');
  assert.ok(isAlreadyQueued(jobs, { driveFileId: 'abc', fileName: 'other' }));
});

test('queue summary counts states and estimates time from finished jobs', () => {
  const now = 1_000_000;
  const jobs: Array<ExtractionJob> = [
    { id: '1', fileName: 'a', status: 'completed', message: '', startedAt: now - 300_000, finishedAt: now - 180_000 },
    { id: '2', fileName: 'b', status: 'error', message: '' },
    { id: '3', fileName: 'c', status: 'cancelled', message: '' },
    { id: '4', fileName: 'd', status: 'analyzing', message: '', startedAt: now - 30_000 },
    { id: '5', fileName: 'e', status: 'queued', message: '' },
  ];
  const s = summarizeQueue(jobs, now);
  assert.deepEqual([s.total, s.completed, s.failed, s.cancelled, s.remaining], [5, 1, 1, 1, 2]);
  assert.equal(s.fraction, 0.6);
  assert.equal(s.etaMs, 90_000 + 120_000, 'rest of the running job plus one average job');
  assert.equal(summarizeQueue(jobs.slice(3), now).etaMs, null, 'no estimate before anything finishes');
  assert.equal(summarizeQueue([], now).fraction, 0);
  assert.equal(formatEta(20_000), 'under a minute left');
  assert.equal(formatEta(12 * 60_000), 'about 12 min left');
  assert.equal(formatEta(135 * 60_000), 'about 2 h 15 min left');
  assert.deepEqual([retryDelayMs(1), retryDelayMs(2), retryDelayMs(3), retryDelayMs(9)], [15_000, 45_000, 90_000, 90_000]);
});

test('stages follow the source, and the bar keeps its parts when some are skipped', () => {
  const stages = plannedStages({ fromDrive: true, onServer: true });
  assert.deepEqual(stages, ['fetch', 'compress', 'upload', 'process', 'extract', 'check', 'photos']);
  assert.deepEqual(plannedStages({ fromDrive: false, onServer: false }), ['upload', 'process', 'extract', 'check', 'photos']);
  assert.equal(plannedStages({ fromDrive: false, onServer: true, kind: 'pdf' }).includes('check'), false, 'a PDF is read once');
  assert.equal(plannedStages({ fromDrive: true, onServer: false }).includes('compress'), false);

  // A small video goes inline, so it is never uploaded: those parts stay, and show as passed.
  const small = enterStage({ stage: 'compress', stages }, 'extract');
  assert.deepEqual(small, { stage: 'extract', stages });
  assert.deepEqual(enterStage(small, undefined), small, 'a message without a stage changes nothing');
  assert.deepEqual(enterStage(small, 'fetch'), small, 'never goes backwards');
});

test('the running video counts towards the queue by stages done', () => {
  const running: ExtractionJob = {
    id: '1', fileName: 'a', status: 'analyzing', message: '',
    stage: 'extract', stages: ['upload', 'process', 'extract', 'photos'],
  };
  assert.equal(summarizeQueue([running], 0).fraction, 0.5);
  assert.equal(summarizeQueue([running, { ...running, id: '2', status: 'queued' }], 0).fraction, 0.25);
  assert.equal(summarizeQueue([{ ...running, status: 'error' }], 0).fraction, 1);
});

test('video files are recognised by type or extension', () => {
  assert.ok(isLikelyVideoFile({ type: 'video/mp4', name: 'a' }));
  assert.ok(isLikelyVideoFile({ type: '', name: 'clip.MKV' }));
  assert.ok(!isLikelyVideoFile({ type: 'text/plain', name: 'notes.txt' }));
  assert.ok(!isLikelyVideoFile({ type: '', name: 'thumbs.db' }));
});

test('review flag rides on tags and filters the library', () => {
  const guide = makeGuide();
  const flagged = withReviewFlag(guide, true);
  assert.ok(needsReview(flagged));
  assert.equal(withReviewFlag(flagged, true).tags.filter((t) => t === REVIEW_TAG).length, 1, 'never duplicated');
  const cleared = withReviewFlag(flagged, false);
  assert.ok(!needsReview(cleared));
  assert.deepEqual(cleared.tags, guide.tags, 'other tags untouched');
  const other = { ...makeGuide({}, 'g2'), tags: [] };
  assert.deepEqual(filterGuides([flagged, other], { needsReview: true }).map((g) => g.id), ['g1']);
  assert.equal(filterGuides([flagged, other], {}).length, 2);
});

test('shopping list covers the chosen guides and leaves out owned paints', () => {
  const a = makeGuide({}, 'a');
  const b: PaintingGuide = {
    ...makeGuide({}, 'b'),
    paints: [
      { id: 'p', name: 'Nuln Oil', brand: 'Citadel', range: 'Shade', finish: 'Wash / Shade', hexColor: '#14100E', areaApplied: 'Recesses' },
      { id: 'q', name: 'Black', brand: 'Vallejo', finish: 'Matte', hexColor: '#000000', areaApplied: 'Base' },
    ],
  };
  const catalog = extractPaintCatalog([a, b]);
  const own = new Set(['citadel::macragge blue']);

  const onlyA = buildShoppingList(catalog, ['a'], own);
  assert.deepEqual(onlyA.needed.map((p) => p.name), ['Macragge Blue', 'Retributor Armour']);
  assert.deepEqual(onlyA.missing.map((p) => p.name), ['Retributor Armour']);

  const both = buildShoppingList(catalog, ['a', 'b'], own);
  assert.equal(both.needed.length, 4);
  const text = formatShoppingList(both.missing, ['Guide A', 'Guide B']);
  assert.match(text, /Paints to buy \(3\)/);
  assert.match(text, /Citadel:\n- Nuln Oil \(Shade\)\n- Retributor Armour/);
  assert.match(text, /Vallejo:\n- Black/);
  assert.ok(!text.includes('Macragge Blue'));

  assert.deepEqual(buildShoppingList(catalog, [], own).needed, []);
  assert.match(formatShoppingList([], []), /already own every paint/);
});

const queued = (id: string): ExtractionJob => ({ id, fileName: id, status: 'queued', message: '' });

test('the time estimate shares the clock between jobs running side by side', () => {
  const now = 1_000_000;
  const done: ExtractionJob = { id: '1', fileName: 'a', status: 'completed', message: '', startedAt: now - 400_000, finishedAt: now - 280_000 };
  const running = (id: string): ExtractionJob => ({ id, fileName: id, status: 'analyzing', message: '', startedAt: now - 60_000 });
  // One at a time: 60s left of the running job, then two whole jobs of 120s.
  assert.equal(summarizeQueue([done, running('2'), queued('3'), queued('4')], now).etaMs, 60_000 + 240_000);
  // Two at a time: the same work, in half the time.
  assert.equal(
    summarizeQueue([done, running('2'), running('3'), queued('4'), queued('5')], now).etaMs,
    (60_000 + 60_000 + 240_000) / 2
  );
});

test('safety-net frames come from the opening and the close, away from moments already chosen', () => {
  const spares = buildSpareCandidates(600, []);
  assert.deepEqual(spares.map((c) => c.seconds), [24, 516, 552, 582]);
  assert.deepEqual(spares.map((c) => c.timestamp), ['0:24', '8:36', '9:12', '9:42']);
  // A moment the video already chose near 9:12 is not captured twice.
  const chosen = [{ seconds: 550, timestamp: '9:10', angle: 'Front', caption: 'x' }];
  assert.deepEqual(buildSpareCandidates(600, chosen).map((c) => c.seconds), [24, 516, 582]);
  assert.deepEqual(buildSpareCandidates(12, []), [], 'a clip too short to have an opening and a close');
  assert.deepEqual(buildSpareCandidates(null, []), []);

  const image = spareImage(spares[0], 'data:image/jpeg;base64,AAAA');
  assert.ok(isSpareImage(image));
  assert.ok(isAlternateImage(image), 'working material: dropped wherever stand-ins are');
  assert.ok(!isSpareImage(alternateImage(spares[0], 'data:image/jpeg;base64,AAAA')));
  const promoted = { ...image, id: promotedSpareId(image) };
  assert.ok(!isAlternateImage(promoted), 'once chosen it is an ordinary photo');
});

test('the progress bar names whoever is reading', async () => {
  const { shownStages, stageLabels } = await import('../components/StageBar');
  const stages: Array<ExtractionStage> = ['fetch', 'compress', 'upload', 'process', 'extract', 'photos'];

  assert.equal(stageLabels({}).process, 'Gemini processing');
  assert.deepEqual(shownStages({ stages }), stages);

  // Once the model on this computer has the job, nothing is sent to Gemini.
  const local = { reader: 'local' as const, stages };
  assert.deepEqual(shownStages(local), ['fetch', 'compress', 'extract', 'photos']);
  assert.equal(stageLabels(local).extract, 'Local model reading');
  assert.equal(Object.values(stageLabels(local)).some((label) => label.includes('Gemini')), false);

  // A PDF's pages are drawn for the local model in the stage Gemini would have read it in.
  const pdf = { kind: 'pdf' as const, reader: 'local' as const, stages };
  assert.equal(shownStages(pdf).includes('process'), true);
  assert.equal(Object.values(stageLabels(pdf)).some((label) => label.includes('Gemini')), false);
});

test('alternative ways of painting a part are kept apart, as options of that part', () => {
  const guide = buildGuideFromModelJson(
    JSON.stringify({
      title: 'Faces',
      model: { name: 'Sergeant' },
      paints: [{ name: 'Cadian Fleshtone', brand: 'Citadel' }, { name: 'Catachan Fleshtone', brand: 'Citadel' }],
      steps: [
        { section: 'Priming', title: 'Prime', instruction: 'Black.', paintsUsed: [], variation: '' },
        { section: 'Skin', title: 'Basecoat', instruction: 'Light.', paintsUsed: ['Cadian Fleshtone'], variation: 'Light skin' },
        { section: 'Skin', title: 'Basecoat', instruction: 'Dark.', paintsUsed: ['Catachan Fleshtone'], variation: ' Dark skin ' },
        { section: 'Eyes', title: 'Dot the eyes', instruction: 'White.', paintsUsed: [], variation: 7 },
      ],
    }),
    { fileName: 'faces.mp4', mimeType: 'video/mp4', fileSize: 1 },
    []
  );
  assert.deepEqual(guide.steps.map((step) => step.section), ['Priming', 'Skin (option: Light skin)', 'Skin (option: Dark skin)', 'Eyes']);
  // The models are asked for it, and told what it is for.
  assert.match(GUIDE_EXTRACTION_SCHEMA.properties.steps.items.properties.variation.description, /alternative ways to paint this same part/);
  assert.match(SYSTEM_INSTRUCTION, /never blend two ways into one sequence/);
  assert.equal(GUIDE_EXTRACTION_SCHEMA.properties.steps.items.required.includes('variation'), false, 'most steps have none');
});

test('what the model says each step paints is kept with the guide, out of sight, for the recipe book', () => {
  const guide = buildGuideFromModelJson(
    JSON.stringify({
      title: 'Captain',
      model: { name: 'Captain' },
      paints: [{ name: 'Retributor Armour', brand: 'Citadel' }],
      steps: [
        { section: 'Details', title: 'Pick out the studs', instruction: 'Gold.', paintsUsed: ['Retributor Armour'], part: 'gold' },
        { section: 'Details', title: 'Shade', instruction: 'Wash.', paintsUsed: [], part: 'gold' },
        { section: 'Tidy up', title: 'Tidy', instruction: 'Tidy.', paintsUsed: [], part: 'other' },
      ],
      tags: ['Ultramarines'],
    }),
    { fileName: 'captain.mp4', mimeType: 'video/mp4', fileSize: 1 },
    []
  );
  const kept = guide.tags.filter((tag) => tag.startsWith('parts:'));
  assert.equal(kept.length, 1);
  assert.ok(kept.every(isAppTag), 'not shown among the guide\'s tags');
  assert.deepEqual(recipesOf(guide).map((recipe) => `${recipe.section}: ${recipe.subject}`), ['Details: gold', 'Tidy up: other']);
  assert.deepEqual(GUIDE_EXTRACTION_SCHEMA.properties.steps.items.properties.part.enum.slice(-2), ['finishing', 'other']);
  assert.match(SYSTEM_INSTRUCTION, /part: what the step paints/);
});

test('a dropped connection is worth another try, however the browser words it', () => {
  for (const said of [
    'Failed to fetch',
    'NetworkError when attempting to fetch resource.',
    'Load failed',
    'fetch failed',
    'terminated',
    // As Bun words a dropped connection. The app's own word for it is told by its flag, not here.
    'The socket connection was closed unexpectedly.',
    'read ECONNRESET',
    '503 Service Unavailable',
  ]) {
    assert.equal(isRetryableErrorMessage(said), true, said);
  }
  for (const said of ['API key not valid.', 'The video could not be read.', 'This guide was determinated early']) {
    assert.equal(isRetryableErrorMessage(said), false, said);
  }
});

test('a failure the app words itself says whether it will pass, whatever its words', () => {
  // Reworded to say nothing a pattern would catch: still worth another try.
  assert.equal(isWorthRetrying(new PassingFailure('Gemini is taking a while with this one.')), true);
  assert.equal(isRetryableErrorMessage('Gemini is taking a while with this one.'), false);
  // The app's own passing failures.
  assert.equal(isWorthRetrying(describeGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED' }, 'm', '')), true);
  assert.equal(isWorthRetrying(describeGeminiError({ status: 503, message: 'overloaded' }, 'm', '')), true);
  assert.equal(isWorthRetrying(new GeminiBusyError()), true);
  assert.equal(isWorthRetrying(new GeminiRateLimitError({ daily: false, tokens: false })), true);
  // From outside, told by its words as before.
  assert.equal(isWorthRetrying(new TypeError('Failed to fetch')), true);
  // Not passing: a bad key, a plain failure, and a cancelled job whatever it says.
  assert.equal(isWorthRetrying(describeGeminiError({ status: 401, message: 'API key not valid' }, 'm', 'Fix it.')), false);
  assert.equal(isWorthRetrying(new Error('The video could not be read.')), false);
  const cancelled = new Error('503 while cancelling');
  cancelled.name = 'AbortError';
  assert.equal(isWorthRetrying(cancelled), false);
  assert.equal(isWorthRetrying('503'), false);
});
