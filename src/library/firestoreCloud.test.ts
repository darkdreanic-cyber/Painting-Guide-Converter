/// <reference types="bun" />
// Runs against firestore.rules in the Firestore emulator; skipped without one.
// The README has the command.
import { deleteApp, initializeApp } from 'firebase/app';
import type { FirebaseApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { afterAll, expect, test } from 'bun:test';
import { cleanGuide } from './cleanGuide';
import { toCloudForm } from './cloudForm';
import { createFirestoreCloud } from './firestoreCloud';
import { createGuideLibrary } from './guideLibrary';
import { MemoryDevice } from './memoryStores';
import type { CloudError } from './ports';

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const emulated = test.skipIf(!emulator);
const apps: Array<FirebaseApp> = [];
afterAll(() => Promise.all(apps.map(deleteApp)));

/** A separate signed-in Firestore client, as if on its own device. */
function cloudFor(uid: string) {
  const app = initializeApp({ projectId: 'demo-brushwork' }, `app-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  const [host, port] = emulator!.split(':');
  connectFirestoreEmulator(db, host, Number(port), {
    mockUserToken: { sub: uid, email: `${uid}@example.com`, email_verified: true },
  });
  return createFirestoreCloud(db);
}

const uid = (name: string) => `${name}_${crypto.randomUUID().slice(0, 8)}`;
const kindOf = (work: Promise<unknown>): Promise<string> =>
  work.then(
    () => 'ok',
    (error: unknown) => (error as CloudError).kind
  );
const photo = (id: string) => ({ id, dataUrl: `data:${id}`, caption: id, source: 'uploaded' });

function guide(id: string, extra: object = {}) {
  return cleanGuide({
    id,
    title: id,
    sourceVideo: { fileName: 'v.mp4', sizeBytes: 12.5, durationLabel: '1:15:10' },
    metadata: { estimatedTimeMinutes: 45, techniques: ['Glazing'] },
    paints: [{ id: 'p1', name: 'Nuln Oil', brand: 'Citadel', finish: 'Wash / Shade' }],
    steps: [{ title: 'Wash', instruction: 'Apply.', paintsUsed: ['Nuln Oil'] }],
    ...extra,
  })!;
}

async function open(account: string, device = new MemoryDevice()) {
  const library = createGuideLibrary({ device, cloud: cloudFor(account) });
  await library.open(account);
  await library.sync();
  return library;
}

emulated('a guide and its photos travel between devices, and so do changes', async () => {
  const ann = uid('ann');
  const id = uid('guide');
  const laptop = await open(ann);
  laptop.save(guide(id, { finishedImages: [photo('one'), photo('two')] }));
  await laptop.sync();
  expect(laptop.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });

  const phone = await open(ann);
  const [there] = phone.getState().guides;
  expect(there.finishedImages.map((i) => i.id)).toEqual(['one', 'two']);
  expect(there.paints[0].name).toBe('Nuln Oil');

  phone.save({ ...there, title: 'edited', finishedImages: [there.finishedImages[1]] });
  await phone.sync();
  expect(phone.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });
  await laptop.sync();
  expect(laptop.getState().guides[0].title).toBe('edited');
  expect(laptop.getState().guides[0].finishedImages.map((i) => i.id)).toEqual(['two']);

  laptop.remove(id);
  await laptop.sync();
  expect(laptop.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });
  await phone.sync();
  expect(phone.getState().guides).toEqual([]);
});

emulated('a guide far over every limit is accepted, and stays whole here', async () => {
  const long = 'word '.repeat(1000);
  const ann = uid('ann');
  const device = new MemoryDevice();
  const big = guide(uid('big'), {
    title: long,
    instructor: long,
    sourceVideo: Object.fromEntries(
      ['fileName', 'folderPath', 'mimeType', 'webViewLink', 'durationLabel', 'analyzedAt', 'driveFileId'].map((k) => [k, long])
    ),
    model: { name: long, unitType: long, scale: long, gameSystem: long },
    faction: { name: long, subfaction: long, colorSchemeSummary: long },
    metadata: {
      estimatedTimeMinutes: 99_999.5,
      primer: long,
      basingNotes: long,
      additionalNotes: long,
      techniques: Array(40).fill(long),
      brushesAndTools: Array(40).fill(long),
    },
    paints: Array.from({ length: 55 }, (_, i) => ({ id: `p${i}`, name: long, range: long })),
    steps: Array.from({ length: 65 }, () => ({ title: long, instruction: long })),
    finishedImages: Array.from({ length: 12 }, (_, i) => ({ ...photo(`i${i}`), caption: long })),
    tags: Array.from({ length: 25 }, (_, i) => `${i} ${long}`),
  });
  const library = await open(ann, device);
  library.save(big);
  await library.sync();
  expect(library.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });

  // The cloud copy reads back exactly as sent, so a reload can recognise it.
  const [ref] = await cloudFor(ann).list(ann);
  const back = await ref.load();
  const sent = toCloudForm(library.getState().guides[0]).guide;
  expect({ ...back, createdAt: '', updatedAt: '' }).toEqual({ ...sent, createdAt: '', updatedAt: '' });
  expect((await open(ann, device)).getState().guides[0].paints).toHaveLength(55);
});

emulated('a guide without paints or steps comes back without stand-ins', async () => {
  const ann = uid('ann');
  const library = await open(ann);
  library.save(guide(uid('empty'), { paints: [], steps: [] }));
  await library.sync();
  const [back] = (await open(ann)).getState().guides;
  expect(back.paints).toEqual([]);
  expect(back.steps).toEqual([]);
});

emulated('stale writes are reported as conflicts, and other accounts are refused', async () => {
  const ann = uid('ann');
  const cloud = cloudFor(ann);
  const g = toCloudForm(guide(uid('g'))).guide;
  const first = await cloud.create(ann, g);
  const second = await cloud.save(ann, g, first);
  expect(second > first).toBe(true);
  expect(await kindOf(cloud.create(ann, g))).toBe('conflict');
  expect(await kindOf(cloud.save(ann, g, first))).toBe('conflict');
  expect(await kindOf(cloud.remove(ann, g.id, first))).toBe('conflict');
  expect(await kindOf(cloud.remove(ann, 'missing', first))).toBe('conflict');
  const bob = uid('bob');
  expect(await kindOf(cloudFor(bob).create(bob, g))).toBe('refused');
});

emulated('lists more than one page of guides', async () => {
  const ann = uid('ann');
  const cloud = cloudFor(ann);
  const run = uid('many');
  await Promise.all(
    Array.from({ length: 105 }, (_, i) => cloud.create(ann, toCloudForm(guide(`${run}_${i}`)).guide))
  );
  expect(await cloud.list(ann)).toHaveLength(105);
}, 30_000);
