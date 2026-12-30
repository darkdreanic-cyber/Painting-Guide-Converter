// The device seam over IndexedDB. Guides are stored one by one, so two tabs
// never overwrite each other's whole library.
import type { PaintingGuide } from '../types/paintingGuide';
import { cleanGuide } from './cleanGuide';
import { UNCLAIMED, type DeviceStore, type GuideRecord } from './ports';

const DB_NAME = 'brushwork_codex_library_v1';
const RECORDS = 'records';
const FLAGS = 'flags';
const IMPORTED_FLAG = 'imported-shared-library';

// Before libraries belonged to accounts, one shared copy lived in both of these.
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
    tx.onabort = () => reject(tx.error ?? new Error('Storage transaction aborted.'));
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

function cleanAll(library: unknown): PaintingGuide[] {
  const guides = (library as { guides?: unknown } | null | undefined)?.guides;
  return Array.isArray(guides) ? guides.flatMap((g) => cleanGuide(g) ?? []) : [];
}

async function readOldIndexedDb(): Promise<PaintingGuide[]> {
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
  } catch (err) {
    if (!existed) return [];
    throw err;
  }
  try {
    if (!old.objectStoreNames.contains(OLD_STORE)) return [];
    return cleanAll(await result(old.transaction(OLD_STORE).objectStore(OLD_STORE).get(OLD_KEY)));
  } finally {
    old.close();
  }
}

function readOldLocalStorage(): PaintingGuide[] {
  try {
    return cleanAll(JSON.parse(localStorage.getItem(OLD_LOCAL_STORAGE_KEY) || 'null'));
  } catch {
    return [];
  }
}

/** The newest version of each guide in the old shared library, with its photos. */
async function readOldLibrary(): Promise<PaintingGuide[]> {
  const guides = new Map((await readOldIndexedDb()).map((g) => [g.id, g]));
  for (const guide of readOldLocalStorage()) {
    const full = guides.get(guide.id);
    if (!full) {
      guides.set(guide.id, guide);
    } else if (guide.updatedAt > full.updatedAt) {
      const have = new Set(guide.finishedImages.map((img) => img.id));
      const dropped = full.finishedImages.filter(
        (img) => !have.has(img.id) && img.dataUrl.length >= OLD_DROPPED_PHOTO_CHARS
      );
      guides.set(guide.id, {
        ...guide,
        finishedImages: [...guide.finishedImages, ...dropped],
      });
    }
  }
  return [...guides.values()];
}

export function createIndexedDbDevice(): DeviceStore {
  let opened: Promise<IDBDatabase> | null = null;
  const db = () => {
    opened ??= openStore().catch((err) => {
      opened = null;
      throw err;
    });
    return opened;
  };
  const getFlag = async (key: string) =>
    Boolean(await result((await db()).transaction(FLAGS).objectStore(FLAGS).get(key)));

  /** Copies the old shared library in as unclaimed, once. The old copy is left alone. */
  async function importOldLibrary() {
    if (await getFlag(IMPORTED_FLAG)) return;
    const guides = await readOldLibrary();
    const tx = (await db()).transaction([RECORDS, FLAGS], 'readwrite');
    const done = finished(tx);
    // Checked again inside the transaction in case another tab got here first.
    if (!(await result(tx.objectStore(FLAGS).get(IMPORTED_FLAG)))) {
      for (const guide of guides) {
        const record: GuideRecord = { id: guide.id, guide, unsynced: true, revision: null };
        tx.objectStore(RECORDS).put({ account: UNCLAIMED, id: guide.id, record });
      }
      tx.objectStore(FLAGS).put(true, IMPORTED_FLAG);
    }
    await done;
  }

  return {
    async load(accountId) {
      if (accountId === UNCLAIMED) await importOldLibrary();
      const index = (await db()).transaction(RECORDS).objectStore(RECORDS).index('account');
      const stored = (await result(index.getAll(accountId))) as StoredRecord[];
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
      for (const id of ids) tx.objectStore(RECORDS).delete([accountId, id]);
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
