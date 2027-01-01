// The local app (bun run app): its own server holds the Gemini key, compresses videos
// and captures frames with ffmpeg.
import { execFile } from 'node:child_process';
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
  expectClearOfCover,
  fakeGeminiServer,
  fakeOllama,
  makePdf,
  tinyPdf,
  finishedRow,
  GUIDE,
  jobRows,
  makeGuidesFrom,
  storedSheetSizes,
  stripStoredPhotos,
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

test('on a tablet the sign-in page shows both ways in without scrolling', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const app = await startLocalApp(ports);
  stops.push(app.stop);
  // With the cover as wide as it is, these two had once fallen below the foot of the screen.
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(app.url);
  const skip = page.getByRole('button', { name: 'Continue without signing in' });
  await skip.waitFor();
  for (const way of [page.getByRole('button', { name: /^Sign in with Google/ }), skip]) {
    const box = await way.boundingBox();
    expect(box && box.y + box.height, 'in sight without scrolling').toBeLessThanOrEqual(768);
    await expectClearOfCover(way, { scroll: false });
  }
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
  await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Stage 5 of 7: Write guide');

  expect(await finishedRow(page)).toContain('Made with gemini-flash-latest, because gemini-helium was overloaded.');
  // Three tries of the overloaded model, then one of the next, which also goes through
  // the video the second time. No job restart in between.
  expect(gemini.asked.filter((ask) => ask.kind === 'guide').map((ask) => ask.model)).toEqual([
    'gemini-helium', 'gemini-helium', 'gemini-helium', 'gemini-flash-latest', 'gemini-flash-latest',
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
  await expect(page.getByText(/Local model ready\. If Gemini’s daily limit runs out, videos are read on this computer with qwen3-vl:8b-instruct/)).toBeVisible();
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

test('a paid key refused for its spending cap hands the video to the model on this computer, and says what Gemini said', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  const ollama = await fakeOllama(ports.ollama);
  stops.push(gemini.close, ollama.close);
  // Not a daily limit, and no word of when to try again: waiting would never clear it.
  gemini.respond = () => ({ status: 429, error: { code: 429, message: 'Your project has exceeded its monthly spending cap.', status: 'RESOURCE_EXHAUSTED' } });
  const app = await startLocalApp(ports, { ollama: true });
  stops.push(app.stop);
  await openLocalApp(page, app);
  await makeGuidesFrom(page, SMALL_VIDEO);

  const row = await finishedRow(page);
  expect(row).toContain('Gemini kept refusing this API key (it said: “Your project has exceeded its monthly spending cap.”). Made on this computer with qwen3-vl:8b-instruct');
  // Asked once, refused, and not asked again: nothing was waited for.
  expect(gemini.asked.filter((ask) => ask.kind === 'guide')).toHaveLength(1);
  expect(ollama.asked[0]).toBe('guide from 16 frames');
});

test('a backup key takes over when the main key is refused, and a key typed into the app is used and never shown', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  stops.push(gemini.close);
  const usual = gemini.respond;
  // The settings file's main key is at its spending cap; any other key is taken.
  gemini.respond = (ask) =>
    ask.kind === 'guide' && ask.key === 'test-key'
      ? { status: 429, error: { code: 429, message: 'Your project has exceeded its monthly spending cap.', status: 'RESOURCE_EXHAUSTED' } }
      : usual(ask);
  const app = await startLocalApp(ports);
  stops.push(app.stop);
  await openLocalApp(page, app);

  // The backup key is typed into the dialog. Only its end is ever shown again.
  const typed = 'AIzaBackupKeyForTheTest_0123456789';
  await page.getByRole('button', { name: /Gemini models/ }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('[data-main-key]')).toHaveText('Main key: from the settings file, ending …-key.');
  await expect(dialog.locator('[data-backup-key]')).toHaveText('Backup key: none.');
  await dialog.getByLabel('Use this backup key').fill(typed);
  await dialog.getByRole('button', { name: /^Save/ }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: /Gemini models/ }).first().click();
  await expect(page.getByRole('dialog').locator('[data-backup-key]')).toHaveText('Backup key: typed here, ending …6789.');
  await expect(page.getByRole('dialog').getByLabel('Use this backup key')).toHaveValue('');
  expect(JSON.stringify(await (await fetch(`${app.url}/api/gemini-keys`)).json())).not.toContain(typed);
  // Another site's page cannot set a key here, or be told of one: the app answers its own pages only.
  const foreign = await fetch(`${app.url}/api/gemini-keys`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://elsewhere.example' }, body: JSON.stringify({ backup: null }) });
  expect(foreign.status).toBe(403);
  await page.keyboard.press('Escape');

  await makeGuidesFrom(page, SMALL_VIDEO);
  const row = await finishedRow(page);
  expect(row).toContain('The main Gemini key was refused, so the backup key made this guide.');
  // The main key was asked once and refused; the backup key wrote the guide and made the second look.
  const guideAsks = gemini.asked.flatMap((ask) => (ask.kind === 'guide' ? [ask.key] : []));
  expect(guideAsks).toEqual(['test-key', typed, typed]);

  // And nothing of the key is in what the app printed.
  expect(app.output()).not.toContain(typed);
});

test('with both keys refused, the model on this computer writes the guide', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  const ollama = await fakeOllama(ports.ollama);
  stops.push(gemini.close, ollama.close);
  gemini.respond = () => ({ status: 429, error: { code: 429, message: 'Your prepayment credits are depleted.', status: 'RESOURCE_EXHAUSTED' } });
  const app = await startLocalApp(ports, { ollama: true, env: { GEMINI_BACKUP_API_KEY: 'backup-test-key' } });
  stops.push(app.stop);
  await openLocalApp(page, app);
  await makeGuidesFrom(page, SMALL_VIDEO);

  const row = await finishedRow(page);
  expect(row).toContain('Gemini kept refusing this API key (it said: “Your prepayment credits are depleted.”). Made on this computer with qwen3-vl:8b-instruct');
  // Each key asked once, in order, and neither again.
  expect(gemini.asked.flatMap((ask) => (ask.kind === 'guide' ? [ask.key] : []))).toEqual(['test-key', 'backup-test-key']);
  expect(ollama.asked[0]).toBe('guide from 16 frames');

  // What the app will say of its keys holds neither of them, and nor does anything it printed.
  const shown = await page.evaluate(() => fetch('/api/gemini-keys').then((res) => res.text()));
  expect(shown).not.toContain('backup-test-key');
  expect(app.output()).not.toContain('backup-test-key');
});

