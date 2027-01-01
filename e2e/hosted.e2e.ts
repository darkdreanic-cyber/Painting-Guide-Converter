// The hosted site: no server of its own, so the browser talks to Gemini directly.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { FIXTURES, LARGE_VIDEO, SMALL_VIDEO } from './globalSetup';
import {
  answer,
  storedSheetSizes,
  stripStoredPhotos,
  chooseFolderWith,
  dailyLimit,
  expectClearOfCover,
  fakeGeminiInBrowser,
  finishedRow,
  GUIDE,
  jobRows,
  makeGuidesFrom,
  makePdf,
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

test('on a short tablet screen the button that makes guides is in sight, not under the cover', async ({ page }, testInfo) => {
  // Short enough that the bar holding the button is pinned to the foot of the screen.
  await page.setViewportSize({ width: 1024, height: 560 });
  await fakeGeminiInBrowser(page);
  await openHostedSite(page, portsFor(testInfo).site);
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(SMALL_VIDEO);
  await expectClearOfCover(page.getByRole('button', { name: /^Make/ }));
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
  const paints = page.locator('main [data-paint]');
  await expect(paints).toHaveCount(3);
  // Name, range, finish and swatch all come from the catalogue, not from the mistakes in the answer.
  await expect(paints.filter({ hasText: 'Macragge Blue' })).toContainText('Base');
  await expect(paints.filter({ hasText: 'Macragge Blue' })).toContainText('#31437B');
  await expect(paints.filter({ hasText: 'Retributor Armour' })).toContainText('Citadel');
  await expect(paints.filter({ hasText: 'Nuln Oil' })).toContainText('Shade');
});

/** A step as a second look writes one. */
const foundStep = (title: string, section: string, paint: string, timestamp: string) =>
  ({ stepNumber: 0, section, title, instruction: `${title} with ${paint}.`, paintsUsed: [paint], timestamp, photoTimestamp: timestamp });

test('the second look adds a step that was missed and splits one that was two, and the guide says so', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  const usual = gemini.respond;
  gemini.respond = (ask) =>
    ask.kind === 'guide' && ask.secondLook
      ? answer({
          // The trim was never written up; the basecoat was two paints on two areas.
          missed: [{ after: 2, step: foundStep('Gold trim', 'Trim', 'Retributor Armour', '0:18') }],
          merged: [{ stepNumber: 1, steps: [foundStep('Basecoat the armour', 'Armour', 'Macragge Blue', '0:05'), foundStep('Basecoat the cloak', 'Cloak', 'Mephiston Red', '0:08')] }],
          newPaints: [{ name: 'Mephiston Red', brand: 'Citadel', finish: 'Matte', hexColor: '#9A1115', areaApplied: 'Cloak' }],
        })
      : usual(ask);
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);

  const row = await finishedRow(page);
  expect(row).toContain('4 steps');
  expect(row).toContain('A second look added 1 step and split 1: read them against the video.');
  expect(gemini.asked.flatMap((ask) => (ask.kind === 'guide' && ask.model !== 'upload' ? [ask.secondLook] : []))).toEqual([false, true]);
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
    // The second time through the video, for steps missed or merged.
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
  await expect(page.getByText(/^1 guide\b/)).toBeVisible();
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

test('a guide\'s menu in the library opens over the guide beneath it, not under it', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  const names = ['Captain', 'Lieutenant', 'Sergeant'];
  let made = 0;
  gemini.respond = (ask) => {
    if (ask.kind === 'photos') {return answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) });}
    if (ask.secondLook) {return answer({ missed: [], merged: [], newPaints: [] });}
    made += 1;
    return answer({ ...GUIDE, title: `Guide ${made}`, model: { ...GUIDE.model, name: names[(made - 1) % names.length] } });
  };
  await openHostedSite(page, portsFor(testInfo).site);
  // Three guides: at a phone's width the library stands two to a row, so the third is beneath the first.
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  for (let more = 0; more < 2; more += 1) {
    await page.getByRole('button', { name: 'Clear finished' }).click();
    await page.locator('input[aria-label="Videos on this device"]').setInputFiles(SMALL_VIDEO);
    await page.getByRole('checkbox', { name: /already has a guide/ }).check();
    await page.getByRole('button', { name: /^Make/ }).click();
    await finishedRow(page);
  }

  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const view of ['Photo gallery', 'Compact list']) {
    await page.getByRole('button', { name: view }).click();
    const cards = page.locator('[data-guide]');
    await expect(cards).toHaveCount(3);
    const first = cards.first();
    // As a pointer does it: over the guide, then its menu button.
    await first.hover();
    await first.getByRole('button', { name: /^More actions for/ }).click();
    const items = first.getByRole('menuitem');
    await expect(items.first()).toBeVisible();
    // Every item must be what a tap reaches at its left end, its middle and its right end:
    // nothing drawn over any part of it. (The guide beneath covered only the left of the menu.)
    for (const item of await items.all()) {
      const covered = await item.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const y = box.top + box.height / 2;
        return [box.left + 6, box.left + box.width / 2, box.right - 6].filter((x) => {
          const hit = document.elementFromPoint(x, y);
          return hit === null || !(el === hit || el.contains(hit));
        }).length;
      });
      expect(covered, `${view}: "${(await item.textContent())?.trim()}" is partly covered`).toBe(0);
    }
    await page.keyboard.press('Escape');
  }
});

