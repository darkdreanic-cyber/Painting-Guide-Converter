import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  FinishedModelImage,
  PaintingGuide,
} from '../types/paintingGuide';
import { CLOUD_LIMITS, splitImagesForCloud } from '../utils/cloudSync';
import { sanitizeGuide } from '../utils/guideDb';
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
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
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
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  if (cleaned.length >= 1) return cleaned;
  return `${prefix}_${Date.now().toString(36)}`;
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

const knownRemoteGuideIds = new Set<string>();

function buildMutableGuideFields(guide: PaintingGuide) {
  const clean = sanitizeGuide(guide);

  const sourceVideo: Record<string, unknown> = {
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

  const faction: Record<string, unknown> = {
    name: clampStr(clean.faction.name, 120) || 'Unassigned',
    colorSchemeSummary: clampStr(clean.faction.colorSchemeSummary, 400),
  };
  if (clean.faction.subfaction) {
    faction.subfaction = clampStr(clean.faction.subfaction, 120);
  }

  const allowedDifficulties = ['Beginner', 'Intermediate', 'Advanced', 'Display'] as const;
  const safeDifficulty = allowedDifficulties.includes(
    clean.metadata.difficulty as (typeof allowedDifficulties)[number]
  )
    ? clean.metadata.difficulty
    : 'Intermediate';

  const metadata: Record<string, unknown> = {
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
      10000,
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
    const entry: Record<string, unknown> = {
      id: toSafeDocId(p.id, 'paint'),
      name: clampStr(p.name, 120) || 'Unspecified Paint',
      brand: clampStr(p.brand, 80) || 'Other',
      finish: p.finish,
      hexColor: clampStr(p.hexColor, 16) || '#64748B',
      areaApplied: clampStr(p.areaApplied, 160) || 'General',
    };
    if (p.range) entry.range = clampStr(p.range, 80);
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
      finish: 'Other',
      hexColor: '#94A3B8',
      areaApplied: 'General',
    });
  }

  const steps = clean.steps.slice(0, CLOUD_LIMITS.steps).map((s, idx) => {
    const entry: Record<string, unknown> = {
      stepNumber: idx + 1,
      section: clampStr(s.section, 80) || 'General',
      title: clampStr(s.title, 160) || `Step ${idx + 1}`,
      instruction: clampStr(s.instruction, 1500) || 'See video tutorial.',
      paintsUsed: s.paintsUsed
        .slice(0, 20)
        .map((p) => clampStr(p, 100))
        .filter(Boolean),
    };
    if (s.timestamp) entry.timestamp = clampStr(s.timestamp, 20);
    if (s.technique) entry.technique = clampStr(s.technique, 100);
    if (s.thinningRatio) entry.thinningRatio = clampStr(s.thinningRatio, 80);
    if (s.instructorTip) entry.instructorTip = clampStr(s.instructorTip, 500);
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
): Promise<PaintingGuide[]> {
  const collectionPath = 'paintingGuides';
  try {
    const q = query(
      collection(db, collectionPath),
      where('ownerId', '==', uid)
    );
    const snap = await getDocsFromServer(q);
    const guides: PaintingGuide[] = [];
    knownRemoteGuideIds.clear();

    for (const docSnap of snap.docs) {
      knownRemoteGuideIds.add(docSnap.id);
      const data = docSnap.data();
      const imagesPath = `${collectionPath}/${docSnap.id}/images`;
      let finishedImages: FinishedModelImage[] = [];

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
      } catch (imgErr) {
        handleFirestoreError(imgErr, OperationType.LIST, imagesPath);
      }

      const nowIso = new Date().toISOString();
      guides.push(
        sanitizeGuide({
          id: docSnap.id,
          title: String(data.title || ''),
          instructor: String(data.instructor || ''),
          sourceVideo: data.sourceVideo || { fileName: 'Manual entry' },
          model: data.model || {
            name: 'Unknown Model',
            unitType: 'Infantry',
            scale: '28mm',
            gameSystem: 'Tabletop Miniatures',
          },
          faction: data.faction || {
            name: 'Unassigned',
            colorSchemeSummary: '',
          },
          metadata: data.metadata || {
            difficulty: 'Intermediate',
            primer: 'Not specified',
            brushesAndTools: [],
            techniques: [],
          },
          paints: Array.isArray(data.paints) ? data.paints : [],
          steps: Array.isArray(data.steps) ? data.steps : [],
          finishedImages,
          tags: Array.isArray(data.tags) ? data.tags : [],
          createdAt: timestampToIso(data.createdAt, nowIso),
          updatedAt: timestampToIso(data.updatedAt, nowIso),
        })
      );
    }

    return guides.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }
}