test('the local app keeps backups of the library on this computer, and makes one before guides are deleted', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  stops.push(gemini.close);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork-e2e-backups-'));
  const app = await startLocalApp(ports, { env: { BRUSHWORK_BACKUPS_DIR: folder } });
  stops.push(app.stop);
  await openLocalApp(page, app);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);

  await page.getByRole('button', { name: /^Backups/ }).first().click();
  const backups = page.locator('[data-local-backups]');
  // The guide just made has been backed up already, without being asked for.
  await expect(backups.locator('[data-local-backups-standing]')).toContainText(/Last backup: .+\. 1 backup, \d+(\.\d)? (KB|MB)\./);
  await expect(backups).toContainText(folder);
  await page.waitForTimeout(1100);
  await backups.getByRole('button', { name: 'Back up now' }).click();
  await expect(backups.locator('[data-local-backups-standing]')).toContainText('2 backups');
  const [first] = fs.readdirSync(folder).sort();
  expect(first).toMatch(/^brushwork-library-\d{4}-\d{2}-\d{2}-\d{6}\.json$/);
  // The whole library, photos included.
  const kept = JSON.parse(fs.readFileSync(path.join(folder, first), 'utf8')) as { guides: Array<{ title: string; finishedImages: Array<{ dataUrl: string }> }> };
  expect(kept.guides.map((guide) => guide.title)).toEqual(['Primaris Captain in blue and gold']);
  expect(kept.guides[0].finishedImages.length).toBeGreaterThan(0);
  expect(kept.guides[0].finishedImages[0].dataUrl).toMatch(/^data:image\//);

  // Deleting every guide makes another first, with the guides still in it.
  await page.waitForTimeout(1100);
  await page.getByRole('button', { name: 'Delete All Guides' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Delete/ }).click();
  await expect.poll(() => fs.readdirSync(folder).filter((name) => name.endsWith('.json')).length).toBe(3);
  const last = fs.readdirSync(folder).filter((name) => name.endsWith('.json')).sort().at(-1) ?? '';
  expect((JSON.parse(fs.readFileSync(path.join(folder, last), 'utf8')) as { guides: Array<unknown> }).guides).toHaveLength(1);
});

