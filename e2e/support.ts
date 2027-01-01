// Shared by the end-to-end tests: stand-ins for Gemini and Ollama, a way to serve the
// built site and start the local app, and the handful of steps every test repeats.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { expect } from '@playwright/test';
import type { Locator, Page, TestInfo } from '@playwright/test';

const DIST = path.resolve('dist');
const TYPES: { [extension: string]: string } = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webm': 'video/webm', '.mp4': 'video/mp4', '.mjs': 'text/javascript',
};

/** Four ports set aside for this test's worker: the site, the local app, Gemini, Ollama. */
export function portsFor(testInfo: TestInfo) {
  const base = 4300 + testInfo.parallelIndex * 10;
  return { site: base, app: base + 1, gemini: base + 2, ollama: base + 3 };
}

const listen = (server: http.Server, port: number) =>
  new Promise<void>((resolve) => {
    server.listen(port, '127.0.0.1', resolve);
  });
const close = (server: http.Server) =>
  new Promise<void>((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });

/**
 * Serves the built site the way GitHub Pages does (no /api), plus the test videos
 * under /fixtures for tests that need to hand one to the page.
 */
export async function serveSite(port: number, fixtures: string): Promise<() => Promise<void>> {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    const file = url.startsWith('/fixtures/')
      ? path.join(fixtures, path.basename(url))
      : path.join(DIST, url === '/' ? 'index.html' : url);
    if (!file.startsWith(DIST) && !file.startsWith(fixtures)) {
      res.writeHead(403).end();
      return;
    }
    fs.readFile(file, (error, data) => {
      if (error) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(data);
    });
  });
  await listen(server, port);
  return () => close(server);
}

const sendJson = (res: http.ServerResponse, body: object, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

/** What Gemini is asked: to read a video, or to judge a set of photos. */
export type GeminiAsk =
  | { kind: 'guide'; model: string; prompt: string; /** The second look at a video, not the writing of its guide. */ secondLook: boolean; /** The API key the request was made with, where the stand-in can see it. */ key?: string }
  | { kind: 'photos'; model: string; count: number };

/** A reply from the stand-in Gemini: an answer, an error, or silence until `release` is called. */
export type GeminiReply =
  | { json: object }
  | { status: number; error: object }
  | { hang: true };

export const answer = (value: object): GeminiReply => ({ json: value });
export const overloaded = (): GeminiReply => ({
  status: 503,
  error: { error: { code: 503, message: 'The model is overloaded. Please try again later.', status: 'UNAVAILABLE' } },
});
export const dailyLimit = (): GeminiReply => ({
  status: 429,
  error: {
    error: {
      code: 429,
      status: 'RESOURCE_EXHAUSTED',
      message: 'Quota exceeded',
      details: [
        { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] },
        { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '3600s' },
      ],
    },
  },
});

/** The guide the stand-in Gemini writes, with mistakes for the app to put right. */
export const GUIDE = {
  title: 'Primaris Captain in blue and gold',
  instructor: 'Duncan Rhodes',
  model: { name: 'Primaris Captain', unitType: 'Character / HQ', scale: '28mm', gameSystem: 'Warhammer 40,000' },
  faction: { name: 'Ultramarines', colorSchemeSummary: 'Blue and gold' },
  metadata: { difficulty: 'Intermediate', primer: 'Chaos Black', brushesAndTools: ['Medium Layer brush'], techniques: ['Edge Highlighting'] },
  paints: [
    { name: 'macragge blue', brand: 'Citadel', range: 'Layer', finish: 'Gloss', hexColor: '#FF0000', areaApplied: 'Armour', evidence: 'label' },
    // Only said aloud, and misspelt: the name is put right, and flagged for whoever reviews the guide.
    { name: 'Retributor Armor', brand: 'Unknown', finish: 'Matte', hexColor: '#888888', areaApplied: 'Trim', evidence: 'spoken' },
    { name: 'Macragge Blue', brand: 'Citadel', finish: 'Matte', hexColor: '#0000FF', areaApplied: 'Shoulder pads', evidence: 'label' },
  ],
  steps: [
    { stepNumber: 1, section: 'Armour', title: 'Basecoat', instruction: 'Two thin coats.', paintsUsed: ['macragge blue', 'water'], timestamp: '0:05' },
    { stepNumber: 2, section: 'Recesses', title: 'Shade', instruction: 'Wash the recesses.', paintsUsed: ['Citadel Nuln Oil'], timestamp: '0:12', technique: 'Recess shading' },
  ],
  finishedModelShowcase: ['0:04', '0:08', '0:12', '0:16', '0:20', '0:24'].map((timestamp, i) => ({
    timestamp, angle: 'Front', caption: `Moment ${i + 1}`,
  })),
  tags: [],
};

