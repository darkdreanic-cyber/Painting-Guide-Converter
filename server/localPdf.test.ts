import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { joinPdfGuides, pageGroups, readScannedPages, scanPdfPagesLocally } from './localPdf.ts';
import { startPageReader, tidyReading } from './pdfOcr.ts';
import type { PageReader } from './pdfOcr.ts';
import type { PdfPage } from './localPdf.ts';

interface Chat {
  messages: Array<{ role: string; content: string; images?: Array<string> }>;
  stream?: boolean;
  format?: unknown;
}

/** A stand-in Ollama that answers each group of pages from `answer`. */
async function fakeOllama(answer: (chat: Chat, n: number) => string | { status: number }) {
  const chats: Array<Chat> = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString();
    });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}') as Chat;
      if (body.stream === false) {
        // What one page costs: 1,000 tokens for its picture.
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ prompt_eval_count: 12 + (body.messages[0].images?.length ?? 0) * 1000, message: { content: '' } }));
        return;
      }
      chats.push(body);
      const reply = answer(body, chats.length);
      if (typeof reply === 'object') {
        res.writeHead(reply.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'boom' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      res.end(`${JSON.stringify({ message: { content: reply }, done: true, done_reason: 'stop' })}\n`);
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    chats,
    close: () => new Promise<void>((resolve) => {
      server.close(() => resolve());
    }),
  };
}

const pages = (count: number): Array<PdfPage> =>
  Array.from({ length: count }, (_, i) => ({ page: i + 1, text: `Text of page ${i + 1}, which has enough print on it to be a page of text.`, jpeg: `JPEG${i + 1}` }));
const MODEL = { name: 'mistral-small3.2:24b', thinks: false, sizeBytes: 15 * 1024 ** 3 };
const SOURCE = { fileName: 'Stormcast.pdf', mimeType: 'application/pdf', fileSize: 1, libraryContext: 'Factions: Stormcast Eternals' };
const step = (title: string, page: number, paint: string) => ({ title, section: 'Armour', instruction: `${title} with ${paint}.`, paintsUsed: [paint], timestamp: `p. ${page}` });

const one = () => 1;

