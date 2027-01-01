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
export async function writeLocalBackup(backupText: string, always = false, signal?: AbortSignal): Promise<BackupsStanding | null> {
  try {
    const res = await fetch(`/api/library-backups${always ? '?always=1' : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: backupText,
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
