// The hosted site: no server of its own, so the browser talks to Gemini directly.
import { expect, test } from '@playwright/test';
import { FIXTURES, SMALL_VIDEO } from './globalSetup';
import {
  answer,
  chooseFolderWith,
  dailyLimit,
  fakeGeminiInBrowser,
  finishedRow,
  GUIDE,
  jobRows,
  makeGuidesFrom,
  NOT_THE_MODEL,
  openHostedSite,
  portsFor,
  serveSite,
  verdict,
} from './support';

let stopSite: () => Promise<void>;
test.beforeEach(async ({ page: _page }, testInfo) => {
  stopSite = await serveSite(portsFor(testInfo).site, FIXTURES);
});
test.afterEach(async () => {
  await stopSite();
});

const photoRequests = (asked: Array<{ kind: string; count?: number }>) =>
  asked.flatMap((ask) => (ask.kind === 'photos' ? [ask.count] : []));

test('a video becomes a guide, with its paints put right and its best frames kept', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);

  // A duplicate paint is merged, and one named only in a step joins the list.
  expect(await finishedRow(page)).toContain('Found 3 paints, 2 steps and 4 photos for Primaris Captain (Ultramarines).');
  // Six moments, each with a stand-in frame either side, and one safety-net frame.
  expect(photoRequests(gemini.asked)).toEqual([19]);

  await page.getByRole('button', { name: /Paint Index/ }).first().click();
  const paints = page.locator('main tbody tr');
  await expect(paints).toHaveCount(3);
  // Name, range, finish and swatch all come from the catalogue, not from the mistakes in the answer.
  await expect(paints.filter({ hasText: 'Macragge Blue' })).toContainText('Base');
  await expect(paints.filter({ hasText: 'Macragge Blue' })).toContainText('#0D407F');
  await expect(paints.filter({ hasText: 'Retributor Armour' })).toContainText('Citadel');
  await expect(paints.filter({ hasText: 'Nuln Oil' })).toContainText('Shade');
});

test('when every moment the model picked is wrong, the safety-net frame gives the guide its photo', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) =>
    ask.kind === 'guide'
      ? answer(GUIDE)
      : answer({
          boxes: Array.from({ length: ask.count }, (_, i) =>
            i === ask.count - 1 ? verdict(7, 'Front', 'The finished captain') : NOT_THE_MODEL
          ),
        });
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);

  expect(await finishedRow(page)).toContain('and 1 photo for');
  await page.getByRole('button', { name: /Check guide/ }).first().click();
  await expect(page.getByRole('img', { name: /The finished captain/ }).first()).toBeVisible();
});

test('photos a short answer leaves out are asked about again, not thrown away', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  let photoAsks = 0;
  gemini.respond = (ask) => {
    if (ask.kind === 'guide') {return answer(GUIDE);}
    photoAsks += 1;
    // The first answer covers only five of the frames.
    const given = photoAsks === 1 ? 5 : ask.count;
    return answer({ boxes: Array.from({ length: given }, (_, i) => verdict(6, ['Front', 'Back', 'Top', 'Left side'][i % 4])) });
  };
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);

  expect(await finishedRow(page)).toContain('and 4 photos for');
  expect(photoRequests(gemini.asked)).toEqual([19, 14]);
});

test('a guide made by a backup model is marked, and made again once the main model is back', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) => {
    if (ask.kind === 'photos') {return answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) });}
    return ask.model === 'gemini-helium' ? dailyLimit() : answer(GUIDE);
  };
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);

  const row = await finishedRow(page);
  expect(row).toContain("Made with gemini-flash-latest, because today's allowance for gemini-helium is used up.");
  // One upload, then each model in turn; the lighter model judges the photos.
  expect(gemini.asked.map((ask) => `${ask.kind} ${ask.model}`)).toEqual([
    'guide upload',
    'guide gemini-helium',
    'guide gemini-flash-latest',
    'photos gemini-flash-lite-latest',
  ]);

  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await expect(page.getByRole('button', { name: '1 by a backup model' })).toBeVisible();

  // The next day: the allowance is back. A fresh page forgets which models were spent.
  gemini.respond = (ask) =>
    ask.kind === 'guide'
      ? answer({ ...GUIDE, title: 'Primaris Captain, made by the main model' })
      : answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) });
  await page.reload();
  await page.getByRole('button', { name: /Add Videos/ }).first().click();
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(SMALL_VIDEO);
  // It already has a guide, but one nobody has checked and a backup model made: it is redone by default.
  await expect(page.getByRole('checkbox', { name: /Redo backup-model guides/ })).toBeChecked();
  await page.getByRole('button', { name: 'Make 1 guide' }).click();
  await finishedRow(page);

  // The new guide has taken the old one's place.
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await expect(page.getByText('Primaris Captain, made by the main model').first()).toBeVisible();
  await expect(page.getByText(/Showing 1 of 1 guide/)).toBeVisible();
  await expect(page.getByRole('button', { name: /by a backup model/ })).toHaveCount(0);
});

test('a video still waiting when the page is closed is offered again, and carries on', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiInBrowser(page);
  // Gemini never answers: the video is still in the queue when the page goes away.
  gemini.respond = (ask) => (ask.kind === 'guide' ? { hang: true } : answer({ boxes: [] }));
  await openHostedSite(page, ports.site);
  await chooseFolderWith(page, `http://127.0.0.1:${ports.site}/fixtures`, 'Painting a Captain.webm');
  await page.getByRole('button', { name: /^Make/ }).click();
  await expect(jobRows(page).first()).toContainText('Extracting steps');
  const uploadsBefore = gemini.asked.filter((ask) => ask.model === 'upload').length;
  expect(uploadsBefore).toBe(1);

  await page.reload();
  gemini.respond = (ask) =>
    ask.kind === 'guide' ? answer(GUIDE) : answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) });
  await page.getByRole('button', { name: /Add Videos/ }).first().click();
  const leftOver = page.getByRole('region', { name: 'Left over from last time' });
  await expect(leftOver).toContainText('1 video or PDF was still waiting');
  await expect(jobRows(page)).toHaveCount(0);

  await leftOver.getByRole('button', { name: 'Carry on' }).click();
  expect(await finishedRow(page)).toContain('for Primaris Captain (Ultramarines)');
  await expect(leftOver).toHaveCount(0);
  // It carried on from the upload already made, rather than sending the video again.
  expect(gemini.asked.filter((ask) => ask.model === 'upload').length).toBe(uploadsBefore);

  // Nothing is offered a second time.
  await page.reload();
  await page.getByRole('button', { name: /Add Videos/ }).first().click();
  await expect(page.getByRole('region', { name: 'This device' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Left over from last time' })).toHaveCount(0);
});
