import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Film,
  Folder,
  FolderOpen,
  FolderTree,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import type {
  DriveFileItem,
  ExtractionJob,
  PaintingGuide,
  SavedRootFolder,
} from '../types/paintingGuide';
import {
  DriveAuthError,
  DrivePermissionError,
  fetchGrantedDriveScopes,
  listVideosRecursivelyInFolder,
  type GrantedDriveScopes,
  type RecursiveFolderScanProgress,
} from '../services/driveApi';
import { pickDriveFolder, pickDriveVideos } from '../services/googlePicker';
import {
  loadPickedDriveVideos,
  loadRootPaintingFolder,
  loadScannedFolderVideos,
  savePickedDriveVideos,
  saveRootPaintingFolder,
  saveScannedFolderVideos,
} from '../services/storageService';
import { formatBytes, formatDurationMs } from '../utils/guideDb';

interface DriveVideosViewProps {
  accessToken: string | null;
  existingGuides: PaintingGuide[];
  jobs: ExtractionJob[];
  onAnalyzeDriveVideos: (
    videos: DriveFileItem[],
    folderPath: string,
    instructorHint: string
  ) => void;
  onAnalyzeLocalVideos: (files: File[], instructorHint: string) => void;
  onOpenGuideById: (guideId: string) => void;
  onAuthExpired: () => void;
  onReconnectDrive: (forceConsent?: boolean) => void;
  keepScreenAwake: boolean;
  onToggleKeepScreenAwake: (enabled: boolean) => void;
  wakeLockActive: boolean;
  wakeLockBlocked: boolean;
}