/** A verdict as Qwen's vision models write one: the box as bbox_2d, left, top, right, bottom. */
function asQwen(verdictGiven: object): object {
  const { box_2d: box, ...rest } = verdictGiven as { box_2d?: Array<number> };
  return box ? { ...rest, bbox_2d: [box[1], box[0], box[3], box[2]] } : rest;
}

/** One photo's verdict, as Gemini gives it. */
export const verdict = (score: number, angle = 'Front', caption = 'Blue armour, gold trim', extra: object = {}) => ({
  found: true, usable: true, finished: true, score, angle, caption, box_2d: [200, 250, 800, 750], ...extra,
});
export const NOT_THE_MODEL = { found: false, usable: false, finished: false, score: 0, box_2d: [0, 0, 1000, 1000] };

interface InteractionBody {
  model: string;
  system_instruction?: string;
  input: Array<{ type: string; text?: string }>;
}

function readAsk(body: InteractionBody): GeminiAsk {
  const images = body.input.filter((part) => part.type === 'image').length;
  return images > 0
    ? { kind: 'photos', model: body.model, count: images }
    : { kind: 'guide', model: body.model, prompt: body.input.at(-1)?.text ?? '', secondLook: (body.system_instruction ?? '').startsWith('You are checking') };
}

const asInteraction = (value: object) => ({
  id: 'interaction',
  status: 'completed',
  steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(value) }] }],
});

export interface FakeGemini {
  /** Everything it was asked, in order. */
  asked: Array<GeminiAsk>;
  /** Decides each reply. Replace it to change Gemini's mood mid-test. */
  respond: (ask: GeminiAsk) => GeminiReply;
  /** Lets go of every request that was left hanging. */
  release: () => void;
}

/** The usual Gemini: writes GUIDE, and thinks every photo is a good one. */
export function agreeableGemini(): FakeGemini['respond'] {
  return (ask) =>
    ask.kind === 'guide'
      ? answer(GUIDE)
      : answer({ boxes: Array.from({ length: ask.count }, (_, i) => verdict(6, ['Front', 'Back', 'Left side'][i % 3])) });
}

