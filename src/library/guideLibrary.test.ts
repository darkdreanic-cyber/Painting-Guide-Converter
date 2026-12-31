/// <reference types="bun" />
import { expect, test } from 'bun:test';
import type { PaintingGuide } from '../types/paintingGuide';
import { cleanGuide } from './cleanGuide';
import { createGuideLibrary, describe, DRIVE_PREVIEW_CHARS, quotaNote, sameStored } from './guideLibrary';
import type { GuideLibrary } from './guideLibrary';
import { MemoryCloud, MemoryDevice } from './memoryStores';
import { CloudError, UNCLAIMED } from './ports';

const photo = (id: string, size = 10) => ({
  id,
  dataUrl: 'x'.repeat(size),
  caption: id,
  source: 'uploaded',
});
const paint = (n: number) => ({ id: `p${n}`, name: `Paint ${n}` });

function guide(id: string, extra: object = {}): PaintingGuide {
  return cleanGuide({ id, title: id, updatedAt: '2026-01-01T00:00:00Z', ...extra })!;
}

const later = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 3);
  });

const edit = (library: GuideLibrary, title: string) =>
  library.save({ ...library.getState().guides[0], title });

/** A browser: each reload is a new library over the same stored data. */
function browser(cloud: MemoryCloud, device = new MemoryDevice()) {
  return {
    device,
    async open(account: string | null = 'ann'): Promise<GuideLibrary> {
      const library = createGuideLibrary({ device, cloud });
      await library.open(account);
      await library.sync();
      return library;
    },
  };
}

const titles = (library: GuideLibrary) =>
  library.getState().guides.map((g) => g.title).sort();

test('a saved guide reaches the cloud and another device', async () => {
  const cloud = new MemoryCloud();
  const laptop = await browser(cloud).open();
  laptop.save(guide('a'));
  expect(laptop.getState().unsyncedCount).toBe(1);
  await laptop.sync();
  expect(laptop.getState().unsyncedCount).toBe(0);
  expect(titles(await browser(cloud).open())).toEqual(['a']);
});

test('an edit made offline survives a reload and uploads later', async () => {
  const cloud = new MemoryCloud();
  const laptop = browser(cloud);
  let library = await laptop.open();
  library.save(guide('a'));
  await library.sync();

  cloud.offline = true;
  library.save({ ...library.getState().guides[0], title: 'edited offline' });
  await library.sync();
  expect(library.getState().syncProblem).toContain('offline');

  library = await laptop.open();
  expect(titles(library)).toEqual(['edited offline']);
  expect(library.getState().unsyncedCount).toBe(1);

  cloud.offline = false;
  await library.sync();
  expect(library.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });
  expect(cloud.guidesOf('ann')[0].title).toBe('edited offline');
});

test('when two devices edit the same guide, the latest edit wins everywhere', async () => {
  const cloud = new MemoryCloud();
  const laptop = await browser(cloud).open();
  laptop.save(guide('a'));
  await laptop.sync();
  const phone = await browser(cloud).open();

  // The laptop edits first but offline; the phone's later edit must win.
  cloud.offline = true;
  edit(laptop, 'laptop, earlier');
  await laptop.sync();
  await later();
  cloud.offline = false;
  edit(phone, 'phone, later');
  await phone.sync();
  await laptop.sync();
  expect(titles(laptop)).toEqual(['phone, later']);

  // And the other way round.
  edit(phone, 'phone, earlier');
  await phone.sync();
  await later();
  edit(laptop, 'laptop, later');
  await laptop.sync();
  await phone.sync();
  expect(titles(phone)).toEqual(['laptop, later']);
  expect(titles(laptop)).toEqual(['laptop, later']);
});

test('a deleted guide disappears from other devices and does not come back', async () => {
  const cloud = new MemoryCloud();
  const phoneBrowser = browser(cloud);
  const laptop = await browser(cloud).open();
  laptop.save(guide('a'));
  await laptop.sync();
  const phone = await phoneBrowser.open();
  expect(titles(phone)).toEqual(['a']);

  laptop.remove('a');
  await laptop.sync();
  await phone.sync();
  expect(titles(phone)).toEqual([]);
  expect(titles(await phoneBrowser.open())).toEqual([]);
  expect(cloud.guidesOf('ann')).toEqual([]);
});

