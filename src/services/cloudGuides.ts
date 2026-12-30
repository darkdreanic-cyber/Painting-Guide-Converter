// Thin lazy front for firestoreGuides.ts so the Firestore SDK (a large download)
// is only fetched once a signed-in user actually syncs.
import type { PaintingGuide } from '../types/paintingGuide';

const firestore = () => import('./firestoreGuides');

export async function loadGuidesFromCloud(uid: string): Promise<Array<PaintingGuide>> {
  return (await firestore()).loadGuidesFromFirestore(uid);
}

/** Returns the updatedAt the server gave the saved guide. */
export async function saveGuideToCloud(uid: string, guide: PaintingGuide): Promise<string> {
  return (await firestore()).saveGuideToFirestore(uid, guide);
}

export async function deleteGuideFromCloud(uid: string, guideId: string): Promise<void> {
  await (await firestore()).deleteGuideFromFirestore(uid, guideId);
}

export function formatCloudSyncError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Quota exceeded')) {
    return 'Cloud database daily free quota exceeded. Your guides remain saved locally.';
  }
  return 'Could not sync with cloud database. Your changes are still saved locally.';
}
