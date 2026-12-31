/// <reference types="bun" />
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, test } from 'bun:test';
import { forgetJobs, loadOrigin, loadSavedJobs, saveJobs, savedStartTime, saveStartTime } from './savedQueue';
import type { FileOrigin } from './fileOrigins';
import type { SavedJob } from './savedQueue';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

const saved = (id: string, savedAt: number, extra: Partial<SavedJob> = {}): SavedJob => ({
  id,
  savedAt,
  session: 'tab-1',
  job: { fileName: `${id}.mp4`, sizeBytes: 10 },
  source: { kind: 'local' },
  instructorHint: '',
  repairGlare: false,
  quickScan: false,
  includeExisting: false,
  ...extra,
});

test('waiting jobs are kept, come back in the order they were waiting, and are forgotten once settled', async () => {
  expect(await loadSavedJobs()).toEqual([]);
  await saveJobs([saved('b', 2), saved('a', 1)]);
  await saveJobs([
    saved('c', 3, {
      job: { fileId: 'drive123', fileName: 'c.mp4', folderPath: 'Tutorials' },
      source: { kind: 'drive', video: { id: 'drive123', name: 'c.mp4', mimeType: 'video/mp4' } },
      quickScan: true,
      includeExisting: true,
    }),
  ]);
  const loaded = await loadSavedJobs();
  expect(loaded.map((job) => job.id)).toEqual(['a', 'b', 'c']);
  expect(loaded[2].source).toEqual({ kind: 'drive', video: { id: 'drive123', name: 'c.mp4', mimeType: 'video/mp4' } });
  expect(loaded[2].quickScan).toBe(true);

  await forgetJobs(['a', 'c', 'never-saved']);
  expect((await loadSavedJobs()).map((job) => job.id)).toEqual(['b']);
  await saveJobs([]);
  await forgetJobs([]);
});

test('a browser that will not store anything leaves the queue working, just not kept', async () => {
  const blocked = new IDBFactory();
  blocked.open = () => {
    throw new Error('storage blocked');
  };
  globalThis.indexedDB = blocked;
  await saveJobs([saved('a', 1)]);
  await forgetJobs(['a']);
  expect(await loadSavedJobs()).toEqual([]);
});

test('the reference to a file is kept apart from the job, and read only when asked for', async () => {
  // A stand-in for a file handle: anything the browser can store.
  const origin = JSON.parse('{"path":["Tutorials","a.mp4"]}') as FileOrigin;
  await saveJobs([saved('with', 1, { source: { kind: 'local', origin } }), saved('without', 2)]);

  const [withOrigin, without] = await loadSavedJobs();
  // Listing the jobs says whether there is a way back to the file, without fetching it.
  expect(withOrigin.source).toEqual({ kind: 'local', hasOrigin: true });
  expect(without.source).toEqual({ kind: 'local', hasOrigin: false });
  expect(await loadOrigin('with')).toEqual(origin);
  expect(await loadOrigin('without')).toBeUndefined();

  await forgetJobs(['with']);
  expect(await loadOrigin('with')).toBeUndefined();
});

test('the time a waiting queue was set to start at is kept until it comes', () => {
  const kept = new Map<string, string>();
  const real = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    },
  };
  try {
    const now = 1_800_000_000_000;
    expect(savedStartTime(now)).toBeNull();
    saveStartTime(now + 3_600_000);
    expect(savedStartTime(now)).toBe(now + 3_600_000);
    // Once the time has come there is nothing left to wait for.
    expect(savedStartTime(now + 3_600_001)).toBeNull();
    saveStartTime(null);
    expect(savedStartTime(now)).toBeNull();
    kept.set('brushwork_codex_queue_start_at', 'soon');
    expect(savedStartTime(now)).toBeNull();
  } finally {
    (globalThis as { window?: unknown }).window = real;
  }
  // A browser that will not store it: the queue simply starts when carried on.
  expect(savedStartTime()).toBeNull();
  saveStartTime(5);
});
