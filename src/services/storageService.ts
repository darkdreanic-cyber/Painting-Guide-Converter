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

function normalizeDatabase(
  parsed: Partial<PaintingGuideDatabase> | null | undefined
): PaintingGuideDatabase {
  if (!parsed || !Array.isArray(parsed.guides)) {
    return createEmptyDatabase();
  }
  return {
    schemaVersion: parsed.schemaVersion || DATABASE_SCHEMA_VERSION,
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    driveSyncFileId: parsed.driveSyncFileId,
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

export async function loadIndexedDbDatabase(): Promise<PaintingGuideDatabase | null> {
  const idb = await openIdb();
  if (!idb) {return null;}
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_DB_KEY);
      req.onsuccess = () => {
        const result = req.result as PaintingGuideDatabase | undefined;
        resolve(result && Array.isArray(result.guides) ? normalizeDatabase(result) : null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => idb.close();
      tx.onerror = () => idb.close();
    } catch {
      idb.close();
      resolve(null);
    }
  });
}

export async function saveIndexedDbDatabase(
  db: PaintingGuideDatabase
): Promise<void> {
  const idb = await openIdb();
  if (!idb) {return;}
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(db, IDB_DB_KEY);
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        resolve();
      };
    } catch {
      idb.close();
      resolve();
    }
  });
}

export function loadLocalDatabase(): PaintingGuideDatabase {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_DB_KEY);
    if (!raw) {return createEmptyDatabase();}
    return normalizeDatabase(JSON.parse(raw) as PaintingGuideDatabase);
  } catch {
    return createEmptyDatabase();
  }
}

export function saveLocalDatabase(db: PaintingGuideDatabase): void {
  // Always persist full database (including finished model photos) to IndexedDB
  void saveIndexedDbDatabase(db);

  try {
    window.localStorage.setItem(LOCAL_STORAGE_DB_KEY, JSON.stringify(db));
  } catch {
    // Fallback when base64 finishedImages exceed ~5MB localStorage quota:
    // keep all guide metadata, paints, and steps in localStorage while IndexedDB + Firestore hold full images
    try {
      const compactDb: PaintingGuideDatabase = {
        ...db,
        guides: db.guides.map((g) => ({
          ...g,
          finishedImages: (g.finishedImages || []).filter(
            (img) => img.dataUrl.length < 30_000
          ),
        })),
      };
      window.localStorage.setItem(
        LOCAL_STORAGE_DB_KEY,
        JSON.stringify(compactDb)
      );
    } catch (error) {
      console.error('Could not persist painting guide database locally:', error);
    }
  }
}

export function loadPickedDriveVideos(): Array<DriveFileItem> {
  try {
    const raw = window.localStorage.getItem(PICKED_VIDEOS_STORAGE_KEY);
    if (!raw) {return [];}
    const parsed = JSON.parse(raw) as Array<DriveFileItem>;
    if (!Array.isArray(parsed)) {return [];}
    return parsed.filter(
      (item) =>
        item && typeof item.id === 'string' && typeof item.name === 'string'
    );
  } catch {
    return [];
  }
}

export function savePickedDriveVideos(videos: Array<DriveFileItem>): void {
  try {
    const sanitized: Array<DriveFileItem> = videos.slice(0, 300).map((v) => ({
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
    if (!raw) {return null;}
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

export function loadScannedFolderVideos(): Array<DriveFileItem> {
  try {
    const raw = window.localStorage.getItem(SCANNED_FOLDER_VIDEOS_KEY);
    if (!raw) {return [];}
    const parsed = JSON.parse(raw) as Array<DriveFileItem>;
    if (!Array.isArray(parsed)) {return [];}
    return parsed.filter(
      (item) =>
        item && typeof item.id === 'string' && typeof item.name === 'string'
    );
  } catch {
    return [];
  }
}

export function saveScannedFolderVideos(videos: Array<DriveFileItem>): void {
  try {
    const sanitized: Array<DriveFileItem> = videos.slice(0, 500).map((v) => ({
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
    guides: Array.from(mergedMap.values()).sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    ),
  };
}
