import { useEffect, useMemo, useRef, useState } from 'react';
import type { DriveFileItem, SavedRootFolder } from '../types/paintingGuide';
import {
  DriveAuthError,
  fetchGrantedDriveScopes,
  listVideosRecursivelyInFolder,
} from '../services/driveApi';
import type { GrantedDriveScopes, RecursiveFolderScanProgress } from '../services/driveApi';
import { pickDriveFolder, pickDriveVideos } from '../services/googlePicker';
import {
  loadPickedDriveVideos,
  loadRootPaintingFolder,
  loadScannedFolderVideos,
  savePickedDriveVideos,
  saveRootPaintingFolder,
  saveScannedFolderVideos,
} from '../services/storageService';

interface DriveVideosOptions {
  accessToken: string | null;
  onAuthExpired: () => void;
  onReconnectDrive: (forceConsent?: boolean) => void;
  /** The scanned list changed wholesale, so any selection in it is stale. */
  onVideosReplaced: () => void;
  onVideosPicked: (videoIds: Array<string>) => void;
}

/** The user's Drive videos: the saved painting folder, its scan, and individual picks. */
export function useDriveVideos({
  accessToken,
  onAuthExpired,
  onReconnectDrive,
  onVideosReplaced,
  onVideosPicked,
}: DriveVideosOptions) {
  const [grantedScopes, setGrantedScopes] = useState<GrantedDriveScopes | null>(
    null
  );
  const [checkingScopes, setCheckingScopes] = useState(false);
  const [rootFolder, setRootFolder] = useState<SavedRootFolder | null>(() =>
    loadRootPaintingFolder()
  );
  const [scannedVideos, setScannedVideos] = useState<Array<DriveFileItem>>(() =>
    loadScannedFolderVideos()
  );
  const [pickedVideos, setPickedVideos] = useState<Array<DriveFileItem>>(() =>
    loadPickedDriveVideos()
  );
  const [foldersScannedCount, setFoldersScannedCount] = useState<number>(0);
  const [scanTruncated, setScanTruncated] = useState(false);
  const [scanProgress, setScanProgress] =
    useState<RecursiveFolderScanProgress | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isOpeningPicker, setIsOpeningPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scanAbortRef = useRef<AbortController | null>(null);
  const lastScannedKeyRef = useRef<string | null>(null);

  const missingReadonlyScope = Boolean(
    grantedScopes && grantedScopes.verified && !grantedScopes.hasDriveReadonly
  );

  // Merge videos from root folder recursive scan + any manually picked videos
  const allVideos = useMemo(() => {
    const map = new Map<string, DriveFileItem>();
    for (const v of scannedVideos) {
      map.set(v.id, v);
    }
    for (const v of pickedVideos) {
      if (!map.has(v.id)) {
        map.set(v.id, v);
      }
    }
    return Array.from(map.values());
  }, [scannedVideos, pickedVideos]);

  useEffect(() => {
    savePickedDriveVideos(pickedVideos);
  }, [pickedVideos]);

  useEffect(() => {
    saveScannedFolderVideos(scannedVideos);
  }, [scannedVideos]);

  // Verify granted Drive scopes on the current token
  useEffect(() => {
    let cancelled = false;
    if (!accessToken) {
      setGrantedScopes(null);
      setCheckingScopes(false);
      setError(null);
      lastScannedKeyRef.current = null;
      return;
    }

    setCheckingScopes(true);
    setError(null);
    fetchGrantedDriveScopes(accessToken)
      .then((scopes) => {
        if (cancelled) {return;}
        setGrantedScopes(scopes);
      })
      .catch((error_: unknown) => {
        if (cancelled) {return;}
        if (error_ instanceof DriveAuthError) {
          onAuthExpired();
        }
      })
      .finally(() => {
        if (!cancelled) {setCheckingScopes(false);}
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  // Cleanup any in-flight scan on unmount
  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
    };
  }, []);

  const runRecursiveScan = async (folder: SavedRootFolder) => {
    if (!accessToken) {
      onReconnectDrive(false);
      return;
    }

    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;

    setIsScanning(true);
    setError(null);
    setScanTruncated(false);
    setScanProgress({
      foldersScanned: 0,
      videosFound: 0,
      currentFolder: folder.name,
    });

    try {
      const result = await listVideosRecursivelyInFolder(
        accessToken,
        folder.id,
        folder.name,
        {
          onProgress: (progress) => setScanProgress(progress),
          signal: controller.signal,
        }
      );

      if (controller.signal.aborted) {return;}

      setScannedVideos(
        result.videos.map((v) => ({
          ...v,
          isAppAuthorized: true,
        }))
      );
      setFoldersScannedCount(result.foldersScanned);
      setScanTruncated(result.truncated);
      onVideosReplaced();
      lastScannedKeyRef.current = `${accessToken}::${folder.id}`;
    } catch (error_) {
      if (controller.signal.aborted) {return;}
      if (error_ instanceof DriveAuthError) {
        onAuthExpired();
        return;
      }
      setError(
        error_ instanceof Error
          ? error_.message
          : 'Could not scan your painting folder in Google Drive.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setIsScanning(false);
        setScanProgress(null);
      }
    }
  };

  // Auto-scan the saved root painting folder whenever Drive is connected with readonly scope
  useEffect(() => {
    if (
      !accessToken ||
      checkingScopes ||
      !grantedScopes ||
      missingReadonlyScope ||
      !rootFolder
    ) {
      return;
    }
    const scanKey = `${accessToken}::${rootFolder.id}`;
    if (lastScannedKeyRef.current === scanKey) {
      return;
    }
    void runRecursiveScan(rootFolder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, checkingScopes, grantedScopes, missingReadonlyScope, rootFolder?.id]);

  const handleChooseRootFolder = async () => {
    if (!accessToken) {
      onReconnectDrive(false);
      return;
    }
    if (missingReadonlyScope) {
      onReconnectDrive(true);
      return;
    }

    setIsOpeningPicker(true);
    setError(null);
    try {
      const folder = await pickDriveFolder(accessToken);
      if (folder) {
        setRootFolder(folder);
        saveRootPaintingFolder(folder);
        await runRecursiveScan(folder);
      }
    } catch (error_) {
      setError(
        error_ instanceof Error
          ? error_.message
          : 'Could not open Google Drive folder picker.'
      );
    } finally {
      setIsOpeningPicker(false);
    }
  };

  const handleClearRootFolder = () => {
    scanAbortRef.current?.abort();
    setRootFolder(null);
    saveRootPaintingFolder(null);
    setScannedVideos([]);
    setFoldersScannedCount(0);
    setScanTruncated(false);
    onVideosReplaced();
    lastScannedKeyRef.current = null;
  };

  const handlePickIndividualVideos = async () => {
    if (!accessToken) {
      onReconnectDrive(false);
      return;
    }
    setIsOpeningPicker(true);
    setError(null);
    try {
      const picked = await pickDriveVideos(accessToken, rootFolder?.id);
      if (picked.length > 0) {
        setPickedVideos((prev) => {
          const map = new Map(prev.map((v) => [v.id, v]));
          for (const item of picked) {
            map.set(item.id, {
              ...item,
              folderPath: item.folderPath || 'Picked individually',
              isAppAuthorized: true,
            });
          }
          return Array.from(map.values());
        });
        onVideosPicked(picked.map((video) => video.id));
      }
    } catch (error_) {
      setError(
        error_ instanceof Error
          ? error_.message
          : 'Could not open Google Drive video picker.'
      );
    } finally {
      setIsOpeningPicker(false);
    }
  };

  return {
    allVideos,
    scannedVideos,
    rootFolder,
    checkingScopes,
    missingReadonlyScope,
    foldersScannedCount,
    scanTruncated,
    scanProgress,
    isScanning,
    isOpeningPicker,
    error,
    runRecursiveScan,
    handleChooseRootFolder,
    handleClearRootFolder,
    handlePickIndividualVideos,
  };
}
