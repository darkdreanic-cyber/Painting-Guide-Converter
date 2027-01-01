// Backups of the guide library kept on this computer, in a folder of the app's own. One
// is written each day and before anything risky; old ones are cleared away so the folder
// does not grow for ever. An added copy: the library itself lives where it always did.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { freeRoom } from './driveFetch.ts';

/** The folder backups are kept in, beside the app. Listed in .gitignore. */
export const BACKUPS_FOLDER_NAME = 'library-backups';
export const backupsFolder = (): string => path.resolve(process.cwd(), process.env.BRUSHWORK_BACKUPS_DIR || BACKUPS_FOLDER_NAME);

/**
 * The most one backup may be. It is written to the disk as it arrives and the browser
 * builds it a guide at a time, so nothing about the app limits its size: this is only a
 * stop against something that is not a library being sent without end. A guide's photos
 * are a few megabytes, so this is some ten thousand guides.
 */
const MOST_GB = 32;
const MOST_BYTES = MOST_GB * 1024 ** 3;
/** Room left on the disk after a backup is written, so the app never fills it. */
const ROOM_TO_SPARE_BYTES = 1024 ** 3;
const NAME = /^brushwork-library-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})\.json$/;

export interface BackupFile {
  name: string;
  bytes: number;
  /** When it was made, epoch ms, read from its name. */
  at: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A backup's file name for a moment, by this computer's clock. Sorts by time. */
export function backupName(at: Date): string {
  return `brushwork-library-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}.json`;
}

/** When a backup was made, from its name. Null for a file that is not one of the app's. */
export function backupTime(name: string): number | null {
  const [, year, month, day, hour, minute, second] = NAME.exec(name) ?? [];
  return year === undefined ? null : new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)).getTime();
}

/** How many of the latest backups are always kept. */
export const KEEP_LATEST = 7;
/** Beyond those, the newest of each week is kept for this long. */
export const KEEP_WEEKLY_FOR_MS = 35 * 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Which backups to delete: all but the latest seven and, of the older ones, the newest
 * of each week of the last five. Given any order; nothing is deleted when there are few.
 */
export function backupsToDelete(files: Array<BackupFile>, now: number): Array<BackupFile> {
  const newestFirst = [...files].sort((a, b) => b.at - a.at);
  const kept = new Set(newestFirst.slice(0, KEEP_LATEST));
  const weeks = new Set<number>();
  for (const file of newestFirst.slice(KEEP_LATEST)) {
    const week = Math.floor((now - file.at) / WEEK_MS);
    if (now - file.at <= KEEP_WEEKLY_FOR_MS && !weeks.has(week)) {
      weeks.add(week);
      kept.add(file);
    }
  }
  return newestFirst.filter((file) => !kept.has(file));
}

/** The backups there are, newest first. Empty when there is no folder yet. */
export async function listBackups(folder = backupsFolder()): Promise<Array<BackupFile>> {
  const names = await fs.promises.readdir(folder).catch(() => [] as Array<string>);
  const files: Array<BackupFile> = [];
  for (const name of names) {
    const at = backupTime(name);
    const stats = at === null ? null : await fs.promises.stat(path.join(folder, name)).catch(() => null);
    if (at !== null && stats?.isFile()) {files.push({ name, bytes: stats.size, at });}
  }
  return files.sort((a, b) => b.at - a.at);
}

/** Thrown when a backup could not be written, with words for the owner. */
export class BackupProblem extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupProblem';
  }
}

/** What the last backup written holds, so the same library is not written twice. */
const lastWritten = new Map<string, string>();

/**
 * Writes a library backup from `source` and clears away old ones. The file appears under
 * its name only when it is whole. Returns the file, or null when the library is exactly
 * what the latest backup already holds and `evenIfSame` was not asked.
 */
export async function writeBackup(
  source: NodeJS.ReadableStream,
  options: { folder?: string; now?: Date; evenIfSame?: boolean } = {}
): Promise<BackupFile | null> {
  const folder = options.folder ?? backupsFolder();
  const now = options.now ?? new Date();
  try {
    await fs.promises.mkdir(folder, { recursive: true });
  } catch {
    throw new BackupProblem(`No backup was made: the backup folder could not be made at ${folder}.`);
  }
  const free = await freeRoom(folder);
  const partial = path.join(folder, `.writing-${process.pid}-${now.getTime()}.part`);
  const hash = createHash('sha256');
  let bytes = 0;
  const counted = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      hash.update(chunk);
      const problem =
        bytes > MOST_BYTES
          ? `This backup was not made: the library is larger than the ${MOST_GB} GB one backup may be.`
          : free !== null && bytes + ROOM_TO_SPARE_BYTES > free
            ? 'This backup was not made: it would leave this computer’s disk with under 1 GB free. Free some space, then tap Back up now.'
            : null;
      done(problem ? new BackupProblem(problem) : null, chunk);
    },
  });
  try {
    await pipeline(source, counted, fs.createWriteStream(partial));
    if (bytes === 0) {throw new BackupProblem('There was nothing to back up.');}
    const digest = hash.digest('hex');
    const [latest] = await listBackups(folder);
    if (!options.evenIfSame && latest?.bytes === bytes && lastWritten.get(folder) === digest) {
      await fs.promises.rm(partial, { force: true });
      return null;
    }
    const name = backupName(now);
    await fs.promises.rename(partial, path.join(folder, name));
    lastWritten.set(folder, digest);
    // Old ones go only once the new one is safely there.
    for (const old of backupsToDelete(await listBackups(folder), now.getTime())) {
      await fs.promises.rm(path.join(folder, old.name), { force: true });
    }
    return { name, bytes, at: backupTime(name) ?? now.getTime() };
  } catch (error) {
    await fs.promises.rm(partial, { force: true }).catch(() => {});
    if ((error as { name?: unknown } | null)?.name === 'BackupProblem') {throw error;}
    const code = (error as { code?: unknown } | null)?.code;
    throw new BackupProblem(
      code === 'ENOSPC'
        ? 'This backup was not made: this computer’s disk is full. Free some space, then tap Back up now.'
        : `The library could not be backed up to ${folder}.`
    );
  }
}
