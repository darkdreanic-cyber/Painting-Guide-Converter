// Temporary: finds out what closes the browser in CI after a reload. To be removed.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { FIXTURES } from './globalSetup';
import { portsFor, serveSite } from './support';

let stopSite: () => Promise<void>;
test.beforeEach(async ({ page: _page }, testInfo) => {
  stopSite = await serveSite(portsFor(testInfo).site, FIXTURES);
});
test.afterEach(async () => {
  await stopSite();
});

type Kind = 'plain' | 'opfs-folder' | 'opfs-file' | 'opfs-folder-with-data';

async function store(page: Page, kind: Kind) {
  await page.evaluate(async (what) => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('Diagnose', { create: true });
    const file = await folder.getFileHandle('a.bin', { create: true });
    if (what === 'opfs-folder-with-data') {
      const writer = await file.createWritable();
      await writer.write(new Blob([new Uint8Array(500_000)]));
      await writer.close();
    }
    const value = what === 'plain' ? { hello: 'world' } : what === 'opfs-file' ? file : folder;
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('diagnose', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('s');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('s', 'readwrite');
        tx.objectStore('s').put(value, 'k');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
    });
  }, kind);
}

const read = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('diagnose', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('s').objectStore('s').get('k');
          get.onsuccess = () => resolve(Object.prototype.toString.call(get.result));
          get.onerror = () => reject(get.error);
        };
      })
  );

for (const kind of ['plain', 'opfs-file', 'opfs-folder', 'opfs-folder-with-data'] as Array<Kind>) {
  test(`diagnose: ${kind} read back in the same page`, async ({ page }, testInfo) => {
    await page.goto(`http://127.0.0.1:${portsFor(testInfo).site}/?autostart=1`);
    await store(page, kind);
    console.log(`[diagnose] ${kind} same page:`, await read(page));
  });

  test(`diagnose: ${kind} read back after a reload`, async ({ page }, testInfo) => {
    await page.goto(`http://127.0.0.1:${portsFor(testInfo).site}/?autostart=1`);
    await store(page, kind);
    await page.reload();
    console.log(`[diagnose] ${kind} after reload: page alive`, await page.title());
    console.log(`[diagnose] ${kind} after reload:`, await read(page));
    await expect(page.getByRole('button', { name: /Add Videos/ }).first()).toBeVisible();
  });
}

test('diagnose: opfs-folder after a reload, with none of the app on the page', async ({ page }, testInfo) => {
  await page.route('**/blank.html', (route) => route.fulfill({ contentType: 'text/html', body: '<title>blank</title>' }));
  await page.goto(`http://127.0.0.1:${portsFor(testInfo).site}/fixtures/blank.html`);
  await store(page, 'opfs-folder');
  await page.reload();
  console.log('[diagnose] bare page after reload:', await read(page));
});
