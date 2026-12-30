/// <reference types="bun" />
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, test } from 'bun:test';
import { cleanGuide } from './cleanGuide';
import { createIndexedDbDevice } from './indexedDbDevice';
import { UNCLAIMED, type GuideRecord } from './ports';

const OLD_KEY = 'brushwork_codex_guides_db_v1';
const items = new Map<string, string>();

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  items.clear();
  globalThis.localStorage = { getItem: (k: string) => items.get(k) ?? null } as Storage;
});

const guide = (id: string, extra: Record<string, unknown> = {}) =>
  cleanGuide({ id, title: id, updatedAt: '2026-01-01T00:00:00Z', ...extra })!;
const record = (id: string): GuideRecord => ({
  id,
  guide: guide(id),
  unsynced: true,
  revision: null,
});
const photo = (id: string, size: number) => ({ id, dataUrl: 'x'.repeat(size) });

function writeOldDatabase(guides: unknown[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('brushwork_codex_store_v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ guides }, 'painting_guides_db');
      tx.oncomplete = () => {
        request.result.close();
        resolve();
      };
    };
  });
}

test('keeps each account’s guides apart, across reopening', async () => {
  const device = createIndexedDbDevice();
  await device.put('ann', [record('a'), record('b')]);
  await device.put('bob', [record('a')]);
  await device.drop('ann', ['a']);
  const reopened = createIndexedDbDevice();
  expect((await reopened.load('ann')).map((r) => r.id)).toEqual(['b']);
  expect((await reopened.load('bob')).map((r) => r.id)).toEqual(['a']);
});

test('remembers who declined the unclaimed guides', async () => {
  await createIndexedDbDevice().declineClaim('ann');
  const device = createIndexedDbDevice();
  expect(await device.hasDeclinedClaim('ann')).toBe(true);
  expect(await device.hasDeclinedClaim('bob')).toBe(false);
});

test('a new browser starts empty and does not create the old database', async () => {
  expect(await createIndexedDbDevice().load(UNCLAIMED)).toEqual([]);
  const names = (await indexedDB.databases()).map((d) => d.name);
  expect(names).toEqual(['brushwork_codex_library_v1']);
});

test('brings in the old shared library once, newest version first, photos included', async () => {
  await writeOldDatabase([
    guide('a', { title: 'older', finishedImages: [photo('big', 40_000), photo('small', 10)] }),
    guide('b'),
  ]);
  items.set(
    OLD_KEY,
    JSON.stringify({
      guides: [guide('a', { title: 'newer', updatedAt: '2026-02-01T00:00:00Z' }), guide('c')],
    })
  );

  const device = createIndexedDbDevice();
  const loaded = await device.load(UNCLAIMED);
  expect(loaded.map((r) => r.guide?.title).sort()).toEqual(['b', 'c', 'newer']);
  const a = loaded.find((r) => r.id === 'a')!;
  // The small photo was removed on purpose; the big one was only dropped to save room.
  expect(a.guide!.finishedImages.map((img) => img.id)).toEqual(['big']);
  expect(a).toMatchObject({ unsynced: true, revision: null });

  await device.drop(UNCLAIMED, ['a', 'b', 'c']);
  expect(await createIndexedDbDevice().load(UNCLAIMED)).toEqual([]);
});
