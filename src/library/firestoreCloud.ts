// The cloud seam over Firestore. Must satisfy firestore.rules: listed fields
// only, server timestamps, and photos only under a guide that already exists.
import { collection, deleteDoc, deleteField, doc, getDocFromServer, getDocsFromServer, limit, query, runTransaction, serverTimestamp, setDoc, startAfter, Timestamp, updateDoc, where } from 'firebase/firestore';
import type { DocumentData, Firestore, QueryDocumentSnapshot } from 'firebase/firestore';
import type { GuideStep, PaintColor, PaintingGuide } from '../types/paintingGuide';
import { cleanGuide } from './cleanGuide';
import { CloudError } from './ports';
import type { CloudGuideRef, CloudStore } from './ports';

const GUIDES = 'paintingGuides';
const PAGE_SIZE = 100;

// The rules demand at least one paint and one step, so an empty list needs a stand-in.
const NO_PAINTS = {
  id: 'paint_unspecified',
  name: 'Not specified',
  brand: 'Other',
  finish: 'Other',
  hexColor: '#94A3B8',
  areaApplied: 'General',
};
const NO_STEPS = {
  stepNumber: 1,
  section: 'General',
  title: 'Painting notes',
  instruction: 'No steps recorded yet.',
  paintsUsed: [],
};

interface StoredLists {
  paints?: Array<Partial<PaintColor>>;
  steps?: Array<Partial<GuideStep>>;
}

function translate(err: unknown): CloudError {
  if (err instanceof CloudError) {return err;}
  const code = String((err as { code?: unknown } | null)?.code ?? '');
  const message = err instanceof Error ? err.message : String(err);
  if (code === 'permission-denied') {return new CloudError('refused', message);}
  if (code === 'resource-exhausted') {return new CloudError('quota', message);}
  if (code === 'unavailable') {return new CloudError('offline', message);}
  if (code === 'aborted') {return new CloudError('conflict', message);}
  return new CloudError('other', message);
}

async function translated<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw translate(error);
  }
}

const isoOf = (value: unknown): string =>
  value instanceof Timestamp ? value.toDate().toISOString() : '';

/** Firestore rejects undefined values; a JSON round trip leaves them out. */
function withoutUndefined<T extends object>(value: T): T {
  const json = JSON.stringify(value);
  return JSON.parse(json) as T;
}

/** Fields a guide may go without. */
const OPTIONAL = ['progress', 'collections'] as const;

function toFields(guide: PaintingGuide): DocumentData {
  const { title, instructor, sourceVideo, model, faction, metadata, paints, steps, tags } = guide;
  const fields = {
    progress: guide.progress,
    collections: guide.collections?.length ? guide.collections : undefined,
    title,
    instructor,
    sourceVideo,
    model,
    faction,
    metadata,
    paints: paints.length > 0 ? paints : [NO_PAINTS],
    steps: steps.length > 0
      ? steps.map((s) => ({ ...s, instruction: s.instruction || 'See video tutorial.' }))
      : [NO_STEPS],
    tags,
  };
  return { ...withoutUndefined(fields), updatedAt: serverTimestamp() };
}

