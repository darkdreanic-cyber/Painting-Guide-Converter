import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPdfGuideDrafts,
  cleanPagePicks,
  MAX_GUIDES_PER_PDF,
  PDF_GUIDES_SCHEMA,
  scanPdfForGuides,
} from './pdfExtraction';
import type { PdfGeminiClient, PdfScanOptions } from './pdfExtraction';
import { GEMINI_FALLBACK_MODEL } from './guideExtraction';
import { resetModelState } from './geminiModels';

const SOURCE = { fileName: 'Ork schemes.pdf', mimeType: 'application/pdf', fileSize: 2048 };
const TWO_GUIDES = JSON.stringify({
  guides: [
    {
      title: 'Goff Boyz',
      model: { name: 'Ork Boy' },
      paints: [{ name: 'Abaddon Black', brand: 'Citadel', hexColor: '#231F20', areaApplied: 'Armour' }],
      steps: [{ title: 'Basecoat', instruction: 'Black all over.', timestamp: 'p. 2', paintsUsed: ['Abaddon Black'] }],
      finishedModelPages: [{ page: 2, angle: 'Front', caption: 'Finished Goff' }],
    },
    {
      title: 'Bad Moons Nobz',
      model: { name: 'Ork Nob' },
      finishedModelPages: [{ page: 5 }, { page: 5 }, { page: 0 }, { page: 'six' }],
    },
  ],
});

function fakeGemini({
  states = ['ACTIVE'],
  answer = TWO_GUIDES,
  missingModels = [],
}: { states?: Array<string>; answer?: string; missingModels?: Array<string> } = {}) {
  resetModelState();
  const calls: Array<string> = [];
  const documents: Array<unknown> = [];
  const remaining = [...states];
  const nextFile = () => ({ name: 'files/1', uri: 'gs://pdf', state: remaining.shift() });
  const ai: PdfGeminiClient = {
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
        documents.push(request.input[0]);
        if (missingModels.includes(request.model)) {
          throw new Error(`models/${request.model} is not found`);
        }
        return { output_text: answer };
      },
    },
  };
  return { ai, calls, documents };
}

function scan(ai: PdfGeminiClient, overrides: Partial<PdfScanOptions> = {}) {
  return scanPdfForGuides({
    ai,
    model: 'm',
    onModelReplaced: () => {},
    whereToFixKey: 'Fix it here.',
    source: SOURCE,
    pdf: { data: 'QUJD' },
    pollIntervalMs: 1,
    ...overrides,
  });
}

test('one PDF yields a guide for each scheme in it', async () => {
  const { ai, calls, documents } = fakeGemini();
  const drafts = await scan(ai);

  assert.deepEqual(drafts.map((d) => d.guide.title), ['Goff Boyz', 'Bad Moons Nobz']);
  assert.notEqual(drafts[0].guide.id, drafts[1].guide.id);
  assert.equal(drafts[0].guide.steps[0].timestamp, 'p. 2', 'steps keep their page');
  assert.equal(drafts[0].guide.sourceVideo.fileName, 'Ork schemes.pdf');
  assert.equal(drafts[0].guide.sourceVideo.sizeBytes, 2048, 'so the PDF is recognised next time');
  assert.equal(drafts[0].guide.finishedImages.length, 0, 'photos are added later, in the browser');
  assert.deepEqual(drafts[0].pages, [{ page: 2, angle: 'Front', caption: 'Finished Goff' }]);

  assert.deepEqual(calls, ['ask m'], 'a small PDF goes inline, with nothing to upload or delete');
  assert.deepEqual(documents[0], { type: 'document', mime_type: 'application/pdf', data: 'QUJD' });
});