/** For the hosted site: answers the browser's own calls to Gemini. */
export async function fakeGeminiInBrowser(page: Page): Promise<FakeGemini> {
  const hanging: Array<() => void> = [];
  const fake: FakeGemini = {
    asked: [],
    respond: agreeableGemini(),
    release: () => {
      for (const letGo of hanging.splice(0)) {letGo();}
    },
  };
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-expose-headers': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  };
  await page.route('**/generativelanguage.googleapis.com/**', async (route) => {
    const request = route.request();
    const url = request.url();
    const json = (status: number, body: object) =>
      route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (request.method() === 'OPTIONS') {return route.fulfill({ status: 204, headers: cors });}
    // The two steps of an upload, then the file's status.
    if (url.includes('/upload/') && !url.includes('upload_id')) {
      return route.fulfill({
        status: 200,
        headers: { ...cors, 'x-goog-upload-url': 'https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=abc', 'x-goog-upload-status': 'active' },
        body: '',
      });
    }
    const file = { name: 'files/abc', uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc', mimeType: 'video/webm', state: 'ACTIVE' };
    if (url.includes('upload_id')) {
      fake.asked.push({ kind: 'guide', model: 'upload', prompt: '', secondLook: false });
      return route.fulfill({ status: 200, headers: { ...cors, 'x-goog-upload-status': 'final', 'content-type': 'application/json' }, body: JSON.stringify({ file }) });
    }
    if (url.includes('/files/')) {return json(200, request.method() === 'DELETE' ? {} : file);}
    if (!url.includes('interactions')) {return json(200, {});}
    const ask = readAsk(request.postDataJSON() as InteractionBody);
    fake.asked.push(ask);
    const reply = fake.respond(ask);
    if ('hang' in reply) {
      await new Promise<void>((resolve) => {
        hanging.push(resolve);
      });
      return route.abort().catch(() => {});
    }
    return 'json' in reply ? json(200, asInteraction(reply.json)) : json(reply.status, reply.error);
  });
  return fake;
}

/** For the local app: a server it is pointed at in place of Gemini. */
export async function fakeGeminiServer(port: number): Promise<FakeGemini & { /** What was done with files sent ahead of a request: start, get, delete. */ uploads: Array<string>; close: () => Promise<void> }> {
  const hanging: Array<() => void> = [];
  const fake: FakeGemini & { uploads: Array<string> } = {
    asked: [],
    uploads: [],
    respond: agreeableGemini(),
    release: () => {
      for (const letGo of hanging.splice(0)) {letGo();}
    },
  };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString();
    });
    req.on('end', () => {
      if (!req.url?.includes('interactions')) {
        // A file sent ahead of a request, in the steps Gemini's own client takes: a start
        // that is answered with where to send it, the file itself, then asking after it.
        const command = String(req.headers['x-goog-upload-command'] ?? '');
        if (command === 'start') {
          fake.uploads.push('start');
          res.writeHead(200, { 'Content-Type': 'application/json', 'x-goog-upload-url': `http://127.0.0.1:${port}/upload-session/${fake.uploads.length}` });
          res.end('{}');
          return;
        }
        const file = { name: 'files/stand-in', uri: `http://127.0.0.1:${port}/files/stand-in`, mimeType: 'video/mp4', state: 'ACTIVE' };
        if (command.includes('upload')) {
          const final = command.includes('finalize');
          res.writeHead(200, { 'Content-Type': 'application/json', 'x-goog-upload-status': final ? 'final' : 'active' });
          res.end(JSON.stringify(final ? { file } : {}));
          return;
        }
        if (req.url?.includes('/files/')) {
          fake.uploads.push(req.method === 'DELETE' ? 'delete' : 'get');
          sendJson(res, req.method === 'DELETE' ? {} : file, 200);
          return;
        }
        sendJson(res, {}, 200);
        return;
      }
      const read = readAsk(JSON.parse(raw) as InteractionBody);
      const sentKey = req.headers['x-goog-api-key'];
      const ask = read.kind === 'guide' && typeof sentKey === 'string' ? { ...read, key: sentKey } : read;
      fake.asked.push(ask);
      const reply = fake.respond(ask);
      if ('hang' in reply) {hanging.push(() => res.destroy());}
      else if ('json' in reply) {sendJson(res, asInteraction(reply.json), 200);}
      else {sendJson(res, reply.error, reply.status);}
    });
  });
  await listen(server, port);
  return Object.assign(fake, { close: () => close(server) });
}