test('deleting every guide empties this device and the cloud, and a backup brings them back', async () => {
  const cloud = new MemoryCloud();
  const phoneBrowser = browser(cloud);
  const laptop = await browser(cloud).open();
  laptop.save(guide('a'));
  laptop.save(guide('b'));
  laptop.save(guide('c'));
  await laptop.sync();
  const phone = await phoneBrowser.open();
  expect(titles(phone).sort()).toEqual(['a', 'b', 'c']);
  const backup: unknown = JSON.parse(laptop.makeBackup());

  expect(laptop.removeAll()).toBe(3);
  expect(titles(laptop)).toEqual([]);
  await laptop.sync();
  await phone.sync();
  expect(titles(phone)).toEqual([]);
  expect(cloud.guidesOf('ann')).toEqual([]);
  expect(laptop.getState().unsyncedCount).toBe(0);
  expect(laptop.removeAll()).toBe(0);

  // Not a one-way door: the backup made beforehand restores them.
  expect(laptop.restore(backup)).toMatchObject({ added: 3 });
  await laptop.sync();
  await phone.sync();
  expect(titles(phone).sort()).toEqual(['a', 'b', 'c']);
});

test('deleting every guide without an account clears them from this browser', async () => {
  const here = browser(new MemoryCloud());
  const library = await here.open(null);
  library.save(guide('a'));
  library.save(guide('b'));
  expect(library.removeAll()).toBe(2);
  expect(titles(library)).toEqual([]);
  // Once it has been written down, they are gone for the next visit too.
  await library.sync();
  expect(titles(await here.open(null))).toEqual([]);
});

test('a deletion made offline is remembered across a reload', async () => {
  const cloud = new MemoryCloud();
  const laptop = browser(cloud);
  let library = await laptop.open();
  library.save(guide('a'));
  await library.sync();
  cloud.offline = true;
  library.remove('a');
  await library.sync();
  library = await laptop.open();
  expect(titles(library)).toEqual([]);
  expect(library.getState().unsyncedCount).toBe(1);
  cloud.offline = false;
  await library.sync();
  expect(cloud.guidesOf('ann')).toEqual([]);
  expect(library.getState().unsyncedCount).toBe(0);
});

test('an unsynced edit outlives a deletion on another device', async () => {
  const cloud = new MemoryCloud();
  const laptop = await browser(cloud).open();
  laptop.save(guide('a'));
  await laptop.sync();
  const phone = await browser(cloud).open();
  cloud.offline = true;
  phone.save({ ...phone.getState().guides[0], title: 'kept' });
  await phone.sync();
  cloud.offline = false;
  laptop.remove('a');
  await laptop.sync();
  await phone.sync();
  await laptop.sync();
  expect(titles(laptop)).toEqual(['kept']);
});

test('deleting a guide while it uploads removes it from the cloud too', async () => {
  const cloud = new MemoryCloud();
  const library = await browser(cloud).open();
  cloud.beforeSave = () => {
    cloud.beforeSave = null;
    library.remove('a');
  };
  library.save(guide('a'));
  await library.sync();
  expect(cloud.guidesOf('ann')).toEqual([]);
  expect(library.getState()).toMatchObject({ guides: [], unsyncedCount: 0 });
});

test('an edit made while the same guide uploads is uploaded as well', async () => {
  const cloud = new MemoryCloud();
  const library = await browser(cloud).open();
  cloud.beforeSave = () => {
    cloud.beforeSave = null;
    library.save({ ...library.getState().guides[0], title: 'second' });
  };
  library.save(guide('a', { title: 'first' }));
  await library.sync();
  expect(cloud.guidesOf('ann').map((g) => g.title)).toEqual(['second']);
  expect(library.getState().unsyncedCount).toBe(0);
});

test('removing the last photo sticks', async () => {
  const cloud = new MemoryCloud();
  const laptop = browser(cloud);
  let library = await laptop.open();
  library.save(guide('a', { finishedImages: [photo('one')] }));
  await library.sync();
  const backup = JSON.parse(library.makeBackup());
  library.save({ ...library.getState().guides[0], finishedImages: [] });
  await library.sync();
  library.restore(backup);
  library = await laptop.open();
  expect(library.getState().guides[0].finishedImages).toEqual([]);
});

test('photos survive when the page closes halfway through the first upload', async () => {
  const cloud = new MemoryCloud();
  const laptop = browser(cloud);
  let library = await laptop.open();
  const withPhoto = guide('a', { finishedImages: [photo('one')] });
  cloud.photosFail = true;
  library.save(withPhoto);
  await library.sync();
  expect(cloud.guidesOf('ann')[0].finishedImages).toEqual([]);
  expect(library.getState().unsyncedCount).toBe(1);

  // Even if this device never recorded that the guide had been created.
  const lost = browser(cloud);
  await lost.device.put('ann', [
    { id: 'a', guide: library.getState().guides[0], unsynced: true, revision: null },
  ]);
  cloud.photosFail = false;
  library = await lost.open();
  expect(library.getState().guides[0].finishedImages).toHaveLength(1);
  expect(library.getState().unsyncedCount).toBe(0);
  library = await laptop.open();
  expect(library.getState().guides[0].finishedImages).toHaveLength(1);
  expect(cloud.guidesOf('ann')[0].finishedImages).toHaveLength(1);
});

