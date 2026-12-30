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