test('a guide is checked, followed step by step, and its steps found by search', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  let guidesAsked = 0;
  gemini.respond = (ask) => {
    if (ask.kind === 'photos') {return answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) });}
    guidesAsked += 1;
    return answer(guidesAsked === 1 ? GUIDE : { ...GUIDE, title: 'A second guide', model: { ...GUIDE.model, name: 'Lieutenant' } });
  };
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  // A second guide from the same video, so there are two to review.
  await page.getByRole('button', { name: 'Clear finished' }).click();
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(SMALL_VIDEO);
  await page.getByRole('checkbox', { name: /already has a guide/ }).check();
  await page.getByRole('button', { name: /^Make/ }).click();
  await finishedRow(page);

  // Reviewing: the guide says what to look at, and each step has its photo.
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  await expect(page.getByRole('list', { name: 'What to check' })).toContainText(
    'Retributor Armour: this name was only heard or judged by eye'
  );
  await expect(page.getByText('Name only heard: check it')).toHaveCount(1);
  await expect(page.getByRole('img', { name: /The model after step/ })).toHaveCount(2);
  // The sheets of step photos are not counted or shown as photos of the finished model.
  await expect(page.getByText('4 reference photos')).toBeVisible();

  // At the workbench: one step at a time, and the place is remembered.
  await expectClearOfCover(page.getByRole('button', { name: 'Start painting' }));
  await page.getByRole('button', { name: 'Start painting' }).click();
  const workbench = page.getByRole('dialog');
  await expectClearOfCover(workbench.getByRole('button', { name: 'Next step' }));
  await expect(workbench).toContainText('Step 1 of 2');
  await expect(workbench.getByRole('heading', { name: 'Basecoat' })).toBeVisible();
  await expect(workbench.getByRole('list', { name: 'Paints for this step' })).toContainText('Macragge Blue');
  await expect(workbench.getByRole('img', { name: 'The model after step 1' })).toBeVisible();
  // It opens on the whole guide: the step in hand in full, the other folded to a row that a tap opens.
  const views = workbench.getByRole('group', { name: 'How the steps are shown' });
  await expect(views.getByRole('button', { name: 'Whole guide' })).toHaveAttribute('aria-pressed', 'true');
  await expect(workbench.getByText('You are here')).toBeVisible();
  await expect(workbench.getByRole('heading', { name: 'Shade' })).toHaveCount(0);
  await workbench.getByRole('button', { name: /^Shade Wash the recesses/ }).click();
  await expect(workbench).toContainText('Step 2 of 2');
  await expect(workbench.getByRole('heading', { name: 'Shade' })).toBeVisible();
  await workbench.getByRole('button', { name: /^Basecoat Two thin coats/ }).click();
  await expect(workbench).toContainText('Step 1 of 2');
  // One step at a time shows only the step in hand, and is what the bench opens on from then on.
  await views.getByRole('button', { name: 'One step' }).click();
  await expect(workbench.getByText('You are here')).toHaveCount(0);
  await expect(workbench.getByRole('button', { name: /^Shade Wash the recesses/ })).toHaveCount(0);
  await expect(workbench.getByRole('heading', { name: 'Basecoat' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(workbench).toContainText('Step 2 of 2');
  await page.keyboard.press('Escape');
  await expect(workbench).toHaveCount(0);
  await page.getByRole('button', { name: 'Start painting' }).click();
  await expect(workbench).toContainText('Step 2 of 2');
  await expect(views.getByRole('button', { name: 'One step' })).toHaveAttribute('aria-pressed', 'true');
  await workbench.getByRole('button', { name: 'Finished' }).click();
  // Back on the guide's own page, it says the guide is done.
  await expect(page.locator('[data-all-steps-done]')).toHaveText('All 2 steps done.');

  // Marking it reviewed goes straight to the next guide nobody has checked.
  await page.getByRole('button', { name: 'Looks right: next (1 left)' }).click();
  await expect(page.getByRole('heading', { name: 'A second guide' })).toBeVisible();
  await page.getByRole('button', { name: 'Looks right: mark as checked' }).click();
  await expect(page.getByText('Every guide has been checked.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'What to check' })).toHaveCount(0);

  // A step found by search opens its guide at that step.
  await page.getByRole('button', { name: /Recipe Book/ }).first().click();
  await page.getByRole('button', { name: 'Find a step' }).click();
  // The search is part of the recipe book, with an address of its own that an old link still reaches.
  await expect(page).toHaveURL(/#\/steps$/);
  const bar = page.getByRole('navigation', { name: 'Primary navigation' });
  await expect(bar.getByRole('button', { name: /Recipe Book/ })).toHaveAttribute('aria-current', 'page');
  await expect(bar.getByRole('button')).toHaveText([/Guide Library/, /Recipe Book/, /Projects/, /Paint Index/, /Add Videos/, /Backups/]);
  await page.getByRole('searchbox').fill('recesses');
  const hits = page.getByRole('list', { name: 'Matching steps' }).getByRole('listitem');
  await expect(hits).toHaveCount(2);
  await expect(page.getByText('2 steps in 2 guides')).toBeVisible();
  await hits.filter({ hasText: 'Lieutenant' }).getByRole('button').click();
  await expect(page.getByRole('dialog')).toContainText('A second guide');
  await expect(page.getByRole('dialog')).toContainText('Step 2 of 2');
});

test('a better frame is picked from the video by hand, for a step and for the finished model', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) =>
    ask.kind === 'photos' ? answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) }) : answer(GUIDE);
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();

  const stepPhoto = page.getByRole('img', { name: /The model after step 1/ });
  const before = await stepPhoto.evaluate((el) => getComputedStyle(el).backgroundImage);
  await expect(page.getByText('4 reference photos')).toBeVisible();

  // Step photos are kept full size: two of 640 pixels side by side, not squeezed to fit.
  // Each photo says the moment it was taken from, and that the app reckoned it (a), so it can be taken again from there.
  expect(await storedSheetSizes(page)).toEqual(['Step photos|2|640x360|0:05,0:12|9.6a,23.1a at 1280x360']);

  // A step's photo: the video is asked for once, opens at the step, and can be nudged.
  await page.getByRole('button', { name: 'Change photo for step 1' }).click();
  const picker = page.getByRole('dialog');
  await expect(picker).toContainText('Photo for step 1: Basecoat');
  await expect(picker).toContainText('Painting a Captain.webm');
  await picker.locator('input[aria-label="Video to pick a frame from"]').setInputFiles(SMALL_VIDEO);
  const use = picker.getByRole('button', { name: 'Use this frame' });
  await expect(use).toBeEnabled();
  await expect(picker.getByText('0:05', { exact: true })).toBeVisible();
  await picker.getByRole('button', { name: 'Forward 5 seconds' }).click();
  await expect(picker.getByText('0:10', { exact: true })).toBeVisible();
  await use.click();
  await expect(picker).toHaveCount(0);
  await expect(page.getByText('Step 1 has a new photo.')).toBeVisible();
  // The step's cell of the sheet is a different picture; the other step keeps its own.
  await expect.poll(() => stepPhoto.evaluate((el) => getComputedStyle(el).backgroundImage)).not.toBe(before);
  await expect(page.getByRole('img', { name: /The model after step/ })).toHaveCount(2);
  await expect(page.getByText('4 reference photos')).toBeVisible();
  // Marked as picked by hand (h), at the moment picked: no retake will ever replace it.
  expect(await storedSheetSizes(page)).toEqual(['Step photos|2|640x360|0:05,0:12|10h,23.1a at 1280x360']);

  // A photo of the finished model: the video is remembered, and opens near its end.
  await page.getByRole('button', { name: 'Pick from Video' }).click();
  await expect(picker).toContainText('Photo of the finished model');
  await expect(picker.getByText('0:28', { exact: true })).toBeVisible();
  await picker.getByRole('button', { name: 'Use this frame' }).click();
  await expect(page.getByText('Added the frame to the finished model photos.')).toBeVisible();
  await expect(page.getByText('5 reference photos')).toBeVisible();

  // It is kept: once the browser has written it down, it is still there when the page is opened again.
  await expect.poll(() => storedImageCount(page)).toBe(6);
  await page.reload();
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  await expect(page.getByText('5 reference photos')).toBeVisible();
});

/** How many of the guides written to this browser's storage carry a tag. */
function storedGuidesTagged(page: Page, tag: string): Promise<number> {
  return page.evaluate(
    (wanted) =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open('brushwork_codex_library_v1');
        open.onerror = () => resolve(-1);
        open.onsuccess = () => {
          const all = open.result.transaction('records').objectStore('records').getAll();
          all.onerror = () => resolve(-1);
          all.onsuccess = () => {
            const stored = all.result as Array<{ record?: { guide?: { tags?: Array<string> } } }>;
            open.result.close();
            resolve(stored.filter((each) => each.record?.guide?.tags?.includes(wanted)).length);
          };
        };
      }),
    tag
  );
}

/** How many images (photos and sheets) the guide written to this browser's storage holds. */
function storedImageCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open('brushwork_codex_library_v1');
        open.onerror = () => resolve(-1);
        open.onsuccess = () => {
          const all = open.result.transaction('records').objectStore('records').getAll();
          all.onerror = () => resolve(-1);
          all.onsuccess = () => {
            const [first] = all.result as Array<{ record?: { guide?: { finishedImages?: Array<unknown> } } }>;
            open.result.close();
            resolve(first?.record?.guide?.finishedImages?.length ?? 0);
          };
        };
      })
  );
}

