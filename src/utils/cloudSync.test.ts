import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRemoteGuides,
  cloudTaskKey,
  describeCloudOmissions,
  nextCloudTask,
  recordDeletion,
  recordUpload,
  splitImagesForCloud,
  withoutDeletedGuides,
} from './cloudSync';
import {
  createEmptyDatabase,
  deleteGuideFromDb,
  sanitizeGuide,
  upsertGuideInDb,
} from './guideDb';
import { mergeDatabases, pickStoredDatabase } from '../services/storageService';
import type {
  FinishedModelImage,
  PaintingGuide,
  PaintingGuideDatabase,
} from '../types/paintingGuide';

const T1 = '2025-01-01T00:00:00.000Z';
const T2 = '2025-01-02T00:00:00.000Z';
const T3 = '2025-01-03T00:00:00.000Z';
const NONE = new Set<string>();

function guide(id: string, updatedAt: string, extra: Partial<PaintingGuide> = {}): PaintingGuide {
  return {
    id,
    title: id,
    instructor: 'Instructor',
    sourceVideo: { fileName: 'video.mp4' },
    model: { name: 'Model', unitType: 'Infantry', scale: '28mm', gameSystem: 'Game' },
    faction: { name: 'Faction', colorSchemeSummary: '' },
    metadata: { difficulty: 'Beginner', primer: 'Black', brushesAndTools: [], techniques: [] },
    paints: [],
    steps: [],
    finishedImages: [],
    tags: [],
    createdAt: T1,
    updatedAt,
    ...extra,
  };
}

function image(id: string, chars = 5): FinishedModelImage {
  return { id, dataUrl: 'x'.repeat(chars), caption: id, source: 'uploaded' };
}

function dbWith(...guides: Array<PaintingGuide>): PaintingGuideDatabase {
  return { ...createEmptyDatabase(), guides };
}

/** A library whose guides all match the cloud. */
function synced(...guides: Array<PaintingGuide>): PaintingGuideDatabase {
  return guides.reduce((db, g) => recordUpload(db, g, g.updatedAt), dbWith(...guides));
}

const titles = (db: PaintingGuideDatabase) => db.guides.map((g) => g.title);

test('sanitizing keeps updatedAt; saving an edit changes it', () => {
  assert.equal(sanitizeGuide(guide('a', T1)).updatedAt, T1);
  assert.notEqual(upsertGuideInDb(dbWith(), guide('a', T1)).guides[0].updatedAt, T1);
});

test('an unsynced local edit survives an older cloud copy and is uploaded', () => {
  const edited = guide('a', T2, { title: 'local edit' });
  const db = applyRemoteGuides({ ...synced(guide('a', T1)), guides: [edited] }, [guide('a', T1)]);
  assert.deepEqual(titles(db), ['local edit']);
  assert.deepEqual(nextCloudTask(db, NONE), { type: 'upload', guide: edited });
});

test('a guide changed on another device replaces an unedited local copy, whatever the clocks say', () => {
  const local = guide('a', T3);
  const db = applyRemoteGuides(recordUpload(dbWith(local), local, T1), [
    guide('a', T2, { title: 'other device' }),
  ]);
  assert.deepEqual(titles(db), ['other device']);
  assert.equal(nextCloudTask(db, NONE), null);
});

test('when both sides changed, the newer edit wins', () => {
  const base = synced(guide('a', T1));
  const localNewer = { ...base, guides: [guide('a', T3, { title: 'local' })] };
  const remoteNewer = { ...base, guides: [guide('a', T2, { title: 'local' })] };
  const db = applyRemoteGuides(localNewer, [guide('a', T2, { title: 'remote' })]);
  assert.deepEqual(titles(db), ['local']);
  assert.equal(nextCloudTask(db, NONE)?.type, 'upload');
  assert.deepEqual(
    titles(applyRemoteGuides(remoteNewer, [guide('a', T3, { title: 'remote' })])),
    ['remote']
  );
});

