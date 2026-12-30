import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { FieldValue } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  FactionSpec,
  FinishedModelImage,
  GuideMetadata,
  GuideStep,
  PaintColor,
  PaintingGuide,
  SourceVideoRef,
} from '../types/paintingGuide';
import { CLOUD_LIMITS, splitImagesForCloud } from '../utils/cloudSync';
import { sanitizeGuide } from '../utils/guideDb';
import { parseGuide } from '../utils/parseDatabase';
import { app, auth } from './googleAuth';

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

function clampStr(value: string | undefined, maxLen: number): string {
  return (value || '').trim().slice(0, maxLen);
}

function toSafeDocId(rawId: string, prefix: string): string {
  const cleaned = (rawId || '')
    .replaceAll(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  if (cleaned.length >= 1) {return cleaned;}
  return `${prefix}_${Date.now().toString(36)}`;
}

function isPermissionDenied(error: unknown): boolean {
  // The SDK throws errors that are not instances of its exported FirestoreError.
  return error instanceof Error && 'code' in error && error.code === 'permission-denied';
}

function timestampToIso(value: unknown, fallback: string): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value) {
    return value;
  }
  return fallback;
}

/** Guide document as stored; timestamps may be Firestore Timestamps or ISO strings. */
type StoredGuide = Omit<PaintingGuide, 'createdAt' | 'updatedAt'> & {
  createdAt: unknown;
  updatedAt: unknown;
};

type ImageUpdate = Pick<FinishedModelImage, 'caption' | 'angle' | 'timestamp'> & {
  sortOrder: number;
};

type ImageCreate = ImageUpdate &
  Pick<FinishedModelImage, 'dataUrl' | 'source' | 'driveFileId'> & {
    ownerId: string;
    guideId: string;
    createdAt: FieldValue;
  };

const knownRemoteGuideIds = new Set<string>();

