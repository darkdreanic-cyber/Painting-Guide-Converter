// Where a chosen file came from on this device, for browsers that can hand out a
// lasting reference to it (Chrome and Edge). With one, a video still waiting when the
// app is closed can be opened again next time without the person choosing it again.

/** The parts of the File System Access API used here; not all are in TypeScript's own typings. */
export interface FileHandle {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
  queryPermission?: (options: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission?: (options: { mode: 'read' }) => Promise<PermissionState>;
}
export interface FolderHandle {
  kind: 'directory';
  name: string;
  values: () => AsyncIterable<FileHandle | FolderHandle>;
  getDirectoryHandle: (name: string) => Promise<FolderHandle>;
  getFileHandle: (name: string) => Promise<FileHandle>;
  isSameEntry?: (other: FolderHandle) => Promise<boolean>;
  queryPermission?: (options: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission?: (options: { mode: 'read' }) => Promise<PermissionState>;
}
interface PickerWindow {
  showOpenFilePicker?: (options: {
    multiple: boolean;
    types?: Array<{ description: string; accept: { [mime: string]: Array<string> } }>;
  }) => Promise<Array<FileHandle>>;
  showDirectoryPicker?: (options: { mode: 'read' }) => Promise<FolderHandle>;
}

/** A lasting reference to a chosen file: the file itself, or a folder and the way down to it. */
export type FileOrigin =
  | { file: FileHandle }
  | { folder: FolderHandle; path: Array<string> };

const origins = new WeakMap<File, FileOrigin>();

export function originOf(file: File): FileOrigin | undefined {
  return origins.get(file);
}

const pickers = (): PickerWindow => window as PickerWindow;

const wasDismissed = (error: unknown) => (error as { name?: unknown } | null)?.name === 'AbortError';

/** Lets `file` report the folder it sits in, the way a folder input's files do. */
function withFolderPath(file: File, path: string): File {
  if (path.includes('/')) {Object.defineProperty(file, 'webkitRelativePath', { value: path });}
  return file;
}

async function readFolder(folder: FolderHandle, root: FolderHandle, path: Array<string>): Promise<Array<File>> {
  const files: Array<File> = [];
  for await (const entry of folder.values()) {
    if (entry.kind === 'directory') {
      files.push(...(await readFolder(entry, root, [...path, entry.name])));
    } else {
      const file = withFolderPath(await entry.getFile(), [root.name, ...path, entry.name].join('/'));
      origins.set(file, { folder: root, path: [...path, entry.name] });
      files.push(file);
    }
  }
  return files;
}

/**
 * Asks for files with a picker that also gives lasting references. Returns null where
 * the browser has no such picker (use an ordinary file input), and an empty list when
 * the person closes it without choosing.
 */
export async function pickFiles(
  kind: { description: string; accept: { [mime: string]: Array<string> } }
): Promise<Array<File> | null> {
  const { showOpenFilePicker } = pickers();
  if (!showOpenFilePicker) {return null;}
  try {
    const handles = await showOpenFilePicker.call(window, { multiple: true, types: [kind] });
    return await Promise.all(
      handles.map(async (handle) => {
        const file = await handle.getFile();
        origins.set(file, { file: handle });
        return file;
      })
    );
  } catch (error) {
    if (wasDismissed(error)) {return [];}
    throw error;
  }
}

/** The same for a whole folder, subfolders included. */
export async function pickFolder(): Promise<Array<File> | null> {
  const { showDirectoryPicker } = pickers();
  if (!showDirectoryPicker) {return null;}
  try {
    const folder = await showDirectoryPicker.call(window, { mode: 'read' });
    return await readFolder(folder, folder, []);
  } catch (error) {
    if (wasDismissed(error)) {return [];}
    throw error;
  }
}

/** Whether this browser can hand out a folder it will let the app come back to. */
export function canKeepFolders(): boolean {
  return typeof pickers().showDirectoryPicker === 'function';
}

/**
 * Asks for a folder and returns the lasting reference to it. Null where the browser has
 * no such picker, and 'dismissed' when the person closes it without choosing.
 */
export async function pickFolderHandle(): Promise<FolderHandle | 'dismissed' | null> {
  const { showDirectoryPicker } = pickers();
  if (!showDirectoryPicker) {return null;}
  try {
    return await showDirectoryPicker.call(window, { mode: 'read' });
  } catch (error) {
    if (wasDismissed(error)) {return 'dismissed';}
    throw error;
  }
}

/** Whether the app may read a kept folder now. With `ask`, the browser may put the question. */
export function mayRead(folder: FolderHandle, ask: boolean): Promise<boolean> {
  return allowed(folder, ask);
}

/** Why a file could not be opened again. */
export type ReopenFailure = 'needs-permission' | 'missing';

async function allowed(handle: FileHandle | FolderHandle, ask: boolean): Promise<boolean> {
  if ((await handle.queryPermission?.({ mode: 'read' })) !== 'prompt') {return true;}
  // Asking needs a click to have just happened; outside one it throws, which means "not yet".
  return ask ? (await handle.requestPermission?.({ mode: 'read' }).catch(() => 'prompt')) === 'granted' : false;
}

/**
 * Opens a file again from its lasting reference. The browser may want the person's
 * leave first, which it only asks for right after a click: `ask` says one just happened.
 */
export async function reopen(origin: FileOrigin, ask: boolean): Promise<File | ReopenFailure> {
  try {
    if ('file' in origin) {
      if (!(await allowed(origin.file, ask))) {return 'needs-permission';}
      const file = await origin.file.getFile();
      origins.set(file, origin);
      return file;
    }
    if (!(await allowed(origin.folder, ask))) {return 'needs-permission';}
    let folder = origin.folder;
    for (const name of origin.path.slice(0, -1)) {folder = await folder.getDirectoryHandle(name);}
    const handle = await folder.getFileHandle(origin.path.at(-1) ?? '');
    const file = withFolderPath(await handle.getFile(), [origin.folder.name, ...origin.path].join('/'));
    origins.set(file, origin);
    return file;
  } catch {
    // Moved, renamed, deleted, or on a drive that is not plugged in.
    return 'missing';
  }
}