/** A stand-in Ollama with one model that reads images. Records what it was asked. */
export async function fakeOllama(
  port: number,
  /** What it says of each photo it is asked to judge. A good one, unless told otherwise. */
  judge: () => object = () => verdict(7)
): Promise<{ asked: Array<string>; pdfText: Array<string>; close: () => Promise<void> }> {
  const asked: Array<string> = [];
  /** What it was told is printed on the pages of each PDF it read. */
  const pdfText: Array<string> = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString();
    });
    req.on('end', () => {
      const body = (raw ? JSON.parse(raw) : {}) as { stream?: boolean; messages?: Array<{ content: string; images?: Array<string> }> };
      if (req.url === '/api/tags') {return sendJson(res, { models: [{ name: 'qwen3-vl:8b-instruct', size: 6e9 }] });}
      if (req.url === '/api/show') {return sendJson(res, { capabilities: ['completion', 'vision'] });}
      if (req.url === '/api/ps') {return sendJson(res, { models: [] });}
      if (req.url !== '/api/chat') {return sendJson(res, {});}
      // "What does a frame cost?"
      if (body.stream === false) {return sendJson(res, { prompt_eval_count: 300, message: { content: '' } });}
      const judging = body.messages?.[0].content.startsWith('You locate') ?? false;
      // A PDF's pages, drawn by the browser: one picture for each, in one message.
      const pdfPages = body.messages?.[0].content.includes('pages of a PDF') ? (body.messages[1].images?.length ?? 0) : 0;
      // "Does this step's photo show the miniature?"
      const sorting = body.messages?.[0].content.startsWith('You sort frames') ?? false;
      asked.push(judging ? 'photo' : sorting ? 'step photo' : pdfPages > 0 ? `pdf in ${pdfPages} pictures` : `guide from ${body.messages?.filter((m) => m.images).length ?? 0} frames`);
      // A question about the library, with the steps found for it.
      const asking = body.messages?.[0].content.startsWith('You answer a miniature painter') ?? false;
      if (asking) {
        asked.push(`question: ${/^Question: (.*)$/m.exec(body.messages?.[1].content ?? '')?.[1] ?? ''}`);
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        res.write(`${JSON.stringify({ message: { content: JSON.stringify({ answer: 'Two thin coats of Macragge Blue [1].', used: [1] }) } })}\n`);
        return res.end(`${JSON.stringify({ done: true })}\n`);
      }
      // A photo of a shelf of paints, to have its labels read.
      if (body.messages?.[0].content.startsWith('Reply with ready')) {
        asked.push('test question');
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        res.write(`${JSON.stringify({ message: { content: '{"ready":true}' } })}\n`);
        return res.end(`${JSON.stringify({ done: true })}\n`);
      }
      if (body.messages?.[0].content.startsWith('You read the labels of hobby paint pots')) {
        asked.push('shelf photo');
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        res.write(`${JSON.stringify({ message: { content: JSON.stringify({ paints: [{ name: 'Macragge Blue', brand: 'Citadel' }, { name: 'Bone White', brand: 'Vallejo Game Color' }, { name: 'Leadbelchr', brand: '' }, { name: 'Wonder Glue', brand: '' }] }) } })}\n`);
        return res.end(`${JSON.stringify({ done: true })}\n`);
      }
      const reply = judging
        ? asQwen(judge())
        : sorting
          ? { shows: 'miniature' }
        : pdfPages > 0
          ? { guides: [{ ...GUIDE, finishedModelPages: [{ page: 1, angle: 'Front', caption: 'The finished captain' }] }] }
          : GUIDE;
      pdfText.push(...(pdfPages > 0 ? [body.messages?.[1].content ?? ''] : []));
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      res.write(`${JSON.stringify({ message: { content: JSON.stringify(reply) } })}\n`);
      return res.end(`${JSON.stringify({ done: true })}\n`);
    });
  });
  await listen(server, port);
  return { asked, pdfText, close: () => close(server) };
}

export interface LocalApp {
  url: string;
  /** Everything the app has printed. */
  output: () => string;
  stop: () => Promise<void>;
}

/** Starts the local app (bun run app, without the build) pointed at the stand-ins. */
export async function startLocalApp(
  ports: ReturnType<typeof portsFor>,
  options: { ollama?: boolean; keptWorkFile?: string; env?: { [name: string]: string } } = {}
): Promise<LocalApp> {
  let output = '';
  const child: ChildProcess = spawn('npx', ['tsx', 'server.ts', '--local', '--no-open'], {
    env: {
      ...process.env,
      PORT: String(ports.app),
      GEMINI_API_KEY: 'test-key',
      GEMINI_MODEL: '',
      GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${ports.gemini}`,
      OLLAMA_HOST: `127.0.0.1:${ports.ollama}`,
      OLLAMA_MODEL: '',
      LOCAL_MODEL: options.ollama ? 'fallback' : 'off',
      BRUSHWORK_KEPT_FILE: options.keptWorkFile ?? path.join(os.tmpdir(), `brushwork_e2e_kept_${ports.app}_${Date.now()}.json`),
      // Keys typed into the app in a test are kept out of the project's own folder.
      GEMINI_KEYS_FILE: path.join(os.tmpdir(), `brushwork_e2e_keys_${ports.app}_${Date.now()}.json`),
      GEMINI_BACKUP_API_KEY: '',
      // Backups made in a test stay out of the project's own folder.
      BRUSHWORK_BACKUPS_DIR: path.join(os.tmpdir(), `brushwork_e2e_backups_${ports.app}_${Date.now()}`),
      ...options.env,
    },
    detached: true,
  });
  child.stdout?.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  const url = `http://127.0.0.1:${ports.app}`;
  await expect
    .poll(() => fetch(`${url}/api/health`).then((res) => res.ok, () => false), { timeout: 30_000 })
    .toBe(true);
  return {
    url,
    output: () => output,
    stop: () =>
      new Promise<void>((resolve) => {
        child.once('exit', () => resolve());
        // The whole group: npx starts tsx, which starts node.
        if (child.pid) {process.kill(-child.pid, 'SIGKILL');}
      }),
  };
}

/** Opens the hosted site, signed out of everything but with a Gemini key saved. */
export async function openHostedSite(page: Page, sitePort: number): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem('brushwork_codex_gemini_api_key', 'AIzaTestKey');
  });
  await page.goto(`http://127.0.0.1:${sitePort}/?autostart=1`);
  await page.getByRole('button', { name: /Add Videos/ }).first().click();
}