test('a watched folder has guides made from new videos as they arrive, from whichever page is open', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) =>
    ask.kind === 'photos' ? answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) }) : answer(GUIDE);
  await openHostedSite(page, ports.site);
  await chooseFolderWith(page, `http://127.0.0.1:${ports.site}/fixtures`, 'Painting a Captain.webm');
  const folders = page.getByRole('region', { name: 'This device' });
  await folders.getByRole('checkbox', { name: 'Make guides from new files in Tutorials' }).check();
  await expect(folders).toContainText('1 video · new files are made into guides while this page is open');

  // A second video is put in the folder. What was there already is not touched.
  await page.evaluate(async (url) => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('Tutorials');
    const writer = await (await folder.getFileHandle('Painting a Lieutenant.webm', { create: true })).createWritable();
    await writer.write(await (await fetch(url)).blob());
    await writer.close();
  }, `http://127.0.0.1:${ports.site}/fixtures/${encodeURIComponent('Painting a Captain.webm')}`);
  // The folder is looked through every half minute, and whenever the page comes back into view.
  const look = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await look();
  // First it is noticed, and left a moment in case it is still being copied in.
  await expect(folders).toContainText('2 videos');
  expect(gemini.asked.filter((ask) => ask.kind === 'guide')).toHaveLength(0);

  // Still the same size at the next look: its guide is made, though another page is open.
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await look();
  await expect(page.getByText('1 new file in “Tutorials”. Making its guide.')).toBeVisible();
  await expect(page.getByText('Primaris Captain in blue and gold').first()).toBeVisible({ timeout: 90_000 });
  // Only the newcomer was made into a guide: asked for, then gone through a second time.
  expect(gemini.asked.filter((ask) => ask.kind === 'guide' && ask.model !== 'upload')).toHaveLength(2);

  // The choice is remembered.
  await page.reload();
  await page.getByRole('button', { name: /Add Videos/ }).first().click();
  await expect(page.getByRole('checkbox', { name: 'Make guides from new files in Tutorials' })).toBeChecked();
});

test('every guide can be deleted at once, with a backup downloaded first that brings them back', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) =>
    ask.kind === 'photos' ? answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) }) : answer(GUIDE);
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);

  await page.getByRole('button', { name: /^Backups/ }).first().click();
  await expect(page.getByText(/Your library holds 1 guide,/)).toBeVisible();
  await page.getByRole('button', { name: 'Delete All Guides' }).click();
  const confirm = page.getByRole('dialog');
  await expect(confirm).toContainText('Delete your guide?');
  await expect(confirm).toContainText('A backup file is downloaded first');

  // Cancelling changes nothing.
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText(/Your library holds 1 guide,/)).toBeVisible();

  await page.getByRole('button', { name: 'Delete All Guides' }).click();
  const downloading = page.waitForEvent('download');
  await confirm.getByRole('button', { name: 'Delete the Guide' }).click();
  const backup = await (await downloading).path();
  await expect(page.getByText('Deleted 1 guide. The backup is in your downloads.')).toBeVisible();
  await expect(page.getByText(/Your library holds 0 guides,/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete All Guides' })).toBeDisabled();

  // Gone for good, as far as the browser's storage goes.
  await expect.poll(() => storedImageCount(page)).toBe(0);
  await page.reload();
  await page.getByRole('button', { name: /^Backups/ }).first().click();
  await expect(page.getByText(/Your library holds 0 guides,/)).toBeVisible();

  // And the backup brings it back, photos and all.
  await page.locator('input[aria-label="Restore a library backup file"]').setInputFiles(backup);
  await expect(page.getByText(/Your library holds 1 guide,/)).toBeVisible();
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  await expect(page.getByText('4 reference photos')).toBeVisible();
});

const isPicture = ([r, g, b]: Array<number>) => r > 150 && g < 90 && b > 90 && b < 170;
const isPaper = ([r, g, b]: Array<number>) => r > 230 && g > 230 && b > 230;

test('a PDF guide\'s photos are the pictures on its pages, not the pages themselves', async ({ page, browser }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) =>
    ask.kind === 'photos'
      ? answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) })
      : answer({ guides: [{ ...GUIDE, finishedModelPages: [{ page: 1, angle: 'Front', caption: 'The finished captain' }, { page: 2, angle: 'Back', caption: 'From behind' }] }] });

  // Page 1 is print with a photograph placed on it; page 2 is print alone.
  const swatch = await browser.newPage({ viewport: { width: 600, height: 400 } });
  await swatch.setContent('<body style="margin:0;background:rgb(192,32,128)"></body>');
  const photograph = await swatch.screenshot({ type: 'jpeg', quality: 90 });
  await swatch.close();
  const pdf = path.join(os.tmpdir(), `brushwork_e2e_${ports.site}_pictures.pdf`);
  fs.writeFileSync(
    pdf,
    makePdf([
      { text: 'Primaris Captain in blue and gold, a painting guide', image: { jpeg: photograph, pixels: [600, 400], at: [156, 300, 300, 200] } },
      { text: 'Basecoat with Macragge Blue, then shade with Nuln Oil' },
    ])
  );

  await openHostedSite(page, ports.site);
  await makeGuidesFrom(page, pdf);
  await finishedRow(page);
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  await expect(page.getByText('2 reference photos')).toBeVisible();

  // The first photo is the photograph cut out of page 1: its colour edge to edge, no paper round it.
  const photos = await storedPhotoColours(page);
  expect(photos).toHaveLength(2);
  expect(photos.filter((photo) => photo.colours.every(isPicture))).toHaveLength(1);
  // Page 2 has no picture of its own, so the page itself stands in, as before.
  expect(photos.filter((photo) => photo.colours.some(isPaper))).toHaveLength(1);
});

/** For each photo of the guide in this browser's storage: the colours at its corners and its middle. */
function storedPhotoColours(page: Page): Promise<Array<{ caption: string; colours: Array<Array<number>> }>> {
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
      images.map(async ({ caption, dataUrl }) => {
        const img = new Image();
        img.src = dataUrl;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0);
        const at = (x: number, y: number) => Array.from(ctx?.getImageData(Math.round(x), Math.round(y), 1, 1).data ?? []).slice(0, 3);
        const [w, h] = [canvas.width, canvas.height];
        return { caption, colours: [at(4, 4), at(w - 5, 4), at(4, h - 5), at(w - 5, h - 5), at(w / 2, h / 2)] };
      })
    );
  });
}

test('the Drive setting being on is not said to keep photos safe while they are not in Drive', async ({ page }, testInfo) => {
  await fakeGeminiInBrowser(page);
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  await page.getByRole('button', { name: /^Backups/ }).first().click();
  await expect(page.locator('[data-drive-not-copied]')).toHaveCount(0);
  await page.getByLabel('Keep full-size photos in Google Drive').check();
  // On, with Drive not connected and nothing copied: said at the setting and at the head of the page, for as long as it is so.
  await expect(page.locator('[data-drive-not-copied]')).toContainText(/\d+ photos are not in Google Drive\. This setting keeps a photo there only once it has been copied, and nothing is copied by itself\. Google Drive is not connected on this device, so none can be copied until it is\./);
  await expect(page.locator('[data-drive-not-copied-top]')).toContainText('“Keep full-size photos in Google Drive” is on, and');
  await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /^Backups/ }).first().click();
  await expect(page.locator('[data-drive-not-copied]')).toBeVisible();
});

