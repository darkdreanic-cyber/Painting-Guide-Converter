import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PaintingGuide } from '../types/paintingGuide';
import { copyGuidePhotosToDrive, ensurePhotoFolder, photosToCopy } from './drivePhotos';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** A stand-in for Google Drive: remembers what it was asked and hands out ids. */
function fakeDrive(options: { folder?: string; refuse?: number } = {}) {
  const asked: Array<{ method: string; url: string; auth: string | null; name?: string; parents?: Array<string>; bytes?: number }> = [];
  let made = 0;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    // The photo itself is read from its data: address before it is sent.
    if (url.startsWith('data:')) {return realFetch(url);}
    const headers = new Headers(init?.headers);
    const entry: (typeof asked)[number] = { method: init?.method ?? 'GET', url, auth: headers.get('Authorization') };
    asked.push(entry);
    if (url.includes('/upload/')) {
      const form = init?.body as FormData;
      const meta = JSON.parse(await (form.get('metadata') as Blob).text()) as { name: string; parents: Array<string> };
      Object.assign(entry, { name: meta.name, parents: meta.parents, bytes: (form.get('file') as Blob).size });
      made += 1;
      if (options.refuse === made) {return new Response('{}', { status: 500 });}
      return Response.json({ id: `file-${made}` });
    }
    if (entry.method === 'POST') {return Response.json({ id: 'new-folder' });}
    return Response.json({ files: options.folder ? [{ id: options.folder }] : [] });
  }) as typeof fetch;
  return asked;
}

const image = (id: string, more: object = {}) => ({ id, dataUrl: 'data:image/jpeg;base64,/9j/4AAQ', caption: 'Front', source: 'video-frame' as const, ...more });
const guide = { id: 'g', title: 'Captain: blue & gold?', finishedImages: [image('a'), image('b', { driveFileId: 'already' }), image('alt_spare_1'), image('sheet', { caption: 'Step photos|2|640x360|0:05,0:12' })] } as PaintingGuide;

test('the photo folder is found, or made the first time', async () => {
  let asked = fakeDrive({ folder: 'folder-1' });
  assert.equal(await ensurePhotoFolder('token'), 'folder-1');
  assert.equal(asked.length, 1);
  assert.match(decodeURIComponent(asked[0].url.replaceAll('+', ' ')), /name = 'Brushwork Codex photos' and mimeType = 'application\/vnd\.google-apps\.folder' and trashed = false/);
  assert.equal(asked[0].auth, 'Bearer token');

  asked = fakeDrive();
  assert.equal(await ensurePhotoFolder('token'), 'new-folder');
  assert.deepEqual(asked.map((each) => each.method), ['GET', 'POST']);
});

test('a guide\'s photos are copied to Drive once each, and marked with the file they now have', async () => {
  assert.equal(photosToCopy([guide]), 2, 'not the one already there, nor a working frame');
  const asked = fakeDrive();
  let counted = 0;
  const copied = await copyGuidePhotosToDrive('token', 'folder-1', guide, {
    onPhoto: () => {
      counted += 1;
    },
  });
  assert.deepEqual(copied.finishedImages.map((each) => each.driveFileId), ['file-1', 'already', undefined, 'file-2']);
  assert.equal(counted, 2);
  assert.deepEqual(asked.map((each) => [each.name, each.parents, (each.bytes ?? 0) > 0]), [
    ['Captain  blue   gold - 01 Front.jpg', ['folder-1'], true],
    ['Captain  blue   gold - 04 Step photos.jpg', ['folder-1'], true],
  ]);
  assert.equal(photosToCopy([copied]), 0);
  // Asked again, there is nothing left to send.
  const again = fakeDrive();
  await copyGuidePhotosToDrive('token', 'folder-1', copied);
  assert.equal(again.length, 0);
});

test('a photo Drive will not take stops the copying, and the guide is left as it was', async () => {
  fakeDrive({ refuse: 1 });
  await assert.rejects(copyGuidePhotosToDrive('token', 'folder-1', guide), /Google Drive did not take the photo \(500\)/);
  assert.equal(guide.finishedImages[0].driveFileId, undefined);
});

const file = (id: string, name: string, createdTime = '2026-12-30T11:00:00.000Z') => ({ id, name, createdTime });

test('photos in Drive are matched to the guides that lost them, by title and by when they were copied', async () => {
  const { drivePhotosToPutBack, guidesSharingTitle } = await import('./drivePhotos');
  const made = '2026-12-30T10:00:00.000Z';
  const captain = { id: 'g', title: 'Captain: blue & gold?', createdAt: made, finishedImages: [image('kept', { driveFileId: 'still-here' })] } as PaintingGuide;
  const twinA = { id: 'a', title: 'Intercessor', createdAt: made, finishedImages: [] as PaintingGuide['finishedImages'] } as PaintingGuide;
  const twinB = { ...twinA, id: 'b' };
  const found = drivePhotosToPutBack([captain, twinA, twinB], [
    file('two', 'Captain  blue   gold - 02 Back.jpg'),
    file('one', 'Captain  blue   gold - 01 Front.jpg'),
    // Copied twice: the later is the one.
    file('one-again', 'Captain  blue   gold - 01 Front.jpg', '2026-12-30T12:00:00.000Z'),
    // Still on the guide.
    file('still-here', 'Captain  blue   gold - 03 Side.jpg'),
    // Of a guide of the same title that was deleted before this one was made.
    file('old', 'Captain  blue   gold - 04 Old.jpg', '2026-12-28T09:00:00.000Z'),
    // Sheets are counted, not put back.
    file('sheet', 'Captain  blue   gold - 05 Step photos.jpg'),
    // Another guide's, and two guides' that cannot be told apart.
    file('other', 'Captain  blue   gold and friends - 01 Front.jpg'),
    file('twin', 'Intercessor - 01 Front.jpg'),
  ]);
  assert.equal(found.length, 1);
  assert.equal(found[0].guide.id, 'g');
  assert.deepEqual(found[0].photos.map((photo) => [photo.id, photo.caption]), [['one-again', 'Front'], ['two', 'Back']]);
  assert.equal(found[0].sheets, 1);
  // The two that share a title are counted, so the owner can be told they were left.
  assert.equal(guidesSharingTitle([captain, twinA, twinB]), 2);
  // A guide that lost photos and shares its title with one that did not is left too: the library is what counts.
  const whole = { ...captain, id: 'other', finishedImages: [image('kept')] } as PaintingGuide;
  assert.deepEqual(drivePhotosToPutBack([captain], [file('one', 'Captain  blue   gold - 01 Front.jpg')], [captain, whole]), []);
  assert.equal(guidesSharingTitle([captain], [captain, whole]), 1);
});
