import { getFirestore } from 'firebase/firestore';
import { useEffect, useSyncExternalStore } from 'react';
import firebaseConfig from '../../firebase-applet-config.json';
import { app } from '../services/googleAuth';
import { createFirestoreCloud } from './firestoreCloud';
import { createGuideLibrary, type GuideLibrary, type LibraryState } from './guideLibrary';
import { createIndexedDbDevice } from './indexedDbDevice';

const library = createGuideLibrary({
  device: createIndexedDbDevice(),
  cloud: createFirestoreCloud(getFirestore(app, firebaseConfig.firestoreDatabaseId)),
});

/**
 * The guide library of whoever is signed in.
 * @param accountId null for someone using the app without signing in, undefined while signed out.
 */
export function useGuideLibrary(
  accountId: string | null | undefined
): [LibraryState, GuideLibrary] {
  const state = useSyncExternalStore(library.subscribe, library.getState);

  useEffect(() => {
    if (accountId === undefined) library.close();
    else void library.open(accountId);
  }, [accountId]);

  useEffect(() => {
    const retry = () => void library.sync();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);

  return [state, library];
}
