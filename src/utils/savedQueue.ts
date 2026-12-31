// The waiting part of the extraction queue, kept in this browser so it is still there
// after the app is closed. Everything here is best effort: a browser that will not
// store it simply has a queue that lasts until the page is closed, as before.
import type { DriveFileItem, ExtractionJob } from '../types/paintingGuide';
import type { FileOrigin } from './fileOrigins';

const DB_NAME = 'brushwork_codex_queue_v1';
const STORE = 'jobs';
/**
 * The lasting references to files, kept apart from the jobs. Listing the jobs happens
 * every time the app opens and reads only plain data; the references are read when
 * someone presses Carry on. At least one browser build has been seen to fall over
 * reading such a reference back, and it must never do that just from opening the app.
 */
const ORIGINS = 'origins';

/** A waiting job, with what is needed to start it again. */
export interface SavedJob {
  id: string;
  savedAt: number;
  /** The tab that queued it. While that tab is open the job is its business, not another tab's. */
  session: string;
  job: Pick<ExtractionJob, 'kind' | 'fileId' | 'fileName' | 'folderPath' | 'sizeBytes'>;
  source:
    | { kind: 'drive'; video: DriveFileItem }
    /**
     * A file on this device. `origin` is given when saving; when loaded, `hasOrigin` says
     * whether one was kept, and loadOrigin fetches it.
     */
    | { kind: 'local' | 'pdf'; origin?: FileOrigin; hasOrigin?: boolean };
  instructorHint: string;
  repairGlare: boolean;
  quickScan: boolean;
  /** Asked for although the video already had a guide. */
  includeExisting: boolean;
}

const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('This browser could not save that. Reload the page and try again.'));
  });

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('This browser could not save that. Reload the page and try again.'));
  });

async function withStores<T>(
  mode: IDBTransactionMode,
  work: (jobs: IDBObjectStore, origins: IDBObjectStore) => Promise<T> | T
): Promise<T> {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.result.createObjectStore(ORIGINS);
  };
  const db = await result(request);
  try {
    const tx = db.transaction([STORE, ORIGINS], mode);
    const value = await work(tx.objectStore(STORE), tx.objectStore(ORIGINS));
    await finished(tx);
    return value;
  } finally {
    db.close();
  }
}

/** Adds jobs to what is kept. */
export async function saveJobs(jobs: Array<SavedJob>): Promise<void> {
  if (jobs.length === 0) {return;}
  try {
    await withStores('readwrite', (store, origins) => {
      for (const job of jobs) {
        if (job.source.kind === 'drive') {
          store.put(job);
          continue;
        }
        const { origin, ...source } = job.source;
        store.put({ ...job, source: { ...source, hasOrigin: origin !== undefined } });
        if (origin) {origins.put(origin, job.id);}
      }
    });
  } catch {
    // Not stored: the queue still works for this session.
  }
}

/** Forgets jobs that have finished, failed or been cancelled. */
export async function forgetJobs(ids: Array<string>): Promise<void> {
  if (ids.length === 0) {return;}
  try {
    await withStores('readwrite', (store, origins) => {
      for (const id of ids) {
        store.delete(id);
        origins.delete(id);
      }
    });
  } catch {
    // Nothing to forget.
  }
}

const sessionLock = (session: string) => `brushwork_codex_queue_${session}`;

/** Marks this tab as alive for as long as it is open, so other tabs leave its jobs alone. */
export function holdSession(session: string): void {
  // Never resolves: the browser releases the lock when the tab goes away.
  void navigator.locks?.request(sessionLock(session), () => new Promise<void>(() => {}));
}

/**
 * The jobs left waiting by tabs that are no longer open, oldest first: the order they
 * were waiting in.
 */
export async function loadSavedJobs(): Promise<Array<SavedJob>> {
  try {
    const jobs = await withStores('readonly', (store) => result(store.getAll() as IDBRequest<Array<SavedJob>>));
    const open = new Set(((await navigator.locks?.query())?.held ?? []).map((lock) => lock.name));
    return jobs
      .filter((job) => !open.has(sessionLock(job.session)))
      .sort((a, b) => a.savedAt - b.savedAt);
  } catch {
    return [];
  }
}

/** The lasting reference kept for one job's file, if there is one. */
export async function loadOrigin(id: string): Promise<FileOrigin | undefined> {
  try {
    return await withStores('readonly', (_store, origins) =>
      result(origins.get(id) as IDBRequest<FileOrigin | undefined>)
    );
  } catch {
    return undefined;
  }
}

const START_AT_KEY = 'brushwork_codex_queue_start_at';

/**
 * Remembers the time of day a waiting queue was set to start at (epoch ms), or forgets it
 * (null). The waiting jobs outlive a reload; without this their start time did not, and
 * a batch set to run overnight started the moment it was carried on.
 */
export function saveStartTime(at: number | null): void {
  try {
    if (at === null) {window.localStorage.removeItem(START_AT_KEY);}
    else {window.localStorage.setItem(START_AT_KEY, String(at));}
  } catch {
    // Not kept: the queue starts when it is carried on, as before.
  }
}

/** The start time a waiting queue was given, if it has not yet come. Null otherwise. */
export function savedStartTime(now = Date.now()): number | null {
  try {
    const at = Number(window.localStorage.getItem(START_AT_KEY));
    return Number.isFinite(at) && at > now ? at : null;
  } catch {
    return null;
  }
}
