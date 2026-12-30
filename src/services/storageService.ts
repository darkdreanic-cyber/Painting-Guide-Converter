import type {
  DriveFileItem,
  PaintingGuideDatabase,
  SavedRootFolder,
} from '../types/paintingGuide';
import {
  createEmptyDatabase,
  DATABASE_SCHEMA_VERSION,
  LOCAL_STORAGE_DB_KEY,
} from '../utils/guideDb';

const PICKED_VIDEOS_STORAGE_KEY = 'brushwork_codex_picked_videos_v1';
const ROOT_FOLDER_STORAGE_KEY = 'brushwork_codex_root_folder_v1';
const SCANNED_FOLDER_VIDEOS_KEY = 'brushwork_codex_scanned_folder_videos_v1';
const IDB_NAME = 'brushwork_codex_store_v1';
const IDB_STORE = 'kv';
const IDB_DB_KEY = 'painting_guides_db';

/** Each account has its own library; `null` is the shared slot used without an account. */
type LibraryOwner = string | null;

function ownedKey(base: string, owner: LibraryOwner): string {
  return owner ? `${base}:${owner}` : base;
}

function normalizeDatabase(
  parsed: Partial<PaintingGuideDatabase> | null | undefined
): PaintingGuideDatabase | null {
  if (!parsed || !Array.isArray(parsed.guides)) return null;
  return {
    schemaVersion: parsed.schemaVersion || DATABASE_SCHEMA_VERSION,
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    driveSyncFileId: parsed.driveSyncFileId,
    cloudSync: parsed.cloudSync,
    guides: parsed.guides.map((g) => ({
      ...g,
      finishedImages: Array.isArray(g.finishedImages) ? g.finishedImages : [],
    })),
  };
}

function openIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const request = window.indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIndexedDb(
  owner: LibraryOwner
): Promise<PaintingGuideDatabase | null> {
  const idb = await openIdb();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(ownedKey(IDB_DB_KEY, owner));
      req.onsuccess = () =>
        resolve(
          normalizeDatabase(req.result as PaintingGuideDatabase | undefined)
        );
      req.onerror = () => resolve(null);
      tx.oncomplete = () => idb.close();
      tx.onerror = () => idb.close();
    } catch {
      idb.close();
      resolve(null);
    }
  });
}

/** Stores the library, or removes it when `db` is null. */
async function writeIndexedDb(
  db: PaintingGuideDatabase | null,
  owner: LibraryOwner
): Promise<void> {
  const idb = await openIdb();
  if (!idb) return;
  return new Promise((resolve) => {
    const finish = () => {
      idb.close();
      resolve();
    };
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const key = ownedKey(IDB_DB_KEY, owner);
      if (db) tx.objectStore(IDB_STORE).put(db, key);
      else tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = finish;
      tx.onerror = finish;
      tx.onabort = finish;
    } catch {
      finish();
    }
  });
}