test('the local app checks this computer and its keys, and says in Gemini\'s words why a key is refused', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  const ollama = await fakeOllama(ports.ollama);
  stops.push(gemini.close, ollama.close);
  const usual = gemini.respond;
  gemini.respond = (ask) =>
    ask.kind === 'guide' && ask.key === 'test-key'
      ? { status: 429, error: { code: 429, message: 'Your project has exceeded its monthly spending cap.', status: 'RESOURCE_EXHAUSTED' } }
      : usual(ask);
  const app = await startLocalApp(ports, { ollama: true, env: { GEMINI_BACKUP_API_KEY: 'backup-test-key' } });
  stops.push(app.stop);
  await openLocalApp(page, app);

  await page.getByRole('button', { name: /Gemini models/ }).first().click();
  const check = page.getByRole('dialog').locator('[data-computer-check]');
  // Nothing is asked of Gemini until the owner says: a paid key is charged for a request.
  await check.getByRole('button', { name: 'Check this computer' }).click();
  await expect(check.locator('[data-check="ffmpeg"]')).toContainText('ffmpeg: working');
  await expect(check.locator('[data-check="ffmpeg"]')).toContainText('It made a test picture.');
  await expect(check.locator('[data-check="Local model (Ollama)"]')).toContainText(/qwen3-vl:8b-instruct answered a test question in \d+ seconds?\. It takes over when Gemini is refused\./);
  await expect(check.locator('[data-check="Whisper (speech-to-text)"]')).toBeVisible();
  expect(ollama.asked).toContain('test question');
  expect(gemini.asked).toEqual([]);

  await check.getByRole('button', { name: 'Check the keys' }).click();
  await expect(check.locator('[data-key-check="main"]')).toContainText('Main key, ending …-key: refused');
  await expect(check.locator('[data-key-check="main"]')).toContainText('Gemini said: “Your project has exceeded its monthly spending cap.”');
  await expect(check.locator('[data-key-check="backup"]')).toContainText('Backup key, ending …-key: accepted');
  // One request each, and no more.
  expect(gemini.asked).toHaveLength(2);
});

test('a video too large to send inside a request is uploaded once, and a second attempt carries on from that upload', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  stops.push(gemini.close);
  const usual = gemini.respond;
  // The first time the guide is asked for, Gemini does not answer.
  let silent = true;
  gemini.respond = (ask) => (ask.kind === 'guide' && silent ? { hang: true } : usual(ask));
  // So that a small video is uploaded as a large one is.
  const app = await startLocalApp(ports, { env: { BRUSHWORK_INLINE_LIMIT_BYTES: '1000' } });
  stops.push(app.stop);
  await openLocalApp(page, app);
  await makeGuidesFrom(page, SMALL_VIDEO);

  // The video has gone up and the guide is being waited for: the owner gives up on it.
  await expect.poll(() => gemini.asked.filter((ask) => ask.kind === 'guide').length, { timeout: 60_000 }).toBe(1);
  expect(gemini.uploads).toEqual(['start']);
  await page.getByRole('button', { name: 'Cancel Painting a Captain' }).click();
  silent = false;
  gemini.release();

  // Tried again: the app asks after the upload it made, and sends nothing a second time.
  await page.getByRole('button', { name: 'Retry Painting a Captain' }).click();
  const row = await finishedRow(page);
  expect(row).toContain('Primaris Captain');
  expect(gemini.uploads.filter((each) => each === 'start')).toHaveLength(1);
  expect(gemini.uploads).toContain('get');
  // Its guide made, the upload is cleared away.
  expect(gemini.uploads.at(-1)).toBe('delete');
});

