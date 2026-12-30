import { useCallback, useEffect, useRef, useState } from 'react';
import type { PaintingGuide, PaintingGuideDatabase } from '../types/paintingGuide';
import {
  loadIndexedDbDatabase,
  loadLocalDatabase,
  mergeDatabases,
  saveLocalDatabase,
} from '../services/storageService';
import {
  deleteGuideFromCloud,
  formatCloudSyncError,
  loadGuidesFromCloud,
  saveGuideToCloud,
} from '../services/cloudGuides';
import { deleteGuideFromDb, sanitizeGuide, upsertGuideInDb } from '../utils/guideDb';

/**
 * The guide library: kept in memory, mirrored to this browser (localStorage +
 * IndexedDB), and synced with the signed-in user's cloud library.
 */
export function useGuideLibrary(uid: string | undefined, onSyncError: (message: string) => void) {
  const [db, setDb] = useState<PaintingGuideDatabase>(() => loadLocalDatabase());
  const [isHydrated, setIsHydrated] = useState(false);
  const onSyncErrorRef = useRef(onSyncError);
  useEffect(() => {
    onSyncErrorRef.current = onSyncError;
  }, [onSyncError]);

  // IndexedDB holds the full-size photos that may not fit in localStorage.
  useEffect(() => {
    let cancelled = false;
    void loadIndexedDbDatabase()
      .then((idbDb) => {
        if (cancelled) {return;}
        if (idbDb && idbDb.guides.length > 0) {
          setDb((prev) => mergeDatabases(prev, idbDb));
        }
      })
      .finally(() => {
        if (!cancelled) {setIsHydrated(true);}
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isHydrated) {return;}
    saveLocalDatabase(db);
  }, [db, isHydrated]);

  // On sign-in: pull the cloud library in, and push up anything that only exists here.
  useEffect(() => {
    if (!uid || !isHydrated) {return;}
    let cancelled = false;

    const syncCloudGuides = async () => {
      try {
        const [remoteGuides, idbDb] = await Promise.all([
          loadGuidesFromCloud(uid),
          loadIndexedDbDatabase(),
        ]);
        if (cancelled) {return;}
        const localBaseline = idbDb
          ? mergeDatabases(loadLocalDatabase(), idbDb)
          : loadLocalDatabase();
        const remoteIds = new Set(remoteGuides.map((g) => g.id));
        const localOnlyGuides = localBaseline.guides.filter(
          (g) => !remoteIds.has(g.id)
        );

        if (remoteGuides.length > 0) {
          setDb((prev) =>
            mergeDatabases(prev, {
              schemaVersion: prev.schemaVersion,
              updatedAt: new Date().toISOString(),
              guides: remoteGuides,
            })
          );
        }

        for (const localGuide of localOnlyGuides) {
          if (cancelled) {break;}
          await saveGuideToCloud(uid, localGuide);
        }
      } catch (error) {
        if (!cancelled) {
          onSyncErrorRef.current(formatCloudSyncError(error));
        }
      }
    };

    void syncCloudGuides();
    return () => {
      cancelled = true;
    };
  }, [uid, isHydrated]);

  const pushToCloud = useCallback(
    (guide: PaintingGuide) => {
      if (!uid) {return;}
      void saveGuideToCloud(uid, guide).catch((error: unknown) => {
        onSyncErrorRef.current(formatCloudSyncError(error));
      });
    },
    [uid]
  );

  /** Adds or replaces a guide here and in the cloud. Returns the cleaned guide that was stored. */
  const saveGuide = useCallback(
    (guide: PaintingGuide): PaintingGuide => {
      const clean = sanitizeGuide(guide);
      setDb((prev) => upsertGuideInDb(prev, clean));
      pushToCloud(clean);
      return clean;
    },
    [pushToCloud]
  );

  /** Removes a guide here and in the cloud. Resolves false if the cloud delete failed. */
  const removeGuide = useCallback(
    async (guideId: string): Promise<boolean> => {
      setDb((prev) => deleteGuideFromDb(prev, guideId));
      if (!uid) {return true;}
      try {
        await deleteGuideFromCloud(uid, guideId);
        return true;
      } catch (error) {
        onSyncErrorRef.current(formatCloudSyncError(error));
        return false;
      }
    },
    [uid]
  );

  /** Merges guides from a backup file or Drive; `pushGuides` also uploads them to the cloud. */
  const mergeIn = useCallback(
    (incoming: PaintingGuideDatabase, pushGuides = false) => {
      setDb((prev) => mergeDatabases(prev, incoming));
      if (pushGuides) {incoming.guides.forEach(pushToCloud);}
    },
    [pushToCloud]
  );

  const setDriveSyncFileId = useCallback((fileId: string) => {
    setDb((prev) => ({ ...prev, driveSyncFileId: fileId }));
  }, []);

  return { db, saveGuide, removeGuide, mergeIn, setDriveSyncFileId };
}
