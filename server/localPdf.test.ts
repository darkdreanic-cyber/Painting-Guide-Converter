import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { joinPdfGuides, pageGroups, scanPdfPagesLocally } from './localPdf.ts';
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
  Array.from({ length: count }, (_, i) => ({ page: i + 1, text: `Text of page ${i + 1}`, jpeg: `JPEG${i + 1}` }));
const MODEL = { name: 'mistral-small3.2:24b', thinks: false, sizeBytes: 15 * 1024 ** 3 };
const SOURCE = { fileName: 'Stormcast.pdf', mimeType: 'application/pdf', fileSize: 1, libraryContext: 'Factions: Stormcast Eternals' };
const step = (title: string, page: number, paint: string) => ({ title, section: 'Armour', instruction: `${title} with ${paint}.`, paintsUsed: [paint], timestamp: `p. ${page}` });

test('pages are split into runs, and guides that run on are made one', () => {
  assert.deepEqual(pageGroups([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(pageGroups([1, 2], 0), [[1], [2]], 'never fewer than one page at a time');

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
