// Folders on this device that the owner keeps videos in. Where the browser allows, the
// folder itself is remembered, so its list is there next visit and can be checked for new
// files. The list of what was in it is kept either way, like the saved Drive list.
import { byPath as inPathOrder } from '../utils/naturalOrder';
import { isLikelyVideoFile, isPdfFile } from '../utils/extractionQueue';
import { mayRead, pickFolderHandle, reopen } from '../utils/fileOrigins';
import type { FolderHandle, ReopenFailure } from '../utils/fileOrigins';
import type { DeviceEntry } from '../utils/videoLibrary';

export interface DeviceFolder {
  id: string;
  name: string;
  entries: Array<DeviceEntry>;
  /** When it was last looked through, epoch ms. */
  checkedAt: number;
  /** Absent where the browser cannot keep a folder: it then lasts for this visit only. */
  handle?: FolderHandle;
  /** New videos and PDFs that appear in it are made into guides without being asked for. */
  watch?: boolean;
}

const DB_NAME = 'brushwork_codex_device_folders_v1';
const STORE = 'folders';

/** Files of a folder the browser could not keep, held for as long as the page is open. */
const visitFiles = new Map<string, Map<string, File>>();

const isWanted = (file: { type: string; name: string }) => isLikelyVideoFile(file) || isPdfFile(file);
// By the numbers in their names, so a series is listed, and made into guides, in order.
const byPath = (a: DeviceEntry, b: DeviceEntry) => inPathOrder(a.path, b.path);
const newId = () => `folder_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('This browser would not open its storage. Close other tabs of the app and reload the page.'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('This browser could not save that. Reload the page and try again.'));
    });
  } finally {
    db.close();
  }
}

/** The folders remembered on this device, oldest first. Empty when storage is unavailable. */
export async function loadDeviceFolders(): Promise<Array<DeviceFolder>> {
  try {
    const stored = await withStore<Array<DeviceFolder>>(
      'readonly',
      (store) => store.getAll() as IDBRequest<Array<DeviceFolder>>
    );
    return stored.sort((a, b) => a.id.localeCompare(b.id));
  } catch {
    return [];
  }
}

async function remember(folder: DeviceFolder): Promise<void> {
  if (!folder.handle) {return;}
  // Private browsing may refuse; the folder then simply lasts for this visit.
  await withStore('readwrite', (store) => store.put(folder)).catch(() => undefined);
}

/** Turns watching a kept folder on or off, and remembers the choice. */
export async function setFolderWatch(folder: DeviceFolder, watch: boolean): Promise<DeviceFolder> {
  const next = { ...folder, watch };
  await remember(next);
  return next;
}

export async function forgetDeviceFolder(id: string): Promise<void> {
  visitFiles.delete(id);
  await withStore('readwrite', (store) => store.delete(id)).catch(() => undefined);
}

async function listEntries(folder: FolderHandle, path: Array<string>): Promise<Array<DeviceEntry>> {
  const entries: Array<DeviceEntry> = [];
  for await (const entry of folder.values()) {
    if (entry.kind === 'directory') {
      entries.push(...(await listEntries(entry, [...path, entry.name])));
    } else if (isWanted({ type: '', name: entry.name })) {
      // Opening the file is the only way to learn its size, which is how a video is recognised.
      const file = await entry.getFile();
      entries.push({ path: [...path, entry.name], size: file.size, type: file.type });
    }
  }
  return entries.sort(byPath);
}

/**
 * Asks for a folder and looks through it. Null where the browser has no folder picker it
 * will keep (use a folder input and addFolderFromFiles), 'dismissed' if nothing was chosen.
 */
export async function chooseDeviceFolder(
  existing: Array<DeviceFolder>
): Promise<DeviceFolder | 'dismissed' | 'already-added' | null> {
  const handle = await pickFolderHandle();
  if (handle === null || handle === 'dismissed') {return handle;}
  for (const folder of existing) {
    if (await folder.handle?.isSameEntry?.(handle).catch(() => false)) {return 'already-added';}
  }
  const folder: DeviceFolder = {
    id: newId(),
    name: handle.name,
    entries: await listEntries(handle, []),
    checkedAt: Date.now(),
    handle,
  };
  await remember(folder);
  return folder;
}

/** A folder chosen with an ordinary folder input: listed, but only for this visit. */
export function addFolderFromFiles(files: Array<File>): DeviceFolder | null {
  const wanted = files.filter(isWanted);
  if (wanted.length === 0) {return null;}
  const id = newId();
  const held = new Map<string, File>();
  let name = 'Chosen folder';
  const entries = wanted.map((file): DeviceEntry => {
    const [root, ...rest] = (file.webkitRelativePath || file.name).split('/');
    const path = rest.length > 0 ? rest : [file.name];
    if (rest.length > 0 && root) {name = root;}
    held.set(path.join('/'), file);
    return { path, size: file.size, type: file.type };
  });
  visitFiles.set(id, held);
  return {
    id,
    name,
    entries: entries.sort(byPath),
    checkedAt: Date.now(),
  };
}

/** Whether a kept folder can be read without asking the person again. */
export async function canReadNow(folder: DeviceFolder): Promise<boolean> {
  return folder.handle ? mayRead(folder.handle, false).catch(() => false) : visitFiles.has(folder.id);
}

/**
 * Looks through a kept folder again. `ask` says a click has just happened, so the browser
 * may ask the person's leave.
 */
export async function recheckDeviceFolder(
  folder: DeviceFolder,
  ask: boolean
): Promise<DeviceFolder | ReopenFailure> {
  if (!folder.handle) {return folder;}
  try {
    if (!(await mayRead(folder.handle, ask))) {return 'needs-permission';}
    const next = { ...folder, entries: await listEntries(folder.handle, []), checkedAt: Date.now() };
    await remember(next);
    return next;
  } catch {
    return 'missing';
  }
}

/** Opens one of a folder's files to make a guide from. Call it from a click. */
export async function openDeviceFile(
  folder: DeviceFolder,
  path: Array<string>
): Promise<File | ReopenFailure> {
  if (!folder.handle) {return visitFiles.get(folder.id)?.get(path.join('/')) ?? 'missing';}
  return reopen({ folder: folder.handle, path }, true);
}