test('lost step photos are taken again by the app on this computer, each chosen by the local model, and a better retake may replace them', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  const ollama = await fakeOllama(ports.ollama);
  stops.push(gemini.close, ollama.close);
  const app = await startLocalApp(ports, { ollama: true });
  stops.push(app.stop);
  await openLocalApp(page, app);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  await stripStoredPhotos(page);
  await page.reload();

  // The bulk button, with no folder of videos remembered: it says that, not that videos are missing.
  await page.getByRole('button', { name: /^Backups/ }).first().click();
  const mend = page.locator('[data-mend-photos]');
  await mend.getByRole('button', { name: 'Take step photos again' }).click();
  await expect(mend.getByRole('alert')).toContainText('No folder of videos is remembered in this browser, so no video could be opened.');
  await expect(mend.getByRole('button', { name: 'Choose the videos’ folder' })).toBeVisible();

  // On the guide's page the video is chosen. The app takes the frames and the local model chooses them.
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  const asked = ollama.asked.length;
  gemini.asked.length = 0;
  await expect(page.getByRole('button', { name: 'Take 2 missing step photos from the video' })).toBeVisible();
  await page.locator('input[aria-label="Choose this guide’s video"]').setInputFiles(SMALL_VIDEO);
  await expect(page.getByText('Took 2 step photos again from the video, chosen by qwen3-vl:8b-instruct.')).toBeVisible();
  await expect(page.getByRole('img', { name: /The model after step/ })).toHaveCount(2);
  expect(ollama.asked.slice(asked).filter((each) => each === 'step photo')).toHaveLength(2);
  // Nothing was asked of Gemini: it costs the key nothing.
  expect(gemini.asked).toEqual([]);
  const [sheet] = await storedSheetSizes(page);
  expect(sheet).toMatch(/^Step photos\|2\|640x360\|0:05,0:12\|[\d.]+r,[\d.]+r at 1280x360$/);

  // The finished model's photos went too. The local model finds it at the close of the video; Gemini is still not asked.
  await expect(page.getByText('4 reference photos')).toHaveCount(0);
  await expect(page.locator('[data-retake-finished]')).toBeVisible();
  await page.locator('input[aria-label="Choose this guide’s video, to find the finished model in"]').setInputFiles(SMALL_VIDEO);
  await expect(page.getByText(/Added \d+ photos? of the finished model from the video\./)).toBeVisible();
  await expect(page.locator('[data-retake-finished]')).toHaveCount(0);
  expect(ollama.asked.slice(asked)).toContain('photo');
  expect(gemini.asked).toEqual([]);

  // What a retake took, a better retake may take again; it is offered now, and needs no asking twice.
  await page.getByRole('button', { name: 'Take better step photos' }).click();
  await expect(page.getByText('Took 2 step photos again from the video, chosen by qwen3-vl:8b-instruct.')).toHaveCount(1);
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
  fs.writeFileSync(pdf, tinyPdf(['Primaris Captain painting guide, in blue and gold', 'Basecoat with Macragge Blue, in two thin coats', 'Shade the recesses with Nuln Oil, then tidy up']));
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(pdf);
  await page.getByRole('button', { name: /^Make/ }).click();

  const row = await finishedRow(page);
  expect(row).toContain('Read by the model on this computer (qwen3-vl:8b-instruct)');
  // All three pages went to the local model as pictures, each with the text printed on it.
  expect(ollama.asked[0]).toBe('pdf in 3 pictures');
  expect(ollama.pdfText[0]).toContain('Text printed on page 2:\nBasecoat with Macragge Blue, in two thin coats');
  expect(ollama.pdfText[0]).toContain('Source PDF filename: ');

  // The guide is in the library, marked as a backup model's, with the page it picked as its photo.
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await expect(page.getByRole('button', { name: '1 by a backup model' })).toBeVisible();
  await expect(page.getByText('Primaris Captain in blue and gold').first()).toBeVisible();
});