function readLocalStorage(owner: LibraryOwner): PaintingGuideDatabase | null {
  try {
    const raw = window.localStorage.getItem(
      ownedKey(LOCAL_STORAGE_DB_KEY, owner)
    );
    return raw ? normalizeDatabase(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/**
 * Picks the most recently saved of the two on-device copies. localStorage may have
 * dropped large photos to fit its quota, so those are filled in from IndexedDB.
 */
export function pickStoredDatabase(
  localCopy: PaintingGuideDatabase | null,
  idbCopy: PaintingGuideDatabase | null
): PaintingGuideDatabase | null {
  if (!localCopy || !idbCopy) return localCopy ?? idbCopy;
  if (Date.parse(idbCopy.updatedAt) >= Date.parse(localCopy.updatedAt)) {
    return idbCopy;
  }
  const idbGuides = new Map(idbCopy.guides.map((g) => [g.id, g]));
  return {
    ...localCopy,
    guides: localCopy.guides.map((guide) => {
      const full = idbGuides.get(guide.id);
      return full?.updatedAt === guide.updatedAt &&
        full.finishedImages.length > guide.finishedImages.length
        ? { ...guide, finishedImages: full.finishedImages }
        : guide;
    }),
  };
}

async function readStoredDatabase(
  owner: LibraryOwner
): Promise<PaintingGuideDatabase | null> {
  return pickStoredDatabase(readLocalStorage(owner), await readIndexedDb(owner));
}

function countImages(db: PaintingGuideDatabase): number {
  return db.guides.reduce((sum, g) => sum + g.finishedImages.length, 0);
}

/**
 * Loads one account's library. Guides in the shared slot (saved without an account, or
 * before libraries were kept per account) move to the first account that signs in.
 */
export async function loadUserDatabase(
  owner: LibraryOwner
): Promise<PaintingGuideDatabase> {
  const own = (await readStoredDatabase(owner)) ?? createEmptyDatabase();
  if (!owner) return own;
  const shared = await readStoredDatabase(null);
  if (!shared || shared.guides.length === 0) return own;

  const merged = mergeDatabases(own, shared);
  await saveLocalDatabase(merged, owner);
  // Only clear the shared slot once the moved copy is known to be complete.
  const saved = await readStoredDatabase(owner);
  if (
    saved &&
    saved.guides.length === merged.guides.length &&
    countImages(saved) === countImages(merged)
  ) {
    window.localStorage.removeItem(LOCAL_STORAGE_DB_KEY);
    await writeIndexedDb(null, null);
  }
  return merged;
}

/** Applies a change to an account's saved library while it is not the one on screen. */
export async function updateStoredDatabase(
  owner: LibraryOwner,
  update: (db: PaintingGuideDatabase) => PaintingGuideDatabase
): Promise<void> {
  const stored = (await readStoredDatabase(owner)) ?? createEmptyDatabase();
  await saveLocalDatabase(update(stored), owner);
}

export async function saveLocalDatabase(
  database: PaintingGuideDatabase,
  owner: LibraryOwner
): Promise<void> {
  const db = { ...database, updatedAt: new Date().toISOString() };
  const key = ownedKey(LOCAL_STORAGE_DB_KEY, owner);
  // Always persist full database (including finished model photos) to IndexedDB
  const idbWrite = writeIndexedDb(db, owner);

  try {
    window.localStorage.setItem(key, JSON.stringify(db));
  } catch {
    // Fallback when base64 finishedImages exceed ~5MB localStorage quota:
    // keep all guide metadata, paints, and steps in localStorage while IndexedDB + Firestore hold full images
    try {
      const compactDb: PaintingGuideDatabase = {
        ...db,
        guides: db.guides.map((g) => ({
          ...g,
          finishedImages: g.finishedImages.filter(
            (img) => img.dataUrl.length < 30000
          ),
        })),
      };
      window.localStorage.setItem(key, JSON.stringify(compactDb));
    } catch (err) {
      console.error('Could not persist painting guide database locally:', err);
    }
  }
  await idbWrite;
}

export function loadPickedDriveVideos(): DriveFileItem[] {
  try {
    const raw = window.localStorage.getItem(PICKED_VIDEOS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as DriveFileItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item && typeof item.id === 'string' && typeof item.name === 'string'
    );
  } catch {
    return [];
  }
}

export function savePickedDriveVideos(videos: DriveFileItem[]): void {
  try {
    const sanitized: DriveFileItem[] = videos.slice(0, 300).map((v) => ({
      id: v.id,
      name: v.name,
      mimeType: v.mimeType,
      size: v.size,
      modifiedTime: v.modifiedTime,
      webViewLink: v.webViewLink,
      thumbnailLink: v.thumbnailLink,
      folderPath: v.folderPath,
      videoMediaMetadata: v.videoMediaMetadata,
      isAppAuthorized: v.isAppAuthorized,
    }));
    window.localStorage.setItem(
      PICKED_VIDEOS_STORAGE_KEY,
      JSON.stringify(sanitized)
    );
  } catch {
    // Ignore storage quota issues for cached video list
  }
}

export function loadRootPaintingFolder(): SavedRootFolder | null {
  try {
    const raw = window.localStorage.getItem(ROOT_FOLDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedRootFolder;
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      parsed.id.trim().length > 0 &&
      typeof parsed.name === 'string'
    ) {
      return { id: parsed.id, name: parsed.name || 'Painting Folder' };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveRootPaintingFolder(folder: SavedRootFolder | null): void {
  try {
    if (!folder) {
      window.localStorage.removeItem(ROOT_FOLDER_STORAGE_KEY);
      window.localStorage.removeItem(SCANNED_FOLDER_VIDEOS_KEY);
      return;
    }
    window.localStorage.setItem(
      ROOT_FOLDER_STORAGE_KEY,
      JSON.stringify({ id: folder.id, name: folder.name })
    );
  } catch {
    // Ignore storage issues
  }
}

export function loadScannedFolderVideos(): DriveFileItem[] {
  try {
    const raw = window.localStorage.getItem(SCANNED_FOLDER_VIDEOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as DriveFileItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item && typeof item.id === 'string' && typeof item.name === 'string'
    );
  } catch {
    return [];
  }
}

export function saveScannedFolderVideos(videos: DriveFileItem[]): void {
  try {
    const sanitized: DriveFileItem[] = videos.slice(0, 500).map((v) => ({
      id: v.id,
      name: v.name,
      mimeType: v.mimeType,
      size: v.size,
      modifiedTime: v.modifiedTime,
      webViewLink: v.webViewLink,
      thumbnailLink: v.thumbnailLink,
      folderPath: v.folderPath,
      videoMediaMetadata: v.videoMediaMetadata,
      isAppAuthorized: v.isAppAuthorized,
    }));
    window.localStorage.setItem(
      SCANNED_FOLDER_VIDEOS_KEY,
      JSON.stringify(sanitized)
    );
  } catch {
    // Ignore storage quota issues for cached folder scan
  }
}

export function mergeDatabases(
  localDb: PaintingGuideDatabase,
  remoteDb: PaintingGuideDatabase
): PaintingGuideDatabase {
  const mergedMap = new Map(localDb.guides.map((g) => [g.id, g]));
  for (const remoteGuide of remoteDb.guides) {
    const localGuide = mergedMap.get(remoteGuide.id);
    if (!localGuide) {
      mergedMap.set(remoteGuide.id, remoteGuide);
      continue;
    }
    const remoteTime = new Date(remoteGuide.updatedAt).getTime();
    const localTime = new Date(localGuide.updatedAt).getTime();
    if (remoteTime >= localTime) {
      // Preserve local finishedImages if remote snapshot is compact/missing images
      const finishedImages =
        remoteGuide.finishedImages && remoteGuide.finishedImages.length > 0
          ? remoteGuide.finishedImages
          : localGuide.finishedImages || [];
      mergedMap.set(remoteGuide.id, { ...remoteGuide, finishedImages });
    } else if (
      (!localGuide.finishedImages || localGuide.finishedImages.length === 0) &&
      remoteGuide.finishedImages &&
      remoteGuide.finishedImages.length > 0
    ) {
      mergedMap.set(remoteGuide.id, {
        ...localGuide,
        finishedImages: remoteGuide.finishedImages,
      });
    }
  }

  return {
    schemaVersion: DATABASE_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    driveSyncFileId: remoteDb.driveSyncFileId || localDb.driveSyncFileId,
    cloudSync: localDb.cloudSync,
    guides: Array.from(mergedMap.values()).sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    ),
  };
}