test('two people on one browser never see or upload each other’s guides', async () => {
  const cloud = new MemoryCloud();
  const shared = browser(cloud);
  const library = await shared.open('ann');
  cloud.offline = true;
  library.save(guide('anns'));
  await library.sync();
  cloud.offline = false;
  library.close();
  expect(library.getState().guides).toEqual([]);

  await library.open('bob');
  await library.sync();
  expect(titles(library)).toEqual([]);
  expect(cloud.guidesOf('bob')).toEqual([]);

  await library.open('ann');
  await library.sync();
  expect(titles(library)).toEqual(['anns']);
  expect(cloud.guidesOf('ann')).toHaveLength(1);
});

test('reopening straight after a save still finds it', async () => {
  const library = await browser(new MemoryCloud()).open();
  library.save(guide('a'));
  library.close();
  await library.open('ann');
  expect(titles(library)).toEqual(['a']);
});

test('one guide failing does not hold up the others', async () => {
  const cloud = new MemoryCloud();
  cloud.failing.set('bad', 'other');
  const library = await browser(cloud).open();
  library.restore({ guides: [guide('bad'), guide('good')] });
  await library.sync();
  expect(cloud.guidesOf('ann').map((g) => g.title)).toEqual(['good']);
  expect(library.getState().unsyncedCount).toBe(1);
  expect(library.getState().syncProblem).not.toBeNull();
});

test('restoring a backup fills in without undoing newer work', async () => {
  const cloud = new MemoryCloud();
  const library = await browser(cloud).open();
  library.save(guide('mine', { title: 'my newer version' }));
  library.save(guide('deleted'));
  await library.sync();
  library.remove('deleted');
  await library.sync();

  const result = library.restore({
    guides: [
      guide('mine', { title: 'old version' }),
      guide('deleted'),
      guide('old', { title: 'from backup' }),
      { nonsense: true },
      null,
    ],
  });
  expect(result).toEqual({ added: 2, updated: 0, kept: 1, skipped: 2 });
  await library.sync();
  const expected = ['deleted', 'from backup', 'my newer version'];
  expect(titles(library)).toEqual(expected);
  expect(cloud.guidesOf('ann').map((g) => g.title).sort()).toEqual(expected);
  expect(() => library.restore({ guides: 'no' })).toThrow('not a library backup');
});

test('restoring an old backup on a new device never rolls the cloud back', async () => {
  const cloud = new MemoryCloud();
  const laptop = await browser(cloud).open();
  laptop.save(guide('a', { title: 'current' }));
  await laptop.sync();
  cloud.offline = true;
  const phone = await browser(cloud).open();
  phone.restore({ guides: [guide('a', { title: 'ancient' })] });
  cloud.offline = false;
  await phone.sync();
  expect(titles(phone)).toEqual(['current']);
  expect(cloud.guidesOf('ann')[0].title).toBe('current');
});

test('a backup guide with missing fields becomes a complete guide', async () => {
  const library = await browser(new MemoryCloud()).open();
  library.restore({ guides: [{ id: 'guide 1', title: 't', model: { name: 'm' } }] });
  const [g] = library.getState().guides;
  expect(g.id).toBe('guide_1');
  expect(g.model.unitType).toBe('Infantry');
  expect(g.faction.name).toBe('Unassigned');
  expect(g.paints).toEqual([]);
});

test('a guide too big for the cloud stays whole on this device', async () => {
  const cloud = new MemoryCloud();
  const laptop = browser(cloud);
  let library = await laptop.open();
  library.save(
    guide('big', {
      paints: Array.from({ length: 55 }, (_, i) => paint(i)),
      finishedImages: [photo('ok'), photo('huge', 450_001)],
    })
  );
  await library.sync();
  library = await laptop.open();
  expect(library.getState().guides[0].paints).toHaveLength(55);
  expect(library.getState().unsyncedCount).toBe(0);
  expect(library.getState().partlySynced).toEqual([
    { id: 'big', title: 'big', missing: ['5 paints', '1 photo'] },
  ]);
  expect((await browser(cloud).open()).getState().guides[0].paints).toHaveLength(50);
});