test('pages are split into runs, and guides that run on are made one', () => {
  assert.deepEqual(pageGroups([1, 2, 3, 4, 5], one, 100, 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(pageGroups([1, 2], one, 100, 0), [[1], [2]], 'never fewer than one page at a time');
  // By what each costs: a run ends when the next page would not fit.
  assert.deepEqual(pageGroups([3, 3, 3, 9, 1, 1], (cost) => cost, 8, 10), [[3, 3], [3], [9], [1, 1]], 'a page too costly for any run still goes, alone');

  const joined = joinPdfGuides([
    [{ title: 'Gold Stormcast', instructor: 'Unknown Instructor', model: { name: 'Liberator' }, faction: { name: 'Unknown' }, metadata: { primer: '' }, paints: [{ name: 'Retributor Armour' }], steps: [step('Basecoat', 1, 'Retributor Armour')], finishedModelPages: [{ page: 1 }] }],
    [
      { title: 'gold stormcast', instructor: 'Peachy', model: { name: 'Liberator' }, faction: { name: 'Stormcast Eternals' }, metadata: { primer: 'Retributor spray' }, paints: [{ name: 'Reikland Fleshshade' }], steps: [step('Shade', 3, 'Reikland Fleshshade')], finishedModelPages: [{ page: 4 }] },
      { title: 'Blue Stormcast', paints: [], steps: [step('Basecoat', 4, 'Kantor Blue')] },
    ],
  ]);
  assert.deepEqual(joined.map((guide) => guide.title), ['Gold Stormcast', 'Blue Stormcast']);
  assert.deepEqual(joined[0].steps?.map((s) => s.title), ['Basecoat', 'Shade']);
  assert.deepEqual(joined[0].paints?.map((p) => p.name), ['Retributor Armour', 'Reikland Fleshshade']);
  assert.deepEqual(joined[0].finishedModelPages, [{ page: 1 }, { page: 4 }]);
  // What the first pages left unnamed, the later ones name.
  assert.equal(joined[0].instructor, 'Peachy');
  assert.equal(joined[0].faction?.name, 'Stormcast Eternals');
  assert.equal(joined[0].metadata?.primer, 'Retributor spray');
});

test('a long PDF is read a few pages at a time by the local model, with each page\'s picture and text', async () => {
  process.env.LOCAL_MODEL_CONTEXT = '16384';
  const ollama = await fakeOllama((chat, n) => {
    const first = n === 1;
    return JSON.stringify({
      guides: [{
        title: 'Gold Stormcast',
        instructor: first ? 'Peachy' : 'Unknown Instructor',
        model: { name: 'Liberator' },
        faction: { name: 'Stormcast Eternals' },
        paints: [{ name: first ? 'Retributor Armour' : `Paint ${n}`, brand: 'Citadel' }],
        steps: [step(`Step ${n}`, n, first ? 'Retributor Armour' : `Paint ${n}`)],
        finishedModelPages: first ? [{ page: 1, angle: 'Front', caption: 'Cover' }] : [],
      }],
    });
  });
  const progress: Array<string> = [];
  const warnings: Array<string> = [];
  try {
    const drafts = await scanPdfPagesLocally({
      model: MODEL, pages: pages(10), pageCount: 10, source: SOURCE, baseUrl: ollama.url,
      onProgress: (message) => progress.push(message),
      onWarning: (message) => warnings.push(message),
    });
    // 16,384 tokens, less the answer and the instructions, at 1,000 a page and a little text: six at a time.
    assert.deepEqual(ollama.chats.map((chat) => chat.messages[1].images), [
      ['JPEG1', 'JPEG2', 'JPEG3', 'JPEG4', 'JPEG5', 'JPEG6'],
      ['JPEG7', 'JPEG8', 'JPEG9', 'JPEG10'],
    ]);
    const [, second] = ollama.chats.map((chat) => chat.messages[1].content);
    assert.match(second, /These are pages 7 to 10 of 10/);
    assert.match(second, /Guides begun on earlier pages: "Gold Stormcast" \(Liberator\)/);
    assert.match(second, /Text printed on page 7:\nText of page 7/);
    assert.match(second, /Factions: Stormcast Eternals/);
    assert.match(ollama.chats[0].messages[0].content, /a picture of each page, and with it the text printed on that page/);
    assert.ok(ollama.chats[0].format, 'the answer is held to the schema');

    assert.equal(drafts.length, 1, 'one guide, not one per group of pages');
    assert.deepEqual(drafts[0].guide.steps.map((s) => s.title), ['Step 1', 'Step 2']);
    assert.equal(drafts[0].guide.instructor, 'Peachy');
    assert.deepEqual(drafts[0].pages, [{ page: 1, angle: 'Front', caption: 'Cover' }]);
    assert.ok(drafts[0].guide.tags.includes('local-model'), 'marked as made by the local model');
    assert.ok(progress.some((message) => /Reading pages 7 to 10 of 10/.test(message)));
    assert.match(warnings.join(' '), /less accurate than Gemini/);
  } finally {
    delete process.env.LOCAL_MODEL_CONTEXT;
    await ollama.close();
  }
});

test('a group of pages the model cannot read is passed over, and the user is told', async () => {
  process.env.LOCAL_MODEL_CONTEXT = '16384';
  // The second group fails twice (it is asked again once); the first is fine.
  const ollama = await fakeOllama((_chat, n) =>
    n === 1 ? JSON.stringify({ guides: [{ title: 'A', paints: [], steps: [step('One', 1, 'Blue')] }] }) : { status: 500 }
  );
  const warnings: Array<string> = [];
  try {
    const drafts = await scanPdfPagesLocally({ model: MODEL, pages: pages(8), source: SOURCE, baseUrl: ollama.url, onWarning: (m) => warnings.push(m) });
    assert.equal(drafts.length, 1);
    assert.equal(ollama.chats.length, 3);
    assert.match(warnings.join(' '), /2 pages could not be read by the local model/);
  } finally {
    delete process.env.LOCAL_MODEL_CONTEXT;
    await ollama.close();
  }
  await assert.rejects(scanPdfPagesLocally({ model: MODEL, pages: [], source: SOURCE }), /no pages/);
});

/** A reader that "reads" a picture by looking it up. */
const fakeReader = (readings: { [picture: string]: { text: string; confidence: number } | undefined }): PageReader & { asked: Array<string> } => {
  const asked: Array<string> = [];
  return {
    asked,
    read: async (picture) => {
      asked.push(picture);
      const reading = readings[picture];
      if (!reading) {throw new Error('unreadable');}
      return reading;
    },
    close: async () => {},
  };
};

test('the text is read off scanned pages, from their enlarged halves, and pages with text are left alone', async () => {
  const reader = fakeReader({
    TOP2: { text: 'Step 1: Basecoat with Retributor Armour.', confidence: 91 },
    BOTTOM2: { text: 'Step 2: Shade with Reikland Fleshshade.', confidence: 88 },
    WHOLE3: { text: 'A page sent without halves is read whole.', confidence: 80 },
    TOP4: { text: 'xq zv w', confidence: 12 },
  });
  const progress: Array<string> = [];
  const read = await readScannedPages(
    [
      { page: 1, text: 'A page of real, printed text that needs no reading off a picture.', jpeg: 'WHOLE1' },
      { page: 2, text: '', jpeg: 'WHOLE2', halves: ['TOP2', 'BOTTOM2'] },
      { page: 3, text: ' 3 ', jpeg: 'WHOLE3' },
      // One half read with no confidence, the other not at all: nothing is better than a guess.
      { page: 4, text: '', jpeg: 'WHOLE4', halves: ['TOP4', 'BOTTOM4'] },
    ],
    reader,
    (done, of) => progress.push(`${done}/${of}`)
  );
  assert.deepEqual(reader.asked.sort(), ['BOTTOM2', 'BOTTOM4', 'TOP2', 'TOP4', 'WHOLE3']);
  assert.equal(read[0].readByOcr, undefined);
  assert.equal(read[1].text, 'Step 1: Basecoat with Retributor Armour.\nStep 2: Shade with Reikland Fleshshade.');
  assert.equal(read[1].readByOcr, true);
  assert.equal(read[2].text, 'A page sent without halves is read whole.');
  assert.deepEqual([read[3].text, read[3].readByOcr], ['', undefined]);
  assert.deepEqual(progress.sort(), ['1/3', '2/3', '3/3']);

  assert.equal(tidyReading('[J LJ\n  Painting Stormcast Eternals \n\n| _ ~\nStep 1: Basecoat\n— —'), 'Painting Stormcast Eternals\nStep 1: Basecoat');
});

test('a scanned page goes to the model whole and as enlarged halves, with its machine-read text marked as such', async () => {
  process.env.LOCAL_MODEL_CONTEXT = '16384';
  const ollama = await fakeOllama(() => JSON.stringify({ guides: [{ title: 'A', paints: [], steps: [step('One', 1, 'Blue')] }] }));
  const progress: Array<string> = [];
  const scans: Array<PdfPage> = [1, 2, 3].map((n) => ({ page: n, text: '', jpeg: `WHOLE${n}`, halves: [`TOP${n}`, `BOTTOM${n}`] }));
  try {
    await scanPdfPagesLocally({
      model: MODEL, pages: [...scans, ...pages(5).slice(3)], source: SOURCE, baseUrl: ollama.url,
      reader: fakeReader(Object.fromEntries(scans.flatMap((p) => [[`TOP${p.page}`, { text: `Top of ${p.page} with Kantor Blue`, confidence: 90 }], [`BOTTOM${p.page}`, { text: `Bottom of ${p.page}`, confidence: 90 }]]))),
      onProgress: (message) => progress.push(message),
    });
    // Three pictures a scanned page: two scans fill a request that would hold six pages of print.
    assert.deepEqual(ollama.chats.map((chat) => chat.messages[1].images), [
      ['WHOLE1', 'TOP1', 'BOTTOM1', 'WHOLE2', 'TOP2', 'BOTTOM2'],
      ['WHOLE3', 'TOP3', 'BOTTOM3', 'JPEG4', 'JPEG5'],
    ]);
    const [first, second] = ollama.chats.map((chat) => chat.messages[1].content);
    assert.match(first, /page 1, then its two halves enlarged; page 2, then its two halves enlarged/);
    assert.match(first, /Text on page 1, read off the scan by machine\..*go by the picture\.\nTop of 1 with Kantor Blue\nBottom of 1/);
    assert.match(second, /page 3, then its two halves enlarged; page 4; page 5/);
    assert.match(second, /Text printed on page 4:\nText of page 4/);
    assert.ok(progress.includes('Reading the text off 3 scanned pages...'));
  } finally {
    delete process.env.LOCAL_MODEL_CONTEXT;
    await ollama.close();
  }
});

test('with no page reader, scanned pages are still read from their pictures, and the user is told', async () => {
  const ollama = await fakeOllama(() => JSON.stringify({ guides: [{ title: 'A', paints: [], steps: [step('One', 1, 'Blue')] }] }));
  const warnings: Array<string> = [];
  try {
    const drafts = await scanPdfPagesLocally({
      model: MODEL, pages: [{ page: 1, text: '', jpeg: 'WHOLE1', halves: ['TOP1', 'BOTTOM1'] }], source: SOURCE, baseUrl: ollama.url,
      reader: null, onWarning: (m) => warnings.push(m),
    });
    assert.equal(drafts.length, 1);
    assert.match(ollama.chats[0].messages[1].content, /Text printed on page 1:\n\(none could be read: go by the picture\)/);
    assert.match(warnings.join(' '), /could not be read off them first/);
  } finally {
    await ollama.close();
  }
});

// A page of print as a picture, the way a scanner would give it. Made with ffmpeg, where it can write text.
const scanDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork-ocr-'));
const scan = path.join(scanDir, 'scan.png');
const LINES = ['Painting Stormcast Eternals', 'Step 1: Basecoat the armour with Retributor Armour.', 'Step 2: Shade the recesses with Reikland Fleshshade.'];
const madeScan =
  spawnSync('ffmpeg', ['-version']).status === 0 &&
  (() => {
    try {
      execFileSync('ffmpeg', [
        '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0xF6F0E4:size=1500x600', '-frames:v', '1',
        '-vf', LINES.map((line, i) => `drawtext=text='${line.replaceAll(':', String.raw`\:`)}':fontsize=40:fontcolor=0x202020:x=60:y=${80 + i * 120}`).join(','),
        scan,
      ]);
      return fs.existsSync(scan);
    } catch {
      return false;
    }
  })();

test('the app\'s own page reader reads real print off a picture, with nothing downloaded', { skip: !madeScan, timeout: 120_000 }, async () => {
  const reader = await startPageReader();
  assert.ok(reader, 'the reader and its language data come with the app');
  try {
    const { text, confidence } = await reader.read(fs.readFileSync(scan).toString('base64'));
    assert.deepEqual(text.split('\n'), LINES);
    assert.ok(confidence > 70, `confidence ${confidence}`);
  } finally {
    await reader.close();
  }
});
