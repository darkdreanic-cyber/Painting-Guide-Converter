import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fetchDriveToFile, fetchUnderWay, freeRoom, noRoomFor, ROOM_TO_SPARE_BYTES, whileFetching } from './driveFetch.ts';
import { tempFile } from './tempFiles.ts';

const GB = 1024 ** 3;

/** Stands in for Google Drive for as long as `work` runs. */
async function withDrive<T>(answer: (url: string, auth: string) => Response, work: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) =>
    answer(String(url), String((init?.headers as { Authorization?: string } | undefined)?.Authorization ?? ''))) as typeof fetch;
  try {
    return await work();
  } finally {
    globalThis.fetch = real;
  }
}

test('a Drive video is fetched to a file on this computer, with the pass it was given', async () => {
  const target = tempFile('test', '.bin');
  const asked: Array<string> = [];
  try {
    const fetched = await withDrive(
      (url, auth) => {
        asked.push(`${auth} ${url}`);
        return new Response('the video', { status: 200, headers: { 'content-type': 'video/mp4' } });
      },
      () => fetchDriveToFile('file_123', 'Bearer pass', target)
    );
    assert.deepEqual(fetched, { ok: true, contentType: 'video/mp4' });
    assert.equal(fs.readFileSync(target, 'utf8'), 'the video');
    assert.deepEqual(asked, ['Bearer pass https://www.googleapis.com/drive/v3/files/file_123?alt=media&supportsAllDrives=true']);
  } finally {
    fs.rmSync(target, { force: true });
  }
});

test('Drive\'s refusals are handed back in words, and nothing is left on disk', async () => {
  const target = tempFile('test', '.bin');
  const signedOut = await withDrive(() => new Response('', { status: 401 }), () => fetchDriveToFile('file_123', 'Bearer old', target));
  assert.deepEqual(signedOut, { ok: false, status: 401, body: { error: 'Google Drive has signed you out. Sign in to Google again.' } });
  const missing = await withDrive(() => new Response('No such file', { status: 404 }), () => fetchDriveToFile('file_123', 'Bearer pass', target));
  assert.equal(missing.ok, false);
  assert.match(missing.ok ? '' : missing.body.error, /Could not download video from Google Drive \(404\)\. No such file/);
  const refused = await withDrive(
    () => new Response(JSON.stringify({ error: { errors: [{ reason: 'appNotAuthorizedToFile' }] } }), { status: 403 }),
    () => fetchDriveToFile('file_123', 'Bearer pass', target)
  );
  assert.equal(refused.ok ? '' : refused.body.code, 'DRIVE_PERMISSION_REQUIRED');
  assert.equal(fs.existsSync(target), false);
});

test('a video being fetched is waited for, not fetched a second time', async () => {
  const gate: { open?: () => void } = {};
  const order: Array<string> = [];
  const fetching = whileFetching('file_abc', () => new Promise<void>((resolve) => {
    gate.open = () => {
      order.push('fetched');
      resolve();
    };
  }));
  const waited = fetchUnderWay('file_abc').then(() => order.push('carried on'));
  // Another video is not held up by it.
  await fetchUnderWay('file_other');
  order.push('other went ahead');
  gate.open?.();
  await Promise.all([fetching, waited]);
  assert.deepEqual(order, ['other went ahead', 'fetched', 'carried on']);
  // Once done there is nothing to wait for, and a failed fetch does not fail whoever waited.
  await fetchUnderWay('file_abc');
  const failing = whileFetching('file_bad', () => Promise.reject(new Error('dropped')));
  await fetchUnderWay('file_bad');
  await assert.rejects(failing, /dropped/);
});

test('a batch that will not fit on the disk is refused in plain words, with room left to spare', async () => {
  assert.equal(noRoomFor(10 * GB, 100 * GB), null);
  assert.equal(noRoomFor(10 * GB, 10 * GB + ROOM_TO_SPARE_BYTES), null);
  assert.equal(
    noRoomFor(41 * GB, 18 * GB, { count: 12 }),
    'These 12 videos need about 41 GB, and 2 GB must stay spare, but this computer has 18 GB free. Free some space, or choose fewer videos.'
  );
  // The size of some is not known, so what they need cannot be said.
  assert.equal(
    noRoomFor(30 * GB, 18 * GB, { count: 12, unsized: true }),
    'This computer has 18 GB free, which may not hold these 12 videos with 2 GB to spare. Free some space, or choose fewer videos.'
  );
  assert.equal(noRoomFor(3.5 * GB, 4 * GB), 'This video needs about 3.5 GB, and 2 GB must stay spare, but this computer has 4.0 GB free. Free some space and try again.');
  assert.equal(noRoomFor(3.5 * GB, 4 * GB, { unsized: true }), 'This computer has 4.0 GB free, which may not hold this video with 2 GB to spare. Free some space and try again.');
  // Where the system will not say how much is free, nothing is refused.
  assert.equal(noRoomFor(40 * GB, null), null);
  assert.ok((await freeRoom()) !== 0);
  assert.equal(await freeRoom('/no/such/folder/anywhere'), null);
});