test('unclaimed guides move to whoever accepts them', async () => {
  const cloud = new MemoryCloud();
  const shared = browser(cloud);
  await shared.device.put(UNCLAIMED, [
    { id: 'old', guide: guide('old'), unsynced: true, revision: null },
  ]);

  let library = await shared.open('bob');
  expect(library.getState().unclaimedCount).toBe(1);
  await library.declineClaim();
  library = await shared.open('bob');
  expect(library.getState().unclaimedCount).toBe(0);

  library = await shared.open('ann');
  expect(library.getState().unclaimedCount).toBe(1);
  await library.claim();
  await library.sync();
  expect(titles(library)).toEqual(['old']);
  expect(cloud.guidesOf('ann')).toHaveLength(1);
  expect((await shared.open('cat')).getState().unclaimedCount).toBe(0);
});

test('claiming keeps the fuller copy of a guide the cloud had cut down', async () => {
  const cloud = new MemoryCloud();
  const big = guide('big', { paints: Array.from({ length: 55 }, (_, i) => paint(i)) });
  const first = await browser(cloud).open();
  first.restore({ guides: [big] });
  await first.sync();

  const second = browser(cloud);
  await second.device.put(UNCLAIMED, [
    { id: 'big', guide: big, unsynced: true, revision: null },
  ]);
  const library = await second.open();
  expect(library.getState().guides[0].paints).toHaveLength(50);
  await library.claim();
  await library.sync();
  expect(library.getState().guides[0].paints).toHaveLength(55);
});

test('a guide whose id belongs to another account is saved as a new guide', async () => {
  const cloud = new MemoryCloud();
  const ann = await browser(cloud).open('ann');
  ann.save(guide('shared'));
  await ann.sync();
  const bob = await browser(cloud).open('bob');
  bob.restore(JSON.parse(ann.makeBackup()));
  await bob.sync();
  expect(bob.getState()).toMatchObject({ unsyncedCount: 0 });
  expect(titles(bob)).toEqual(['shared']);
  expect(bob.getState().guides[0].id).not.toBe('shared');
  expect(cloud.guidesOf('ann')).toHaveLength(1);
  expect(cloud.guidesOf('bob')).toHaveLength(1);
});

test('two tabs do not undo each other', async () => {
  const cloud = new MemoryCloud();
  const shared = browser(cloud);
  const one = await shared.open();
  const two = await shared.open();
  one.save(guide('from one'));
  two.save(guide('from two'));
  await Promise.all([one.sync(), two.sync()]);
  await one.sync();
  expect(titles(one)).toEqual(['from one', 'from two']);
  expect(titles(await shared.open())).toEqual(['from one', 'from two']);
});

test('signed out, guides stay on the device and wait to be claimed', async () => {
  const cloud = new MemoryCloud();
  const shared = browser(cloud);
  const guest = await shared.open(null);
  guest.save(guide('a'));
  guest.save(guide('b'));
  guest.remove('b');
  await guest.sync();
  expect(guest.getState()).toMatchObject({ usesCloud: false, unsyncedCount: 0 });
  expect(cloud.lists + cloud.saves).toBe(0);
  expect((await shared.open('ann')).getState().unclaimedCount).toBe(1);
});

test('a browser that blocks storage still works, and says so', async () => {
  const cloud = new MemoryCloud();
  const device = new MemoryDevice();
  device.broken = true;
  const library = await browser(cloud, device).open();
  library.save(guide('a'));
  await library.sync();
  expect(titles(library)).toEqual(['a']);
  expect(library.getState().keptOnDevice).toBe(false);
  expect(cloud.guidesOf('ann')).toHaveLength(1);
});

test('saving does not list the whole cloud library again', async () => {
  const cloud = new MemoryCloud();
  const library = await browser(cloud).open();
  const before = cloud.lists;
  library.save(guide('a'));
  while (library.getState().syncing) {await later();}
  expect(cloud.saves).toBe(1);
  expect(cloud.lists).toBe(before);
});

test('the library cannot be changed while nobody has it open', () => {
  const library = createGuideLibrary({ device: new MemoryDevice(), cloud: new MemoryCloud() });
  expect(() => library.save(guide('a'))).toThrow('Sign in');
});