/** Returns the updatedAt the server gave the saved guide. */
export async function saveGuideToFirestore(
  uid: string,
  guide: PaintingGuide
): Promise<string> {
  const safeGuideId = toSafeDocId(guide.id, 'guide');
  const guidePath = `paintingGuides/${safeGuideId}`;
  const guideRef = doc(db, 'paintingGuides', safeGuideId);
  const mutableFields = buildMutableGuideFields(guide);

  try {
    if (knownRemoteGuideIds.has(safeGuideId)) {
      try {
        await updateDoc(guideRef, mutableFields);
      } catch {
        await setDoc(guideRef, {
          ownerId: uid,
          ...mutableFields,
          createdAt: serverTimestamp(),
        });
      }
    } else {
      try {
        await setDoc(guideRef, {
          ownerId: uid,
          ...mutableFields,
          createdAt: serverTimestamp(),
        });
      } catch {
        await updateDoc(guideRef, mutableFields);
      }
    }
    knownRemoteGuideIds.add(safeGuideId);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, guidePath);
  }

  // Sync finished model photos to subcollection
  const imagesPath = `${guidePath}/images`;
  try {
    const existingImgsSnap = await getDocs(
      query(
        collection(db, imagesPath),
        where('ownerId', '==', uid),
        limit(20)
      )
    );
    const existingImgIds = new Set(existingImgsSnap.docs.map((d) => d.id));
    const incomingImages = splitImagesForCloud(guide.finishedImages).stored;
    const desiredIds = new Set<string>();

    for (let idx = 0; idx < incomingImages.length; idx += 1) {
      const img = incomingImages[idx];
      const safeImgId = toSafeDocId(img.id, `img_${idx + 1}`);
      desiredIds.add(safeImgId);
      const imgRef = doc(db, imagesPath, safeImgId);

      if (existingImgIds.has(safeImgId)) {
        const updatePayload: Record<string, unknown> = {
          caption: clampStr(img.caption || `Finished view ${idx + 1}`, 200),
          sortOrder: idx,
        };
        if (img.angle) updatePayload.angle = clampStr(img.angle, 60);
        if (img.timestamp) updatePayload.timestamp = clampStr(img.timestamp, 20);
        await updateDoc(imgRef, updatePayload);
      } else {
        const allowedSources = ['video-frame', 'uploaded', 'drive', 'url'] as const;
        const safeSource = allowedSources.includes(
          img.source as (typeof allowedSources)[number]
        )
          ? img.source
          : 'uploaded';
        const createPayload: Record<string, unknown> = {
          ownerId: uid,
          guideId: safeGuideId,
          dataUrl: img.dataUrl,
          caption: clampStr(img.caption || `Finished view ${idx + 1}`, 200),
          source: safeSource,
          sortOrder: idx,
          createdAt: serverTimestamp(),
        };
        if (img.angle) createPayload.angle = clampStr(img.angle, 60);
        if (img.timestamp) createPayload.timestamp = clampStr(img.timestamp, 20);
        if (img.driveFileId) {
          createPayload.driveFileId = clampStr(img.driveFileId, 128);
        }
        await setDoc(imgRef, createPayload);
      }
    }

    for (const oldDoc of existingImgsSnap.docs) {
      if (!desiredIds.has(oldDoc.id)) {
        await deleteDoc(oldDoc.ref);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, imagesPath);
  }

  try {
    const saved = await getDocFromServer(guideRef);
    return timestampToIso(saved.data()?.updatedAt, guide.updatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, guidePath);
  }
}

export async function deleteGuideFromFirestore(
  uid: string,
  guideId: string
): Promise<void> {
  const safeGuideId = toSafeDocId(guideId, 'guide');
  const guidePath = `paintingGuides/${safeGuideId}`;
  const imagesPath = `${guidePath}/images`;

  try {
    const imgSnap = await getDocs(
      query(
        collection(db, imagesPath),
        where('ownerId', '==', uid),
        limit(20)
      )
    );
    for (const imgDoc of imgSnap.docs) {
      await deleteDoc(imgDoc.ref);
    }
    await deleteDoc(doc(db, 'paintingGuides', safeGuideId));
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