test('a PDF goes to the model on this computer when both keys are refused for something that is not the daily limit', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  const ollama = await fakeOllama(ports.ollama);
  stops.push(gemini.close, ollama.close);
  gemini.respond = () => ({ status: 429, error: { code: 429, message: 'Your project has exceeded its monthly spending cap.', status: 'RESOURCE_EXHAUSTED' } });
  const app = await startLocalApp(ports, { ollama: true, env: { GEMINI_BACKUP_API_KEY: 'backup-test-key' } });
  stops.push(app.stop);
  await openLocalApp(page, app);

  const pdf = path.join(os.tmpdir(), `brushwork_e2e_${ports.app}_capped.pdf`);
  fs.writeFileSync(pdf, tinyPdf(['Primaris Captain painting guide, in blue and gold', 'Basecoat with Macragge Blue, in two thin coats', 'Shade the recesses with Nuln Oil, then tidy up']));
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(pdf);
  await page.getByRole('button', { name: /^Make/ }).click();

  const row = await finishedRow(page);
  expect(row).toContain('Read by the model on this computer (qwen3-vl:8b-instruct)');
  // Each key was asked once for the PDF, the main one first, and neither again.
  expect(gemini.asked.flatMap((ask) => (ask.kind === 'guide' ? [ask.key] : []))).toEqual(['test-key', 'backup-test-key']);
  expect(ollama.asked[0]).toBe('pdf in 3 pictures');
});

test('a scanned PDF has its text read off the page before the local model sees it, and is shown enlarged', async ({ page, browser }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  const ollama = await fakeOllama(ports.ollama);
  stops.push(gemini.close, ollama.close);
  gemini.respond = () => dailyLimit();
  const app = await startLocalApp(ports, { ollama: true });
  stops.push(app.stop);

  // A page of print, as a picture: what a scanner makes. The PDF has no text of its own.
  const printed = await browser.newPage({ viewport: { width: 1000, height: 1300 } });
  await printed.setContent(`<body style="margin:60px;background:#f6f0e4;font:28px/2.2 Georgia,serif;color:#222">
    <h1 style="font-size:52px">Painting Stormcast Eternals</h1>
    <p>Step 1: Basecoat the armour with Retributor Armour.</p>
    <p>Step 2: Shade the recesses with Reikland Fleshshade.</p>
    <p style="margin-top:560px;font-size:20px">Tip: thin your paints and let each coat dry.</p></body>`);
  const scan = await printed.screenshot({ type: 'jpeg', quality: 85 });
  await printed.close();
  const pdf = path.join(os.tmpdir(), `brushwork_e2e_${ports.app}_scanned.pdf`);
  fs.writeFileSync(pdf, makePdf([{ image: { jpeg: scan, pixels: [1000, 1300], at: [0, 0, 612, 792] } }]));

  await openLocalApp(page, app);
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(pdf);
  await page.getByRole('button', { name: /^Make/ }).click();
  await finishedRow(page);

  // One page, shown three times over: whole, then each half enlarged.
  expect(ollama.asked[0]).toBe('pdf in 3 pictures');
  const told = ollama.pdfText[0];
  expect(told).toContain('page 1, then its two halves enlarged');
  // The app's own reader made out the print, small type included, and says how it got it.
  expect(told).toContain('Text on page 1, read off the scan by machine.');
  expect(told).toContain('Painting Stormcast Eternals');
  expect(told).toContain('Step 1: Basecoat the armour with Retributor Armour.');
  expect(told).toContain('Step 2: Shade the recesses with Reikland Fleshshade.');
  expect(told).toContain('Tip: thin your paints and let each coat dry.');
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

test('a checked guide saved as an answer key scores its own video with bun run eval', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  stops.push(gemini.close);
  gemini.respond = agreeableGemini();
  // A folder of its own for the answer keys and what is kept beside them.
  const cases = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork_e2e_eval_')), 'cases');
  const results = fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork_e2e_results_'));
  const app = await startLocalApp(ports, { env: { EVAL_CASES_DIR: cases } });
  stops.push(app.stop);
  await openLocalApp(page, app);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();

  // The guide as it stands is the answer key for its video. In the app on this computer
  // it goes straight to where the scoring looks: nothing to download and move.
  await page.getByRole('button', { name: /^More actions for/ }).click();
  await page.getByRole('menuitem', { name: 'Save as answer key' }).click();
  await expect(page.getByText(/Saved as an answer key\. It is the first/)).toBeVisible();
  const saved = path.join(cases, 'primaris-captain-in-blue-and-gold.case.json');
  const key = JSON.parse(fs.readFileSync(saved, 'utf8')) as { video: string; expected: { steps: Array<object>; finishedImages?: unknown } };
  expect(key.video).toBe('Painting a Captain.webm');
  expect(key.expected.steps).toHaveLength(2);
  expect(key.expected.finishedImages).toBeUndefined();

  // The runner finds the video by name, sends it to the app, and scores what comes back.
  // Not spawnSync: the stand-in Gemini lives in this process and has to keep answering.
  let said = false;
  const run = () =>
    new Promise<string>((resolve) => {
      execFile(
        'npx',
        ['tsx', 'scripts/eval.ts', '--cases', cases, '--results', results, '--app', app.url],
        // Where the videos are is said once, and remembered beside the answer keys.
        { env: { ...process.env, EVAL_VIDEOS: said ? '' : FIXTURES }, timeout: 90_000 },
        (_error, stdout) => resolve(stdout)
      );
    });
  const first = await run();
  said = true;
  expect(first).toMatch(/primaris-captain-in-blue-and-gold +100\.0 +new +100% +100% +100% +100% +100% +\d+s +main model/);
  expect(first).toContain('Average 100.0 over 1 guide.');
  // A worse reading of the same video shows as a drop since the last run, with what went missing.
  gemini.respond = (ask) => (ask.kind === 'guide' ? answer({ ...GUIDE, steps: [GUIDE.steps[0]], faction: { name: 'Unknown' } }) : agreeableGemini()(ask));
  const second = await run();
  expect(second).toMatch(/primaris-captain-in-blue-and-gold +\d+\.\d +-\d+\.\d /);
  expect(second).toContain('steps missed: Shade');
  expect(second).toContain('wrong: faction');
});

test('in the local app a question about the guides is answered by the model on this computer', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  const ollama = await fakeOllama(ports.ollama);
  stops.push(gemini.close, ollama.close);
  gemini.respond = agreeableGemini();
  const app = await startLocalApp(ports, { ollama: true });
  stops.push(app.stop);
  await openLocalApp(page, app);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  const guidesAsked = gemini.asked.length;

  await page.getByRole('button', { name: /Recipe Book/ }).first().click();
  await page.getByRole('button', { name: 'Find a step' }).click();
  const ask = page.getByRole('region', { name: 'Ask your guides' });
  await ask.getByLabel('Your question').fill('How is the armour basecoated?');
  await ask.getByRole('button', { name: 'Ask' }).click();
  await expect(ask).toContainText('Two thin coats of Macragge Blue [1].');
  await expect(ask).toContainText('Answered by qwen3-vl:8b-instruct');
  // It cost Gemini nothing: the local model was asked, with the question as put.
  expect(ollama.asked).toContain('question: How is the armour basecoated?');
  expect(gemini.asked).toHaveLength(guidesAsked);
});