function buildMutableGuideFields(guide: PaintingGuide) {
  const clean = sanitizeGuide(guide);

  const sourceVideo: SourceVideoRef = {
    fileName: clampStr(clean.sourceVideo.fileName, 240) || 'Manual entry',
  };
  if (clean.sourceVideo.driveFileId) {
    sourceVideo.driveFileId = clampStr(clean.sourceVideo.driveFileId, 128);
  }
  if (clean.sourceVideo.folderPath) {
    sourceVideo.folderPath = clampStr(clean.sourceVideo.folderPath, 300);
  }
  if (clean.sourceVideo.mimeType) {
    sourceVideo.mimeType = clampStr(clean.sourceVideo.mimeType, 100);
  }
  if (
    typeof clean.sourceVideo.sizeBytes === 'number' &&
    Number.isFinite(clean.sourceVideo.sizeBytes) &&
    clean.sourceVideo.sizeBytes >= 0
  ) {
    sourceVideo.sizeBytes = Math.floor(clean.sourceVideo.sizeBytes);
  }
  if (clean.sourceVideo.webViewLink) {
    sourceVideo.webViewLink = clampStr(clean.sourceVideo.webViewLink, 500);
  }
  if (clean.sourceVideo.durationLabel) {
    sourceVideo.durationLabel = clampStr(clean.sourceVideo.durationLabel, 40);
  }
  if (clean.sourceVideo.analyzedAt) {
    sourceVideo.analyzedAt = clampStr(clean.sourceVideo.analyzedAt, 60);
  }

  const faction: FactionSpec = {
    name: clampStr(clean.faction.name, 120) || 'Unassigned',
    colorSchemeSummary: clampStr(clean.faction.colorSchemeSummary, 400),
  };
  if (clean.faction.subfaction) {
    faction.subfaction = clampStr(clean.faction.subfaction, 120);
  }

  const allowedDifficulties = ['Beginner', 'Intermediate', 'Advanced', 'Display'] as const;
  const safeDifficulty = allowedDifficulties.includes(
    clean.metadata.difficulty
  )
    ? clean.metadata.difficulty
    : 'Intermediate';

  const metadata: GuideMetadata = {
    difficulty: safeDifficulty,
    primer: clampStr(clean.metadata.primer, 240) || 'Not specified',
    brushesAndTools: clean.metadata.brushesAndTools
      .slice(0, 30)
      .map((s) => clampStr(s, 120))
      .filter(Boolean),
    techniques: clean.metadata.techniques
      .slice(0, 30)
      .map((s) => clampStr(s, 120))
      .filter(Boolean),
  };
  if (
    typeof clean.metadata.estimatedTimeMinutes === 'number' &&
    Number.isFinite(clean.metadata.estimatedTimeMinutes) &&
    clean.metadata.estimatedTimeMinutes >= 0
  ) {
    metadata.estimatedTimeMinutes = Math.min(
      10_000,
      Math.floor(clean.metadata.estimatedTimeMinutes)
    );
  }
  if (clean.metadata.basingNotes) {
    metadata.basingNotes = clampStr(clean.metadata.basingNotes, 1000);
  }
  if (clean.metadata.additionalNotes) {
    metadata.additionalNotes = clampStr(clean.metadata.additionalNotes, 2000);
  }

  const paints = clean.paints.slice(0, CLOUD_LIMITS.paints).map((p) => {
    const entry: PaintColor = {
      id: toSafeDocId(p.id, 'paint'),
      name: clampStr(p.name, 120) || 'Unspecified Paint',
      brand: clampStr(p.brand, 80) || 'Other',
      finish: p.finish,
      hexColor: clampStr(p.hexColor, 16) || '#64748B',
      areaApplied: clampStr(p.areaApplied, 160) || 'General',
    };
    if (p.range) {entry.range = clampStr(p.range, 80);}
    if (p.alternatives && p.alternatives.length > 0) {
      entry.alternatives = p.alternatives
        .slice(0, 10)
        .map((a) => clampStr(a, 100))
        .filter(Boolean);
    }
    return entry;
  });
  if (paints.length === 0) {
    paints.push({
      id: 'paint_unspecified',
      name: 'Not specified',
      brand: 'Other',
      finish: 'Matte',
      hexColor: '#94A3B8',
      areaApplied: 'General',
    });
  }

  const steps = clean.steps.slice(0, CLOUD_LIMITS.steps).map((s, idx) => {
    const entry: GuideStep = {
      stepNumber: idx + 1,
      section: clampStr(s.section, 80) || 'General',
      title: clampStr(s.title, 160) || `Step ${idx + 1}`,
      instruction: clampStr(s.instruction, 1500) || 'See video tutorial.',
      paintsUsed: s.paintsUsed
        .slice(0, 20)
        .map((p) => clampStr(p, 100))
        .filter(Boolean),
    };
    if (s.timestamp) {entry.timestamp = clampStr(s.timestamp, 20);}
    if (s.technique) {entry.technique = clampStr(s.technique, 100);}
    if (s.thinningRatio) {entry.thinningRatio = clampStr(s.thinningRatio, 80);}
    if (s.instructorTip) {entry.instructorTip = clampStr(s.instructorTip, 500);}
    return entry;
  });
  if (steps.length === 0) {
    steps.push({
      stepNumber: 1,
      section: 'General',
      title: 'Painting notes',
      instruction: 'No steps recorded yet.',
      paintsUsed: [],
    });
  }

  return {
    title: clampStr(clean.title, 200) || 'Untitled Painting Guide',
    instructor: clampStr(clean.instructor, 120) || 'Unknown Instructor',
    sourceVideo,
    model: {
      name: clampStr(clean.model.name, 160) || 'Unknown Model',
      unitType: clampStr(clean.model.unitType, 80) || 'Infantry',
      scale: clampStr(clean.model.scale, 40) || '28mm',
      gameSystem: clampStr(clean.model.gameSystem, 120) || 'Tabletop Miniatures',
    },
    faction,
    metadata,
    paints,
    steps,
    tags: clean.tags
      .slice(0, 20)
      .map((t) => clampStr(t, 80))
      .filter(Boolean),
    updatedAt: serverTimestamp(),
  };
}

/**
 * Lists every cloud guide the user owns. Sync treats a missing guide as deleted, so this
 * must be complete: no limit, and it fails when offline instead of using a partial cache.
 */
export async function loadGuidesFromFirestore(
  uid: string
): Promise<Array<PaintingGuide>> {
  const collectionPath = 'paintingGuides';
  try {
    const q = query(
      collection(db, collectionPath),
      where('ownerId', '==', uid)
    );
    const snap = await getDocsFromServer(q);
    const guides: Array<PaintingGuide> = [];
    knownRemoteGuideIds.clear();

    for (const docSnap of snap.docs) {
      knownRemoteGuideIds.add(docSnap.id);
      const data = docSnap.data() as Partial<StoredGuide>;
      const imagesPath = `${collectionPath}/${docSnap.id}/images`;
      let finishedImages: Array<FinishedModelImage> = [];

      try {
        const imgQuery = query(
          collection(db, imagesPath),
          where('ownerId', '==', uid),
          limit(CLOUD_LIMITS.images)
        );
        const imgSnap = await getDocsFromServer(imgQuery);
        finishedImages = imgSnap.docs
          .map((imgDoc) => {
            const d = imgDoc.data();
            return {
              id: imgDoc.id,
              dataUrl: String(d.dataUrl || ''),
              caption: String(d.caption || 'Finished model'),
              angle: typeof d.angle === 'string' ? d.angle : undefined,
              timestamp:
                typeof d.timestamp === 'string' ? d.timestamp : undefined,
              source: (d.source || 'uploaded') as FinishedModelImage['source'],
              driveFileId:
                typeof d.driveFileId === 'string' ? d.driveFileId : undefined,
              _sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 0,
            };
          })
          .sort((a, b) => a._sortOrder - b._sortOrder)
          .map(({ _sortOrder: _, ...rest }) => rest);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, imagesPath);
      }

      const guide = parseGuide({
        ...data,
        id: docSnap.id,
        finishedImages,
        createdAt: timestampToIso(data.createdAt, ''),
        updatedAt: timestampToIso(data.updatedAt, ''),
      });
      // Sync reads a missing guide as deleted, so never drop one silently.
      if (!guide) {throw new Error(`Cloud guide ${docSnap.id} is unreadable.`);}
      guides.push(guide);
    }

    return guides.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }
}

