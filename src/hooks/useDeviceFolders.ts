import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addFolderFromFiles,
  canReadNow,
  chooseDeviceFolder,
  forgetDeviceFolder,
  loadDeviceFolders,
  recheckDeviceFolder,
} from '../services/deviceFolders';
import type { DeviceFolder } from '../services/deviceFolders';

/** What stands in the way of a folder's list being current. */
export type FolderTrouble = 'checking' | 'needs-permission' | 'missing';

/** Folders already looked through since the page loaded, so switching tabs does not repeat it. */
const checkedThisVisit = new Set<string>();
/** Folders the browser could not keep, held while the page is open. */
let visitOnly: Array<DeviceFolder> = [];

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
}

export function useDeviceFolders(): DeviceFolders {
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
    remove: (id) => {
      visitOnly = visitOnly.filter((f) => f.id !== id);
      checkedThisVisit.delete(id);
      setFolders((was) => was.filter((f) => f.id !== id));
      void forgetDeviceFolder(id);
    },
  };
}
