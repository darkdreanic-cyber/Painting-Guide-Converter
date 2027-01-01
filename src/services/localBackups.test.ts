import test from 'node:test';
import assert from 'node:assert/strict';
import { backupBlob, backupIsDue, BACKUP_EVERY_MS, NotABackupError, readBackupFile, roomTaken } from './localBackups.ts';

const guides = Array.from({ length: 45 }, (_, i) => ({ id: `g${i}`, title: `Guide, "number" ${i}\nsecond line`, updatedAt: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z` }));
const read = async (file: Blob, readWholeUpTo?: number) => {
  const batches: Array<Array<unknown>> = [];
  await readBackupFile(file, (backup) => batches.push(backup.guides), readWholeUpTo);
  return batches;
};

test('a backup built a guide at a time is an ordinary backup file, and the same library is the same file', async () => {
  const file = backupBlob(guides, '3');
  const whole = JSON.parse(await file.text()) as { schemaVersion: string; updatedAt: string; guides: Array<unknown> };
  assert.equal(whole.schemaVersion, '3');
  assert.deepEqual(whole.guides, guides);
  assert.equal(whole.updatedAt, '2026-12-28T00:00:00.000Z', 'dated by its newest guide');
  assert.equal(await backupBlob(guides, '3').text(), await file.text());
});

test('a backup too large to read in one piece is read by the line, and comes to the same guides', async () => {
  const file = backupBlob(guides, '3');
  assert.deepEqual(await read(file), [guides]);
  // Read as a large file would be: batches of twenty, every guide there, in order.
  const byLine = await read(file, 0);
  assert.deepEqual(byLine.map((batch) => batch.length), [20, 20, 5]);
  assert.deepEqual(byLine.flat(), guides);
});

test('a file that is not a backup is said to be none, small or large', async () => {
  await assert.rejects(read(new Blob(['not json'])), NotABackupError);
  await assert.rejects(read(new Blob(['{"notes":[]}'])), NotABackupError);
  await assert.rejects(read(new Blob(['line one\nline two\n']), 0), NotABackupError);
});

test('when a backup is due, and how its size is said', () => {
  const standing = { folder: '/backups', count: 1, bytes: 1, lastAt: 1_000_000 };
  assert.equal(backupIsDue(null), false);
  assert.equal(backupIsDue({ ...standing, lastAt: null }), true);
  assert.equal(backupIsDue(standing, 1_000_000 + BACKUP_EVERY_MS - 1), false);
  assert.equal(backupIsDue(standing, 1_000_000 + BACKUP_EVERY_MS), true);
  assert.equal(roomTaken(900), '1 KB');
  assert.equal(roomTaken(3.2 * 1024 ** 2), '3.2 MB');
  assert.equal(roomTaken(41 * 1024 ** 2), '41 MB');
  assert.equal(roomTaken(2.5 * 1024 ** 3), '2.5 GB');
});