export function createFirestoreCloud(db: Firestore): CloudStore {
  const guideRef = (id: string) => doc(db, GUIDES, id);
  const photosOf = (accountId: string, guideId: string) =>
    getDocsFromServer(
      query(collection(db, GUIDES, guideId, 'images'), where('ownerId', '==', accountId))
    );

  /** Reads the current revision, or reports a conflict if the guide isn't at `expected`. */
  async function checkRevision(id: string, expected: string) {
    let found = '';
    try {
      found = isoOf((await getDocFromServer(guideRef(id))).data()?.updatedAt);
    } catch (error) {
      // The rules refuse to read a guide that doesn't exist.
      if (translate(error).kind !== 'refused') {throw error;}
    }
    if (found !== expected) {throw new CloudError('conflict');}
  }

  async function revisionOf(id: string): Promise<string> {
    return isoOf((await getDocFromServer(guideRef(id))).data()?.updatedAt);
  }

  async function savePhotos(accountId: string, guide: PaintingGuide) {
    const existing = new Map(
      (await photosOf(accountId, guide.id)).docs.map((d) => [d.id, d])
    );
    for (const [sortOrder, img] of guide.finishedImages.entries()) {
      const ref = doc(db, GUIDES, guide.id, 'images', img.id);
      const old = existing.get(img.id);
      existing.delete(img.id);
      if (old && old.data().dataUrl === img.dataUrl) {
        const data = old.data();
        const changed =
          data.caption !== img.caption ||
          data.angle !== img.angle ||
          data.timestamp !== img.timestamp ||
          data.sortOrder !== sortOrder;
        if (changed) {
          await updateDoc(ref, {
            caption: img.caption,
            angle: img.angle ?? deleteField(),
            timestamp: img.timestamp ?? deleteField(),
            sortOrder,
          });
        }
        continue;
      }
      if (old) {await deleteDoc(ref);}
      await setDoc(ref, {
        ...withoutUndefined({ ...img, id: undefined }),
        ownerId: accountId,
        guideId: guide.id,
        sortOrder,
        createdAt: serverTimestamp(),
      });
    }
    for (const gone of existing.values()) {await deleteDoc(gone.ref);}
  }

  async function load(accountId: string, snap: QueryDocumentSnapshot): Promise<PaintingGuide> {
    const data = snap.data();
    const photos = (await photosOf(accountId, snap.id)).docs
      .map((d): DocumentData => ({ ...d.data(), id: d.id }))
      .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
    const { paints = [], steps = [] } = data as StoredLists;
    const guide = cleanGuide({
      ...data,
      id: snap.id,
      paints: paints.filter((p) => p.id !== NO_PAINTS.id),
      steps: steps.filter(
        (s) => s.title !== NO_STEPS.title || s.instruction !== NO_STEPS.instruction
      ),
      finishedImages: photos,
      createdAt: isoOf(data.createdAt),
      updatedAt: isoOf(data.updatedAt),
    });
    if (!guide) {throw new CloudError('other', `Cloud guide ${snap.id} could not be read.`);}
    return guide;
  }

  return {
    list: (accountId) =>
      translated(async () => {
        const refs: Array<CloudGuideRef> = [];
        let last: QueryDocumentSnapshot | undefined;
        for (;;) {
          // Always from the server: a cached list would look like deleted guides.
          const page: Array<QueryDocumentSnapshot> = (
            await getDocsFromServer(
              query(
                collection(db, GUIDES),
                where('ownerId', '==', accountId),
                ...(last ? [startAfter(last)] : []),
                limit(PAGE_SIZE)
              )
            )
          ).docs;
          for (const snap of page) {
            refs.push({
              id: snap.id,
              revision: isoOf(snap.data().updatedAt),
              load: () => translated(() => load(accountId, snap)),
            });
          }
          if (page.length < PAGE_SIZE) {return refs;}
          last = page.at(-1);
        }
      }),

    create: (accountId, guide) =>
      translated(async () => {
        try {
          await setDoc(guideRef(guide.id), {
            ...toFields(guide),
            ownerId: accountId,
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          if (translate(error).kind !== 'refused') {throw error;}
          // Readable means it is already in this account; otherwise the refusal stands.
          await getDocFromServer(guideRef(guide.id));
          throw new CloudError('conflict');
        }
        return revisionOf(guide.id);
      }),

    save: (accountId, guide, expected) =>
      translated(async () => {
        await checkRevision(guide.id, expected);
        // Photos first: the guide's new revision then tells other devices everything is there.
        await savePhotos(accountId, guide);
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(guideRef(guide.id));
          if (isoOf(snap.data()?.updatedAt) !== expected) {throw new CloudError('conflict');}
          const fields = toFields(guide);
          // An update keeps whatever it doesn't mention, so a cleared field must be removed.
          for (const key of OPTIONAL) {
            if (!(key in fields) && snap.data()?.[key] !== undefined) {fields[key] = deleteField();}
          }
          tx.update(guideRef(guide.id), fields);
        });
        return revisionOf(guide.id);
      }),

    remove: (accountId, guideId, expected) =>
      translated(async () => {
        await checkRevision(guideId, expected);
        for (const photo of (await photosOf(accountId, guideId)).docs) {
          await deleteDoc(photo.ref);
        }
        await deleteDoc(guideRef(guideId));
      }),
  };
}
