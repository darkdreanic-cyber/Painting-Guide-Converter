/// <reference types="bun" />
// Runs against firestore.rules in the Firestore emulator; skipped without one.
// The README has the command.
import { deleteApp, initializeApp } from 'firebase/app';
import type { FirebaseApp } from 'firebase/app';
import { connectFirestoreEmulator, deleteDoc, deleteField, doc, getFirestore, serverTimestamp, updateDoc } from 'firebase/firestore';
import { afterAll, expect, test } from 'bun:test';
import { cleanGuide } from './cleanGuide';
import { toCloudForm } from './cloudForm';
import { createFirestoreCloud, inTime, inTurns, photosMark } from './firestoreCloud';
import type { PhotosMemory } from './firestoreCloud';
import { createGuideLibrary } from './guideLibrary';
import { MemoryDevice } from './memoryStores';
import type { CloudError } from './ports';

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
// FIRESTORE_RULES=first: the emulator was started with the rules as they were first
// published (firebase.emulator.first.json), which a project keeps until its owner
// publishes newer ones. Only the test of that case runs then.
const firstRules = process.env.FIRESTORE_RULES === 'first';
const emulated = test.skipIf(!emulator || firstRules);
const underFirstRules = test.skipIf(!emulator || !firstRules);
const apps: Array<FirebaseApp> = [];
afterAll(() => Promise.all(apps.map(deleteApp)));