export function DriveVideosView({
  accessToken,
  existingGuides,
  jobs,
  onAnalyzeDriveVideos,
  onAnalyzeLocalVideos,
  onOpenGuideById,
  onAuthExpired,
  onReconnectDrive,
  keepScreenAwake,
  onToggleKeepScreenAwake,
  wakeLockActive,
  wakeLockBlocked,
}: DriveVideosViewProps) {
  const [grantedScopes, setGrantedScopes] = useState<GrantedDriveScopes | null>(
    null
  );
  const [checkingScopes, setCheckingScopes] = useState(false);
  const [rootFolder, setRootFolder] = useState<SavedRootFolder | null>(() =>
    loadRootPaintingFolder()
  );
  const [scannedVideos, setScannedVideos] = useState<DriveFileItem[]>(() =>
    loadScannedFolderVideos()
  );
  const [pickedVideos, setPickedVideos] = useState<DriveFileItem[]>(() =>
    loadPickedDriveVideos()
  );
  const [foldersScannedCount, setFoldersScannedCount] = useState<number>(0);
  const [scanTruncated, setScanTruncated] = useState(false);
  const [scanProgress, setScanProgress] =
    useState<RecursiveFolderScanProgress | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [instructorHint, setInstructorHint] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isScanning, setIsScanning] = useState(false);
  const [isOpeningPicker, setIsOpeningPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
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

  const filteredVideos = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return allVideos;
    return allVideos.filter((v) => {
      const hay = `${v.name} ${v.folderPath || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allVideos, searchInput]);

  const extractedByDriveId = useMemo(() => {
    const map = new Map<string, PaintingGuide>();
    for (const guide of existingGuides) {
      if (guide.sourceVideo.driveFileId) {
        map.set(guide.sourceVideo.driveFileId, guide);
      }
    }
    return map;
  }, [existingGuides]);

  const unextractedFilteredVideos = useMemo(
    () => filteredVideos.filter((v) => !extractedByDriveId.has(v.id)),
    [filteredVideos, extractedByDriveId]
  );

  useEffect(() => {
    savePickedDriveVideos(pickedVideos);
  }, [pickedVideos]);

  useEffect(() => {
    saveScannedFolderVideos(scannedVideos);
  }, [scannedVideos]);

  // Step 1: Verify granted Drive scopes on the current token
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
        if (cancelled) return;
        setGrantedScopes(scopes);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof DriveAuthError) {
          onAuthExpired();
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingScopes(false);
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

  const runRecursiveScan = async (
    folder: SavedRootFolder,
    tokenOverride?: string
  ) => {
    const activeToken = tokenOverride || accessToken;
    if (!activeToken) {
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
        activeToken,
        folder.id,
        folder.name,
        {
          onProgress: (progress) => setScanProgress(progress),
          signal: controller.signal,
        }
      );

      if (controller.signal.aborted) return;

      setScannedVideos(
        result.videos.map((v) => ({
          ...v,
          isAppAuthorized: true,
        }))
      );
      setFoldersScannedCount(result.foldersScanned);
      setScanTruncated(result.truncated);
      setSelectedIds(new Set());
      lastScannedKeyRef.current = `${activeToken}::${folder.id}`;
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof DriveAuthError) {
        onAuthExpired();
        return;
      }
      if (err instanceof DrivePermissionError) {
        setError(err.message);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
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
    void runRecursiveScan(rootFolder, accessToken);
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
        await runRecursiveScan(folder, accessToken);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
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
    setSelectedIds(new Set());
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
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const item of picked) next.add(item.id);
          return next;
        });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not open Google Drive video picker.'
      );
    } finally {
      setIsOpeningPicker(false);
    }
  };

  const toggleSelectVideo = (videoId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (
      filteredVideos.length > 0 &&
      filteredVideos.every((v) => selectedIds.has(v.id))
    ) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredVideos.map((v) => v.id)));
    }
  };

  const selectAllUnextracted = () => {
    setSelectedIds(new Set(unextractedFilteredVideos.map((v) => v.id)));
  };

  const handleExtractSelected = () => {
    if (!accessToken) {
      onReconnectDrive(false);
      return;
    }
    const selectedVideos = allVideos.filter((v) => selectedIds.has(v.id));
    if (selectedVideos.length === 0) return;
    onAnalyzeDriveVideos(
      selectedVideos,
      rootFolder?.name || 'Google Drive',
      instructorHint.trim()
    );
    setSelectedIds(new Set());
  };

  const handleLocalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    onAnalyzeLocalVideos(files, instructorHint.trim());
    e.target.value = '';
  };

  const allFilteredSelected =
    filteredVideos.length > 0 &&
    filteredVideos.every((v) => selectedIds.has(v.id));

  return (
    <div className="space-y-6">
      {/* Root Painting Folder Control Card */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FolderTree
                className="w-4 h-4 text-[#1D4ED8] shrink-0"
                aria-hidden="true"
              />
              <span>Root Painting Folder (Includes All Subfolders)</span>
            </div>
            {rootFolder ? (
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                  <Folder className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  {rootFolder.name}
                </span>
                <span className="text-slate-400">·</span>
                <span>
                  {scannedVideos.length}{' '}
                  {scannedVideos.length === 1 ? 'video' : 'videos'}
                  {foldersScannedCount > 0
                    ? ` across ${foldersScannedCount} ${
                        foldersScannedCount === 1 ? 'folder' : 'folders'
                      }`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={handleClearRootFolder}
                  aria-label="Clear saved root folder"
                  className="inline-flex items-center gap-0.5 text-slate-500 hover:text-red-600 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                Choose your main miniature painting folder in Google Drive.
                Brushwork Codex will automatically scan that folder and every
                subfolder inside it—ignoring the rest of your Drive.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isOpeningPicker || checkingScopes || isScanning}
              onClick={handleChooseRootFolder}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {isOpeningPicker ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderOpen className="w-3.5 h-3.5" />
              )}
              {rootFolder ? 'Change Painting Folder' : 'Choose Painting Folder'}
            </button>
            <button
              type="button"
              disabled={isOpeningPicker || checkingScopes}
              onClick={handlePickIndividualVideos}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Film className="w-3.5 h-3.5" />
              Pick Individual Videos
            </button>
          </div>
        </div>

        {/* Search, Instructor Hint & Actions */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            <div>
              <label
                htmlFor="drive-video-search"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Filter Videos or Subfolders
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="drive-video-search"
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search filename or subfolder name..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="instructor-hint-input"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Optional Instructor Name Hint
              </label>
              <input
                id="instructor-hint-input"
                type="text"
                value={instructorHint}
                onChange={(e) => setInstructorHint(e.target.value)}
                placeholder="e.g. Duncan Rhodes, Artis Opus, Zumikito"
                className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,.mkv,.avi,.mov"
              multiple
              onChange={handleLocalFileChange}
              className="hidden"
              aria-label="Upload local painting videos to analyze"
            />
            <input
              ref={(el) => {
                folderInputRef.current = el;
                // Not in React's typings; makes the picker choose a whole folder (incl. subfolders).
                el?.setAttribute('webkitdirectory', '');
              }}
              type="file"
              multiple
              onChange={handleLocalFileChange}
              className="hidden"
              aria-label="Choose a local folder of painting videos to analyze"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Analyze Local Videos
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Analyze Local Folder
            </button>
            {rootFolder && (
              <button
                type="button"
                onClick={() => runRecursiveScan(rootFolder)}
                disabled={isScanning || !accessToken || missingReadonlyScope}
                aria-label="Rescan painting folder and subfolders"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`}
                />
                Rescan Subfolders
              </button>
            )}
            {unextractedFilteredVideos.length > 0 && selectedIds.size === 0 && (
              <button
                type="button"
                onClick={selectAllUnextracted}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
              >
                Select Unextracted ({unextractedFilteredVideos.length})
              </button>
            )}
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={handleExtractSelected}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Extract Selected ({selectedIds.size})
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Live Extraction Queue */}
      {jobs.length > 0 && (
        <section
          aria-label="Video extraction queue"
          className="bg-white border border-slate-200 rounded-lg overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              Extraction Queue
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={keepScreenAwake}
                  onChange={(e) => onToggleKeepScreenAwake(e.target.checked)}
                  className="rounded border-slate-300 text-[#1D4ED8] focus:ring-[#1D4ED8]"
                />
                <Sun
                  className={`w-3.5 h-3.5 ${
                    wakeLockActive ? 'text-amber-500' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span>Keep screen awake</span>
              </label>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {jobs.filter((j) => j.status === 'completed').length}/
                {jobs.length} complete
              </span>
            </div>
          </div>
          {keepScreenAwake &&
            wakeLockBlocked &&
            jobs.some(
              (j) =>
                j.status === 'queued' ||
                j.status === 'downloading' ||
                j.status === 'analyzing'
            ) && (
              <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
                Your browser blocked automatic screen wake lock (this can happen
                inside embedded previews or Low Power Mode). Open the app
                directly in Chrome or Safari to keep your phone awake while
                extracting.
              </div>
            )}
          <ul className="divide-y divide-slate-100">
            {jobs.map((job) => (
              <li
                key={job.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {job.status === 'completed' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : job.status === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  ) : (
                    <Loader2 className="w-4 h-4 text-[#1D4ED8] animate-spin shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">
                      {job.fileName}
                    </p>
                    <p
                      className={`text-xs ${
                        job.status === 'error'
                          ? 'text-red-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {job.error || job.message}
                    </p>
                  </div>
                </div>
                {job.status === 'completed' && job.guideId && (
                  <button
                    type="button"
                    onClick={() => onOpenGuideById(job.guideId!)}
                    className="px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                  >
                    Open Extracted Guide
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Main Drive Videos Panel */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {!accessToken && allVideos.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FolderTree
              className="w-8 h-8 text-slate-400 mx-auto"
              aria-hidden="true"
            />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              Connect Google Drive to scan your painting folder
            </h3>
            <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
              Your guide library stays signed in automatically. Click below to
              connect Google Drive and scan your painting folder and all its
              subfolders, or use <strong>Analyze Local Video</strong> above.
            </p>
            <button
              type="button"
              onClick={() => onReconnectDrive(false)}
              className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md"
            >
              Connect Google Drive
            </button>
          </div>
        ) : checkingScopes ? (
          <div className="px-6 py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#1D4ED8]" />
            <span>Checking Google Drive permissions...</span>
          </div>
        ) : missingReadonlyScope ? (
          <div className="px-6 py-10 max-w-2xl mx-auto text-center space-y-4">
            <div className="w-11 h-11 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
              <ShieldAlert
                className="w-5 h-5 text-amber-600"
                aria-hidden="true"
              />
            </div>
            <div className="space-y-2">
              <h3 className="text-base font-bold text-slate-900">
                Grant read-only Drive permission to scan subfolders
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Your current Google sign-in does not include the read-only Drive
                permission yet. Sign in once and check the Google Drive
                read-only box so Brushwork Codex can scan your chosen painting
                folder and all subfolders automatically.
              </p>
            </div>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onReconnectDrive(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors"
              >
                Sign in &amp; Enable Folder Scanning
              </button>
            </div>
          </div>
        ) : error ? (
          <div className="p-6 flex items-start gap-3 text-sm text-red-800 bg-red-50/70">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="flex-1 space-y-2">
              <p className="font-semibold">
                {error.includes('drive.googleapis.com') ||
                error.includes('accessNotConfigured')
                  ? 'Google Drive API needs to be enabled in your Google Cloud project'
                  : 'Unable to scan Google Drive folder'}
              </p>
              <p className="text-xs text-red-700 leading-relaxed break-words">
                {error}
              </p>
              {(error.includes('drive.googleapis.com') ||
                error.includes('accessNotConfigured')) && (
                <div className="p-3 rounded-md bg-white border border-red-200 text-xs text-slate-700 space-y-2">
                  <p className="font-semibold text-slate-900">
                    One-time setup (takes ~1 minute):
                  </p>
                  <p>
                    Open both links below, click <strong>Enable</strong>, wait
                    about 30 seconds for Google to activate them, then click{' '}
                    <strong>Retry</strong>:
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <a
                      href="https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=168273700045"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md"
                    >
                      <span>1. Enable Google Drive API</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href="https://console.developers.google.com/apis/api/picker.googleapis.com/overview?project=168273700045"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md"
                    >
                      <span>2. Enable Google Picker API</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              )}
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleChooseRootFolder}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md"
                >
                  Choose Painting Folder
                </button>
                <button
                  type="button"
                  onClick={() => onReconnectDrive(true)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Re-sign in
                </button>
                {rootFolder && (
                  <button
                    type="button"
                    onClick={() => runRecursiveScan(rootFolder)}
                    className="px-3 py-1.5 text-xs font-semibold text-red-800 bg-white border border-red-300 rounded-md hover:bg-red-50"
                  >
                    Retry Scan
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : isScanning && allVideos.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#1D4ED8] mx-auto" />
            <p className="text-sm font-medium text-slate-900">
              Scanning {rootFolder?.name || 'painting folder'} and subfolders...
            </p>
            {scanProgress && (
              <p className="text-xs text-slate-500">
                {scanProgress.foldersScanned}{' '}
                {scanProgress.foldersScanned === 1 ? 'folder' : 'folders'}{' '}
                checked · {scanProgress.videosFound}{' '}
                {scanProgress.videosFound === 1 ? 'video' : 'videos'} found
                {scanProgress.currentFolder
                  ? ` (${scanProgress.currentFolder})`
                  : ''}
              </p>
            )}
          </div>
        ) : allVideos.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FolderTree
              className="w-8 h-8 text-slate-400 mx-auto"
              aria-hidden="true"
            />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              {rootFolder
                ? `No videos found inside "${rootFolder.name}"`
                : 'No painting folder selected yet'}
            </h3>
            <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
              {rootFolder
                ? 'Choose a different root folder containing your tutorial videos, or upload a local video from your computer.'
                : 'Click Choose Painting Folder to pick your main miniature painting folder. Every subfolder and tutorial video inside it will load automatically.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleChooseRootFolder}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md"
              >
                <FolderOpen className="w-4 h-4" />
                {rootFolder
                  ? 'Choose Different Folder'
                  : 'Choose Painting Folder'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                <Upload className="w-4 h-4" />
                Analyze Local Video
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            {isScanning && scanProgress && (
              <div className="px-5 py-2.5 bg-blue-50/70 border-b border-blue-200 flex items-center gap-2 text-xs text-blue-950">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4ED8] shrink-0" />
                <span className="truncate">
                  Scanning subfolders... {scanProgress.foldersScanned} folders
                  checked · {scanProgress.videosFound} videos found (
                  {scanProgress.currentFolder})
                </span>
              </div>
            )}

            {!accessToken && (
              <div className="px-5 py-3 bg-blue-50/80 border-b border-blue-200 flex flex-wrap items-center justify-between gap-3 text-xs text-blue-950">
                <span>
                  Your saved folder videos are listed below. Reconnect Google
                  Drive to extract guides or rescan for new subfolder videos.
                </span>
                <button
                  type="button"
                  onClick={() => onReconnectDrive(false)}
                  className="px-3 py-1.5 font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap"
                >
                  Reconnect Google Drive
                </button>
              </div>
            )}

            {scanTruncated && (
              <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
                Stopped after scanning 200 subfolders. Choose a more specific
                painting folder if you need deeper nesting.
              </div>
            )}

            {filteredVideos.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-600">
                No videos match &ldquo;{searchInput}&rdquo;. Clear the search
                box to see all {allVideos.length} videos.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 pl-5 pr-2 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all visible videos"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAll}
                        className="rounded border-slate-300 text-[#1D4ED8] focus:ring-[#1D4ED8]"
                      />
                    </th>
                    <th className="py-2.5 px-3">Video &amp; Subfolder</th>
                    <th className="py-2.5 px-3 text-right">Duration</th>
                    <th className="py-2.5 px-3 text-right">Size</th>
                    <th className="py-2.5 px-3">Guide Status</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredVideos.map((video) => {
                    const existingGuide = extractedByDriveId.get(video.id);
                    const isRunning = jobs.some(
                      (j) =>
                        j.fileId === video.id &&
                        (j.status === 'queued' ||
                          j.status === 'downloading' ||
                          j.status === 'analyzing')
                    );

                    return (
                      <tr key={video.id} className="hover:bg-slate-50/80">
                        <td className="py-3 pl-5 pr-2">
                          <input
                            type="checkbox"
                            aria-label={`Select video ${video.name}`}
                            checked={selectedIds.has(video.id)}
                            onChange={() => toggleSelectVideo(video.id)}
                            className="rounded border-slate-300 text-[#1D4ED8] focus:ring-[#1D4ED8]"
                          />
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <Film
                              className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate max-w-md">
                                {video.name}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                                {video.folderPath && (
                                  <span className="inline-flex items-center gap-1 truncate max-w-md">
                                    <Folder
                                      className="w-3 h-3 text-slate-400 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span className="truncate">
                                      {video.folderPath}
                                    </span>
                                  </span>
                                )}
                                {video.webViewLink && (
                                  <a
                                    href={video.webViewLink}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 hover:text-[#1D4ED8] whitespace-nowrap"
                                  >
                                    <span>Preview</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {formatDurationMs(
                            video.videoMediaMetadata?.durationMillis
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {formatBytes(video.size)}
                        </td>
                        <td className="py-3 px-3 text-xs">
                          {existingGuide ? (
                            <button
                              type="button"
                              onClick={() => onOpenGuideById(existingGuide.id)}
                              className="font-medium text-emerald-700 hover:underline whitespace-nowrap"
                            >
                              Extracted · View Guide
                            </button>
                          ) : (
                            <span className="text-slate-500 whitespace-nowrap">
                              Not extracted
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right">
                          {!accessToken ? (
                            <button
                              type="button"
                              onClick={() => onReconnectDrive(false)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
                            >
                              Connect to Extract
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isRunning}
                              onClick={() =>
                                onAnalyzeDriveVideos(
                                  [video],
                                  video.folderPath ||
                                    rootFolder?.name ||
                                    'Google Drive',
                                  instructorHint.trim()
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                            >
                              {isRunning ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  Analyzing...
                                </>
                              ) : existingGuide ? (
                                'Re-extract'
                              ) : (
                                'Extract Guide'
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