test('an edit from another device keeps the parts only this device has', async () => {
  const cloud = new MemoryCloud();
  const laptop = await browser(cloud).open();
  laptop.save(
    guide('big', {
      paints: Array.from({ length: 55 }, (_, i) => paint(i)),
      finishedImages: Array.from({ length: 12 }, (_, i) => photo(`i${i}`)),
    })
  );
  await laptop.sync();
  const phone = await browser(cloud).open();
  phone.save({ ...phone.getState().guides[0], title: 'renamed' });
  await phone.sync();
  await laptop.sync();
  const [merged] = laptop.getState().guides;
  expect(merged.title).toBe('renamed');
  expect(merged.paints).toHaveLength(55);
  expect(merged.finishedImages.map((img) => img.id)).toEqual(
    Array.from({ length: 12 }, (_, i) => `i${i}`)
  );
  expect(laptop.getState().unsyncedCount).toBe(0);
});

test('photos too large for the cloud are shrunk for it and kept whole here', async () => {
  const cloud = new MemoryCloud();
  const device = new MemoryDevice();
  const open = async () => {
    const library = createGuideLibrary({
      device,
      cloud,
      shrinkPhoto: async (dataUrl) => (dataUrl.startsWith('x') ? 'small' : null),
    });
    await library.open('ann');
    await library.sync();
    return library;
  };
  let library = await open();
  library.save(
    guide('g', {
      finishedImages: [
        photo('huge', 450_001),
        { ...photo('broken'), dataUrl: '?'.repeat(450_001) },
      ],
    })
  );
  await library.sync();
  expect(cloud.guidesOf('ann')[0].finishedImages.map((img) => img.dataUrl)).toEqual(['small']);
  expect(library.getState().partlySynced[0].missing).toEqual(['1 photo']);

  const phone = await browser(cloud).open();
  phone.save({ ...phone.getState().guides[0], title: 'renamed' });
  await phone.sync();
  library = await open();
  const [merged] = library.getState().guides;
  expect(merged.title).toBe('renamed');
  expect(merged.finishedImages.map((img) => img.dataUrl.length)).toEqual([450_001, 450_001]);
});

test('an older edit that uploads late does not replace a newer one', async () => {
  const cloud = new MemoryCloud();
  const device = new MemoryDevice();
  const laptop = await browser(cloud, device).open();
  laptop.save(guide('g'));
  await laptop.sync();
  const phone = await browser(cloud).open();
  cloud.offline = true;
  laptop.save({ ...laptop.getState().guides[0], title: 'older' });
  await laptop.sync();
  await later();
  cloud.offline = false;
  phone.save({ ...phone.getState().guides[0], title: 'newer' });
  await phone.sync();
  await laptop.sync();
  expect(titles(laptop)).toEqual(['newer']);
  expect(cloud.guidesOf('ann')[0].title).toBe('newer');
});

test('a photo whose full size is in Drive goes to the cloud as a preview, and stays whole here', async () => {
  const cloud = new MemoryCloud();
  const device = new MemoryDevice();
  let previews = true;
  const library = createGuideLibrary({
    device,
    cloud,
    // A stand-in for shrinking: the size asked for is written into what comes back.
    shrinkPhoto: async (_dataUrl, maxChars) => `small:${maxChars}`,
    previewsForDrivePhotos: () => previews,
  });
  await library.open('ann');
  await library.sync();
  const inDrive = { ...photo('in-drive', 200_000), driveFileId: 'drive-file-1' };
  const notInDrive = photo('not-in-drive', 200_000);
  library.save(guide('g', { finishedImages: [inDrive, notInDrive] }));
  await library.sync();

  const sent = () => cloud.guidesOf('ann')[0].finishedImages.map((img) => (img.dataUrl.length > 100 ? `whole (${img.dataUrl.length})` : img.dataUrl));
  // Only the photo that is in Drive is cut down, and only for the cloud.
  expect(sent()).toEqual([`small:${DRIVE_PREVIEW_CHARS}`, 'whole (200000)']);
  expect(library.getState().guides[0].finishedImages.map((img) => img.dataUrl.length)).toEqual([200_000, 200_000]);
  expect(library.getState().unsyncedCount).toBe(0);

  // Another device gets the preview, and sending it back changes nothing: no tug of war.
  const phone = await browser(cloud).open();
  expect(phone.getState().guides[0].finishedImages[0].dataUrl).toBe(`small:${DRIVE_PREVIEW_CHARS}`);
  phone.save({ ...phone.getState().guides[0], title: 'renamed on the phone' });
  await phone.sync();
  await library.sync();
  expect(library.getState().guides[0].title).toBe('renamed on the phone');
  expect(library.getState().guides[0].finishedImages[0].dataUrl.length).toBe(200_000);
  expect(sent()[0]).toBe(`small:${DRIVE_PREVIEW_CHARS}`);

  // Switched off, the whole photo goes back to the cloud from the device that has it.
  previews = false;
  library.photoPolicyChanged();
  await library.sync();
  expect(sent()).toEqual(['whole (200000)', 'whole (200000)']);
  // And on again, it is a preview once more.
  previews = true;
  library.photoPolicyChanged();
  await library.sync();
  expect(sent()).toEqual([`small:${DRIVE_PREVIEW_CHARS}`, 'whole (200000)']);
});

