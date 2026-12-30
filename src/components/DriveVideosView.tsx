import { useMemo, useRef, useState } from 'react';
import {
  Film,
  Folder,
  FolderOpen,
  FolderTree,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import type {
  DriveFileItem,
  ExtractionJob,
  PaintingGuide,
} from '../types/paintingGuide';
import { useDriveVideos } from '../hooks/useDriveVideos';
import { DriveErrorPanel } from './driveVideos/DriveErrorPanel';
import { DriveVideoTable } from './driveVideos/DriveVideoTable';
import { ExtractionQueue } from './driveVideos/ExtractionQueue';

interface DriveVideosViewProps {
  accessToken: string | null;
  existingGuides: Array<PaintingGuide>;
  jobs: Array<ExtractionJob>;
  onAnalyzeDriveVideos: (
    videos: Array<DriveFileItem>,
    folderPath: string,
    instructorHint: string
  ) => void;
  onAnalyzeLocalVideo: (file: File, instructorHint: string) => void;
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
  onAnalyzeLocalVideo,
  onOpenGuideById,
  onAuthExpired,
  onReconnectDrive,
  keepScreenAwake,
  onToggleKeepScreenAwake,
  wakeLockActive,
  wakeLockBlocked,
}: DriveVideosViewProps) {
  const [searchInput, setSearchInput] = useState('');
  const [instructorHint, setInstructorHint] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const {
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
  } = useDriveVideos({
    accessToken,
    onAuthExpired,
    onReconnectDrive,
    onVideosReplaced: () => setSelectedIds(new Set()),
    onVideosPicked: (ids) => setSelectedIds((prev) => new Set([...prev, ...ids])),
  });

  const filteredVideos = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) {return allVideos;}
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

  const toggleSelectVideo = (videoId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) {next.delete(videoId);}
      else {next.add(videoId);}
      return next;
    });
  };

  const allFilteredSelected =
    filteredVideos.length > 0 &&
    filteredVideos.every((v) => selectedIds.has(v.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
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
    if (selectedVideos.length === 0) {return;}
    onAnalyzeDriveVideos(
      selectedVideos,
      rootFolder?.name || 'Google Drive',
      instructorHint.trim()
    );
    setSelectedIds(new Set());
  };

  const handleLocalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {return;}
    onAnalyzeLocalVideo(file, instructorHint.trim());
    e.target.value = '';
  };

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
              accept="video/*"
              onChange={handleLocalFileChange}
              className="hidden"
              aria-label="Upload a local painting video to analyze"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Analyze Local Video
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
        <ExtractionQueue
          jobs={jobs}
          onOpenGuideById={onOpenGuideById}
          keepScreenAwake={keepScreenAwake}
          onToggleKeepScreenAwake={onToggleKeepScreenAwake}
          wakeLockActive={wakeLockActive}
          wakeLockBlocked={wakeLockBlocked}
        />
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
          <DriveErrorPanel
            error={error}
            onChooseFolder={handleChooseRootFolder}
            onSignInAgain={() => onReconnectDrive(true)}
            onRetry={rootFolder ? () => runRecursiveScan(rootFolder) : undefined}
          />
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
              <DriveVideoTable
                videos={filteredVideos}
                jobs={jobs}
                extractedByDriveId={extractedByDriveId}
                selectedIds={selectedIds}
                allSelected={allFilteredSelected}
                onToggle={toggleSelectVideo}
                onToggleAll={toggleSelectAll}
                canExtract={Boolean(accessToken)}
                onExtract={(video) =>
                  onAnalyzeDriveVideos(
                    [video],
                    video.folderPath || rootFolder?.name || 'Google Drive',
                    instructorHint.trim()
                  )
                }
                onReconnectDrive={() => onReconnectDrive(false)}
                onOpenGuideById={onOpenGuideById}
              />
            )}
          </div>
        )}
      </section>
    </div>
  );
}
