import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { BACKUPS_FOLDER_NAME, backupName, backupsToDelete, backupTime, KEEP_LATEST, listBackups, writeBackup } from './libraryBackups.ts';

const DAY = 24 * 60 * 60 * 1000;
/** A library of so many guides, as the browser sends it. */
const library = (guides: number) => Readable.from([JSON.stringify({ guides: Array.from({ length: guides }, (_, i) => ({ id: `g${i}` })) })]);

test('a backup is named for when it was made, and the name can be read back', () => {
  const at = new Date(2027, 0, 1, 9, 5, 3);
  assert.equal(backupName(at), 'brushwork-library-2027-01-01-090503.json');
  assert.equal(backupTime(backupName(at)), at.getTime());
  assert.equal(backupTime('notes.txt'), null);
  assert.equal(backupTime('brushwork-library-backup.json'), null);
});

test('the folder is one git never takes', () => {
  const ignored = fs.readFileSync(path.resolve(import.meta.dirname, '..', '.gitignore'), 'utf8').split(/\r?\n/);
  assert.ok(ignored.includes(`${BACKUPS_FOLDER_NAME}/`));
});

test('the last seven are kept, and then one a week for a month', () => {
  const now = new Date(2027, 1, 20, 12).getTime();
  // One a day for sixty days.
  const files = Array.from({ length: 60 }, (_, days) => ({ name: `d${days}`, bytes: 1, at: now - days * DAY }));
  const gone = new Set(backupsToDelete(files, now).map((file) => file.name));
  const kept = files.filter((file) => !gone.has(file.name)).map((file) => Math.round((now - file.at) / DAY));
  // Today and the six days before; then the newest of each later week, to five weeks back.
  assert.deepEqual(kept, [0, 1, 2, 3, 4, 5, 6, 7, 14, 21, 28, 35]);
  // Few enough, and nothing goes, however old.
  assert.deepEqual(backupsToDelete(files.slice(40, 40 + KEEP_LATEST), now), []);
});

test('a backup is written whole or not at all, the same library is not written twice, and old ones are cleared', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork-backups-'));
  const first = await writeBackup(library(2), { folder, now: new Date(2027, 0, 1, 9) });
  assert.equal(first?.name, 'brushwork-library-2027-01-01-090000.json');
  assert.equal(fs.readFileSync(path.join(folder, first.name), 'utf8'), '{"guides":[{"id":"g0"},{"id":"g1"}]}');

  // Nothing has changed: no second file. Asked for by hand, there is one all the same.
  assert.equal(await writeBackup(library(2), { folder, now: new Date(2027, 0, 2, 9) }), null);
  assert.ok(await writeBackup(library(2), { folder, now: new Date(2027, 0, 2, 10), evenIfSame: true }));
  assert.ok(await writeBackup(library(3), { folder, now: new Date(2027, 0, 3, 9) }));
  assert.equal((await listBackups(folder)).length, 3);
  assert.deepEqual(fs.readdirSync(folder).filter((name) => name.endsWith('.part')), [], 'nothing half-written is left');

  // An empty send is refused and leaves nothing behind.
  await assert.rejects(writeBackup(Readable.from([]), { folder, now: new Date(2027, 0, 4, 9) }), /nothing to back up/);
  assert.equal((await listBackups(folder)).length, 3);

  // A fortnight of daily backups: the folder settles at seven and the weeklies.
  for (let day = 5; day < 25; day += 1) {
    await writeBackup(library(day), { folder, now: new Date(2027, 0, day, 9) });
  }
  const left = await listBackups(folder);
  assert.ok(left.length <= KEEP_LATEST + 5, `${left.length} kept`);
  assert.equal(left[0].name, 'brushwork-library-2027-01-24-090000.json');
  // A file that is not a backup is never touched.
  fs.writeFileSync(path.join(folder, 'my-notes.txt'), 'mine');
  await writeBackup(library(99), { folder, now: new Date(2027, 0, 26, 9) });
  assert.ok(fs.existsSync(path.join(folder, 'my-notes.txt')));
});