test('a guide the cloud will not take is named, with what to do, and the others still go', async () => {
  const cloud = new MemoryCloud();
  const library = await browser(cloud).open();
  cloud.failing.set('Refused one', 'refused');
  cloud.failing.set('Slow one', 'slow');
  library.save(guide('a', { title: 'Refused one' }));
  await library.sync();
  expect(library.getState().syncProblem).toBe('The cloud refused “Refused one”. Its security rules may be older than this app, or App Check may be turning the app away: see Backups.');

  library.save(guide('b', { title: 'Slow one' }));
  library.save(guide('c', { title: 'Fine' }));
  await library.sync();
  // Whichever failed last is the one described; the one that could go, went.
  expect(library.getState().syncProblem).toMatch(/^The cloud (refused “Refused one”|stopped answering while “Slow one” was being sent)/);
  expect(cloud.guidesOf('ann').map((g) => g.title)).toEqual(['Fine']);
  expect(library.getState().unsyncedCount).toBe(2);

  // What the cloud says it leaves out of every guide is passed on.
  expect(library.getState().cloudLeavesOut).toBeNull();
  Object.assign(cloud, { leftOut: () => 'painting progress and collections' });
  cloud.failing.clear();
  await library.sync();
  expect(library.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null, cloudLeavesOut: 'painting progress and collections' });
});

test('after every guide is deleted, a new guide reaches the cloud before the old ones are cleared from it', async () => {
  const cloud = new MemoryCloud();
  const library = await browser(cloud).open();
  for (const id of ['old-1', 'old-2', 'old-3']) {library.save(guide(id));}
  await library.sync();
  expect(cloud.guidesOf('ann')).toHaveLength(3);

  // What the cloud was asked to do, in order.
  const asked: Array<string> = [];
  const { create, remove } = cloud;
  cloud.create = async (accountId, sent) => {
    asked.push(`create ${sent.id}`);
    return create.call(cloud, accountId, sent);
  };
  cloud.remove = async (accountId, id, expected) => {
    asked.push(`remove ${id}`);
    return remove.call(cloud, accountId, id, expected);
  };
  expect(library.removeAll()).toBe(3);
  library.save(guide('new'));
  await library.sync();
  expect(asked[0]).toBe('create new');
  expect(asked.slice(1).sort()).toEqual(['remove old-1', 'remove old-2', 'remove old-3']);
  expect(cloud.guidesOf('ann').map((g) => g.id)).toEqual(['new']);
  expect(library.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });
});

const record = () => ({ id: 'g', guide: guide('g', { finishedImages: [photo('one', 5000)] }), unsynced: false, revision: 'r1' });

test('stored records are compared as they would be written, without writing them out', () => {
  expect(sameStored(record(), record())).toBe(true);
  // A field left undefined is not written, so it is the same as one left out.
  expect(sameStored({ ...record(), deletedAt: undefined }, record())).toBe(true);
  expect(sameStored([1, undefined], [1, null])).toBe(true);
  expect(sameStored({ ...record(), revision: 'r2' }, record())).toBe(false);
  expect(sameStored({ ...record(), guide: null }, record())).toBe(false);
  const other = record();
  other.guide.finishedImages[0].dataUrl = `${'x'.repeat(4999)}y`;
  expect(sameStored(other, record())).toBe(false);
  expect(sameStored({ a: [] }, { a: {} })).toBe(false);
});

test('a device new to a large library fetches several guides at a time, and ends with all of them', async () => {
  const cloud = new MemoryCloud();
  const first = createGuideLibrary({ device: new MemoryDevice(), cloud });
  await first.open('ann');
  for (let n = 0; n < 12; n += 1) {first.save(guide(`g${n}`, { finishedImages: [photo(`p${n}`)] }));}
  await first.sync();

  let fetching = 0;
  let most = 0;
  const list = cloud.list.bind(cloud);
  cloud.list = async (accountId) =>
    (await list(accountId)).map((ref) => ({
      ...ref,
      load: async () => {
        fetching += 1;
        most = Math.max(most, fetching);
        await later();
        try {
          return await ref.load();
        } finally {
          fetching -= 1;
        }
      },
    }));
  const second = createGuideLibrary({ device: new MemoryDevice(), cloud });
  await second.open('ann');
  await second.sync();
  expect(second.getState().guides.map((g) => g.id).sort()).toEqual(first.getState().guides.map((g) => g.id).sort());
  expect(second.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });
  expect(most).toBeGreaterThan(1);
  expect(most).toBeLessThanOrEqual(4);
});

