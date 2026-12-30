import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addFolderFromFiles,
  canReadNow,
  chooseDeviceFolder,
  forgetDeviceFolder,
  loadDeviceFolders,
  recheckDeviceFolder,
  setFolderWatch,
} from '../services/deviceFolders';
import { entryKey, settledArrivals, WATCH_EVERY_MS } from '../utils/folderWatch';
import type { ArrivingFiles, SeenFiles } from '../utils/folderWatch';
import type { DeviceEntry } from '../utils/videoLibrary';
import type { DeviceFolder } from '../services/deviceFolders';

/** What stands in the way of a folder's list being current. */
export type FolderTrouble = 'checking' | 'needs-permission' | 'missing';

/** Folders already looked through since the page loaded, so switching tabs does not repeat it. */
const checkedThisVisit = new Set<string>();
/** Folders the browser could not keep, held while the page is open. */
let visitOnly: Array<DeviceFolder> = [];
/** For each watched folder, the files already dealt with and those still arriving. */
const watched = new Map<string, { seen: SeenFiles; arriving: ArrivingFiles }>();

const startWatching = (folder: DeviceFolder) => {
  // What is in it already is not new: only what appears from now on.
  if (!watched.has(folder.id)) {watched.set(folder.id, { seen: new Set(folder.entries.map(entryKey)), arriving: new Map() });}
};

export interface DeviceFolders {
  folders: Array<DeviceFolder>;
  /** False until the remembered folders have been read. */
  loaded: boolean;
  troubleFor: (id: string) => FolderTrouble | undefined;
  /**
   * Asks for a folder. Resolves to the new folder, 'use-input' where the browser needs an
   * ordinary folder input, or null when nothing was added.
   */
  choose: () => Promise<DeviceFolder | 'use-input' | 'already-added' | null>;
  /** Takes the files of an ordinary folder input. */
  addFromFiles: (files: Array<File>) => DeviceFolder | null;
  /** Looks through a folder again. Call it from a click. */
  recheck: (id: string) => Promise<void>;
  remove: (id: string) => void;
  /** Starts or stops making guides from new files as they appear in a kept folder. */
  setWatch: (id: string, watch: boolean) => void;
}

export interface DeviceFoldersOptions {
  /** New files have finished arriving in a watched folder. */
  onNewFiles?: (folder: DeviceFolder, entries: Array<DeviceEntry>) => void;
}

export function useDeviceFolders(options: DeviceFoldersOptions = {}): DeviceFolders {
  const onNewFilesRef = useRef(options.onNewFiles);
  useEffect(() => {
    onNewFilesRef.current = options.onNewFiles;
  }, [options.onNewFiles]);
  const [folders, setFolders] = useState<Array<DeviceFolder>>(visitOnly);
  const [loaded, setLoaded] = useState(false);
  const [trouble, setTrouble] = useState<{ [id: string]: FolderTrouble | undefined }>({});
  const foldersRef = useRef(folders);
  useEffect(() => {
    foldersRef.current = folders;
  }, [folders]);

  const setOne = (id: string, state: FolderTrouble | undefined) =>
    setTrouble((was) => ({ ...was, [id]: state }));

  const check = useCallback(async (folder: DeviceFolder, ask: boolean) => {
    if (!folder.handle) {return;}
    setOne(folder.id, 'checking');
    const result = await recheckDeviceFolder(folder, ask);
    if (typeof result === 'string') {
      setOne(folder.id, result);
      return;
    }
    checkedThisVisit.add(folder.id);
    setFolders((was) => was.map((f) => (f.id === result.id ? result : f)));
    setOne(folder.id, undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadDeviceFolders().then(async (kept) => {
      if (cancelled) {return;}
      setFolders([...kept, ...visitOnly]);
      setLoaded(true);
      // Against the list from the last visit, so what arrived while the app was shut counts as new.
      kept.filter((folder) => folder.watch).forEach(startWatching);
      for (const folder of kept) {
        if (checkedThisVisit.has(folder.id)) {continue;}
        // Without a click the browser will not ask, so a folder it wants asking about waits.
        if (await canReadNow(folder)) {await check(folder, false);}
        else if (!cancelled) {setOne(folder.id, 'needs-permission');}
      }
    });
    return () => {
      cancelled = true;
    };
  }, [check]);

  // Watched folders are looked through every so often while the page is open.
  useEffect(() => {
    let busy = false;
    const look = async () => {
      if (busy || document.visibilityState === 'hidden') {return;}
      busy = true;
      try {
        for (const folder of foldersRef.current) {
          const state = watched.get(folder.id);
          if (!folder.watch || !folder.handle || !state) {continue;}
          // Without a click the browser will not ask, so a folder it wants asking about waits.
          if (!(await canReadNow(folder))) {
            setOne(folder.id, 'needs-permission');
            continue;
          }
          const result = await recheckDeviceFolder(folder, false);
          if (typeof result === 'string') {
            setOne(folder.id, result);
            continue;
          }
          setOne(folder.id, undefined);
          // The folder may have been removed, or its watching stopped, while it was being read.
          const current = foldersRef.current.find((f) => f.id === folder.id);
          if (!current?.watch) {continue;}
          const next = { ...result, watch: true };
          setFolders((was) => was.map((f) => (f.id === next.id ? next : f)));
          const arrived = settledArrivals(next.entries, state.seen, state.arriving);
          if (arrived.length > 0) {onNewFilesRef.current?.(next, arrived);}
        }
      } finally {
        busy = false;
      }
    };
    const timer = window.setInterval(() => void look(), WATCH_EVERY_MS);
    // Coming back to the page is a good moment to look.
    const onVisible = () => void look();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const add = (folder: DeviceFolder) => {
    checkedThisVisit.add(folder.id);
    if (!folder.handle) {visitOnly = [...visitOnly, folder];}
    setFolders((was) => [...was, folder]);
  };

  return {
    folders,
    loaded,
    troubleFor: (id) => trouble[id],
    choose: async () => {
      const result = await chooseDeviceFolder(foldersRef.current);
      if (result === null) {return 'use-input';}
      if (result === 'dismissed') {return null;}
      if (result === 'already-added') {return result;}
      add(result);
      return result;
    },
    addFromFiles: (files) => {
      const folder = addFolderFromFiles(files);
      if (folder) {add(folder);}
      return folder;
    },
    recheck: async (id) => {
      const folder = foldersRef.current.find((f) => f.id === id);
      if (folder) {await check(folder, true);}
    },
    setWatch: (id, watch) => {
      const folder = foldersRef.current.find((f) => f.id === id);
      if (!folder?.handle) {return;}
      if (watch) {startWatching(folder);}
      else {watched.delete(id);}
      setFolders((was) => was.map((f) => (f.id === id ? { ...f, watch } : f)));
      void setFolderWatch(folder, watch);
    },
    remove: (id) => {
      watched.delete(id);
      visitOnly = visitOnly.filter((f) => f.id !== id);
      checkedThisVisit.delete(id);
      setFolders((was) => was.filter((f) => f.id !== id));
      void forgetDeviceFolder(id);
    },
  };
}
