// Pure rules for keeping the on-device library and Firestore in step.
//
// Each guide that has been synced has a record of the local and remote versions
// that matched at that moment. Comparing against the record tells us which side
// changed, so "missing in the cloud" can mean either "new here" (no record) or
// "deleted on another device" (record present).
import type {
  CloudSyncState,
  FinishedModelImage,
  PaintingGuide,
  PaintingGuideDatabase,
} from '../types/paintingGuide';

/** Must stay within the bounds enforced by firestore.rules. */
export const CLOUD_LIMITS = {
  paints: 50,
  steps: 60,
  images: 10,
  imageChars: 450_000,
};

export type CloudTask =
  | { type: 'delete'; guideId: string }
  | { type: 'upload'; guide: PaintingGuide };

function syncStateOf(db: PaintingGuideDatabase): CloudSyncState {
  return db.cloudSync ?? { records: {}, deletions: {} };
}

function omit<T>(map: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = map;
  return rest;
}

function hasUnsyncedEdits(state: CloudSyncState, guide: PaintingGuide): boolean {
  const record = state.records[guide.id];
  return !record || record.localUpdatedAt !== guide.updatedAt;
}

/** Photos too large for the cloud are shrunk on upload, so only the count is limited here. */
export function splitImagesForCloud(images: Array<FinishedModelImage>): {
  stored: Array<FinishedModelImage>;
  omitted: Array<FinishedModelImage>;
} {
  return {
    stored: images.slice(0, CLOUD_LIMITS.images),
    omitted: images.slice(CLOUD_LIMITS.images),
  };
}

function countLabel(n: number, noun: string): Array<string> {
  return n > 0 ? [`${n} ${noun}${n === 1 ? '' : 's'}`] : [];
}

/** What the cloud copy of this guide cannot hold, e.g. "3 paints and 1 photo"; null if it all fits. */
export function describeCloudOmissions(guide: PaintingGuide): string | null {
  const parts = [
    ...countLabel(guide.paints.length - CLOUD_LIMITS.paints, 'paint'),
    ...countLabel(guide.steps.length - CLOUD_LIMITS.steps, 'step'),
    ...countLabel(splitImagesForCloud(guide.finishedImages).omitted.length, 'photo'),
  ];
  return parts.length > 0 ? parts.join(' and ') : null;
}

/** Takes the remote version, keeping local content the cloud copy leaves out or shrinks. */
function takeRemote(local: PaintingGuide, remote: PaintingGuide): PaintingGuide {
  const localImages = new Map(local.finishedImages.map((img) => [img.id, img]));
  const remoteImageIds = new Set(remote.finishedImages.map((img) => img.id));
  return {
    ...remote,
    paints: [...remote.paints, ...local.paints.slice(CLOUD_LIMITS.paints)],
    steps: [...remote.steps, ...local.steps.slice(CLOUD_LIMITS.steps)].map(
      (step, idx) => ({ ...step, stepNumber: idx + 1 })
    ),
    finishedImages: [
      // A photo's pixels never change after upload, so the local original is at least as good.
      ...remote.finishedImages.map((img) => ({
        ...img,
        dataUrl: localImages.get(img.id)?.dataUrl ?? img.dataUrl,
      })),
      ...splitImagesForCloud(local.finishedImages).omitted.filter(
        (img) => !remoteImageIds.has(img.id)
      ),
    ],
  };
}

/** Folds a complete listing of the user's cloud guides into the local library. */
export function applyRemoteGuides(
  db: PaintingGuideDatabase,
  remoteGuides: Array<PaintingGuide>
): PaintingGuideDatabase {
  const state = syncStateOf(db);
  const records: CloudSyncState['records'] = {};
  const deletions = { ...state.deletions };
  const remoteById = new Map(remoteGuides.map((g) => [g.id, g]));
  const guides: Array<PaintingGuide> = [];

  for (const id of Object.keys(deletions)) {
    if (!remoteById.has(id)) {deletions[id] = 'done';}
  }

  const accept = (guide: PaintingGuide) => {
    guides.push(guide);
    records[guide.id] = {
      localUpdatedAt: guide.updatedAt,
      remoteUpdatedAt: guide.updatedAt,
    };
  };

  for (const local of db.guides) {
    const remote = remoteById.get(local.id);
    remoteById.delete(local.id);
    const record = state.records[local.id];
    const edited = hasUnsyncedEdits(state, local);

    if (!remote) {
      if (record && !edited) {
        deletions[local.id] = 'done'; // deleted on another device
      } else {
        guides.push(local); // new here, or edited since it was deleted elsewhere
      }
    } else if (record?.remoteUpdatedAt === remote.updatedAt) {
      guides.push(local);
      records[local.id] = record;
    } else if (
      !edited ||
      Date.parse(remote.updatedAt) >= Date.parse(local.updatedAt)
    ) {
      accept(takeRemote(local, remote));
    } else {
      guides.push(local); // no record, so it is uploaded next
    }
  }

  for (const remote of remoteById.values()) {
    if (deletions[remote.id] === 'pending') {continue;}
    delete deletions[remote.id];
    accept(remote);
  }

  guides.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  return { ...db, guides, cloudSync: { records, deletions } };
}

/** The next change to send to the cloud, skipping any in `failed` (see cloudTaskKey). */
export function nextCloudTask(
  db: PaintingGuideDatabase,
  failed: ReadonlySet<string>
): CloudTask | null {
  const state = syncStateOf(db);
  const localIds = new Set(db.guides.map((g) => g.id));
  const tasks: Array<CloudTask> = [
    ...Object.keys(state.deletions)
      .filter((id) => state.deletions[id] === 'pending' && !localIds.has(id))
      .map((guideId) => ({ type: 'delete' as const, guideId })),
    ...db.guides
      .filter((guide) => hasUnsyncedEdits(state, guide))
      .map((guide) => ({ type: 'upload' as const, guide })),
  ];
  return tasks.find((task) => !failed.has(cloudTaskKey(task))) ?? null;
}

export function cloudTaskKey(task: CloudTask): string {
  return task.type === 'delete'
    ? `delete:${task.guideId}`
    : `upload:${task.guide.id}:${task.guide.updatedAt}`;
}

export function recordUpload(
  db: PaintingGuideDatabase,
  uploaded: PaintingGuide,
  remoteUpdatedAt: string
): PaintingGuideDatabase {
  const state = syncStateOf(db);
  return {
    ...db,
    cloudSync: {
      records: {
        ...state.records,
        // If the guide was edited mid-upload its updatedAt no longer matches, so it is sent again.
        [uploaded.id]: { localUpdatedAt: uploaded.updatedAt, remoteUpdatedAt },
      },
      deletions: omit(state.deletions, uploaded.id),
    },
  };
}

/** Marks a guide deleted: 'pending' until the cloud copy is gone, then 'done'. */
export function recordDeletion(
  db: PaintingGuideDatabase,
  guideId: string,
  status: 'pending' | 'done'
): PaintingGuideDatabase {
  const state = syncStateOf(db);
  return {
    ...db,
    cloudSync: {
      records: omit(state.records, guideId),
      deletions: { ...state.deletions, [guideId]: status },
    },
  };
}

/** Drops guides the user has deleted, so a background restore cannot bring them back. */
export function withoutDeletedGuides(
  incoming: PaintingGuideDatabase,
  db: PaintingGuideDatabase
): PaintingGuideDatabase {
  const { deletions } = syncStateOf(db);
  return {
    ...incoming,
    guides: incoming.guides.filter((g) => !(g.id in deletions)),
  };
}
