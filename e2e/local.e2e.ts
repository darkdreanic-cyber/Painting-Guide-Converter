// The local app (bun run app): its own server holds the Gemini key, compresses videos
// and captures frames with ffmpeg.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { FIXTURES, SMALL_VIDEO } from './globalSetup';
import {
  agreeableGemini,
  answer,
  chooseFolderWith,
  dailyLimit,
  fakeGeminiServer,
  fakeOllama,
  tinyPdf,
  finishedRow,
  GUIDE,
  jobRows,
  makeGuidesFrom,
  NOT_THE_MODEL,
  openLocalApp,
  overloaded,
  portsFor,
  serveSite,
  startLocalApp,
  verdict,
} from './support';
import type { LocalApp } from './support';

const stops: Array<() => Promise<void>> = [];
test.afterEach(async () => {
  for (const stop of stops.splice(0).reverse()) {await stop();}
});

const judgeKindly = (count: number) => answer({ boxes: Array.from({ length: count }, () => verdict(6)) });

test('an overloaded Gemini is waited out in view, then the next model makes the guide', async ({ page }, testInfo) => {
  test.slow();
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  stops.push(gemini.close);
  gemini.respond = (ask) => {
    if (ask.kind === 'photos') {return judgeKindly(ask.count);}
    return ask.model === 'gemini-helium' ? overloaded() : answer(GUIDE);
  };
  const app = await startLocalApp(ports);
  stops.push(app.stop);
  await openLocalApp(page, app);
  await makeGuidesFrom(page, SMALL_VIDEO);

  const row = jobRows(page).first();
  await expect(row).toContainText('Gemini is overloaded (503). Waiting 8s, then carrying on from here (wait 1 of 2)');
  // The bar keeps all its parts, though this small video was never uploaded.
  await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Stage 5 of 6: Extract');

  expect(await finishedRow(page)).toContain('Made with gemini-flash-latest, because gemini-helium was overloaded.');
  // Three tries of the overloaded model, then one of the next. No job restart in between.
  expect(gemini.asked.filter((ask) => ask.kind === 'guide').map((ask) => ask.model)).toEqual([
    'gemini-helium', 'gemini-helium', 'gemini-helium', 'gemini-flash-latest',
  ]);
});

test('with Gemini spent for the day, the model on this computer makes the guide', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  const ollama = await fakeOllama(ports.ollama);
  stops.push(gemini.close, ollama.close);
  gemini.respond = () => dailyLimit();
  const app = await startLocalApp(ports, { ollama: true });
  stops.push(app.stop);
  await openLocalApp(page, app);

  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(SMALL_VIDEO);
  await expect(page.getByText(/Backup model ready\. If Gemini’s daily limit runs out, videos are read on this computer with qwen3-vl:8b-instruct/)).toBeVisible();
  await page.getByRole('button', { name: /^Make/ }).click();

  const row = await finishedRow(page);
  expect(row).toContain('Gemini’s daily limit is used up. Made on this computer with qwen3-vl:8b-instruct');
  // Every Gemini model was tried once for the video; the local model read it and judged its photos.
  expect(gemini.asked.filter((ask) => ask.kind === 'guide').map((ask) => ask.model)).toEqual([
    'gemini-helium', 'gemini-flash-latest', 'gemini-flash-lite-latest',
  ]);
  expect(ollama.asked[0]).toBe('guide from 16 frames');
  expect(ollama.asked.filter((asked) => asked === 'photo').length).toBeGreaterThan(0);
  // Each step's photo was looked at, to see that it shows the miniature and not the palette.
  expect(ollama.asked.filter((asked) => asked === 'step photo')).toHaveLength(2);

  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await expect(page.getByRole('button', { name: '1 by a backup model' })).toBeVisible();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  await expect(page.getByRole('img', { name: /The model after step/ })).toHaveCount(2);
});