test('owned paints are read off a photo of the shelf, and confirmed before they are added', async ({ page, browser }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  const ollama = await fakeOllama(ports.ollama);
  stops.push(gemini.close, ollama.close);
  const app = await startLocalApp(ports, { ollama: true });
  stops.push(app.stop);
  await openLocalApp(page, app);

  const shot = await browser.newPage({ viewport: { width: 400, height: 300 } });
  await shot.setContent('<body style="background:#345">A shelf of paints</body>');
  const photo = path.join(os.tmpdir(), `brushwork_e2e_${ports.app}_shelf.jpg`);
  fs.writeFileSync(photo, await shot.screenshot({ type: 'jpeg' }));
  await shot.close();

  await page.getByRole('button', { name: /Paint Index/ }).first().click();
  const mine = page.getByRole('region', { name: 'My paints' });
  // Folded until opened, so the paints being looked up come first.
  await mine.getByRole('button', { name: 'Show my paints' }).click();
  await mine.locator('input[aria-label="Photo of your paints"]').setInputFiles(photo);
  const read = mine.getByRole('group', { name: 'Paints read from the photo' });
  await expect(read).toContainText('3 paints read by qwen3-vl:8b-instruct');
  // Two read cleanly are ticked; the misread label is offered as a guess, unticked; the glue is no paint.
  await expect(read.getByRole('checkbox', { name: 'Add Macragge Blue (Citadel Colour)' })).toBeChecked();
  await expect(read.getByRole('checkbox', { name: 'Add Bone White (Vallejo Game Color)' })).toBeChecked();
  await expect(read.getByRole('checkbox', { name: 'Add Leadbelcher (Citadel Colour)' })).not.toBeChecked();
  await expect(read).toContainText('Label read as “Leadbelchr”: is this it?');
  await expect(read).toContainText('Not in the paint library: Wonder Glue.');
  await read.getByRole('checkbox', { name: 'Add Leadbelcher (Citadel Colour)' }).check();
  await read.getByRole('button', { name: 'Add 3 to my paints' }).click();
  await expect(mine).toContainText('3 paints on your shelf.');
  expect(ollama.asked).toContain('shelf photo');
  expect(gemini.asked).toHaveLength(0);
});