test('a large PDF is uploaded, waited for, and removed afterwards', async () => {
  const { ai, calls, documents } = fakeGemini({ states: ['PROCESSING', 'PROCESSING', 'ACTIVE'] });
  const stages: Array<string | undefined> = [];
  await scan(ai, {
    pdf: { file: '/tmp/big.pdf', sizeBytes: 40 * 1024 * 1024 },
    onProgress: (_message, stage) => stages.push(stage),
  });
  assert.deepEqual(calls, ['upload', 'get', 'get', 'ask m', 'delete']);
  assert.deepEqual(documents[0], { type: 'document', mime_type: 'application/pdf', uri: 'gs://pdf' });
  assert.deepEqual(stages, ['upload', 'process', 'extract']);
});

test('a PDF Gemini cannot read fails with a message about the PDF', async () => {
  const { ai, calls } = fakeGemini({ states: ['FAILED'] });
  await assert.rejects(
    scan(ai, { pdf: { file: '/tmp/x.pdf', sizeBytes: 1 } }),
    /damaged or password-protected/
  );
  assert.deepEqual(calls, ['upload', 'delete']);
});

test('a PDF with no painting guide yields none, and junk answers do not crash', async () => {
  assert.deepEqual(await scan(fakeGemini({ answer: '{"guides":[]}' }).ai), []);
  assert.deepEqual(await scan(fakeGemini({ answer: '{}' }).ai), []);
  assert.deepEqual(await scan(fakeGemini({ answer: '{"guides":[null,"x",3]}' }).ai), []);
  await assert.rejects(scan(fakeGemini({ answer: '   ' }).ai), /gave no answer for this PDF/);
  await assert.rejects(scan(fakeGemini({ answer: 'not json' }).ai));
});

test('a runaway answer is capped', () => {
  const many = JSON.stringify({ guides: Array.from({ length: 50 }, (_, i) => ({ title: `G${i}` })) });
  assert.equal(buildPdfGuideDrafts(many, SOURCE).length, MAX_GUIDES_PER_PDF);
});

test('page picks keep only whole pages from 1, once each, four at most', () => {
  assert.deepEqual(
    cleanPagePicks([{ page: 5 }, { page: 5 }, { page: 0 }, { page: 'six' }, null, { page: 2.5 }, { page: '7', caption: ' Back ' }]),
    [
      { page: 5, angle: 'Showcase', caption: 'Finished model' },
      { page: 7, angle: 'Showcase', caption: 'Back' },
    ]
  );
  assert.equal(cleanPagePicks([1, 2, 3, 4, 5, 6].map((page) => ({ page }))).length, 4);
  assert.deepEqual(cleanPagePicks('p. 3'), []);
  assert.deepEqual(cleanPagePicks(undefined), []);
});

test('a missing model falls back once and reports the replacement', async () => {
  const { ai, calls } = fakeGemini({ missingModels: ['m'] });
  const replaced: Array<string> = [];
  const drafts = await scan(ai, { onModelReplaced: (model) => replaced.push(model) });
  assert.equal(drafts.length, 2);
  assert.deepEqual(calls, ['ask m', `ask ${GEMINI_FALLBACK_MODEL}`]);
  assert.deepEqual(replaced, [GEMINI_FALLBACK_MODEL]);
});

test('cancelling stops before Gemini is asked', async () => {
  const { ai, calls } = fakeGemini();
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(scan(ai, { signal: abort.signal }), { name: 'AbortError' });
  assert.deepEqual(calls, []);
});

test('the PDF schema asks for pages, not video timestamps', () => {
  const guide = PDF_GUIDES_SCHEMA.properties.guides.items;
  assert.ok('finishedModelPages' in guide.properties);
  assert.ok(!('finishedModelShowcase' in guide.properties));
  assert.ok(guide.required.includes('finishedModelPages'));
  assert.ok(!guide.required.includes('finishedModelShowcase'));
  assert.match(guide.properties.steps.items.properties.timestamp.description, /page/i);
  assert.ok('paints' in guide.properties && 'title' in guide.properties, 'the rest matches video guides');
});