/** Opens the local app, past its sign-in page. */
export async function openLocalApp(page: Page, app: LocalApp): Promise<void> {
  await page.goto(app.url);
  const skip = page.getByRole('button', { name: 'Continue without signing in' });
  // Shown only the first time: the choice is remembered.
  await skip.or(page.getByRole('button', { name: /Add Videos/ }).first()).first().waitFor();
  if (await skip.isVisible()) {await skip.click();}
  await page.getByRole('button', { name: /Add Videos/ }).first().click();
}

/**
 * Checks a control can be seen, not only pressed. The book's cover is drawn over the
 * edges of the screen and lets presses through, so a control pinned under it still
 * answers a click while nobody can see it. A control inside a dialog or the step view
 * is above the cover; any other must lie between the header and the cover's inner edge.
 */
export async function expectClearOfCover(control: Locator, { scroll = true }: { scroll?: boolean } = {}): Promise<void> {
  // Scrolled into view first, unless the question is whether it is in view as the page opens.
  if (scroll) {await control.scrollIntoViewIfNeeded();}
  const hidden = await control.evaluate((el) => {
    for (let up: Element | null = el; up; up = up.parentElement) {
      const style = getComputedStyle(up);
      if (style.position === 'fixed' && Number(style.zIndex) >= 50) {return null;}
    }
    const rim = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rim')) || 0;
    const head = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    const box = el.getBoundingClientRect();
    const spine = document.querySelector('aside.margin-rule')?.getBoundingClientRect().right ?? rim;
    if (box.top < head - 1) {return `its top (${Math.round(box.top)}) is under the header (${Math.round(head)})`;}
    if (box.bottom > window.innerHeight - rim + 1) {return `its foot (${Math.round(box.bottom)}) is under the cover (${window.innerHeight - rim})`;}
    if (box.right > window.innerWidth - rim + 1) {return `its right edge (${Math.round(box.right)}) is under the cover (${window.innerWidth - rim})`;}
    if (box.left < spine - 1) {return `its left edge (${Math.round(box.left)}) is under the cover or the spine (${Math.round(spine)})`;}
    return null;
  });
  expect(hidden, hidden ?? '').toBeNull();
}

/** Picks videos with the file input and presses Make. */
export async function makeGuidesFrom(page: Page, files: string | Array<string>): Promise<void> {
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(files);
  const make = page.getByRole('button', { name: /^Make/ });
  // Pinned to the foot of the page: it was once hidden under the cover and still pressable.
  await expectClearOfCover(make);
  await make.click();
}

/** The rows of the queue, as text. */
export const jobRows = (page: Page) => page.locator('main li[data-row]');

/** Waits for the first job to finish and returns its row's text on one line. */
export async function finishedRow(page: Page, timeout = 90_000): Promise<string> {
  await page.getByRole('button', { name: /Check guide/ }).first().waitFor({ timeout });
  return (await jobRows(page).first().innerText()).replaceAll(/\n+/g, ' | ');
}

/**
 * Puts a video in a folder inside the browser's own private storage and makes
 * "Choose a folder" hand that folder over, as the real picker would for a folder on
 * disk. Unlike a file input, this gives the app a reference it can keep.
 */
export async function chooseFolderWith(page: Page, fixturesUrl: string, fileName: string): Promise<void> {
  await page.evaluate(
    async ({ url, name }) => {
      const root = await navigator.storage.getDirectory();
      const folder = await root.getDirectoryHandle('Tutorials', { create: true });
      const handle = await folder.getFileHandle(name, { create: true });
      const writer = await handle.createWritable();
      await writer.write(await (await fetch(url)).blob());
      await writer.close();
      Object.assign(window, { showDirectoryPicker: async () => folder });
    },
    { url: `${fixturesUrl}/${encodeURIComponent(fileName)}`, name: fileName }
  );
  await page.getByRole('region', { name: 'This device' }).getByRole('button', { name: 'Choose a folder' }).click();
  // The folder is listed with what is left in it; choosing does not select for you.
  await page.getByRole('button', { name: /^Select the 1 left in Tutorials/ }).click();
}

