import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PaintingGuideDatabase } from '../types/paintingGuide';
import {
  applyRemoteGuides,
  cloudTaskKey,
  describeCloudOmissions,
  nextCloudTask,
  recordDeletion,
  recordUpload,
} from '../utils/cloudSync';
import { createEmptyDatabase } from '../utils/guideDb';
import {
  loadUserDatabase,
  saveLocalDatabase,
  updateStoredDatabase,
} from '../services/storageService';
import {
  deleteGuideFromFirestore,
  formatFirestoreUserMessage,
  loadGuidesFromFirestore,
  saveGuideToFirestore,
} from '../services/firestoreGuides';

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
    if (owner === undefined) {return;}
    let cancelled = false;
    void loadUserDatabase(owner).then((stored) => {
      if (!cancelled) {setLoaded({ owner, db: stored });}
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
        const remoteGuides = await loadGuidesFromFirestore(uid);
        session.pulled = true;
        updateDb((prev) => applyRemoteGuides(prev, remoteGuides));
        return;
      }
      try {
        if (task.type === 'delete') {
          await deleteGuideFromFirestore(uid, task.guideId);
          updateDb((prev) => recordDeletion(prev, task.guideId, 'done'));
        } else {
          const remoteUpdatedAt = await saveGuideToFirestore(uid, task.guide);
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
          notifyRef.current(formatFirestoreUserMessage(error));
        }
      })
      .finally(() => {
        session.busy = false;
        // Pick up edits made during the step. A failed first load waits for the next edit instead.
        if (!failedStep || session.pulled) {setSyncTick((n) => n + 1);}
      });
  }, [loaded, syncTick, updateDb]);

  return { db, isReady, updateDb };
}