test('with Gemini spent for the day, a PDF is read by the model on this computer from pages the browser draws', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  const ollama = await fakeOllama(ports.ollama);
  stops.push(gemini.close, ollama.close);
  gemini.respond = () => dailyLimit();
  const app = await startLocalApp(ports, { ollama: true });
  stops.push(app.stop);
  await openLocalApp(page, app);

  const pdf = path.join(os.tmpdir(), `brushwork_e2e_${ports.app}_captain.pdf`);
  fs.writeFileSync(pdf, tinyPdf(['Primaris Captain painting guide', 'Basecoat with Macragge Blue', 'Shade with Nuln Oil']));
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(pdf);
  await page.getByRole('button', { name: /^Make/ }).click();

  const row = await finishedRow(page);
  expect(row).toContain('Read by the model on this computer (qwen3-vl:8b-instruct)');
  // All three pages went to the local model as pictures, each with the text printed on it.
  expect(ollama.asked[0]).toBe('pdf of 3 pages');
  expect(ollama.pdfText[0]).toContain('Text printed on page 2:\nBasecoat with Macragge Blue');
  expect(ollama.pdfText[0]).toContain('Source PDF filename: ');

  // The guide is in the library, marked as a backup model's, with the page it picked as its photo.
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await expect(page.getByRole('button', { name: '1 by a backup model' })).toBeVisible();
  await expect(page.getByText('Primaris Captain in blue and gold').first()).toBeVisible();
});

test('a local model that turns down every photo still leaves the guide the one it first picked', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  // As a judge it is far less sure than Gemini: here it finds fault with every frame.
  const ollama = await fakeOllama(ports.ollama, () => ({ ...NOT_THE_MODEL }));
  stops.push(gemini.close, ollama.close);
  gemini.respond = () => dailyLimit();
  const app = await startLocalApp(ports, { ollama: true });
  stops.push(app.stop);
  await openLocalApp(page, app);
  await makeGuidesFrom(page, SMALL_VIDEO);

  const row = await finishedRow(page);
  expect(row).toContain('and 1 photo for');
  expect(row).toContain('The photo of the finished model could not be confirmed');
});

test('work in hand survives the app being closed and started again', async ({ page }, testInfo) => {
  test.slow();
  const ports = portsFor(testInfo);
  const keptWorkFile = path.join(os.tmpdir(), `brushwork_e2e_restart_${ports.app}_${Date.now()}.json`);
  stops.push(async () => fs.promises.rm(keptWorkFile, { force: true }), await serveSite(ports.site, FIXTURES));
  const gemini = await fakeGeminiServer(ports.gemini);
  stops.push(gemini.close);
  // Gemini never answers: the video is compressed and waiting on it when the app is closed.
  gemini.respond = (ask) => (ask.kind === 'guide' ? { hang: true } : judgeKindly(ask.count));

  let app: LocalApp = await startLocalApp(ports, { keptWorkFile });
  await openLocalApp(page, app);
  await chooseFolderWith(page, `http://127.0.0.1:${ports.site}/fixtures`, 'Painting a Dreadnought.mp4');
  await page.getByRole('button', { name: /^Make/ }).click();
  await expect(jobRows(page).first()).toContainText('Extracting steps', { timeout: 60_000 });
  expect(app.output().match(/Compressed video/g)).toHaveLength(1);
  await app.stop();
  gemini.release();

  // The app is started again; the browser is opened on it again.
  gemini.respond = agreeableGemini();
  app = await startLocalApp(ports, { keptWorkFile });
  stops.push(app.stop);
  await openLocalApp(page, app);
  const leftOver = page.getByRole('region', { name: 'Left over from last time' });
  await expect(leftOver).toContainText('1 video or PDF was still waiting');
  await leftOver.getByRole('button', { name: 'Carry on' }).click();

  expect(await finishedRow(page)).toContain('for Primaris Captain (Ultramarines)');
  // The compressed copy made before the restart was used: nothing was compressed again.
  expect(app.output()).not.toContain('Compressed video');
  // And it is cleared away once the guide is made.
  const kept = JSON.parse(fs.readFileSync(keptWorkFile, 'utf8')) as { compressed?: Array<unknown> };
  expect(kept.compressed).toEqual([]);
});
