// The waiting part of the extraction queue, kept in this browser so it is still there
// after the app is closed. Everything here is best effort: a browser that will not
// store it simply has a queue that lasts until the page is closed, as before.
import type { DriveFileItem, ExtractionJob } from '../types/paintingGuide';
import type { FileOrigin } from './fileOrigins';

const DB_NAME = 'brushwork_codex_queue_v1';
const STORE = 'jobs';

/** A waiting job, with what is needed to start it again. */
export interface SavedJob {
  id: string;
  savedAt: number;
  /** The tab that queued it. While that tab is open the job is its business, not another tab's. */
  session: string;
  job: Pick<ExtractionJob, 'kind' | 'fileId' | 'fileName' | 'folderPath' | 'sizeBytes'>;
  source:
    | { kind: 'drive'; video: DriveFileItem }
    /** A file on this device. Without `origin` the browser kept no way back to it. */
    | { kind: 'local' | 'pdf'; origin?: FileOrigin };
  instructorHint: string;
  repairGlare: boolean;
  quickScan: boolean;
  /** Asked for although the video already had a guide. */
  includeExisting: boolean;
}

const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Storage request failed.'));
  });

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Storage transaction aborted.'));
  });

async function withStore<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => Promise<T> | T
): Promise<T> {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore(STORE, { keyPath: 'id' });
  };
  const db = await result(request);
  try {
    const tx = db.transaction(STORE, mode);
    const value = await work(tx.objectStore(STORE));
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
    await withStore('readwrite', (store) => {
      for (const job of jobs) {store.put(job);}
    });
  } catch {
    // Not stored: the queue still works for this session.
  }
}

/** Forgets jobs that have finished, failed or been cancelled. */
export async function forgetJobs(ids: Array<string>): Promise<void> {
  if (ids.length === 0) {return;}
  try {
    await withStore('readwrite', (store) => {
      for (const id of ids) {store.delete(id);}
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
    const jobs = await withStore('readonly', (store) => result(store.getAll() as IDBRequest<Array<SavedJob>>));
    const open = new Set(((await navigator.locks?.query())?.held ?? []).map((lock) => lock.name));
    return jobs
      .filter((job) => !open.has(sessionLock(job.session)))
      .sort((a, b) => a.savedAt - b.savedAt);
  } catch {
    return [];
  }
}
