import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { app } from '../services/googleAuth';
import { createFirestoreCloud } from './firestoreCloud';

const PHOTOS_KNOWN = 'brushwork_codex_cloud_photos';

export const productionCloud = createFirestoreCloud(
  getFirestore(app, firebaseConfig.firestoreDatabaseId),
  {
    load: () => {
      const kept: unknown = JSON.parse(window.localStorage.getItem(PHOTOS_KNOWN) ?? '[]');
      return Array.isArray(kept) ? (kept as Array<[string, { revision: string; mark: string }]>) : [];
    },
    save: (entries) => window.localStorage.setItem(PHOTOS_KNOWN, JSON.stringify(entries)),
  }
);
