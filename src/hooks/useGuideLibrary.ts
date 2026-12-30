import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PaintingGuide, PaintingGuideDatabase } from '../types/paintingGuide';
import {
  applyRemoteGuides,
  cloudTaskKey,
  describeCloudOmissions,
  nextCloudTask,
  recordDeletion,
  recordUpload,
  withoutDeletedGuides,
} from '../utils/cloudSync';
import {
  createEmptyDatabase,
  deleteGuideFromDb,
  sanitizeGuide,
  upsertGuideInDb,
} from '../utils/guideDb';
import {
  loadUserDatabase,
  mergeDatabases,
  saveLocalDatabase,
  updateStoredDatabase,
} from '../services/storageService';
import {
  deleteGuideFromCloud,
  formatCloudSyncError,
  loadGuidesFromCloud,
  saveGuideToCloud,
} from '../services/cloudGuides';

interface CloudSession {
  uid: string;
  pulled: boolean;
  busy: boolean;
  /** Changes that failed; retried when back online or on the next visit. */
  failed: Set<string>;
}

type DbUpdate = (db: PaintingGuideDatabase) => PaintingGuideDatabase;

const EMPTY_DATABASE = createEmptyDatabase();

/**
 * Owns one account's guide library: loads and saves it on this device, and keeps it
 * in step with Firestore. Pass `undefined` until it is known who is signed in, and
 * `null` for a workspace without an account.
 */
export function useGuideLibrary(
  owner: string | null | undefined,
  notifyError: (message: string) => void
) {
  // Owner and data live in one state value so a library can never be saved under another account.
  const [loaded, setLoaded] = useState<{
    owner: string | null;
    db: PaintingGuideDatabase;
  } | null>(null);
  const [syncTick, setSyncTick] = useState(0);
  const sessionRef = useRef<CloudSession | null>(null);
  const ownerRef = useRef(owner);
  /** Changes made while this owner's library is still loading; null once it has loaded. */
  const pendingRef = useRef<Array<DbUpdate> | null>([]);
  const notifyRef = useRef(notifyError);
  useLayoutEffect(() => {
    ownerRef.current = owner;
    notifyRef.current = notifyError;
  });

  const isReady = loaded !== null && loaded.owner === owner;
  const db = isReady ? loaded.db : EMPTY_DATABASE;

  useEffect(() => {
    sessionRef.current = owner
      ? { uid: owner, pulled: false, busy: false, failed: new Set() }
      : null;
    pendingRef.current = [];
    if (owner === undefined) {return;}
    let cancelled = false;
    void loadUserDatabase(owner).then((stored) => {
      if (cancelled) {return;}
      const pending = pendingRef.current ?? [];
      pendingRef.current = null;
      setLoaded({
        owner,
        db: pending.reduce((current, update) => update(current), stored),
      });
    });
    return () => {
      cancelled = true;
      // Never show or save a stale copy if this owner comes back.
      setLoaded(null);
    };
  }, [owner]);

  useEffect(() => {
    if (loaded) {void saveLocalDatabase(loaded.db, loaded.owner);}
  }, [loaded]);

  const updateDb = useCallback(
    (update: DbUpdate) => {
      if (owner === undefined) {return;}
      if (ownerRef.current !== owner) {
        // Work that outlived its account (e.g. an extraction) still belongs to that account.
        void updateStoredDatabase(owner, update);
        return;
      }
      if (pendingRef.current) {
        pendingRef.current.push(update);
        return;
      }
      setLoaded((prev) =>
        prev && prev.owner === owner ? { owner, db: update(prev.db) } : prev
      );
    },
    [owner]
  );

  useEffect(() => {
    const retry = () => {
      sessionRef.current?.failed.clear();
      setSyncTick((n) => n + 1);
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);

  // Runs one cloud step at a time; each result changes `loaded`, which starts the next step.
  useEffect(() => {
    const session = sessionRef.current;
    if (!loaded || !session || session.uid !== loaded.owner || session.busy) {return;}
    const { uid } = session;
    const task = session.pulled ? nextCloudTask(loaded.db, session.failed) : null;
    if (session.pulled && !task) {return;}

    const runStep = async () => {
      if (!task) {
        const remoteGuides = await loadGuidesFromCloud(uid);
        session.pulled = true;
        updateDb((prev) => applyRemoteGuides(prev, remoteGuides));
        return;
      }
      try {
        if (task.type === 'delete') {
          await deleteGuideFromCloud(uid, task.guideId);
          updateDb((prev) => recordDeletion(prev, task.guideId, 'done'));
        } else {
          const remoteUpdatedAt = await saveGuideToCloud(uid, task.guide);
          updateDb((prev) => recordUpload(prev, task.guide, remoteUpdatedAt));
          const omitted = describeCloudOmissions(task.guide);
          if (omitted) {
            notifyRef.current(
              `"${task.guide.title}" is too large to sync fully: ${omitted} will stay on this device only.`
            );
          }
        }
      } catch (error) {
        session.failed.add(cloudTaskKey(task));
        throw error;
      }
    };

    session.busy = true;
    let failedStep = false;
    void runStep()
      .catch((error: unknown) => {
        failedStep = true;
        if (sessionRef.current === session) {
          notifyRef.current(formatCloudSyncError(error));
        }
      })
      .finally(() => {
        session.busy = false;
        // Pick up edits made during the step. A failed first load waits for the next edit instead.
        if (!failedStep || session.pulled) {setSyncTick((n) => n + 1);}
      });
  }, [loaded, syncTick, updateDb]);

  /** Adds or replaces a guide. Returns the cleaned guide that was stored. */
  const saveGuide = useCallback(
    (guide: PaintingGuide): PaintingGuide => {
      const clean = sanitizeGuide(guide);
      updateDb((prev) => upsertGuideInDb(prev, clean));
      return clean;
    },
    [updateDb]
  );

  const removeGuide = useCallback(
    (guideId: string) => updateDb((prev) => deleteGuideFromDb(prev, guideId)),
    [updateDb]
  );

  /**
   * Merges guides from a backup file or Drive. `restoreDeleted` is for when the user asked
   * for them; otherwise guides they have deleted stay deleted.
   */
  const mergeIn = useCallback(
    (incoming: PaintingGuideDatabase, { restoreDeleted }: { restoreDeleted: boolean }) =>
      updateDb((prev) =>
        mergeDatabases(
          prev,
          restoreDeleted ? incoming : withoutDeletedGuides(incoming, prev)
        )
      ),
    [updateDb]
  );

  const setDriveSyncFileId = useCallback(
    (fileId: string) => updateDb((prev) => ({ ...prev, driveSyncFileId: fileId })),
    [updateDb]
  );

  return { db, isReady, saveGuide, removeGuide, mergeIn, setDriveSyncFileId };
}
