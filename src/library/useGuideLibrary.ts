import { useEffect, useSyncExternalStore } from 'react';
import { photosInDrive } from '../services/drivePhotos';
import { shrinkDataUrlToFit } from '../utils/imageUtils';
import { createGuideLibrary } from './guideLibrary';
import type { GuideLibrary, LibraryState } from './guideLibrary';
import { createIndexedDbDevice } from './indexedDbDevice';
import type { CloudStore } from './ports';

/**
 * How long to leave the cloud alone when someone keeps switching back to this tab. Looking
 * costs one read for every guide in the library, so a minute (as it was) spent a large
 * library's daily allowance of reads in an evening of going to and fro.
 */
const RECHECK_AFTER_MS = 15 * 60_000;
/** The connection coming back is worth a look sooner, but not each time it flickers. */
const RECHECK_ONLINE_AFTER_MS = 60_000;

let firestoreCloud: Promise<CloudStore> | null = null;
/** The same store once it has been fetched, for what can be asked of it without waiting. */
let loadedCloud: CloudStore | null = null;

/** The Firestore SDK is a large download, so it is only fetched once someone syncs. */
function firestore(): Promise<CloudStore> {
  firestoreCloud ??= import('./productionCloud')
    .then((m) => {
      loadedCloud = m.productionCloud;
      return m.productionCloud;
    })
    .catch((error: unknown) => {
      firestoreCloud = null;
      throw error;
    });
  return firestoreCloud;
}

const lazyCloud: CloudStore = {
  list: async (accountId) => (await firestore()).list(accountId),
  create: async (accountId, guide) => (await firestore()).create(accountId, guide),
  save: async (accountId, guide, expected, removedPhotos) =>
    (await firestore()).save(accountId, guide, expected, removedPhotos),
  remove: async (accountId, guideId, expected) =>
    (await firestore()).remove(accountId, guideId, expected),
  leftOut: () => loadedCloud?.leftOut?.() ?? null,
};

const library = createGuideLibrary({
  device: createIndexedDbDevice(),
  cloud: lazyCloud,
  shrinkPhoto: shrinkDataUrlToFit,
  previewsForDrivePhotos: photosInDrive,
});

const subscribe = (listener: () => void) => library.subscribe(listener);
const getState = () => library.getState();

/**
 * The guide library of whoever is signed in.
 * @param accountId null for someone using the app without signing in, undefined while signed out.
 */
export function useGuideLibrary(
  accountId: string | null | undefined
): [LibraryState, GuideLibrary] {
  const state = useSyncExternalStore(subscribe, getState);

  useEffect(() => {
    if (accountId === undefined) {library.close();}
    else {void library.open(accountId);}
  }, [accountId]);

  // Pick up other devices' changes when the connection or the person comes back.
  useEffect(() => {
    let checkedAt = Date.now();
    const recheck = () => {
      checkedAt = Date.now();
      void library.sync();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - checkedAt >= RECHECK_AFTER_MS) {
        recheck();
      }
    };
    const onOnline = () => {
      if (Date.now() - checkedAt >= RECHECK_ONLINE_AFTER_MS) {recheck();}
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return [state, library];
}
