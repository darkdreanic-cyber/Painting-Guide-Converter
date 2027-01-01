// Backups of the library kept by the app on this computer, in a folder of its own. The
// browser holds the library, so it sends it there to be written. Nothing here ever
// throws on to its caller: a backup that cannot be made must not stop the app.

export interface BackupsStanding {
  /** The folder on this computer the backups are in. */
  folder: string;
  count: number;
  bytes: number;
  /** When the newest was made, epoch ms; null when there is none. */
  lastAt: number | null;
  /** Why the last try did not make one, in words for the owner. */
  error?: string;
}

/** How often a backup is made without being asked for. */
export const BACKUP_EVERY_MS = 24 * 60 * 60 * 1000;

const read = async (res: Response): Promise<BackupsStanding | null> => (await res.json().catch(() => null)) as BackupsStanding | null;

/** How the backups on this computer stand. Null where there is no such app to ask (the site). */
export async function getLocalBackups(): Promise<BackupsStanding | null> {
  try {
    const res = await fetch('/api/library-backups');
    return res.ok ? await read(res) : null;
  } catch {
    return null;
  }
}

/**
 * Sends the library to be written as a backup. `always`: write it even when it is the
 * same as the last. Returns how things stand afterwards, with `error` when it could not
 * be written; null when the app could not be reached at all.
 */
export async function writeLocalBackup(backup: Blob | string, always = false, signal?: AbortSignal): Promise<BackupsStanding | null> {
  try {
    const res = await fetch(`/api/library-backups${always ? '?always=1' : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: backup,
      signal,
    });
    return await read(res);
  } catch {
    return null;
  }
}

/** Shows the folder in the computer's own file manager. */
export async function openLocalBackups(): Promise<void> {
  await fetch('/api/library-backups/open', { method: 'POST' }).catch(() => null);
}

/** True when it is time for the daily backup. */
export const backupIsDue = (standing: BackupsStanding | null, now = Date.now()): boolean =>
  standing !== null && (standing.lastAt === null || now - standing.lastAt >= BACKUP_EVERY_MS);

const DOWNLOADED_AT = 'brushwork_codex_backup_downloaded_at';
/** How long after a backup file was last downloaded the site says it is time for another. */
export const REMIND_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** Notes that a backup file was downloaded just now, for the site's reminder. */
export function noteBackupDownloaded(now = Date.now()): void {
  try {
    window.localStorage.setItem(DOWNLOADED_AT, String(now));
  } catch {
    // Private browsing: the reminder simply stays.
  }
}

/** When a backup file was last downloaded in this browser, epoch ms; null when never. */
export function backupDownloadedAt(): number | null {
  try {
    const at = Number(window.localStorage.getItem(DOWNLOADED_AT));
    return Number.isFinite(at) && at > 0 ? at : null;
  } catch {
    return null;
  }
}

/** "3.2 MB", for saying how much room the backups take. */
export function roomTaken(bytes: number): string {
  if (bytes >= 1024 ** 3) {return `${(bytes / 1024 ** 3).toFixed(1)} GB`;}
  if (bytes >= 1024 ** 2) {return `${(bytes / 1024 ** 2).toFixed(bytes >= 10 * 1024 ** 2 ? 0 : 1)} MB`;}
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * A library backup as a file's contents, built a guide at a time. Written out as one text
 * the whole library had to fit in a single string, which a browser limits to about half a
 * gigabyte: a large library could not be backed up at all. Each guide is on a line of its
 * own, so a backup too large to read in one piece can be read back a line at a time. It
 * is still an ordinary backup file: one JSON object with a list of guides.
 */
export function backupBlob(guides: Array<{ updatedAt: string }>, schemaVersion: string | number): Blob {
  // Dated by its newest guide, not by the clock: the same library is then the same file.
  const updatedAt = guides.reduce((latest, guide) => (guide.updatedAt > latest ? guide.updatedAt : latest), '');
  const parts: Array<string> = [`{"schemaVersion":${JSON.stringify(schemaVersion)},"updatedAt":${JSON.stringify(updatedAt)},"guides":[\n`];
  guides.forEach((guide, i) => parts.push(`${i > 0 ? ',' : ''}${JSON.stringify(guide)}\n`));
  parts.push(']}\n');
  return new Blob(parts, { type: 'application/json' });
}

/** A backup file larger than this is read a line at a time and not as one text. */
export const READ_WHOLE_UP_TO_BYTES = 150 * 1024 * 1024;
/** How many guides are handed on at a time from a backup read by the line. */
const GUIDES_AT_A_TIME = 20;

/** Thrown for a file that is not a library backup. */
export class NotABackupError extends Error {
  constructor() {
    super('This file is not a library backup. Choose one saved with Download Backup.');
    this.name = 'NotABackupError';
  }
}

/**
 * Reads a library backup file and hands its guides on, a batch at a time, as the objects
 * `restore` takes. A small file is read whole, whatever shape its JSON has. A large one
 * must be one the app wrote a guide to a line, and is read by the line, so that no more
 * than a batch is ever in memory as text.
 */
export async function readBackupFile(
  file: Blob,
  onGuides: (backup: { guides: Array<unknown> }) => void,
  readWholeUpTo = READ_WHOLE_UP_TO_BYTES
): Promise<void> {
  if (file.size <= readWholeUpTo) {
    let whole: unknown;
    try {
      whole = JSON.parse(await file.text());
    } catch {
      throw new NotABackupError();
    }
    const guides = (whole as { guides?: unknown } | null)?.guides;
    if (!Array.isArray(guides)) {throw new NotABackupError();}
    onGuides({ guides: guides as Array<unknown> });
    return;
  }
  const lines = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let [rest, found, batch]: [string, number, Array<unknown>] = ['', 0, []];
  const take = (line: string) => {
    const text = line.trim().replace(/^,/, '').replace(/,$/, '');
    if (!text.startsWith('{') || !text.endsWith('}')) {return;}
    try {
      batch.push(JSON.parse(text) as unknown);
      found += 1;
    } catch {
      // The first line opens the file and is not a guide; anything else unreadable is passed over.
    }
    if (batch.length >= GUIDES_AT_A_TIME) {
      onGuides({ guides: batch });
      batch = [];
    }
  };
  for (;;) {
    const { value, done } = await lines.read();
    if (done) {break;}
    const pieces = (rest + value).split('\n');
    rest = pieces.pop() ?? '';
    for (const line of pieces) {take(line);}
  }
  take(rest);
  if (batch.length > 0) {onGuides({ guides: batch });}
  if (found === 0) {throw new NotABackupError();}
}