test('a guide deleted on another device is removed, not uploaded again', () => {
  const db = applyRemoteGuides(synced(guide('a', T1), guide('b', T1)), [guide('b', T1)]);
  assert.deepEqual(titles(db), ['b']);
  assert.equal(nextCloudTask(db, NONE), null);
  // Nor does the quiet Drive check bring it back, though an explicit restore can.
  const drive = dbWith(guide('a', T1));
  assert.deepEqual(titles(mergeDatabases(db, withoutDeletedGuides(drive, db))), ['b']);
  const restored = mergeDatabases(db, drive);
  assert.equal(restored.guides.length, 2);
  assert.equal(nextCloudTask(restored, NONE)?.type, 'upload');
});

test('new guides and guides edited after a remote deletion are kept and uploaded', () => {
  const db = applyRemoteGuides(
    { ...synced(guide('a', T1)), guides: [guide('a', T2), guide('new', T1)] },
    []
  );
  assert.equal(db.guides.length, 2);
  assert.equal(nextCloudTask(db, NONE)?.type, 'upload');
});

test('a local deletion is retried until the cloud copy is gone', () => {
  let db = deleteGuideFromDb(synced(guide('a', T1)), 'a');
  db = applyRemoteGuides(db, [guide('a', T1)]);
  assert.deepEqual(titles(db), []);
  const task = nextCloudTask(db, NONE);
  assert.deepEqual(task, { type: 'delete', guideId: 'a' });
  assert.equal(nextCloudTask(db, new Set([cloudTaskKey(task)])), null);
  assert.equal(nextCloudTask(recordDeletion(db, 'a', 'done'), NONE), null);
  // If the cloud copy is already gone there is nothing left to delete.
  assert.equal(nextCloudTask(applyRemoteGuides(db, []), NONE), null);
});

test('an edit made during an upload is uploaded afterwards', () => {
  const sent = guide('a', T1);
  const db = recordUpload(dbWith(guide('a', T2)), sent, T3);
  assert.equal(nextCloudTask(db, NONE)?.type, 'upload');
});

test('content too large for the cloud is reported and never lost locally', () => {
  const paints = Array.from({ length: 52 }, (_, i) => ({
    id: `p${i}`, name: `p${i}`, brand: 'B', finish: 'Matte' as const, hexColor: '#000000', areaApplied: 'x',
  }));
  const images = [image('big', 450_001), ...Array.from({ length: 11 }, (_, i) => image(`i${i}`))];
  const shrunk = splitImagesForCloud(images).stored.map((img) => ({ ...img, dataUrl: 'x' }));
  const local = guide('a', T1, { paints, finishedImages: images });
  assert.equal(describeCloudOmissions(local), '2 paints and 2 photos');
  assert.equal(describeCloudOmissions(guide('b', T1)), null);

  const cloudCopy = guide('a', T1, {
    paints: paints.slice(0, 50),
    finishedImages: shrunk,
  });
  assert.equal(applyRemoteGuides(synced(local), [cloudCopy]).guides[0], local);
  const changed = applyRemoteGuides(synced(local), [{ ...cloudCopy, title: 'new', updatedAt: T2 }]);
  assert.equal(changed.guides[0].title, 'new');
  assert.equal(changed.guides[0].paints.length, 52);
  assert.deepEqual(changed.guides[0].finishedImages, images);
});

test('the newest on-device copy is used, with photos filled in from the other', () => {
  const full = { ...dbWith(guide('a', T1, { finishedImages: [image('i')] }), guide('deleted', T1)), updatedAt: T1 };
  const compact = { ...dbWith(guide('a', T1)), updatedAt: T2 };
  const picked = pickStoredDatabase(compact, full);
  assert.deepEqual(titles(picked!), ['a']);
  assert.equal(picked!.guides[0].finishedImages.length, 1);
  assert.equal(pickStoredDatabase(null, full), full);
});