/** A page of a test PDF: a line of text, a picture, or both. */
export interface TestPdfPage {
  text?: string;
  /** A JPEG, its size in pixels, and where on the page (612 by 792 points, y from the bottom) it is drawn. */
  image?: { jpeg: Buffer; pixels: [number, number]; at: [x: number, y: number, width: number, height: number] };
}

/** Three objects a page: the page, what is drawn on it, and its picture (or a placeholder). */
const pageId = (i: number) => 4 + i * 3;

/** A small PDF, one page for each entry, text set in Helvetica. */
export function makePdf(pages: Array<TestPdfPage>): Buffer {
  const objects: Array<Buffer> = [];
  const put = (id: number, head: string, stream?: Buffer) => {
    objects[id] = stream
      ? Buffer.concat([Buffer.from(`${head.replace('>>', `/Length ${stream.length} >>`)}\nstream\n`, 'latin1'), stream, Buffer.from('\nendstream', 'latin1')])
      : Buffer.from(head, 'latin1');
  };
  put(1, '<< /Type /Catalog /Pages 2 0 R >>');
  put(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  put(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  pages.forEach(({ text, image }, i) => {
    const id = pageId(i);
    const drawing = [
      image ? `q ${image.at[2]} 0 0 ${image.at[3]} ${image.at[0]} ${image.at[1]} cm /Im1 Do Q` : '',
      text ? `BT /F1 18 Tf 60 740 Td (${text.replaceAll(/[()\\]/g, '')}) Tj ET` : '',
    ].join('\n');
    put(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >>${image ? ` /XObject << /Im1 ${id + 2} 0 R >>` : ''} >> /Contents ${id + 1} 0 R >>`);
    put(id + 1, '<< >>', Buffer.from(drawing, 'latin1'));
    if (image) {
      put(id + 2, `<< /Type /XObject /Subtype /Image /Width ${image.pixels[0]} /Height ${image.pixels[1]} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode >>`, image.jpeg);
    } else {
      put(id + 2, '<< >>');
    }
  });
  const parts: Array<Buffer> = [Buffer.from('%PDF-1.4\n', 'latin1')];
  const offsets: Array<number> = [];
  let length = parts[0].length;
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = length;
    const object = Buffer.concat([Buffer.from(`${id} 0 obj\n`, 'latin1'), objects[id], Buffer.from('\nendobj\n', 'latin1')]);
    parts.push(object);
    length += object.length;
  }
  const tail = [
    `xref\n0 ${objects.length}\n0000000000 65535 f \n`,
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`,
  ].join('');
  return Buffer.concat([...parts, Buffer.from(tail, 'latin1')]);
}

/** A small PDF of text alone, one page for each text. */
export const tinyPdf = (pageTexts: Array<string>): Buffer => makePdf(pageTexts.map((text) => ({ text })));

/** Takes every photo out of the guides in this browser's storage, as the lost-photos fault did. */
export function stripStoredPhotos(page: Page): Promise<void> {
  return page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('brushwork_codex_library_v1');
        open.onsuccess = () => {
          const tx = open.result.transaction('records', 'readwrite');
          const store = tx.objectStore('records');
          const all = store.getAll();
          all.onsuccess = () => {
            for (const stored of all.result as Array<{ record?: { guide?: { finishedImages?: Array<unknown> } } }>) {
              if (stored.record?.guide) {stored.record.guide.finishedImages = [];}
              store.put(stored);
            }
          };
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      })
  );
}


/** Each sheet of step photos in this browser's storage: how it says it is laid out, and its real size. */
export function storedSheetSizes(page: Page): Promise<Array<string>> {
  return page.evaluate(async () => {
    const images = await new Promise<Array<{ caption: string; dataUrl: string }>>((resolve) => {
      const open = indexedDB.open('brushwork_codex_library_v1');
      open.onsuccess = () => {
        const all = open.result.transaction('records').objectStore('records').getAll();
        all.onsuccess = () => {
          const [first] = all.result as Array<{ record?: { guide?: { finishedImages?: Array<{ caption: string; dataUrl: string }> } } }>;
          open.result.close();
          resolve(first?.record?.guide?.finishedImages ?? []);
        };
      };
    });
    return Promise.all(
      images
        .filter((image) => image.caption.startsWith('Step photos|'))
        .map(async ({ caption, dataUrl }) => {
          const img = new Image();
          img.src = dataUrl;
          await img.decode();
          return `${caption} at ${img.naturalWidth}x${img.naturalHeight}`;
        })
    );
  });
}