test('a guide that has lost its photos has its step photos taken again from the video', async ({ page }, testInfo) => {
  await fakeGeminiInBrowser(page);
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  await stripStoredPhotos(page);
  await page.reload();

  // Backups says what is missing.
  await page.getByRole('button', { name: /^Backups/ }).first().click();
  await expect(page.locator('[data-mend-photos]')).toContainText('1 guide is missing photos: 2 step photos, and 1 guide has no photo of the finished model.');

  // On the guide's own page the video is asked for, since no folder is remembered here.
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  await expect(page.getByRole('img', { name: /The model after step/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Take 2 missing step photos from the video' })).toBeVisible();
  await page.locator('input[aria-label="Choose this guide’s video"]').setInputFiles(SMALL_VIDEO);
  await expect(page.getByText('Took 2 step photos again from the video.')).toBeVisible();
  await expect(page.getByRole('img', { name: /The model after step/ })).toHaveCount(2);
  await expect(page.locator('[data-retake-step-photos]')).toHaveCount(0);
  // Marked as taken again (r), so that a better retake may take their place.
  expect(await storedSheetSizes(page)).toEqual(['Step photos|2|640x360|0:05,0:12|9.6r,23.1r at 1280x360']);
});


test('a part shown painted two ways stays two ways, in the guide, at the workbench and in the recipe book', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  const steps = [
    { section: 'Armour', title: 'Basecoat the armour', instruction: 'Two thin coats.', paintsUsed: ['Macragge Blue'], timestamp: '0:02' },
    { section: 'Skin', variation: 'Light skin', title: 'Light basecoat', instruction: 'Cadian Fleshtone all over.', paintsUsed: ['Cadian Fleshtone'], timestamp: '0:06' },
    { section: 'Skin', variation: 'Light skin', title: 'Light shade', instruction: 'Wash with Reikland Fleshshade.', paintsUsed: ['Reikland Fleshshade'], timestamp: '0:10' },
    { section: 'Skin', variation: 'Dark skin', title: 'Dark basecoat', instruction: 'Catachan Fleshtone all over.', paintsUsed: ['Catachan Fleshtone'], timestamp: '0:14' },
    { section: 'Trim', title: 'Gold trim', instruction: 'Pick out the trim.', paintsUsed: ['Retributor Armour'], timestamp: '0:20' },
  ];
  const paints = ['Macragge Blue', 'Cadian Fleshtone', 'Reikland Fleshshade', 'Catachan Fleshtone', 'Retributor Armour'].map((name) => ({
    name, brand: 'Citadel', finish: 'Matte', hexColor: '#888888', areaApplied: 'General', evidence: 'label',
  }));
  gemini.respond = (ask) =>
    ask.kind === 'photos' ? answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) }) : answer({ ...GUIDE, paints, steps });
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();

  // The guide: every way is there to read, until one is picked.
  const fork = page.getByRole('group', { name: 'Ways to paint: Skin' });
  await expect(fork).toContainText('Skin is shown painted 2 ways');
  await expect(page.getByRole('heading', { name: 'Light basecoat' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Dark basecoat' })).toBeVisible();
  await fork.getByRole('button', { name: 'Dark skin' }).click();
  await expect(page.getByRole('heading', { name: 'Light basecoat' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Light shade' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Dark basecoat' })).toBeVisible();

  // The workbench follows the way picked: three steps, not five.
  await page.getByRole('button', { name: 'Start painting' }).click();
  const bench = page.getByRole('dialog');
  await expect(bench).toContainText('Step 1 of 3');
  await page.keyboard.press('ArrowRight');
  await expect(bench.getByRole('heading', { name: 'Dark basecoat' })).toBeVisible();
  await expect(bench).toContainText('Step 2 of 3');
  // At the fork the other way is one tap away, and the path changes with it.
  await bench.getByRole('group', { name: 'Ways to paint: Skin' }).getByRole('button', { name: 'Light skin' }).click();
  await expect(bench.getByRole('heading', { name: 'Light basecoat' })).toBeVisible();
  await expect(bench).toContainText('Step 2 of 4');
  // Everything is numbered along the way taken: the chips run 1 to 4, and the trim is step 4, not 5.
  await bench.getByRole('button', { name: 'One step' }).click();
  await expect(bench.getByRole('navigation', { name: 'Jump to a step' }).getByRole('button')).toHaveText(['1', '2', '3', '4']);
  await expect(bench.getByRole('button', { name: 'Step 4: Gold trim' })).toBeVisible();
  await bench.getByRole('button', { name: 'All paints' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Retributor Armour' }).last()).toContainText('Step 4');
  await expect(page.getByRole('listitem').filter({ hasText: 'Reikland Fleshshade' }).last()).toContainText('Step 3');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(bench.getByRole('heading', { name: 'Gold trim' })).toBeVisible();
  await expect(bench.getByRole('button', { name: 'Finished' })).toBeVisible();
  await page.keyboard.press('Escape');

  // The recipe book: each way is a recipe of its own, under what is being painted.
  await page.getByRole('button', { name: /Recipe Book/ }).first().click();
  await expect(page.getByText('4 recipes from 1 guide')).toBeVisible();
  const subjects = page.getByRole('group', { name: 'What is being painted' });
  await expect(subjects.getByRole('button', { name: /Skin & flesh/ })).toContainText('2');
  await subjects.getByRole('button', { name: /Skin & flesh/ }).click();
  const recipes = page.getByRole('list', { name: 'Recipes' }).getByRole('listitem').filter({ has: page.getByRole('heading') });
  await expect(recipes).toHaveCount(2);
  await expect(recipes.first()).toContainText('Skin · Light skin');
  await expect(recipes.first().getByRole('list', { name: 'Paints, in the order they are used' })).toContainText('Cadian Fleshtone');
  await expect(recipes.first().getByRole('list', { name: 'Paints, in the order they are used' })).toContainText('Reikland Fleshshade');
  // A recipe the book has in the wrong place is filed somewhere else by hand, and stays there.
  await recipes.first().getByRole('combobox', { name: /^Where Skin · Light skin of .* is filed$/ }).selectOption({ label: 'Hair & fur' });
  await expect(recipes).toHaveCount(0);
  await expect(subjects.getByRole('button', { name: /Hair & fur/ })).toContainText('2');
  await page.reload();
  await page.getByRole('button', { name: /Recipe Book/ }).first().click();
  await subjects.getByRole('button', { name: /Hair & fur/ }).click();
  await expect(recipes).toHaveCount(2);
  await recipes.first().getByRole('combobox').selectOption({ label: 'Skin & flesh' });
  await subjects.getByRole('button', { name: /Skin & flesh/ }).click();
  await expect(recipes).toHaveCount(2);
  // A recipe opens the guide at its first step.
  await recipes.nth(1).getByRole('button', { name: 'Open at step 4' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Dark basecoat' })).toBeVisible();
});

test('a guide is shown in the paints on your shelf, or in another maker\'s range', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) =>
    ask.kind === 'photos' ? answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) }) : answer(GUIDE);
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);

  // Your shelf: a paint the guide uses, ticked where it is listed, and one from another maker found in the whole catalogue.
  await page.getByRole('button', { name: /Paint Index/ }).first().click();
  await page.getByRole('checkbox', { name: 'I own Macragge Blue (Citadel)' }).check();
  const mine = page.getByRole('region', { name: 'My paints' });
  // Folded until opened, so the paints being looked up come first.
  await mine.getByRole('button', { name: 'Show my paints' }).click();
  await mine.getByLabel('Find a paint to add').fill('vallejo game black wash');
  await mine.getByRole('checkbox', { name: /^I own Black Wash \(Vallejo Game Color\)/ }).check();
  await expect(mine).toContainText('2 paints on your shelf.');

  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  // One of its three paints is owned; the black wash will do for Nuln Oil; the gold is to buy.
  await expect(page.getByLabel('How much of this guide you own')).toHaveText('On your shelf: 1 of 3 · 1 close match · 1 to buy');

  const paints = page.getByRole('heading', { name: 'Paint List' }).locator('xpath=ancestor::section[1]');
  await paints.getByLabel('Show what to use from').selectOption('owned');
  await expect(paints.getByRole('listitem').filter({ hasText: 'Macragge Blue' }).first()).toContainText('On your shelf');
  await expect(paints.getByRole('listitem').filter({ hasText: 'Nuln Oil' }).first()).toContainText('Black Wash');
  await expect(paints.getByRole('listitem').filter({ hasText: 'Retributor Armour' }).first()).toContainText('Nothing on your shelf does this job');

  // In another maker's range every paint gets its nearest, and the workbench shows it beside the one named.
  await paints.getByLabel('Show what to use from').selectOption('army-painter');
  await expect(paints.getByRole('listitem').filter({ hasText: 'Retributor Armour' }).first()).toContainText(/→.*Army Painter/);
  await page.getByRole('button', { name: 'Start painting' }).click();
  await expect(page.getByRole('dialog').getByRole('list', { name: 'Paints for this step' })).toContainText(/Macragge Blue.*→.*Army Painter/s);
  await page.keyboard.press('Escape');

  // The choice is kept for the next visit.
  await page.reload();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  await expect(page.getByLabel('Show what to use from')).toHaveValue('army-painter');
});