async function listImageDocs(uid: string, imagesPath: string) {
  const snap = await getDocsFromServer(
    query(collection(db, imagesPath), where('ownerId', '==', uid), limit(20))
  );
  return snap.docs;
}

function imageDetails(img: FinishedModelImage, idx: number): ImageUpdate {
  const details: ImageUpdate = {
    caption: clampStr(img.caption || `Finished view ${idx + 1}`, 200),
    sortOrder: idx,
  };
  if (img.angle) {details.angle = clampStr(img.angle, 60);}
  if (img.timestamp) {details.timestamp = clampStr(img.timestamp, 20);}
  return details;
}

/**
 * Saves a guide and its photos, and returns the updatedAt the server gave it.
 *
 * New photos are uploaded first, one request each because they are large. The guide then
 * changes in a single batch, so its new updatedAt only appears once every photo is there.
 * A failure part-way leaves the previous guide in place.
 */
export async function saveGuideToFirestore(
  uid: string,
  guide: PaintingGuide
): Promise<string> {
  const guideId = toSafeDocId(guide.id, 'guide');
  const guidePath = `paintingGuides/${guideId}`;
  const guideRef = doc(db, 'paintingGuides', guideId);
  const fields = buildMutableGuideFields(guide);
  const images = splitImagesForCloud(guide.finishedImages).stored;

  const updateExisting = async () => {
    const existing = await listImageDocs(uid, `${guidePath}/images`);
    const unused = new Map(existing.map((d) => [d.id, d.ref]));
    const batch = writeBatch(db);
    batch.update(guideRef, fields);

    for (const [idx, img] of images.entries()) {
      const imageId = toSafeDocId(img.id, `img_${idx + 1}`);
      const imageRef = doc(db, `${guidePath}/images`, imageId);
      const details = imageDetails(img, idx);
      if (unused.delete(imageId)) {
        batch.update(imageRef, details);
        continue;
      }
      const newImage: ImageCreate = {
        ...details,
        ownerId: uid,
        guideId,
        dataUrl: img.dataUrl,
        source: img.source,
        createdAt: serverTimestamp(),
      };
      if (img.driveFileId) {
        newImage.driveFileId = clampStr(img.driveFileId, 128);
      }
      await setDoc(imageRef, newImage);
    }

    for (const ref of unused.values()) {batch.delete(ref);}
    await batch.commit();
  };

  // firestore.rules only accepts photos whose guide already exists, so a new guide
  // has to be created before its photos are added.
  const createNew = async () => {
    await setDoc(guideRef, {
      ownerId: uid,
      ...fields,
      createdAt: serverTimestamp(),
    });
    knownRemoteGuideIds.add(guideId);
    if (images.length > 0) {await updateExisting();}
  };

  const [likely, alternative] = knownRemoteGuideIds.has(guideId)
    ? [updateExisting, createNew]
    : [createNew, updateExisting];

  try {
    try {
      await likely();
    } catch (error) {
      // The rules refuse an update to a missing guide and a create over an existing one:
      // another device added or deleted it since the last sync.
      if (!isPermissionDenied(error)) {throw error;}
      await alternative();
    }
    knownRemoteGuideIds.add(guideId);
    const saved = await getDocFromServer(guideRef);
    return timestampToIso(saved.data()?.updatedAt, guide.updatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, guidePath);
  }
}

/** Deletes a guide and its photos together. Does nothing if the guide is not in the cloud. */
export async function deleteGuideFromFirestore(
  uid: string,
  guideId: string
): Promise<void> {
  const safeGuideId = toSafeDocId(guideId, 'guide');
  if (!knownRemoteGuideIds.has(safeGuideId)) {return;}
  const guidePath = `paintingGuides/${safeGuideId}`;

  try {
    const images = await listImageDocs(uid, `${guidePath}/images`);
    const batch = writeBatch(db);
    for (const image of images) {batch.delete(image.ref);}
    batch.delete(doc(db, 'paintingGuides', safeGuideId));
    await batch.commit();
    knownRemoteGuideIds.delete(safeGuideId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, guidePath);
  }
}

export function formatFirestoreUserMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Quota exceeded')) {
    return 'Cloud database daily free quota exceeded. Your guides remain saved locally.';
  }
  return 'Could not sync with cloud database. Your changes are still saved locally.';
}
