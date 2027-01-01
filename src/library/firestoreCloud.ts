// KEEP IN STEP: steppedCloud.ts is a stand-in for this file that the every-refusal test runs
// the library against. When what is read, written or deleted here changes, or the order,
// change steppedCloud.ts in the same commit.
// The cloud seam over Firestore. Must satisfy firestore.rules: listed fields
// only, server timestamps, and photos only under a guide that already exists.
import { collection, deleteField, doc, getDocFromServer, getDocsFromServer, limit, query, runTransaction, serverTimestamp, startAfter, Timestamp, where } from 'firebase/firestore';
import type { DocumentData, Firestore, QueryDocumentSnapshot, Transaction } from 'firebase/firestore';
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

/**
 * How long one request may take. The SDK itself never gives up on a write: with the
 * connection to the cloud blocked or stalled it waits for ever, and so would the sync.
 */
const ANSWER_WITHIN_MS = 120_000;

/** The work, or a 'slow' failure if the cloud has not answered in time. */
export function inTime<T>(work: Promise<T>, within = ANSWER_WITHIN_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new CloudError('slow', 'The cloud did not answer in time.')), within);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** How many of a guide's photos are sent at the same time. */
const PHOTOS_AT_ONCE = 4;
/**
 * How many documents one request deletes. Few, because the rules look up the guide for each
 * photo deleted, and a request may make only twenty such look-ups.
 */
const DELETES_AT_ONCE = 8;

/** Does the work for every item, at most `atOnce` of them at a time. The first failure stops the rest from starting. */
export async function inTurns<T>(items: Array<T>, atOnce: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < items.length) {
      const item = items[next];
      next += 1;
      try {
        await work(item);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, worker));
}

/**
 * A short mark of a guide's photos: which they are, in what order, and what is written
 * under each. Two guides with the same mark have the same photos in the cloud. The
 * picture itself is marked by its length and a sample of it, which is enough: a photo
 * keeps its id only while it is the same picture.
 */
export function photosMark(photos: PaintingGuide['finishedImages']): string {
  return JSON.stringify(
    photos.map((photo) => {
      const { dataUrl, ...rest } = photo;
      let sample = '';
      const stride = Math.max(1, Math.floor(dataUrl.length / 64));
      for (let at = 0; at < dataUrl.length; at += stride) {sample += dataUrl[at];}
      return [rest, dataUrl.length, sample, dataUrl.slice(-32)];
    })
  );
}

/** A short number for a long text: two texts that differ give, all but certainly, different numbers. */
function shortMark(text: string): string {
  let [h1, h2] = [3_735_928_559, 1_103_547_991];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2_654_435_761);
    h2 = Math.imul(h2 ^ code, 1_597_334_677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2_246_822_507) ^ Math.imul(h2 ^ (h2 >>> 13), 3_266_489_909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2_246_822_507) ^ Math.imul(h1 ^ (h1 >>> 13), 3_266_489_909);
  return `${text.length}.${(h2 >>> 0).toString(36)}${(h1 >>> 0).toString(36)}`;
}

/**
 * Where the marks of photos known to be in the cloud are kept between visits. Without it
 * every reload forgot them, and the first save of each guide afterwards (one step ticked
 * off at the bench) read all its photos back from the cloud to see that none had changed.
 */
export interface PhotosMemory {
  load(): Array<[string, { revision: string; mark: string }]>;
  save(entries: Array<[string, { revision: string; mark: string }]>): void;
}

/** The most guides whose photos are remembered. */
const MOST_REMEMBERED = 2000;

const hasNewer = (guide: PaintingGuide) => guide.progress !== undefined || Boolean(guide.collections?.length);