test('the workbench plays the tutorial itself for the step on show, from a folder the app remembers', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) =>
    ask.kind === 'photos' ? answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) }) : answer(GUIDE);
  await openHostedSite(page, ports.site);
  await chooseFolderWith(page, `http://127.0.0.1:${ports.site}/fixtures`, 'Painting a Captain.webm');
  await page.getByRole('button', { name: /^Make/ }).click();
  await finishedRow(page);
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  await page.getByRole('button', { name: 'Start painting' }).click();
  const bench = page.getByRole('dialog');

  // The video is found in the remembered folder: nothing has to be chosen.
  await bench.getByRole('button', { name: 'Watch this step' }).click();
  const video = bench.getByLabel('The tutorial, at step 1');
  const now = () => video.evaluate((el: HTMLVideoElement) => el.currentTime);
  // Step 1 starts at 0:05 and step 2 at 0:12: it plays within that stretch, and round again.
  await expect.poll(now).toBeGreaterThanOrEqual(5);
  await video.evaluate((el: HTMLVideoElement) => {
    el.currentTime = 11.8;
  });
  await expect.poll(now, { timeout: 15_000 }).toBeLessThan(11);
  expect(await now()).toBeGreaterThanOrEqual(5);

  // The next step: its own stretch, in the same player.
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => bench.getByLabel('The tutorial, at step 2').evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThanOrEqual(12);
  await bench.getByRole('button', { name: 'Back to the photo' }).click();
  await expect(bench.getByRole('img', { name: 'The model after step 2' })).toBeVisible();
});

test('a question is answered from the guides, with the steps it came from, and techniques have pages of their own', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) => {
    if (ask.kind === 'photos') {return answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) });}
    // The question arrives with the steps found for it, numbered.
    if (ask.prompt.startsWith('Question:')) {return answer({ answer: 'Wash the recesses with Nuln Oil [1].', used: [1] });}
    return answer(GUIDE);
  };
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);

  await page.getByRole('button', { name: /Recipe Book/ }).first().click();
  await page.getByRole('button', { name: 'Find a step' }).click();
  const ask = page.getByRole('region', { name: 'Ask your guides' });
  await ask.getByLabel('Your question').fill('How are the recesses shaded?');
  await ask.getByRole('button', { name: 'Ask' }).click();
  await expect(ask).toContainText('Wash the recesses with Nuln Oil [1].');
  await expect(ask).toContainText('Answered by Gemini');
  // Gemini was sent the step that bears on it, not the whole library.
  const sent = gemini.asked.flatMap((each) => (each.kind === 'guide' && each.prompt.startsWith('Question:') ? [each.prompt] : []));
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain('Question: How are the recesses shaded?');
  expect(sent[0]).toMatch(/\[1\] From "Primaris Captain in blue and gold" \(Primaris Captain, Ultramarines; instructor: Duncan Rhodes\), step 2: Shade/);
  // The source opens the guide at that step.
  await ask.getByRole('list', { name: 'Where this comes from' }).getByRole('button').first().click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Shade' })).toBeVisible();
  // Escape closes the step view. The view starts listening for keys a moment after it is
  // drawn, so a press made the instant its heading appears can land too soon on a slow
  // machine: pressed again, as a person would, until it has closed.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });

  // Something no guide mentions is not sent to a model at all.
  await page.getByRole('button', { name: /Recipe Book/ }).first().click();
  await page.getByRole('button', { name: 'Find a step' }).click();
  await ask.getByLabel('Your question').fill('zenithal airbrushing?');
  await ask.getByRole('button', { name: 'Ask' }).click();
  await expect(ask).toContainText('None of your guides has a step that mentions any of that');
  expect(gemini.asked.filter((each) => each.kind === 'guide' && each.prompt.startsWith('Question:'))).toHaveLength(1);

  // Techniques: what each is, and the steps that use it.
  await page.getByRole('button', { name: /Recipe Book/ }).first().click();
  await page.getByRole('button', { name: 'By technique' }).click();
  const techniques = page.getByRole('group', { name: 'Techniques' });
  await techniques.getByRole('button', { name: /Shade & wash/ }).click();
  await expect(page.getByRole('region', { name: 'Shade & wash' })).toContainText('runs into recesses and darkens them');
  await expect(page.getByRole('list', { name: 'Steps that use Shade & wash' }).getByRole('listitem')).toHaveCount(1);
});

test('a paint that does not match the paint library is flagged, and put right with "did you mean"', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  const paints = [
    { name: 'Macragge Blue', brand: 'Citadel', finish: 'Matte', hexColor: '#888888', areaApplied: 'Armour', evidence: 'label' },
    // A Citadel paint the model filed under another maker, and a paint that does not exist.
    { name: 'Mournfang Brown', brand: 'Vallejo', finish: 'Matte', hexColor: '#888888', areaApplied: 'Leather', evidence: 'label' },
    { name: 'Sunburst Zest', brand: 'Citadel', finish: 'Matte', hexColor: '#F2C12E', areaApplied: 'Lenses', evidence: 'label' },
  ];
  const steps = [
    { section: 'Armour', title: 'Basecoat', instruction: 'Two thin coats.', paintsUsed: ['Macragge Blue'], timestamp: '0:05' },
    { section: 'Leather', title: 'Belts', instruction: 'Pick out the belts.', paintsUsed: ['Mournfang Brown'], timestamp: '0:12' },
  ];
  gemini.respond = (ask) =>
    ask.kind === 'photos' ? answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) }) : answer({ ...GUIDE, paints, steps });
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);

  // The library says how many guides have such a paint, and narrows to them.
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  const chip = page.getByRole('button', { name: '1 with paints to check' });
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await page.getByText('Primaris Captain in blue and gold').first().click();
  await expect(page.getByRole('list', { name: 'What to check' })).toContainText('Mournfang Brown and Sunburst Zest: do not match the paint library');

  // By name: the library has it from another maker.
  const brown = page.getByRole('group', { name: 'Mournfang Brown does not match the paint library' });
  await expect(brown).toContainText('Did you mean:');
  await brown.getByRole('button', { name: 'Use Mournfang Brown (Citadel Colour) instead of Mournfang Brown' }).click();
  await expect(page.getByText('“Mournfang Brown” is now Mournfang Brown.')).toBeVisible();
  await expect(brown).toHaveCount(0);
  const list = page.getByRole('heading', { name: 'Paint List' }).locator('xpath=ancestor::section[1]');
  await expect(list.getByRole('listitem').filter({ hasText: 'Mournfang Brown' }).first()).toContainText('Citadel · Base');

  // By colour: no such paint, so the maker's nearest colours are offered; it can also be kept.
  const zest = page.getByRole('group', { name: 'Sunburst Zest does not match the paint library' });
  await expect(zest).toContainText('Nearest in colour:');
  await expect(zest.getByRole('button', { name: /^Use / })).toHaveCount(3);
  await zest.getByRole('button', { name: 'Keep as written' }).click();
  await expect(page.getByText('“Sunburst Zest” is kept as written.')).toBeVisible();
  await expect(zest).toHaveCount(0);

  // Nothing left to check: the library's count is gone, and stays gone.
  await page.reload();
  await expect(page.getByText('Primaris Captain in blue and gold').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /with paints to check/ })).toHaveCount(0);
});