test('a refusal that names App Check is told apart from one that could be the rules', () => {
  expect(describe(new CloudError('refused', 'AppCheck token is invalid'), 'Captain')).toBe(
    'The cloud refused “Captain”: App Check is turning the app away. The README says how to switch its enforcement off again.'
  );
  expect(describe(new CloudError('refused', 'Firebase App Check token is missing'))).toMatch(/^The cloud refused a guide: App Check is turning/);
  // As the cloud usually words a refusal, which could be either.
  expect(describe(new CloudError('refused', 'Missing or insufficient permissions.'), 'Captain')).toBe(
    'The cloud refused “Captain”. Its security rules may be older than this app, or App Check may be turning the app away: see Backups.'
  );
  expect(describe(new CloudError('offline'))).toBe('You appear to be offline.');
});

test('once the cloud says it has reached its limit it is left alone, and nothing is lost', async () => {
  const cloud = new MemoryCloud();
  const library = await browser(cloud).open();
  let attempts = 0;
  cloud.beforeSave = () => {
    attempts += 1;
  };
  for (const title of ['One', 'Two', 'Three']) {cloud.failing.set(title, 'quota');}
  library.save(guide('a', { title: 'One' }));
  library.save(guide('b', { title: 'Two' }));
  library.save(guide('c', { title: 'Three' }));
  await library.sync();
  // The first refusal is the last request: the other guides are not sent to be refused too.
  expect(attempts).toBe(1);
  expect(library.getState().syncProblem).toMatch(/^The cloud has taken all it will for today, so “(One|Two|Three)” has not been sent\. Nothing is lost: it stays on this device and goes up by itself when the cloud takes guides again, at about .+ (this|tomorrow) (morning|afternoon|evening)\.$/);
  expect(quotaNote(null)).toBe('The cloud has taken all it will for today. Nothing is lost: guides not yet sent stay on this device, and go up by themselves when it takes them again, about midnight Pacific time.');
  expect(library.getState().unsyncedCount).toBe(3);

  // Coming back to the tab, or saving another guide, asks nothing of the cloud meanwhile.
  const lists = cloud.lists;
  await library.sync();
  library.save(guide('d', { title: 'Four' }));
  await later();
  expect(attempts).toBe(1);
  expect(cloud.lists).toBe(lists);
  expect(library.getState().guides).toHaveLength(4);

  // Asked for by hand, it is tried; and with the cloud taking guides again, they all go.
  cloud.failing.clear();
  await library.sync(true);
  expect(library.getState()).toMatchObject({ unsyncedCount: 0, syncProblem: null });
  expect(cloud.guidesOf('ann')).toHaveLength(4);
  library.close();
});

// --- Photos are never lost to a sync -------------------------------------------------

test('a guide checked on a device that fetched it before its photos arrived does not cost the first device its photos', async () => {
  const cloud = new MemoryCloud();
  const laptop = await browser(cloud).open();
  // The cloud takes the guide and then refuses its photos, as it did all day at its limit.
  cloud.photosFail = true;
  laptop.save(guide('g', { finishedImages: [photo('one'), photo('two')] }));
  await laptop.sync();
  expect(cloud.guidesOf('ann')[0].finishedImages).toEqual([]);

  // The tablet fetches what is there: the guide, without a photo. The owner checks it there.
  const tablet = await browser(cloud).open();
  expect(tablet.getState().guides[0].finishedImages).toEqual([]);
  cloud.photosFail = false;
  await later();
  edit(tablet, 'checked on the tablet');
  await tablet.sync();

  // The laptop looks again. The tablet's edit is the newer, and has no photos.
  await laptop.sync();
  const [kept] = laptop.getState().guides;
  expect(kept.title).toBe('checked on the tablet');
  expect(kept.finishedImages.map((image) => image.id)).toEqual(['one', 'two']);
  // And they go back up, so the tablet has them too.
  await laptop.sync();
  await tablet.sync();
  expect(tablet.getState().guides[0].finishedImages.map((image) => image.id)).toEqual(['one', 'two']);
});

