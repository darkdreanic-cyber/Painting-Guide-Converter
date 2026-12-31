// The device seam over IndexedDB. Guides are stored one by one, so two tabs
// never overwrite each other's whole library.
import type { PaintingGuide } from '../types/paintingGuide';
import { cleanGuide } from './cleanGuide';
import type { JsonValue } from './cleanGuide';
import { UNCLAIMED } from './ports';
import type { DeviceStore, GuideRecord } from './ports';

const DB_NAME = 'brushwork_codex_library_v1';
const RECORDS = 'records';
const FLAGS = 'flags';
const IMPORTED_FLAG = 'imported-shared-library';

// Earlier versions kept the whole library in both of these. The first had one shared copy;
// the next added a copy per account, under the same keys followed by ":<account id>".
const OLD_LOCAL_STORAGE_KEY = 'brushwork_codex_guides_db_v1';
const OLD_DB_NAME = 'brushwork_codex_store_v1';
const OLD_STORE = 'kv';
const OLD_KEY = 'painting_guides_db';
/** The old localStorage copy dropped photos at least this long when it ran out of room. */
const OLD_DROPPED_PHOTO_CHARS = 30_000;

interface StoredRecord {
  account: string;
  id: string;
  record: GuideRecord;
}

const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('This browser could not save that. Reload the page and try again.'));
  });

function openStore(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
    request.result
      .createObjectStore(RECORDS, { keyPath: ['account', 'id'] })
      .createIndex('account', 'account');
    request.result.createObjectStore(FLAGS);
  };
  return result(request);
}

function cleanAll(library: JsonValue): Array<PaintingGuide> {
  const guides = (library as { guides?: JsonValue } | null)?.guides;
  return Array.isArray(guides) ? guides.flatMap((g) => cleanGuide(g) ?? []) : [];
}

async function readOldIndexedDb(key: string): Promise<JsonValue> {
  const request = indexedDB.open(OLD_DB_NAME);
  let existed = true;
  request.onupgradeneeded = () => {
    // It was never there; aborting avoids creating it.
    existed = false;
    request.transaction?.abort();
  };
  let old: IDBDatabase;
  try {
    old = await result(request);
  } catch (error) {
    if (!existed) {return null;}
    throw error;
  }
  try {
    if (!old.objectStoreNames.contains(OLD_STORE)) {return null;}
    const request = old.transaction(OLD_STORE).objectStore(OLD_STORE).get(key);
    return ((await result(request)) as JsonValue | undefined) ?? null;
  } finally {
    old.close();
  }
}

function readOldLocalStorage(key: string): JsonValue {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') as JsonValue;
  } catch {
    return null;
  }
}

/** Adds back photos that were only left out of `guide` because localStorage ran out of room. */
function withDroppedPhotos(guide: PaintingGuide, full: PaintingGuide): PaintingGuide {
  const have = new Set(guide.finishedImages.map((img) => img.id));
  const dropped = full.finishedImages.filter(
    (img) => !have.has(img.id) && img.dataUrl.length >= OLD_DROPPED_PHOTO_CHARS
  );
  return { ...guide, finishedImages: [...guide.finishedImages, ...dropped] };
}

/** The newest version of each guide in the old shared library, with its photos. */
async function readOldSharedLibrary(): Promise<Array<GuideRecord>> {
  const guides = new Map(
    cleanAll(await readOldIndexedDb(OLD_KEY)).map((g) => [g.id, g])
  );
  for (const guide of cleanAll(readOldLocalStorage(OLD_LOCAL_STORAGE_KEY))) {
    const full = guides.get(guide.id);
    if (!full) {guides.set(guide.id, guide);}
    else if (guide.updatedAt > full.updatedAt) {
      guides.set(guide.id, withDroppedPhotos(guide, full));
    }
  }
  return [...guides.values()].map((guide) => ({
    id: guide.id,
    guide,
    unsynced: true,
    revision: null,
  }));
}

/** A whole library as the previous version saved it for one account. */
interface OldAccountLibrary {
  updatedAt?: string;
  cloudSync?: {
    records?: Record<string, { localUpdatedAt?: string; remoteUpdatedAt?: string }>;
    deletions?: Record<string, string>;
  };
}