test('a guide is opened on a tablet over the network: a code on the computer, the guide and its workbench on the tablet', async ({ page, browser }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  stops.push(gemini.close);
  gemini.respond = agreeableGemini();
  const app = await startLocalApp(ports);
  stops.push(app.stop);
  await openLocalApp(page, app);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();

  await page.getByRole('button', { name: /^More actions for/ }).click();
  await page.getByRole('menuitem', { name: 'Open on a tablet' }).click();
  const share = page.getByRole('dialog');
  await expect(share.getByRole('img', { name: /^QR code for http:\/\/\d+\.\d+\.\d+\.\d+:\d+\/#\/shared\// })).toBeVisible();
  const address = (await share.locator('p.font-mono').innerText()).trim();
  expect(address).toMatch(/^http:\/\/\d+\.\d+\.\d+\.\d+:\d+\/#\/shared\/[\w-]{24}$/);

  // The tablet: another browser altogether, with nothing stored and nobody signed in.
  const tablet = await browser.newPage({ viewport: { width: 820, height: 1180 } });
  await tablet.goto(address);
  await expect(tablet.getByRole('heading', { name: 'Primaris Captain in blue and gold' })).toBeVisible();
  await expect(tablet.getByRole('list', { name: 'Paints' })).toContainText('Macragge Blue');
  // The page is bound like the rest: the cover has its head, and the way in is not under it.
  await expect(tablet.getByRole('banner')).toContainText('Brushwork Codex');
  await expectClearOfCover(tablet.getByRole('button', { name: 'Start painting' }));
  await tablet.getByRole('button', { name: 'Start painting' }).click();
  const bench = tablet.getByRole('dialog');
  await expect(bench).toContainText('Step 1 of 2');
  await expect(bench.getByRole('img', { name: 'The model after step 1' })).toBeVisible();

  // What the network can reach is the guide and the pages, not the app: no key, no making of guides.
  const origin = new URL(address).origin;
  expect((await tablet.request.get(`${origin}/api/health`)).status()).toBe(404);
  expect((await tablet.request.post(`${origin}/api/analyze-uploaded-video`, { data: 'x' })).status()).toBe(404);
  // A name that was never shared opens nothing.
  await tablet.goto(`${origin}/#/shared/${'x'.repeat(24)}`);
  await tablet.reload();
  await expect(tablet.getByRole('alert')).toContainText('no longer shared');
  await tablet.close();
});

test('the model that makes the second look, and how many videos are made at a time, are chosen in the local app', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  stops.push(gemini.close);
  gemini.respond = (ask) => (ask.kind === 'photos' ? judgeKindly(ask.count) : answer(GUIDE));
  const app = await startLocalApp(ports);
  stops.push(app.stop);
  await openLocalApp(page, app);

  await page.getByRole('button', { name: 'Gemini models' }).first().click();
  const dialog = page.getByRole('dialog');
  // What this computer's own settings say, which is what is in use until something is chosen here.
  await expect(dialog.locator('[data-env-says]')).toContainText('gemini-helium writes the guide, gemini-flash-latest then gemini-flash-lite-latest take over');
  await expect(dialog.getByLabel('Writes the guide')).toHaveValue('gemini-helium');
  // There is no key to type: it is in .env.
  await expect(dialog.getByLabel('API key', { exact: true })).toHaveCount(0);

  // A lighter model for the second look, and three videos at a time.
  await dialog.getByLabel('Makes the second look').fill('gemini-flash-lite-latest');
  await dialog.getByLabel('Videos at a time').selectOption('3');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => window.localStorage.getItem('brushwork_codex_videos_at_a_time'))).toBe('3');

  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  // The guide is written by the usual model and gone through again by the one chosen.
  expect(gemini.asked.filter((ask) => ask.kind === 'guide').map((ask) => ask.model)).toEqual(['gemini-helium', 'gemini-flash-lite-latest']);

  // Remembered, and shown again as chosen.
  await page.getByRole('button', { name: 'Gemini models' }).first().click();
  await expect(page.getByRole('dialog').getByLabel('Makes the second look')).toHaveValue('gemini-flash-lite-latest');
  await expect(page.getByRole('dialog').getByLabel('Videos at a time')).toHaveValue('3');
});

test('the app is scored against an answer key from its own Accuracy page, and the next scoring shows what changed', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  stops.push(gemini.close);
  gemini.respond = agreeableGemini();
  const cases = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork_e2e_accuracy_')), 'cases');
  const app = await startLocalApp(ports, { env: { EVAL_CASES_DIR: cases } });
  stops.push(app.stop);
  await openLocalApp(page, app);

  // Nothing to score yet.
  await page.getByRole('button', { name: /Accuracy/ }).first().click();
  const accuracy = page.locator('[data-accuracy]');
  await expect(accuracy).toContainText('No answer keys yet.');
  await expect(accuracy.getByRole('button', { name: 'Score the app' })).toBeDisabled();

  // A guide is made, and as it stands saved as the answer key for its video.
  await page.getByRole('button', { name: /Add Videos/ }).first().click();
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  await page.getByRole('button', { name: /^More actions for/ }).click();
  await page.getByRole('menuitem', { name: 'Save as answer key' }).click();
  await expect(page.getByText(/Saved as an answer key/)).toBeVisible();

  // Listed, but its video cannot be found until the folder is named.
  await page.getByRole('button', { name: /Accuracy/ }).first().click();
  await expect(accuracy).toContainText('Primaris Captain in blue and gold');
  await expect(accuracy).toContainText('Painting a Captain.webm was not found. Say where your videos are, below.');
  await accuracy.getByLabel('Folder your videos are in').fill('/no/such/folder');
  await accuracy.getByRole('button', { name: 'Use this folder' }).click();
  await expect(accuracy.getByRole('alert')).toContainText('There is no folder at /no/such/folder');
  await accuracy.getByLabel('Folder your videos are in').fill(FIXTURES);
  await accuracy.getByRole('button', { name: 'Use this folder' }).click();
  await expect(accuracy).not.toContainText('was not found');

  // Scoring asks first, saying what it will spend, and then shows the score.
  const before = gemini.asked.filter((ask) => ask.kind === 'guide').length;
  await accuracy.getByRole('button', { name: 'Score the app' }).click();
  const asking = page.getByRole('dialog', { name: 'Score the app?' });
  await expect(asking).toContainText('This makes about 2 requests on your Gemini key. The key is a paid one, so they cost money. It takes about as long as making 1 guide, and nothing in your library is changed.');
  await asking.getByRole('button', { name: 'Start' }).click();
  const results = accuracy.locator('[data-accuracy-results]');
  await expect(accuracy.getByRole('heading', { name: 'The last scoring' })).toBeVisible({ timeout: 90_000 });
  await expect(results).toContainText('Primaris Captain in blue and gold: 100 out of 100. No steps missing or merged.');
  await expect(results).toContainText('Average: 100 out of 100.');
  expect(gemini.asked.filter((ask) => ask.kind === 'guide').length - before).toBe(2);

  // The app does worse next time: the fall is shown, with what went missing; and it is still there after a reload.
  gemini.respond = (ask) => (ask.kind === 'guide' ? answer({ ...GUIDE, steps: [GUIDE.steps[0]], faction: { name: 'Unknown' } }) : agreeableGemini()(ask));
  await accuracy.getByRole('button', { name: 'Score the app' }).click();
  await asking.getByRole('button', { name: 'Start' }).click();
  await expect(results).toContainText(/out of 100\. 1 step missing, 1 paint missing\. Down \d+ since last time\./, { timeout: 90_000 });
  await expect(results).toContainText('Steps missing: Shade');
  await expect(results).toContainText('Names wrong: faction');
  await page.reload();
  await expect(page.locator('[data-accuracy-results]')).toContainText('Steps missing: Shade');
});