test('a squad is taken through a guide as a project, with its time and its own photo', async ({ page, browser }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) =>
    ask.kind === 'photos' ? answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) }) : answer(GUIDE);
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);

  await page.getByRole('button', { name: /^Projects/ }).first().click();
  const form = page.getByRole('form', { name: 'New project' });
  await form.getByLabel('Project name').fill('First squad');
  await form.getByLabel('Models').fill('3');
  await form.getByRole('button', { name: 'Start project' }).click();
  const project = page.getByRole('list', { name: 'Projects' }).getByRole('listitem', { name: 'First squad' });
  await expect(project).toContainText('0% · 0 of 3 finished');

  // One step across the whole squad, then one model on its own.
  await project.getByRole('button', { name: 'Step 1 done on the squad' }).click();
  await expect(project).toContainText('50% · 0 of 3 finished');
  await project.getByRole('button', { name: 'Model 2: one step done' }).click();
  await expect(project).toContainText('67% · 1 of 3 finished');
  await expect(project.getByLabel('Model 2: 2 of 2 steps done')).toBeVisible();

  // The clock, and a photo of one's own beside the tutorial's.
  await project.getByRole('button', { name: 'Start the clock' }).click();
  await expect(project.getByRole('button', { name: 'Stop the clock' })).toHaveAttribute('aria-pressed', 'true');
  const shot = await browser.newPage({ viewport: { width: 320, height: 240 } });
  await shot.setContent('<body style="background:#264">mine</body>');
  const mine = path.join(os.tmpdir(), `brushwork_e2e_${portsFor(testInfo).site}_mine.jpg`);
  fs.writeFileSync(mine, await shot.screenshot({ type: 'jpeg' }));
  await shot.close();
  await project.locator('input[aria-label="Photo of your First squad"]').setInputFiles(mine);
  await expect(project.getByRole('img', { name: /^Your First squad/ })).toBeVisible();
  await expect(project.getByRole('img', { name: 'The tutorial’s finished Primaris Captain' })).toBeVisible();

  // It opens the guide where the squad has got to, and is still there on the next visit.
  await project.getByRole('button', { name: /^Open step 2: Shade/ }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Shade' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByRole('button', { name: /^Projects/ }).first().click();
  await expect(page.getByRole('listitem', { name: 'First squad' })).toContainText('67% · 1 of 3 finished');
  await expect(page.getByRole('listitem', { name: 'First squad' }).getByRole('button', { name: 'Stop the clock' })).toBeVisible();
});

test('keeping photos in Google Drive is a choice, off until switched on, and asks for Drive to be connected', async ({ page }, testInfo) => {
  await fakeGeminiInBrowser(page);
  await openHostedSite(page, portsFor(testInfo).site);
  await page.getByRole('button', { name: /^Backups/ }).first().click();
  // Not signed in: the page says plainly that nothing goes to the cloud, and why.
  await expect(page.getByRole('region', { name: 'Cloud sync' })).toContainText('Nobody is signed in, so guides are kept in this browser only');
  const drive = page.getByRole('group', { name: 'Photos in Google Drive' });
  const choice = drive.getByRole('checkbox', { name: 'Keep full-size photos in Google Drive' });
  await expect(choice).not.toBeChecked();
  await expect(drive).not.toContainText('Connect Google Drive');
  await choice.check();
  // Connecting is offered where the setting is, not as an errand to another page.
  await expect(drive.getByRole('button', { name: 'Connect Google Drive' })).toBeVisible();
  // The choice is remembered.
  await page.reload();
  await page.getByRole('button', { name: /^Backups/ }).first().click();
  await expect(page.getByRole('checkbox', { name: 'Keep full-size photos in Google Drive' })).toBeChecked();
});

test('a batch can be set to start at a time of day, and started early by hand', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) =>
    ask.kind === 'photos' ? answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) }) : answer(GUIDE);
  await openHostedSite(page, portsFor(testInfo).site);
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(SMALL_VIDEO);

  // Two minutes ago by the clock is tomorrow: the queue must wait, not start.
  const earlier = await page.evaluate(() => {
    const at = new Date(Date.now() - 2 * 60_000);
    return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  });
  await page.getByText('Options', { exact: false }).first().click();
  await page.getByLabel('Time to start making guides').fill(earlier);
  await page.getByRole('button', { name: /^Make/ }).click();

  await expect(page.getByText(/^Waiting until .* to start\. Leave this page open\.$/)).toBeVisible();
  await expect(jobRows(page).first()).not.toContainText('Check guide');
  expect(gemini.asked).toHaveLength(0);

  // Started by hand, it runs as usual.
  await page.getByRole('button', { name: 'Start now' }).click();
  expect(await finishedRow(page)).toContain('for Primaris Captain (Ultramarines)');
  // The time was for that batch: the next one starts at once.
  await expect(page.getByLabel('Time to start making guides')).toHaveCount(0);
});

test('guides a backup model made are made again by themselves when Gemini\'s allowance returns', async ({ page }, testInfo) => {
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) => {
    if (ask.kind === 'photos') {return answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) });}
    return ask.model === 'gemini-helium' ? dailyLimit() : answer(GUIDE);
  };
  await openHostedSite(page, ports.site);
  // From a folder the app remembers, so the video can be opened again without being asked for.
  await chooseFolderWith(page, `http://127.0.0.1:${ports.site}/fixtures`, 'Painting a Captain.webm');
  await page.getByRole('button', { name: /^Make/ }).click();
  expect(await finishedRow(page)).toContain('Made with gemini-flash-latest');

  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.clock.install();
  await page.getByRole('button', { name: '1 by a backup model' }).click();
  await page.getByRole('checkbox', { name: 'Do this by itself when Gemini’s allowance is back' }).check();

  // The next day, with the page left open: the allowance is back, and nobody presses anything.
  gemini.respond = (ask) =>
    ask.kind === 'guide'
      ? answer({ ...GUIDE, title: 'Primaris Captain, made by the main model' })
      : answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) });
  await page.clock.fastForward('25:00:00');
  await finishedRow(page);
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  // The new guide took the old one's place: none is left from a backup model.
  await expect(page.getByRole('button', { name: '0 by a backup model' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset filters' }).first().click();
  await expect(page.getByRole('main').getByText('Primaris Captain, made by the main model').first()).toBeVisible();
  await expect(page.getByText(/^Showing 1 of 1 guide|^1 guide\b/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /by a backup model/ })).toHaveCount(0);
});

test('swatches are drawn at once, and take on their measured texture when it arrives', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  gemini.respond = (ask) =>
    ask.kind === 'photos' ? answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) }) : answer(GUIDE);
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);

  // The next visit, on a slow line: the texture numbers are held back.
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  await page.route('**/surface-numbers-*.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  const swatch = page.getByRole('main').locator('.swatch.plate').first();
  await expect(swatch).toBeVisible();
  const groove = () => swatch.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--g'));
  const face = () => swatch.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--f'));
  const early = await groove();
  // Already the paint's own colour, on the same plate of tiles.
  expect(await face()).toBe('#31437b');
  expect(early).toMatch(/^#[0-9a-f]{6}$/);

  release();
  await expect.poll(groove).not.toBe(early);
  expect(await face()).toBe('#31437b');
});