export function createFirestoreCloud(db: Firestore, memory?: PhotosMemory): CloudStore {
  /**
   * Every write goes this way: sent at once and answered at once, taken or refused.
   *
   * An ordinary write (setDoc, a batch) that the cloud refuses for its limit is not handed
   * back as a failure. Firestore's client keeps it in a queue in the page's memory and
   * goes on sending it for as long as the page is open, so a write given up on in the
   * morning could go through at midnight, with midnight's time on it, long after the
   * guide had been changed. That cost guides their photos. Sent like this, a write that
   * is refused is refused, and nothing is left behind to land later.
   */
  const write = (changes: (tx: Transaction) => void): Promise<void> =>
    inTime(
      runTransaction(
        db,
        async (tx) => {
          changes(tx);
        },
        { maxAttempts: 1 }
      )
    );
  const guideRef = (id: string) => doc(db, GUIDES, id);
  const photosOf = (accountId: string, guideId: string) =>
    inTime(
      getDocsFromServer(
        query(collection(db, GUIDES, guideId, 'images'), where('ownerId', '==', accountId))
      )
    );
  /**
   * True once the cloud has refused a guide with its newer fields and taken it without
   * them: its rules were published before the app had painting progress and collections,
   * and nothing publishes rules again but the owner. Those fields then stay on the device.
   */
  let olderRules = false;
  const fieldsOf = (guide: PaintingGuide): DocumentData => {
    const fields = toFields(guide);
    if (olderRules) {
      for (const key of OPTIONAL) {delete fields[key];}
    }
    return fields;
  };
  /** Runs a write; if it is refused and the guide has newer fields, once more without them. */
  async function withOlderRules(guide: PaintingGuide, write: () => Promise<void>): Promise<void> {
    try {
      await write();
    } catch (error) {
      if (olderRules || !hasNewer(guide) || translate(error).kind !== 'refused') {throw error;}
      olderRules = true;
      try {
        await write();
      } catch {
        // Refused either way: it was something else, and the first refusal is the one to report.
        olderRules = false;
        throw error;
      }
    }
  }

  /** Reads the current revision, or reports a conflict if the guide isn't at `expected`. */
  async function checkRevision(id: string, expected: string) {
    let found = '';
    try {
      found = isoOf((await inTime(getDocFromServer(guideRef(id)))).data()?.updatedAt);
    } catch (error) {
      // The rules refuse to read a guide that doesn't exist.
      if (translate(error).kind !== 'refused') {throw error;}
    }
    if (found !== expected) {throw new CloudError('conflict');}
  }

  async function revisionOf(id: string): Promise<string> {
    return isoOf((await inTime(getDocFromServer(guideRef(id)))).data()?.updatedAt);
  }

  /**
   * The photos each guide had in the cloud when this device last sent or fetched it, and
   * the revision that was. Sending a guide used to fetch every one of its photos back, to
   * see which had changed: megabytes, to tick off one step. While the cloud's copy is
   * still at that revision and the photos here are the same, nothing about them needs
   * asking or sending.
   */
  const known = new Map<string, { revision: string; mark: string }>();
  try {
    for (const [id, entry] of memory?.load() ?? []) {
      if (typeof id === 'string' && typeof entry?.revision === 'string' && typeof entry.mark === 'string') {known.set(id, entry);}
    }
  } catch {
    // Nothing remembered: photos are asked about once, as before.
  }
  const remember = () => {
    try {
      memory?.save([...known].slice(-MOST_REMEMBERED));
    } catch {
      // Not kept between visits; it still holds for this one.
    }
  };
  const photosAt = {
    set(id: string, at: { revision: string; mark: string }) {
      // Last in, so the guides most lately touched are the ones kept when there are too many.
      known.delete(id);
      known.set(id, { revision: at.revision, mark: shortMark(at.mark) });
      remember();
    },
    delete(id: string) {
      if (known.delete(id)) {remember();}
    },
  };
  const photosUnchanged = (guide: PaintingGuide, revision: string) => {
    const at = known.get(guide.id);
    return at !== undefined && at.revision === revision && at.mark === shortMark(photosMark(guide.finishedImages));
  };

  /** Adds the photos the cloud lacks. Returns whether the cloud holds photos this guide does not. */
  async function savePhotos(accountId: string, guide: PaintingGuide, removed: Array<string>): Promise<boolean> {
    const existing = new Map(
      (await photosOf(accountId, guide.id)).docs.map((d) => [d.id, d])
    );
    // Several at a time: a guide can have thirty, and one after another they take most of a minute.
    await inTurns(guide.finishedImages.map((img, sortOrder) => ({ img, sortOrder, old: existing.get(img.id) })), PHOTOS_AT_ONCE, async ({ img, sortOrder, old }) => {
      const ref = doc(db, GUIDES, guide.id, 'images', img.id);
      // A photo already there is left as it is, whatever size this device holds it at. It
      // used to be deleted and written again when the two differed (a preview here, the
      // full size there), and a refusal between the two left the cloud without it.
      if (old) {
        const data = old.data();
        const changed =
          data.caption !== img.caption ||
          data.angle !== img.angle ||
          data.timestamp !== img.timestamp ||
          data.sortOrder !== sortOrder;
        if (changed) {
          await write((tx) =>
            tx.update(ref, {
              caption: img.caption,
              angle: img.angle ?? deleteField(),
              timestamp: img.timestamp ?? deleteField(),
              sortOrder,
            })
          );
        }
        return;
      }
      await write((tx) =>
        tx.set(ref, {
          ...withoutUndefined({ ...img, id: undefined }),
          ownerId: accountId,
          guideId: guide.id,
          sortOrder,
          createdAt: serverTimestamp(),
        })
      );
    });
    const kept = new Set(guide.finishedImages.map((img) => img.id));
    const others = [...existing.values()].filter((photo) => !kept.has(photo.id));
    // Only what the owner took off the guide is deleted. Anything else the cloud has and
    // this copy lacks is a photo this device never fetched, and stays.
    const taken = new Set(removed);
    await inTurns(others.filter((photo) => taken.has(photo.id)), PHOTOS_AT_ONCE, (gone) => write((tx) => tx.delete(gone.ref)));
    return others.some((photo) => !taken.has(photo.id));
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
    photosAt.set(guide.id, { revision: isoOf(data.updatedAt), mark: photosMark(guide.finishedImages) });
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
            await inTime(
              getDocsFromServer(
                query(
                  collection(db, GUIDES),
                  where('ownerId', '==', accountId),
                  ...(last ? [startAfter(last)] : []),
                  limit(PAGE_SIZE)
                )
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
          await withOlderRules(guide, () =>
            write((tx) =>
              tx.set(guideRef(guide.id), {
                ...fieldsOf(guide),
                ownerId: accountId,
                createdAt: serverTimestamp(),
              })
            )
          );
        } catch (error) {
          if (translate(error).kind !== 'refused') {throw error;}
          // Readable means it is already in this account; otherwise the refusal stands.
          await inTime(getDocFromServer(guideRef(guide.id)));
          throw new CloudError('conflict');
        }
        return revisionOf(guide.id);
      }),

    save: (accountId, guide, expected, removedPhotos = []) =>
      translated(async () => {
        let morePhotos = false;
        // With the photos as the cloud already has them, the guide alone is sent; the
        // transaction below still refuses if another device got there first.
        if (removedPhotos.length > 0 || !photosUnchanged(guide, expected)) {
          await checkRevision(guide.id, expected);
          // Whatever happens next, the photos in the cloud are no longer known to be the old ones.
          photosAt.delete(guide.id);
          // Photos first: the guide's new revision then tells other devices everything is there.
          morePhotos = await savePhotos(accountId, guide, removedPhotos);
        }
        await withOlderRules(guide, () =>
          inTime(
            runTransaction(db, async (tx) => {
              const snap = await tx.get(guideRef(guide.id));
              if (isoOf(snap.data()?.updatedAt) !== expected) {throw new CloudError('conflict');}
              const fields = fieldsOf(guide);
              // An update keeps whatever it doesn't mention, so a cleared field must be removed.
              for (const key of OPTIONAL) {
                if (!(key in fields) && snap.data()?.[key] !== undefined) {fields[key] = deleteField();}
              }
              tx.update(guideRef(guide.id), fields);
            })
          )
        );
        const revision = await revisionOf(guide.id);
        // Not when the cloud holds more: this device is about to fetch them, and until then its own list is not the cloud's.
        if (!morePhotos) {photosAt.set(guide.id, { revision, mark: photosMark(guide.finishedImages) });}
        return { revision, morePhotos };
      }),

    remove: (accountId, guideId, expected) =>
      translated(async () => {
        await checkRevision(guideId, expected);
        photosAt.delete(guideId);
        // The guide and its photos go together, in as few requests as they fit in: one for most guides.
        const refs = [...(await photosOf(accountId, guideId)).docs.map((photo) => photo.ref), guideRef(guideId)];
        for (let start = 0; start < refs.length; start += DELETES_AT_ONCE) {
          await write((tx) => {
            for (const ref of refs.slice(start, start + DELETES_AT_ONCE)) {tx.delete(ref);}
          });
        }
      }),

    leftOut: () => (olderRules ? 'painting progress and collections' : null),
  };
}
