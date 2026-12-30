/// <reference types="bun" />
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, test } from 'bun:test';
import { cleanGuide } from './cleanGuide';
import { createIndexedDbDevice } from './indexedDbDevice';
import { UNCLAIMED } from './ports';
import type { GuideRecord } from './ports';

const OLD_KEY = 'brushwork_codex_guides_db_v1';
const items = new Map<string, string>();

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  items.clear();
  globalThis.localStorage = { getItem: (k: string) => items.get(k) ?? null } as Storage;
});

const guide = (id: string, extra: object = {}) =>
  cleanGuide({ id, title: id, updatedAt: '2026-01-01T00:00:00Z', ...extra })!;
const record = (id: string): GuideRecord => ({
  id,
  guide: guide(id),
  unsynced: true,
  revision: null,
});
const photo = (id: string, size: number) => ({ id, dataUrl: 'x'.repeat(size) });

function writeOldDatabase(
  guides: Array<unknown>,
  key = 'painting_guides_db',
  rest: object = {}
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('brushwork_codex_store_v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ ...rest, guides }, key);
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
  expect(loaded.map((r) => r.guide?.title ?? '').sort()).toEqual(['b', 'c', 'newer']);
  const a = loaded.find((r) => r.id === 'a')!;
  // The small photo was removed on purpose; the big one was only dropped to save room.
  expect(a.guide!.finishedImages.map((img) => img.id)).toEqual(['big']);
  expect(a).toMatchObject({ unsynced: true, revision: null });

  await device.drop(UNCLAIMED, ['a', 'b', 'c']);
  expect(await createIndexedDbDevice().load(UNCLAIMED)).toEqual([]);
});

test('brings in an account’s library from the previous version, with what it had synced', async () => {
  const at = '2026-01-01T00:00:00.000Z';
  const match = { localUpdatedAt: at, remoteUpdatedAt: '2026-01-05T00:00:00.000Z' };
  const cloudSync = {
    records: { synced: match, edited: match },
    deletions: { gone: 'pending', 'long-gone': 'done' },
  };
  await writeOldDatabase(
    [
      guide('synced', { finishedImages: [photo('big', 40_000)] }),
      guide('edited'),
      guide('removed since'),
    ],
    'painting_guides_db:ann',
    { updatedAt: '2026-01-02T00:00:00.000Z', cloudSync }
  );
  // Saved last, but without room for the large photo.
  items.set(
    `${OLD_KEY}:ann`,
    JSON.stringify({
      updatedAt: '2026-01-03T00:00:00.000Z',
      cloudSync,
      guides: [guide('synced'), guide('edited', { updatedAt: '2026-01-02T00:00:00Z' }), guide('new')],
    })
  );

  const device = createIndexedDbDevice();
  const loaded = new Map((await device.load('ann')).map((r) => [r.id, r]));
  expect([...loaded.keys()].sort()).toEqual(['edited', 'gone', 'new', 'synced']);
  expect(loaded.get('synced')).toMatchObject({ unsynced: false, revision: match.remoteUpdatedAt });
  expect(loaded.get('synced')?.guide?.finishedImages).toHaveLength(1);
  expect(loaded.get('edited')).toMatchObject({ unsynced: true, revision: match.remoteUpdatedAt });
  expect(loaded.get('new')).toMatchObject({ unsynced: true, revision: null });
  expect(loaded.get('gone')).toMatchObject({
    guide: null,
    unsynced: true,
    deletedAt: '2026-01-03T00:00:00.000Z',
  });

  await device.drop('ann', ['new']);
  expect((await createIndexedDbDevice().load('ann')).map((r) => r.id)).not.toContain('new');
  expect(await device.load('bob')).toEqual([]);
});