test('a paint written wrongly in several guides is put right in all of them at once', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  const paints = [
    { name: 'Macragge Blue', brand: 'Citadel', finish: 'Matte', hexColor: '#888888', areaApplied: 'Armour', evidence: 'label' },
    { name: 'Mournfang Brown', brand: 'Vallejo', finish: 'Matte', hexColor: '#888888', areaApplied: 'Leather', evidence: 'label' },
    { name: 'Sunburst Zest', brand: 'Citadel', finish: 'Matte', hexColor: '#F2C12E', areaApplied: 'Lenses', evidence: 'label' },
  ];
  const steps = [{ section: 'Leather', title: 'Belts', instruction: 'Pick out the belts.', paintsUsed: ['Mournfang Brown'], timestamp: '0:12' }];
  let made = 0;
  gemini.respond = (ask) => {
    if (ask.kind === 'photos') {return answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) });}
    made += 1;
    return answer({ ...GUIDE, title: `Guide ${made}`, model: { ...GUIDE.model, name: `Model ${made}` }, paints, steps });
  };
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  await page.getByRole('button', { name: 'Clear finished' }).click();
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(SMALL_VIDEO);
  await page.getByRole('checkbox', { name: /already has a guide/ }).check();
  await page.getByRole('button', { name: /^Make/ }).click();
  await finishedRow(page);

  // In the library: each mismatched paint once, with how many guides write it that way.
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByRole('button', { name: '2 with paints to check' }).click();
  const panel = page.getByRole('region', { name: '2 paints do not match the paint library' });
  const brown = panel.getByRole('listitem', { name: 'Mournfang Brown' });
  await expect(brown).toContainText('in 2 guides');
  await brown.getByRole('button', { name: 'Use Mournfang Brown (Citadel Colour) instead of Mournfang Brown in 2 guides' }).click();
  await expect(page.getByText('“Mournfang Brown” is now Mournfang Brown in 2 guides.')).toBeVisible();
  await expect(page.getByRole('region', { name: '1 paint does not match the paint library' })).toBeVisible();

  // In a guide: the box says the paint is written this way elsewhere too, and keeps it in both unless unticked.
  await page.getByText('Guide 1', { exact: true }).first().click();
  const zest = page.getByRole('group', { name: 'Sunburst Zest does not match the paint library' });
  await expect(zest.getByRole('checkbox', { name: 'Also in 1 other guide that writes it this way' })).toBeChecked();
  await zest.getByRole('button', { name: 'Keep as written' }).click();
  await expect(page.getByText('“Sunburst Zest” is kept as written in 2 guides.')).toBeVisible();

  // Both guides are right now, and stay so once the browser has written them down.
  await expect.poll(() => storedGuidesTagged(page, 'kept-paint:sunburst zest')).toBe(2);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Guide 1' })).toBeVisible();
  await expect(page.getByRole('group', { name: /does not match the paint library/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await expect(page.getByRole('button', { name: /with paints to check/ })).toHaveCount(0);
});

test('two guides for the same model are set side by side, paint by paint and part by part', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  const guidesToMake = [
    {
      ...GUIDE, title: 'Captain, the quick way', instructor: 'Ann',
      paints: [
        { name: 'Macragge Blue', brand: 'Citadel', finish: 'Matte', hexColor: '#888888', areaApplied: 'Armour', evidence: 'label' },
        { name: 'Retributor Armour', brand: 'Citadel', finish: 'Metallic', hexColor: '#888888', areaApplied: 'Trim', evidence: 'label' },
        { name: 'Mephiston Red', brand: 'Citadel', finish: 'Matte', hexColor: '#888888', areaApplied: 'Cloak', evidence: 'label' },
      ],
      steps: [
        { section: 'Armour', title: 'Basecoat the armour', instruction: 'Two thin coats.', paintsUsed: ['Macragge Blue'], timestamp: '0:05' },
        { section: 'Gold trim', title: 'Pick out the trim', instruction: 'Carefully.', paintsUsed: ['Retributor Armour'], timestamp: '0:12' },
        { section: 'Cloak', title: 'Red cloak', instruction: 'Smooth coats.', paintsUsed: ['Mephiston Red'], timestamp: '0:16' },
      ],
    },
    {
      ...GUIDE, title: 'Captain, for display', instructor: 'Ben',
      paints: [
        { name: 'Macragge Blue', brand: 'Citadel', finish: 'Matte', hexColor: '#888888', areaApplied: 'Armour', evidence: 'label' },
        { name: 'Homebrew Gold', brand: 'Other', finish: 'Metallic', hexColor: '#C4873E', areaApplied: 'Trim', evidence: 'label' },
        { name: 'Bright Green', brand: 'Other', finish: 'Matte', hexColor: '#00C040', areaApplied: 'Base', evidence: 'label' },
      ],
      steps: [
        { section: 'Armour', title: 'Airbrush the armour', instruction: 'Thin layers.', paintsUsed: ['Macragge Blue'], timestamp: '0:05' },
        { section: 'Gold', title: 'Gold details', instruction: 'Edge them.', paintsUsed: ['Homebrew Gold'], timestamp: '0:12' },
        { section: 'Base', title: 'Texture the base', instruction: 'Stipple.', paintsUsed: ['Bright Green'], timestamp: '0:16' },
      ],
    },
  ];
  let made = 0;
  gemini.respond = (ask) => {
    if (ask.kind === 'photos') {return answer({ boxes: Array.from({ length: ask.count }, () => verdict(6)) });}
    made += 1;
    return answer(guidesToMake[made - 1] ?? guidesToMake[1]);
  };
  await openHostedSite(page, portsFor(testInfo).site);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  await page.getByRole('button', { name: 'Clear finished' }).click();
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles(SMALL_VIDEO);
  await page.getByRole('checkbox', { name: /already has a guide/ }).check();
  await page.getByRole('button', { name: /^Make/ }).click();
  await finishedRow(page);

  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Captain, the quick way').first().click();
  await page.getByRole('button', { name: 'More actions for Captain, the quick way' }).click();
  await page.getByRole('menuitem', { name: 'Compare with another guide' }).click();
  const compare = page.getByRole('dialog', { name: 'Compare guides' });
  // The other guide of the same model is chosen without being asked for.
  await expect(compare.getByRole('combobox', { name: 'Compare with' })).toHaveValue(/.+/);
  await expect(compare.getByRole('region', { name: 'The two guides' })).toContainText('Captain, for display');

  const paints = compare.getByRole('region', { name: 'Paints' });
  await expect(paints.getByRole('list', { name: 'In both' })).toContainText('Macragge Blue');
  await expect(paints.getByRole('list', { name: 'A different paint for the same job' })).toContainText('Retributor Armour');
  await expect(paints.getByRole('list', { name: 'A different paint for the same job' })).toContainText('Homebrew Gold');
  await expect(paints.getByRole('list', { name: 'Only in this guide' })).toContainText('Mephiston Red');
  await expect(paints.getByRole('list', { name: 'Only in the other' })).toContainText('Bright Green');

  // Part by part: each guide's way, or that it has none.
  const gold = compare.getByRole('region', { name: 'Gold, brass & bronze' });
  await expect(gold).toContainText('Pick out the trim');
  await expect(gold).toContainText('Gold details');
  await expect(compare.getByRole('region', { name: 'Bases' })).toContainText('This guide does not paint it as a part of its own.');
  await expect(compare.locator('.swatch.plate').first()).toBeVisible();

  // A step of the other guide opens that guide at it.
  await gold.getByRole('button', { name: 'Open at step 2' }).last().click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Gold details' })).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('Captain, for display');
});

