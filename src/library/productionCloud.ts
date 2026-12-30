import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { app } from '../services/googleAuth';
import { createFirestoreCloud } from './firestoreCloud';

export const productionCloud = createFirestoreCloud(
  getFirestore(app, firebaseConfig.firestoreDatabaseId)
);