test('a newer edit from a device holding fewer photos does not delete the photos everywhere', async () => {
  const cloud = new MemoryCloud();
  const laptop = await browser(cloud).open();
  cloud.photosFail = true;
  laptop.save(guide('g', { finishedImages: [photo('one'), photo('two')] }));
  await laptop.sync();
  const tablet = await browser(cloud).open();
  // The cloud takes photos again and the laptop finishes sending: the cloud's copy is whole.
  cloud.photosFail = false;
  await laptop.sync();
  expect(cloud.guidesOf('ann')[0].finishedImages).toHaveLength(2);
  expect(laptop.getState().unsyncedCount).toBe(0);

  // The tablet still holds the copy without photos, and the owner edits it there.
  await later();
  edit(tablet, 'checked on the tablet');
  await tablet.sync();
  expect(cloud.guidesOf('ann')[0].finishedImages.map((image) => image.id)).toEqual(['one', 'two']);

  await laptop.sync();
  expect(laptop.getState().guides[0].finishedImages.map((image) => image.id)).toEqual(['one', 'two']);
});

test('a photo the owner takes off a guide is taken off in the cloud, and nothing else is', async () => {
  const cloud = new MemoryCloud();
  const laptop = await browser(cloud).open();
  laptop.save(guide('g', { finishedImages: [photo('one'), photo('two'), photo('three')] }));
  await laptop.sync();
  const [whole] = laptop.getState().guides;
  laptop.save({ ...whole, finishedImages: whole.finishedImages.filter((image) => image.id !== 'two') });
  await laptop.sync();
  expect(cloud.guidesOf('ann')[0].finishedImages.map((image) => image.id)).toEqual(['one', 'three']);
  expect(laptop.getState().unsyncedCount).toBe(0);
});

test('a backup gives a guide back the photos it has lost, and leaves its newer words alone', async () => {
  const cloud = new MemoryCloud();
  const library = await browser(cloud).open();
  library.save(guide('g', { finishedImages: [photo('one'), photo('two')] }));
  await library.sync();
  const backup: unknown = JSON.parse(library.makeBackup());

  // Later the guide is edited, and one of its photos is gone.
  await later();
  const [now] = library.getState().guides;
  library.save({ ...now, title: 'newer words', finishedImages: [now.finishedImages[0]] });
  await library.sync();

  // The usual restore leaves a newer guide alone, photos and all.
  expect(library.restore(backup)).toMatchObject({ updated: 0, kept: 1 });
  expect(library.restore(backup, { lostPhotos: true })).toMatchObject({ updated: 1, kept: 0 });
  const [restored] = library.getState().guides;
  expect(restored.title).toBe('newer words');
  expect(restored.finishedImages.map((image) => image.id)).toEqual(['one', 'two']);
  await library.sync();
  expect(cloud.guidesOf('ann')[0].finishedImages.map((image) => image.id).sort()).toEqual(['one', 'two']);
  // The same backup again changes nothing.
  expect(library.restore(backup, { lostPhotos: true })).toMatchObject({ updated: 0, kept: 1 });
});

test('a first save that the cloud takes hours late does not undo the guide it was the start of', async () => {
  const cloud = new MemoryCloud();
  // The cloud at its limit, as Firestore's own client meets it: the write is not refused
  // but kept waiting, and goes through when the cloud takes writes again.
  const waiting: Array<() => Promise<string>> = [];
  let atLimit = true;
  const held = Object.assign(Object.create(cloud) as MemoryCloud, {
    create: async (accountId: string, sent: PaintingGuide) => {
      if (!atLimit) {return cloud.create(accountId, sent);}
      waiting.push(() => cloud.create(accountId, sent));
      throw new CloudError('slow');
    },
  });
  const library = await browser(held).open();
  library.save(guide('g', { title: 'as made', finishedImages: [photo('one'), photo('two')] }));
  await library.sync();
  expect(cloud.guidesOf('ann')).toEqual([]);

  // The owner checks the guide. That save waits too.
  await later();
  edit(library, 'checked by the owner');
  await library.sync();

  // Midnight: the cloud takes writes again, and the first save of all goes through, hours old.
  await later();
  atLimit = false;
  await waiting[0]();
  expect(cloud.guidesOf('ann')[0]).toMatchObject({ title: 'as made', finishedImages: [] });

  await library.sync();
  const [kept] = library.getState().guides;
  expect(kept.finishedImages.map((image) => image.id)).toEqual(['one', 'two']);
  expect(kept.title).toBe('checked by the owner');
  expect(library.getState().unsyncedCount).toBe(0);
  expect(cloud.guidesOf('ann')[0]).toMatchObject({ title: 'checked by the owner' });
  expect(cloud.guidesOf('ann')[0].finishedImages).toHaveLength(2);
});