test('a dialog keeps the keyboard inside it and gives it back; the editor asks before losing changes, and shows where a save went wrong', async ({ page }, testInfo) => {
  await fakeGeminiInBrowser(page);
  await openHostedSite(page, portsFor(testInfo).site);
  const focusedIn = (selector: string) => page.evaluate((within) => Boolean(document.activeElement?.closest(within)), selector);

  // Opening: focus goes into the dialog, on the dialog itself and not on its first field.
  const newGuide = page.getByRole('button', { name: 'New Guide' });
  await newGuide.click();
  const editor = page.getByRole('dialog', { name: 'Create Painting Guide' });
  await expect(editor).toBeVisible();
  await expect.poll(() => focusedIn('[role="dialog"]')).toBe(true);
  expect(await page.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('dialog');

  // Tab goes round inside it: back from the first stop is the last, and on from the last is the first.
  await page.keyboard.press('Shift+Tab');
  await expect(editor.getByRole('button', { name: 'Save Guide' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(editor.getByRole('button', { name: 'Close guide editor' })).toBeFocused();
  expect(await focusedIn('[role="dialog"]')).toBe(true);

  // Nothing changed: Escape closes it, and focus goes back to the button that opened it.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(newGuide).toBeFocused();

  // Something changed: closing asks first, and "Keep editing" loses nothing.
  await newGuide.click();
  await editor.getByLabel(/^Guide Title/).fill('Half a guide');
  await page.keyboard.press('Escape');
  const asking = page.getByRole('dialog', { name: 'Leave without saving?' });
  await expect(asking).toContainText('This guide has not been saved.');
  // The safe answer has the focus.
  await expect(asking.getByRole('button', { name: 'Keep editing' })).toBeFocused();
  await expect(asking).toBeVisible();
  // Escape again answers the question, not the editor behind it.
  await page.keyboard.press('Escape');
  await expect(asking).toHaveCount(0);
  await expect(editor.getByLabel(/^Guide Title/)).toHaveValue('Half a guide');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(asking).toBeVisible();
  await asking.getByRole('button', { name: 'Keep editing' }).click();
  await expect(editor.getByLabel(/^Guide Title/)).toHaveValue('Half a guide');

  // A save that is refused: the first field at fault has the focus and is tied to its message.
  await editor.getByRole('button', { name: 'Save Guide' }).click();
  const instructor = editor.locator('#guide-instructor-input');
  await expect(instructor).toBeFocused();
  await expect(instructor).toHaveAttribute('aria-invalid', 'true');
  await expect(instructor).toHaveAttribute('aria-describedby', 'guide-error-instructor');
  await expect(editor.locator('#guide-error-instructor')).toHaveText('Instructor name is required.');
  // The title was given, so it is not marked.
  await expect(editor.locator('#guide-title-input')).not.toHaveAttribute('aria-invalid', 'true');

  // Closing for good, having been asked.
  await editor.getByRole('button', { name: 'Close guide editor' }).click();
  await asking.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The key dialog opens without putting the cursor in the key field, which on a tablet raises the keyboard over it.
  await page.getByRole('button', { name: 'Gemini API key' }).first().click();
  const keyDialog = page.getByRole('dialog');
  await expect(keyDialog.getByLabel('API key', { exact: true })).toBeVisible();
  await expect.poll(() => focusedIn('[role="dialog"]')).toBe(true);
  await expect(keyDialog.getByLabel('API key', { exact: true })).not.toBeFocused();
});

test('cancelling every video in a batch asks first when there is more than one', async ({ page }, testInfo) => {
  const gemini = await fakeGeminiInBrowser(page);
  await openHostedSite(page, portsFor(testInfo).site);
  await page.locator('input[aria-label="Videos on this device"]').setInputFiles([SMALL_VIDEO, LARGE_VIDEO]);
  // Held for a time of day, so both are still waiting.
  const earlier = await page.evaluate(() => {
    const at = new Date(Date.now() - 2 * 60_000);
    return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  });
  await page.getByText('Options', { exact: false }).first().click();
  await page.getByLabel('Time to start making guides').fill(earlier);
  await page.getByRole('button', { name: /^Make/ }).click();
  await expect(jobRows(page)).toHaveCount(2);

  await page.locator('#main').getByRole('button', { name: 'Cancel all' }).first().click();
  const asking = page.getByRole('dialog', { name: 'Cancel all 2?' });
  await expect(asking).toBeVisible();
  // Thought better of: both are still in the queue.
  await asking.getByRole('button', { name: 'Keep going' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(/^Waiting until .* to start\. Leave this page open\.$/)).toBeVisible();

  await page.locator('#main').getByRole('button', { name: 'Cancel all' }).first().click();
  await asking.getByRole('button', { name: 'Cancel all' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Cancelled.').first()).toBeVisible();
  expect(gemini.asked).toHaveLength(0);
});

test('in the editor each step is a row until it is opened, and a step at fault opens itself', async ({ page }, testInfo) => {
  await fakeGeminiInBrowser(page);
  await openHostedSite(page, portsFor(testInfo).site);
  await page.getByRole('button', { name: 'New Guide' }).click();
  const editor = page.getByRole('dialog', { name: 'Create Painting Guide' });
  const rows = editor.locator('[data-step-row]');

  // A new guide has one step, open to be written.
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('aria-expanded', 'true');
  await editor.locator('#step-title-0').fill('Basecoat the armour');
  await editor.locator('#step-instruction-0').fill('Two thin coats.');
  await editor.locator('#step-paints-0').fill('Macragge Blue, Lahmian Medium');
  await editor.locator('#step-paints-0').blur();

  // Adding a step opens the new one and folds the other, which shows its title and paints and keeps what was typed.
  await editor.getByRole('button', { name: 'Add Step' }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute('aria-expanded', 'false');
  await expect(rows.nth(1)).toHaveAttribute('aria-expanded', 'true');
  await expect(rows.nth(0)).toContainText('Basecoat the armour');
  await expect(rows.nth(0)).toContainText('Macragge Blue, Lahmian Medium');
  await expect(editor.locator('#step-title-0')).toHaveCount(0);
  await expect(rows.nth(1)).toContainText('No title yet');
  await editor.getByRole('button', { name: 'Add Step' }).click();
  await editor.locator('#step-title-2').fill('Shade the recesses');
  await editor.locator('#step-instruction-2').fill('Wash into the recesses.');

  // Only one is open at a time; opening the first again shows it as it was left.
  await rows.nth(0).click();
  await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'false');
  await expect(editor.locator('#step-instruction-0')).toHaveValue('Two thin coats.');
  await rows.nth(0).click();
  await expect(editor.locator('[id^="step-title-"]')).toHaveCount(0);

  // A save with a step left unwritten: that step opens itself and its field has the focus.
  await editor.getByLabel(/^Guide Title/).fill('Blue Marine');
  await editor.locator('#guide-instructor-input').fill('Duncan');
  await editor.locator('#guide-model-input').fill('Intercessor');
  await editor.locator('#guide-faction-input').fill('Ultramarines');
  await editor.locator('[id^="paint-name-"]').first().fill('Macragge Blue');
  await editor.getByRole('button', { name: 'Save Guide' }).click();
  await expect(rows.nth(1)).toHaveAttribute('aria-expanded', 'true');
  await expect(editor.locator('#step-title-1')).toBeFocused();
  await expect(editor.locator('#step-title-1')).toHaveAttribute('aria-invalid', 'true');
  // Which step, on its row and above the form; and a step with no paint says so.
  await expect(rows.nth(1).locator('[data-step-needs]')).toHaveText('Step 2 needs a title and an instruction.');
  await expect(editor.locator('#guide-error-steps')).toHaveText('1 step needs attention: 2.');
  await expect(rows.nth(1)).toContainText('No paint');
  await expect(rows.nth(0).locator('[data-step-needs]')).toHaveCount(0);
  // What pressing a row does is said to a screen reader.
  await expect(rows.nth(0)).toContainText('Edit step 1');
  await expect(rows.nth(1)).toContainText('Close step 2');

  // A step is moved up or down from its row, by keyboard too; the open step stays open where it goes.
  await expect(editor.getByRole('button', { name: 'Move step 1 up' })).toBeDisabled();
  await expect(editor.getByRole('button', { name: 'Move step 3 down' })).toBeDisabled();
  await editor.getByRole('button', { name: 'Move step 3 up' }).click();
  await expect(editor.locator('[data-step-moved]')).toHaveText('Step 3 is now step 2.');
  await expect(rows.nth(1)).toContainText('Shade the recesses');
  await expect(rows.nth(1)).toContainText('02');
  await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'true');
  await expect(rows.nth(2).locator('[data-step-needs]')).toHaveText('Step 3 needs a title and an instruction.');
  await editor.getByRole('button', { name: 'Move step 2 up' }).focus();
  await page.keyboard.press('Enter');
  await expect(rows.nth(0)).toContainText('Shade the recesses');
  await expect(rows.nth(1)).toContainText('Basecoat the armour');
  await editor.getByRole('button', { name: 'Move step 1 down' }).click();
  await expect(rows.nth(0)).toContainText('Basecoat the armour');

  // A folded step is removed from its row, and the one that was open stays open, in its new place.
  await editor.getByRole('button', { name: 'Remove step 1' }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toHaveAttribute('aria-expanded', 'true');
  await expect(rows.nth(0)).toContainText('Shade the recesses');
  await editor.getByRole('button', { name: 'Remove step 2' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText('Shade the recesses');

  // Saved with what was typed into a step while it was folded away.
  await editor.getByRole('button', { name: 'Save Guide' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Wash into the recesses.').first()).toBeVisible();
});