/** A separate signed-in Firestore client, as if on its own device. */
function dbFor(uid: string) {
  const app = initializeApp({ projectId: 'demo-brushwork' }, `app-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  const [host, port] = emulator!.split(':');
  connectFirestoreEmulator(db, host, Number(port), {
    mockUserToken: { sub: uid, email: `${uid}@example.com`, email_verified: true },
  });
  return db;
}

const cloudFor = (uid: string) => createFirestoreCloud(dbFor(uid));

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
  // The photo taken off on the phone is gone from the cloud, but the laptop still holds it
  // and keeps it: an absence cannot yet be told from a removal, and it used to cost photos.
  expect(laptop.getState().guides[0].finishedImages.map((i) => i.id)).toEqual(['two', 'one']);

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
  const { revision: second } = await cloud.save(ann, g, first);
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

emulated('painting progress and collections travel, and clearing them clears the cloud', async () => {
  const ann = uid('ann');
  const id = uid('guide');
  const bench = await open(ann);
  const desk = await open(ann);

  bench.save(
    guide(id, {
      progress: { stepNumber: 1, at: '2026-01-01T00:00:00.000Z' },
      collections: ['Crusade army'],
    })
  );
  await bench.sync();
  expect(bench.getState().syncProblem).toBeNull();
  await desk.sync();
  const [seen] = desk.getState().guides;
  expect(seen?.progress?.stepNumber).toBe(1);
  expect(seen?.collections).toEqual(['Crusade army']);

  desk.save({ ...seen, progress: undefined, collections: [] });
  await desk.sync();
  expect(desk.getState().syncProblem).toBeNull();
  await bench.sync();
  const [after] = bench.getState().guides;
  expect(after?.progress).toBeUndefined();
  expect(after?.collections).toBeUndefined();
});

emulated('a guide with every optional detail filled in is accepted', async () => {
  const ann = uid('ann');
  const cloud = cloudFor(ann);
  const full = toCloudForm(
    cleanGuide({
      id: uid('guide'),
      title: 'Everything',
      instructor: 'Ana',
      sourceVideo: {
        driveFileId: 'abc',
        fileName: 'v.mp4',
        folderPath: 'Tutorials/Blue',
        mimeType: 'video/mp4',
        sizeBytes: 1200,
        webViewLink: 'https://example.com/v',
        durationLabel: '1:15:10',
        analyzedAt: '2026-01-01T00:00:00.000Z',
      },
      model: { name: 'Intercessor', unitType: 'Infantry', scale: '28mm', gameSystem: '40k' },
      faction: { name: 'Ultramarines', subfaction: '2nd Company', colorSchemeSummary: 'Blue' },
      metadata: {
        difficulty: 'Advanced',
        estimatedTimeMinutes: 90,
        primer: 'Black',
        brushesAndTools: ['Size 1'],
        techniques: ['Glazing'],
        basingNotes: 'Sand',
        additionalNotes: 'Varnish',
      },
      paints: [{ id: 'p1', name: 'Nuln Oil', brand: 'Citadel', finish: 'Wash / Shade' }],
      steps: [{ title: 'Wash', instruction: 'Apply.', paintsUsed: ['Nuln Oil'] }],
      tags: ['needs-review'],
      progress: { stepNumber: 1, at: '2026-01-01T00:00:00.000Z' },
      collections: ['Crusade army', 'Display'],
    })!
  ).guide;
  const revision = await cloud.create(ann, full);
  expect(await kindOf(cloud.save(ann, { ...full, title: 'Everything, edited' }, revision))).toBe('ok');
});

emulated('the rules refuse a guide that is incomplete or carries anything unlisted', async () => {
  const ann = uid('ann');
  const g = toCloudForm(guide(uid('guide'))).guide;
  await cloudFor(ann).create(ann, g);
  const ref = doc(dbFor(ann), 'paintingGuides', g.id);
  const write = (change: object) =>
    updateDoc(ref, { ...change, updatedAt: serverTimestamp() }).then(
      () => 'ok',
      (error: unknown) => (error as { code?: string }).code
    );

  expect(await write({ title: deleteField() })).toBe('permission-denied');
  expect(await write({ model: { name: 'Only a name' } })).toBe('permission-denied');
  expect(await write({ metadata: deleteField() })).toBe('permission-denied');
  expect(await write({ ownerId: 'someone_else' })).toBe('permission-denied');
  expect(await write({ extra: true })).toBe('permission-denied');
  expect(await write({ progress: { stepNumber: -1, at: 'now' } })).toBe('permission-denied');
  expect(await write({ progress: { stepNumber: 1 } })).toBe('permission-denied');
  expect(await write({ progress: { stepNumber: 1, at: 'now', more: 1 } })).toBe('permission-denied');
  expect(await write({ collections: 'Army' })).toBe('permission-denied');
  expect(await write({ collections: [7] })).toBe('permission-denied');
  expect(await write({ progress: { stepNumber: 2, at: 'now' }, collections: ['Army'] })).toBe('ok');
});

underFirstRules('with the rules as first published, a guide being painted or in a collection still syncs, without those', async () => {
  const ann = uid('ann');
  const laptop = await open(ann);
  const [plain, collected, painting] = [uid('plain'), uid('collected'), uid('painting')];
  laptop.save(guide(plain));
  laptop.save(guide(collected, { collections: ['Marines'], finishedImages: [photo('one')] }));
  await laptop.sync();
  expect(laptop.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null, cloudLeavesOut: 'painting progress and collections' });
  // Here it is whole; and painting from it later still reaches the cloud.
  expect(laptop.getState().guides.find((g) => g.id === collected)?.collections).toEqual(['Marines']);
  laptop.save({ ...laptop.getState().guides.find((g) => g.id === plain)!, title: 'started', progress: { stepNumber: 1, at: new Date().toISOString() } });
  laptop.save(guide(painting, { progress: { stepNumber: 1, at: new Date().toISOString() } }));
  await laptop.sync();
  expect(laptop.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });
  expect(laptop.getState().guides.find((g) => g.id === painting)?.progress?.stepNumber).toBe(1);

  // Another device gets every guide, with its photos, less what those rules cannot hold.
  const phone = await open(ann);
  const there = phone.getState().guides;
  expect(there.map((g) => g.title).sort()).toEqual([collected, painting, 'started'].sort());
  expect(there.find((g) => g.id === collected)?.finishedImages.map((i) => i.id)).toEqual(['one']);
  expect(there.every((g) => g.progress === undefined && !g.collections?.length)).toBe(true);
});

test('a request the cloud never answers is given up on, not waited for for ever', async () => {
  const never = new Promise<string>(() => {});
  expect(await kindOf(inTime(never, 20))).toBe('slow');
  expect(await inTime(Promise.resolve('answered'), 20)).toBe('answered');
});

// Under either set of rules.
test.skipIf(!emulator)('a guide with thirty photos goes up, comes down elsewhere, and is cleared from the cloud photos and all', async () => {
  const ann = uid('ann');
  const id = uid('guide');
  const laptop = await open(ann);
  const photos = Array.from({ length: 30 }, (_, i) => photo(`p${i}`));
  laptop.save(guide(id, { finishedImages: photos }));
  await laptop.sync();
  expect(laptop.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });

  // In order, though they were sent several at a time.
  const phone = await open(ann);
  expect(phone.getState().guides[0].finishedImages.map((i) => i.id)).toEqual(photos.map((p) => p.id));
  // A photo taken away, one changed and one added, in one save.
  const [, second, ...rest] = phone.getState().guides[0].finishedImages;
  phone.save({ ...phone.getState().guides[0], finishedImages: [{ ...second, caption: 'recaptioned' }, ...rest, { ...second, id: 'extra', dataUrl: 'data:extra', caption: 'extra' }] });
  await phone.sync();
  await laptop.sync();
  // The one taken away on the phone stays on the laptop, which still holds it.
  expect(laptop.getState().guides[0].finishedImages.map((i) => i.id)).toEqual(['p1', ...rest.map((p) => p.id), 'extra', 'p0']);
  expect(laptop.getState().guides[0].finishedImages[0].caption).toBe('recaptioned');

  // Deleted: nothing of it is left, in several requests of a few documents each.
  laptop.removeAll();
  await laptop.sync();
  expect(laptop.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });
  expect((await open(ann)).getState().guides).toEqual([]);
  // The rules hide photos whose guide is gone, so to see that none was left behind a guide of the same name is put back.
  laptop.save(guide(id));
  await laptop.sync();
  const [again] = (await open(ann)).getState().guides;
  expect(again.id).toBe(id);
  expect(again.finishedImages).toEqual([]);
});

test('work is done a few at a time, and stops being started once one piece fails', async () => {
  let running = 0;
  let most = 0;
  const done: Array<number> = [];
  await inTurns([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => {
      setTimeout(resolve, 5);
    });
    running -= 1;
    done.push(n);
  });
  expect(most).toBe(3);
  expect(done.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  const started: Array<number> = [];
  await expect(
    inTurns([1, 2, 3, 4, 5, 6], 2, async (n) => {
      started.push(n);
      if (n === 2) {throw new Error('no');}
      await new Promise((resolve) => {
        setTimeout(resolve, 5);
      });
    })
  ).rejects.toThrow('no');
  expect(started.length).toBeLessThan(6);
});

test('the mark of a guide\'s photos changes with the photos, their order and their captions, and with nothing else', () => {
  const photos = guide('g', { finishedImages: [photo('one'), photo('two')] }).finishedImages;
  const copy = () => photos.map((each) => ({ ...each }));
  expect(photosMark(copy())).toBe(photosMark(photos));
  expect(photosMark([photos[1], photos[0]])).not.toBe(photosMark(photos));
  expect(photosMark([photos[0]])).not.toBe(photosMark(photos));
  expect(photosMark([{ ...photos[0], caption: 'front' }, photos[1]])).not.toBe(photosMark(photos));
  const long = { ...photos[0], dataUrl: `data:image/jpeg;base64,${'A'.repeat(40_000)}` };
  expect(photosMark([{ ...long, dataUrl: `${long.dataUrl.slice(0, -1)}B` }])).not.toBe(photosMark([long]));
  expect(photosMark([{ ...long, dataUrl: `${long.dataUrl}A` }])).not.toBe(photosMark([long]));
});

emulated('a guide sent again with the same photos keeps them, and a changed photo still travels', async () => {
  const ann = uid('ann');
  const id = uid('guide');
  const laptop = await open(ann);
  laptop.save(guide(id, { finishedImages: [photo('one'), photo('two')] }));
  await laptop.sync();

  // Only the words change: the photos are not asked about, and are still there.
  laptop.save({ ...laptop.getState().guides[0], title: 'retitled' });
  await laptop.sync();
  expect(laptop.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });
  const phone = await open(ann);
  expect(phone.getState().guides[0].title).toBe('retitled');
  expect(phone.getState().guides[0].finishedImages.map((i) => i.id)).toEqual(['one', 'two']);

  // The phone has only fetched it, and that is enough for it to know the photos too.
  phone.save({ ...phone.getState().guides[0], title: 'from the phone' });
  await phone.sync();
  expect(phone.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });

  // The laptop's copy is now behind: its edit is not sent over the phone's.
  const cloud = cloudFor(ann);
  const [ref] = await cloud.list(ann);
  const stale = '2020-01-01T00:00:00.000Z';
  expect(await kindOf(cloud.save(ann, toCloudForm(await ref.load()).guide, stale))).toBe('conflict');

  // A photo taken away and one added: both reach the other device.
  await laptop.sync();
  const [now] = laptop.getState().guides;
  laptop.save({ ...now, finishedImages: [now.finishedImages[1], { ...photo('three'), source: 'uploaded' as const }] });
  await laptop.sync();
  expect(laptop.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });
  await phone.sync();
  expect(phone.getState().guides[0].title).toBe('from the phone');
  // The new photo arrives. The one taken away on the laptop is still held by the phone, and
  // is kept: until a removal is recorded in the guide itself it cannot be told from a photo
  // the cloud lost, and a photo back from the dead is better than a photo gone.
  expect(phone.getState().guides[0].finishedImages.map((i) => i.id).sort()).toEqual(['one', 'three', 'two']);
});

emulated('what is known of a guide\'s photos outlasts a reload, so the first save afterwards does not read them all back', async () => {
  const ann = uid('ann');
  const id = uid('guide');
  // What the browser keeps between visits.
  let kept: ReturnType<PhotosMemory['load']> = [];
  const memory: PhotosMemory = { load: () => kept, save: (entries) => { kept = entries; } };
  const before = createFirestoreCloud(dbFor(ann), memory);
  const sent = toCloudForm(guide(id, { finishedImages: [photo('one'), photo('two')] })).guide;
  const { revision: first } = await before.save(ann, sent, await before.create(ann, sent));
  expect(kept.map(([guideId, at]) => [guideId, at.revision])).toEqual([[id, first]]);
  expect(JSON.stringify(kept).length).toBeLessThan(200);

  // A photo goes missing behind the app's back, which only reading them all would notice.
  const db = dbFor(ann);
  await deleteDoc(doc(db, 'paintingGuides', id, 'images', 'one'));

  // The page is reloaded: a new cloud, with what was kept. Only the words change.
  const after = createFirestoreCloud(dbFor(ann), memory);
  const { revision: second } = await after.save(ann, { ...sent, title: 'retitled' }, first);
  const [ref] = await after.list(ann);
  const there = await ref.load();
  expect(there.title).toBe('retitled');
  expect(there.finishedImages.map((image) => image.id)).toEqual(['two']);
  expect(kept.map(([guideId, at]) => [guideId, at.revision])).toEqual([[id, second]]);

  // With nothing kept, the photos are read and the missing one is put back, as it always was.
  const forgetful = createFirestoreCloud(dbFor(ann));
  await forgetful.save(ann, { ...sent, title: 'retitled again' }, second);
  expect((await (await forgetful.list(ann))[0].load()).finishedImages.map((image) => image.id)).toEqual(['one', 'two']);
});

// --- Photos are never lost to a sync -------------------------------------------------

emulated('a photo gone from the cloud behind a guide\'s back comes back from any device that holds it', async () => {
  const ann = uid('ann');
  const id = uid('guide');
  const laptop = await open(ann);
  laptop.save(guide(id, { finishedImages: [photo('one'), photo('two')] }));
  await laptop.sync();
  const phone = await open(ann);
  expect(phone.getState().guides[0].finishedImages.map((i) => i.id)).toEqual(['one', 'two']);

  // What a save refused part-way left: a photo deleted, the guide's revision unmoved.
  await deleteDoc(doc(dbFor(ann), 'paintingGuides', id, 'images', 'one'));
  // The laptop knows that revision's photos, so its edit goes up without a look at them,
  // and the stripped set has a new revision.
  laptop.save({ ...laptop.getState().guides[0], title: 'checked' });
  await laptop.sync();

  // The phone takes the newer words. It used to drop its photo with them.
  await phone.sync();
  expect(phone.getState().guides[0].title).toBe('checked');
  expect(phone.getState().guides[0].finishedImages.map((i) => i.id).sort()).toEqual(['one', 'two']);
  // And sends it back, so the cloud and the laptop are whole again.
  await phone.sync();
  expect(phone.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });
  await laptop.sync();
  expect(laptop.getState().guides[0].finishedImages.map((i) => i.id).sort()).toEqual(['one', 'two']);
  const cloud = cloudFor(ann);
  expect((await (await cloud.list(ann))[0].load()).finishedImages.map((i) => i.id).sort()).toEqual(['one', 'two']);
});

emulated('a save deletes only the photos the owner took off the guide, and never rewrites one that is there', async () => {
  const ann = uid('ann');
  const id = uid('guide');
  const cloud = cloudFor(ann);
  const whole = toCloudForm(guide(id, { finishedImages: [photo('one'), photo('two'), photo('three')] })).guide;
  const first = (await cloud.save(ann, whole, await cloud.create(ann, whole))).revision;

  // A device that only ever had one of them, and holds it at another size, saves its words.
  const partial = createFirestoreCloud(dbFor(ann));
  const fewer = { ...whole, title: 'from the other device', finishedImages: [{ ...whole.finishedImages[0], dataUrl: 'data:smaller' }] };
  const second = await partial.save(ann, fewer, first);
  expect(second.morePhotos).toBe(true);
  const after = await (await cloud.list(ann))[0].load();
  expect(after.title).toBe('from the other device');
  expect(after.finishedImages.map((i) => [i.id, i.dataUrl])).toEqual([['one', 'data:one'], ['two', 'data:two'], ['three', 'data:three']]);

  // The owner takes one off: that one goes, by name.
  const third = await partial.save(ann, fewer, second.revision, ['two']);
  expect(third.morePhotos).toBe(true);
  expect((await (await cloud.list(ann))[0].load()).finishedImages.map((i) => i.id)).toEqual(['one', 'three']);
});