/**
 * The library the previous version kept for this account, with its memory of what had
 * reached the cloud. It saved everything twice; the copy saved last is the true one.
 */
async function readOldAccountLibrary(accountId: string): Promise<Array<GuideRecord>> {
  const inBrowserDb = await readOldIndexedDb(`${OLD_KEY}:${accountId}`);
  const inLocalStorage = readOldLocalStorage(`${OLD_LOCAL_STORAGE_KEY}:${accountId}`);
  const savedAt = (saved: JsonValue) =>
    Date.parse((saved as OldAccountLibrary | null)?.updatedAt ?? '') || 0;
  const useLocal = savedAt(inLocalStorage) > savedAt(inBrowserDb);
  const saved = useLocal ? inLocalStorage : inBrowserDb;
  const library = saved as OldAccountLibrary | null;
  if (!library) {return [];}

  const fullCopies = new Map(cleanAll(inBrowserDb).map((g) => [g.id, g]));
  const synced = library.cloudSync?.records ?? {};
  const records = cleanAll(saved).map((guide): GuideRecord => {
    const full = fullCopies.get(guide.id);
    const last = synced[guide.id];
    return {
      id: guide.id,
      guide:
        full && full.updatedAt === guide.updatedAt ? withDroppedPhotos(guide, full) : guide,
      unsynced: last?.localUpdatedAt !== guide.updatedAt,
      revision: last?.remoteUpdatedAt ?? null,
    };
  });
  const kept = new Set(records.map((r) => r.id));
  for (const [id, status] of Object.entries(library.cloudSync?.deletions ?? {})) {
    if (status !== 'pending' || kept.has(id)) {continue;}
    records.push({
      id,
      guide: null,
      deletedAt: library.updatedAt,
      unsynced: true,
      revision: null,
    });
  }
  return records;
}

export function createIndexedDbDevice(): DeviceStore {
  let opened: Promise<IDBDatabase> | null = null;
  const db = () => {
    opened ??= openStore().catch((error: unknown) => {
      opened = null;
      throw error;
    });
    return opened;
  };
  const getFlag = async (key: string) =>
    Boolean(await result((await db()).transaction(FLAGS).objectStore(FLAGS).get(key)));

  /** Copies in what earlier versions stored, once per account. The old copy is left alone. */
  async function importOldLibrary(accountId: string) {
    const flag = accountId === UNCLAIMED ? IMPORTED_FLAG : `${IMPORTED_FLAG}:${accountId}`;
    if (await getFlag(flag)) {return;}
    const records =
      accountId === UNCLAIMED
        ? await readOldSharedLibrary()
        : await readOldAccountLibrary(accountId);
    const tx = (await db()).transaction([RECORDS, FLAGS], 'readwrite');
    const done = finished(tx);
    // Checked again inside the transaction in case another tab got here first.
    if (!(await result(tx.objectStore(FLAGS).get(flag)))) {
      for (const record of records) {
        tx.objectStore(RECORDS).put({ account: accountId, id: record.id, record });
      }
      tx.objectStore(FLAGS).put(true, flag);
    }
    await done;
  }

  return {
    async load(accountId) {
      await importOldLibrary(accountId);
      const index = (await db()).transaction(RECORDS).objectStore(RECORDS).index('account');
      const stored = (await result(index.getAll(accountId))) as Array<StoredRecord>;
      return stored.map((s) => s.record);
    },
    async put(accountId, records) {
      const tx = (await db()).transaction(RECORDS, 'readwrite');
      const done = finished(tx);
      for (const record of records) {
        tx.objectStore(RECORDS).put({ account: accountId, id: record.id, record });
      }
      await done;
    },
    async drop(accountId, ids) {
      const tx = (await db()).transaction(RECORDS, 'readwrite');
      const done = finished(tx);
      for (const id of ids) {tx.objectStore(RECORDS).delete([accountId, id]);}
      await done;
    },
    hasDeclinedClaim: (accountId) => getFlag(`declined-claim:${accountId}`),
    async declineClaim(accountId) {
      const tx = (await db()).transaction(FLAGS, 'readwrite');
      const done = finished(tx);
      tx.objectStore(FLAGS).put(true, `declined-claim:${accountId}`);
      await done;
    },
  };
}
