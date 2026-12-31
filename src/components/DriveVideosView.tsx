import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, Film } from 'lucide-react';
import type { DriveFileItem, PaintingGuide, SavedRootFolder } from '../types/paintingGuide';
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
import { isPdfFile } from '../utils/extractionQueue';
import { readDroppedFiles } from '../utils/droppedFiles';
import { addPdfFiles, addVideoFiles, countRedoable, countWithGuides } from '../utils/videoPicks';
import {
  buildLibrary,
  inTab,
  isInQueue,
  matchesSearch,
  statusOf,
} from '../utils/videoLibrary';
import { isMissingKeyError } from '../utils/keyTrouble';
import { openDeviceFile } from '../services/deviceFolders';
import type { DeviceFolder } from '../services/deviceFolders';
import type { DeviceFolders } from '../hooks/useDeviceFolders';
import { getServerInfo } from '../services/analysisMode';
import type { LocalModelInfo } from '../services/analysisMode';
import type { ExtractionQueue } from '../hooks/useExtractionQueue';
import { DeviceSection } from './addVideos/DeviceSection';
import { DriveCard } from './addVideos/DriveCard';
import { FolderList } from './addVideos/FolderList';
import { LeftOverCard } from './addVideos/LeftOverCard';
import { MakeGuidesBar } from './addVideos/MakeGuidesBar';
import { EMPTY_DRAFT } from './addVideos/draft';
import type { GuideRequest, VideoDraft } from './addVideos/draft';
import { quietButton, secondaryButton } from './addVideos/styles';
import { ExtractionQueuePanel } from './ExtractionQueuePanel';
import { Presence } from './Presence';

interface DriveVideosViewProps {
  accessToken: string | null;
  existingGuides: Array<PaintingGuide>;
  draft: VideoDraft;
  onDraftChange: React.Dispatch<React.SetStateAction<VideoDraft>>;
  /** Returns false when the videos could not be queued yet, so the picks should stay. */
  onMakeGuides: (request: GuideRequest) => boolean;
  /** The folders on this device. Held by the app, so a watched folder is watched from every page. */
  device: DeviceFolders;
  queue: ExtractionQueue;
  onOpenGeminiKey: () => void;
  onOpenGuideById: (guideId: string) => void;
  onAuthExpired: () => void;
  onReconnectDrive: (forceConsent?: boolean) => void;
  keepScreenAwake: boolean;
  onToggleKeepScreenAwake: (enabled: boolean) => void;
  wakeLockActive: boolean;
  wakeLockBlocked: boolean;
}

const isDrivePdf = (v: DriveFileItem) => isPdfFile({ type: v.mimeType, name: v.name });

interface DriveProblem {
  title: string;
  message: string;
  retry: 'scan' | 'folder' | 'videos';
}

export function DriveVideosView({
  accessToken,
  existingGuides,
  draft,
  onDraftChange,
  onMakeGuides,
  device,
  queue,
  onOpenGeminiKey,
  onOpenGuideById,
  onAuthExpired,
  onReconnectDrive,
  keepScreenAwake,
  onToggleKeepScreenAwake,
  wakeLockActive,
  wakeLockBlocked,
}: DriveVideosViewProps) {
  // The local app may have a model on this computer to fall back on; say so where guides are made.
  const [localModel, setLocalModel] = useState<LocalModelInfo | null>(null);
  const [isLocalApp, setIsLocalApp] = useState(false);
  /** Without a server, the Gemini key is one the owner enters in this browser. */
  const [keyLivesHere, setKeyLivesHere] = useState(false);
  useEffect(() => {
    void getServerInfo().then((info) => {
      setLocalModel(info.localModel);
      setIsLocalApp(info.local);
      setKeyLivesHere(!info.available);
    });
  }, []);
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
  /** Set while a scan is running. */
  const [scanProgress, setScanProgress] =
    useState<RecursiveFolderScanProgress | null>(null);
  const [isOpeningPicker, setIsOpeningPicker] = useState(false);
  const [problem, setProblem] = useState<DriveProblem | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [isOpeningFiles, setIsOpeningFiles] = useState(false);
  const [isDropTarget, setIsDropTarget] = useState(false);

  const queueRef = useRef<HTMLDivElement | null>(null);
  const scanAbortRef = useRef<AbortController | null>(null);
  const lastScannedKeyRef = useRef<string | null>(null);

  const missingReadonlyScope = Boolean(
    grantedScopes && grantedScopes.verified && !grantedScopes.hasDriveReadonly
  );

  // Merge videos from root folder recursive scan + any manually picked videos
  const allVideos = useMemo(() => {
    const scannedIds = new Set(scannedVideos.map((v) => v.id));
    return [...scannedVideos, ...pickedVideos.filter((v) => !scannedIds.has(v.id))];
  }, [scannedVideos, pickedVideos]);

  // Everything in the collection, from this device and from Drive, with each one's state.
  const rows = useMemo(
    () =>
      buildLibrary(allVideos, rootFolder?.name, device.folders).map((item) => ({
        item,
        status: statusOf(item, existingGuides, queue.jobs),
      })),
    [allVideos, rootFolder?.name, device.folders, existingGuides, queue.jobs]
  );

  const selectedRows = useMemo(
    () => rows.filter((row) => draft.selectedIds.has(row.item.key) && !isInQueue(row.status.state)),
    [rows, draft.selectedIds]
  );
  const hiddenCount = useMemo(
    () =>
      selectedRows.filter(
        (row) => !inTab(row.status.state, draft.tab) || !matchesSearch(row.item, draft.search)
      ).length,
    [selectedRows, draft.tab, draft.search]
  );
  const waitingForKey = rows.filter(
    (row) => row.status.state === 'failed' && isMissingKeyError(row.status.job?.error)
  ).length;
  const pickedFiles = useMemo(() => [...draft.files, ...draft.pdfs], [draft.files, draft.pdfs]);
  const withGuideCount =
    selectedRows.filter((row) => row.status.guide).length +
    countWithGuides([], pickedFiles, existingGuides);
  const redoCount =
    selectedRows.filter((row) => !row.item.isPdf && row.status.state === 'backup').length +
    countRedoable([], draft.files, existingGuides);
  const selectedCount = selectedRows.length + pickedFiles.length;
  const selectedPdfCount = draft.pdfs.length + selectedRows.filter((row) => row.item.isPdf).length;
  const selectedBytes =
    selectedRows.reduce((sum, row) => sum + (row.item.sizeBytes ?? 0), 0) +
    pickedFiles.reduce((sum, file) => sum + file.size, 0);
  const drivePdfCount = scannedVideos.filter(isDrivePdf).length;

  const updateDraft = (patch: Partial<VideoDraft>) => {
    onDraftChange((prev) => ({ ...prev, ...patch }));
  };

  useEffect(() => {
    savePickedDriveVideos(pickedVideos);
  }, [pickedVideos]);

  useEffect(() => {
    saveScannedFolderVideos(scannedVideos);
  }, [scannedVideos]);

  useEffect(() => {
    let cancelled = false;
    if (!accessToken) {
      setGrantedScopes(null);
      setCheckingScopes(false);
      setProblem(null);
      lastScannedKeyRef.current = null;
      return;
    }

    setCheckingScopes(true);
    setProblem(null);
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

    setProblem(null);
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
      lastScannedKeyRef.current = `${accessToken}::${folder.id}`;
    } catch (error_) {
      if (controller.signal.aborted) {return;}
      if (error_ instanceof DriveAuthError) {
        onAuthExpired();
        return;
      }
      setProblem({
        title: `Could not look through “${folder.name}”`,
        message: error_ instanceof Error ? error_.message : 'Google Drive did not respond.',
        retry: 'scan',
      });
    } finally {
      if (!controller.signal.aborted) {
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
    setProblem(null);
    try {
      const folder = await pickDriveFolder(accessToken);
      if (folder) {
        setRootFolder(folder);
        saveRootPaintingFolder(folder);
        await runRecursiveScan(folder);
      }
    } catch (error_) {
      setProblem({
        title: 'Could not open your Drive folders',
        message: error_ instanceof Error ? error_.message : 'Google’s folder picker did not load.',
        retry: 'folder',
      });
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
    setScanProgress(null);
    setProblem(null);
    lastScannedKeyRef.current = null;
  };

  const selectVideos = (videoIds: Array<string>, selected: boolean) => {
    onDraftChange((prev) => {
      const next = new Set(prev.selectedIds);
      for (const id of videoIds) {
        if (selected) {next.add(id);}
        else {next.delete(id);}
      }
      return { ...prev, selectedIds: next };
    });
  };

  const handlePickIndividualVideos = async () => {
    if (!accessToken) {
      onReconnectDrive(false);
      return;
    }
    setIsOpeningPicker(true);
    setProblem(null);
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
        selectVideos(picked.map((v) => v.id), true);
      }
    } catch (error_) {
      setProblem({
        title: 'Could not open your Drive videos',
        message: error_ instanceof Error ? error_.message : 'Google’s video picker did not load.',
        retry: 'videos',
      });
    } finally {
      setIsOpeningPicker(false);
    }
  };

  /** Sorts whatever was chosen or dropped into videos and PDFs for this batch. */
  const handleAddFiles = (chosen: Array<File>) => {
    const found = addVideoFiles([], chosen).length + addPdfFiles([], chosen).length;
    setLocalNotice(found > 0 ? null : 'No videos or PDFs found in what you chose.');
    onDraftChange((prev) => ({
      ...prev,
      files: addVideoFiles(prev.files, chosen),
      pdfs: addPdfFiles(prev.pdfs, chosen),
    }));
  };

  /** Nothing is selected for the owner: with hundreds of videos, the folder rows do the choosing. */
  const handleFolderAdded = (folder: DeviceFolder) => {
    setLocalNotice(folder.entries.length > 0 ? null : `No videos or PDFs found in “${folder.name}”.`);
  };

  const handleFolderRemoved = (folder: DeviceFolder) => {
    onDraftChange((prev) => ({
      ...prev,
      selectedIds: new Set([...prev.selectedIds].filter((key) => !key.startsWith(`device:${folder.id}:`))),
    }));
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDropTarget(false);
    try {
      handleAddFiles(await readDroppedFiles(e.dataTransfer));
    } catch {
      setLocalNotice('Those files could not be read. Try choosing them with the buttons above.');
    }
  };

  const clearPicks = () => {
    updateDraft({
      selectedIds: EMPTY_DRAFT.selectedIds,
      files: EMPTY_DRAFT.files,
      pdfs: EMPTY_DRAFT.pdfs,
      instructor: '',
      includeExisting: false,
      // A start time is for the batch it was set for, not the next one too.
      startAt: '',
    });
  };

  /** `withoutDrive` leaves the Drive videos selected and makes the rest, for when Drive is not connected. */
  const handleMakeGuides = async (withoutDrive = false) => {
    // A video counted as done through its other copy is left out, as its own copy would be.
    const held = withoutDrive ? selectedRows.flatMap(({ item }) => (item.drive ? [item.key] : [])) : [];
    const wanted = selectedRows.filter(
      ({ item, status }) =>
        !(withoutDrive && item.drive) &&
        (draft.includeExisting ||
          !status.guide ||
          (draft.redoBackups && status.state === 'backup' && !item.isPdf))
    );
    const opened: Array<{ file: File; isPdf: boolean }> = [];
    const unopened: Array<string> = [];
    setIsOpeningFiles(true);
    try {
      for (const { item } of wanted) {
        if (!item.device) {continue;}
        const folder = device.folders.find((f) => f.id === item.device?.folderId);
        const file = folder ? await openDeviceFile(folder, item.device.path) : 'missing';
        if (typeof file === 'string') {unopened.push(item.key);}
        else {opened.push({ file, isPdf: item.isPdf });}
      }
    } finally {
      setIsOpeningFiles(false);
    }
    setLocalNotice(
      unopened.length > 0
        ? `${unopened.length} ${
            unopened.length === 1 ? 'file' : 'files'
          } on this device could not be opened and ${
            unopened.length === 1 ? 'is' : 'are'
          } still selected. Allow access to the folder, or check it has not moved.`
        : null
    );
    const request: GuideRequest = {
      videos: wanted.flatMap(({ item }) => item.drive ?? []),
      files: [...draft.files, ...opened.flatMap((o) => (o.isPdf ? [] : [o.file]))],
      pdfs: [...draft.pdfs, ...opened.flatMap((o) => (o.isPdf ? [o.file] : []))],
      instructorHint: draft.instructor.trim(),
      includeExisting: draft.includeExisting,
      repairGlare: draft.repairGlare,
      quickScan: draft.quickScan,
      startAt: draft.startAt,
      redoBackups: draft.redoBackups,
    };
    if (request.videos.length + request.files.length + request.pdfs.length === 0) {return;}
    if (!onMakeGuides(request)) {return;}
    clearPicks();
    selectVideos([...unopened, ...held], true);
    // The queue sits at the top of the page, usually out of sight from the list.
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      queueRef.current?.focus({ preventScroll: true });
    });
  };

  const retryProblem = () => {
    if (problem?.retry === 'videos') {void handlePickIndividualVideos();}
    else if (problem?.retry === 'scan' && rootFolder) {void runRecursiveScan(rootFolder);}
    else {void handleChooseRootFolder();}
  };

  const isDriveApiDisabled =
    problem !== null &&
    (problem.message.includes('drive.googleapis.com') ||
      problem.message.includes('accessNotConfigured'));

  return (
    <div
      className="space-y-6"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) {return;}
        e.preventDefault();
        setIsDropTarget(true);
      }}
      onDragLeave={(e) => {
        // Also fires when moving between elements inside the page.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {setIsDropTarget(false);}
      }}
      onDrop={handleDrop}
    >
      <LeftOverCard queue={queue} />

      <div ref={queueRef} tabIndex={-1} className="outline-none empty:hidden">
        <ExtractionQueuePanel
          queue={queue}
          onOpenGuideById={onOpenGuideById}
          onReconnectDrive={() => onReconnectDrive(false)}
          onOpenGeminiKey={onOpenGeminiKey}
          keepScreenAwake={keepScreenAwake}
          onToggleKeepScreenAwake={onToggleKeepScreenAwake}
          wakeLockActive={wakeLockActive}
          wakeLockBlocked={wakeLockBlocked}
        />
      </div>

      <div className="divide-y divide-slate-200 overflow-hidden rounded-md bg-surface stand">
        <DeviceSection
          device={device}
          isDropTarget={isDropTarget}
          notice={localNotice}
          isFirstStep={device.folders.length === 0 && !rootFolder}
          onFolderAdded={handleFolderAdded}
          onFolderRemoved={handleFolderRemoved}
          onAddFiles={handleAddFiles}
          onNotice={setLocalNotice}
        />
        <DriveCard
          isConnected={Boolean(accessToken)}
          isChecking={checkingScopes}
          needsPermission={missingReadonlyScope}
          isPickerOpen={isOpeningPicker}
          rootFolder={rootFolder}
          videoCount={scannedVideos.length - drivePdfCount}
          pdfCount={drivePdfCount}
          folderCount={foldersScannedCount}
          scan={scanProgress}
          onConnect={() => onReconnectDrive(false)}
          onGrantPermission={() => onReconnectDrive(true)}
          onChooseFolder={handleChooseRootFolder}
          onPickVideos={handlePickIndividualVideos}
          onRescan={() => {
            if (rootFolder) {void runRecursiveScan(rootFolder);}
          }}
          onForgetFolder={handleClearRootFolder}
        />
      </div>

      {/* Where files are dropped: a blank leaf waiting to be written on. Not on a phone, which cannot drag. */}
      <div
        aria-hidden="true"
        data-over={isDropTarget ? '' : undefined}
        className="drop-tray flex min-h-36 flex-col items-center justify-center gap-3 rounded-md px-6 py-8 text-center max-sm:hidden"
      >
        <Film className="size-8" aria-hidden="true" />
        <p className="text-base font-medium">
          {isDropTarget ? 'Drop to add these files.' : 'Drop videos and PDFs here to add them.'}
        </p>
      </div>

      {problem && (
        <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 p-5 text-sm text-red-900">
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{problem.title}</p>
            {isDriveApiDisabled ? (
              <>
                <p className="mt-1">
                  Google Drive is switched off for this app’s Google Cloud project. Open both
                  pages, press Enable on each, wait about 30 seconds, then try again.
                </p>
                <p className="mt-1 flex flex-wrap gap-x-5">
                  {(
                    [
                      ['drive.googleapis.com', 'Google Drive API'],
                      ['picker.googleapis.com', 'Google Picker API'],
                    ] as const
                  ).map(([api, label]) => (
                    <a
                      key={api}
                      href={`https://console.developers.google.com/apis/api/${api}/overview?project=168273700045`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 font-medium underline underline-offset-4"
                    >
                      {label}
                      <ExternalLink className="size-4" aria-hidden="true" />
                    </a>
                  ))}
                </p>
              </>
            ) : (
              <p className="mt-1 break-words">{problem.message}</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={retryProblem} className={secondaryButton}>
                Try again
              </button>
              <button type="button" onClick={() => onReconnectDrive(true)} className={quietButton}>
                Sign in to Google again
              </button>
            </div>
          </div>
        </div>
      )}

      {scanTruncated && (
        <p className="rounded-xl bg-amber-50 px-5 py-4 text-sm text-amber-900">
          Only the first 200 folders were checked. Choose a smaller folder if a video is missing.
        </p>
      )}

      {waitingForKey > 0 && (
        <div role="alert" className="stand flex flex-wrap items-center gap-x-5 gap-y-3 rounded-md bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <div className="min-w-0 flex-1 basis-72">
            <p className="font-semibold">
              {waitingForKey} {waitingForKey === 1 ? 'guide was' : 'guides were'} not made: there is no Gemini key
            </p>
            <p className="mt-0.5 leading-relaxed">
              {keyLivesHere
                ? 'Gemini reads the videos, and it needs your key. Enter it, then try these again.'
                : 'Gemini reads the videos, and it needs a key. Add GEMINI_API_KEY to the .env file in the app’s folder, start the app again, then try these again.'}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            {keyLivesHere && (
              <button type="button" onClick={onOpenGeminiKey} className={secondaryButton}>
                Enter Gemini key
              </button>
            )}
            <button type="button" onClick={() => queue.retryFailed()} className={secondaryButton}>
              Try them again
            </button>
          </div>
        </div>
      )}

      <FolderList
        rows={rows}
        tab={draft.tab}
        search={draft.search}
        selectedKeys={draft.selectedIds}
        pickedFiles={pickedFiles}
        onTabChange={(tab) => updateDraft({ tab })}
        onSearchChange={(search) => updateDraft({ search })}
        onSelect={selectVideos}
        onOpenGuide={onOpenGuideById}
        onRetry={(job) => queue.retryJob(job.id)}
        onRemovePicked={(file) =>
          updateDraft({
            files: draft.files.filter((f) => f !== file),
            pdfs: draft.pdfs.filter((f) => f !== file),
          })
        }
      />

      {allVideos.length === 0 && rootFolder && accessToken && !scanProgress && !checkingScopes && !problem && (
        <p className="py-10 text-center text-sm text-slate-600">
          There are no videos or PDFs in “{rootFolder.name}” on Drive. Choose a different folder, or add a folder from this device.
        </p>
      )}

      {rows.length === 0 && !rootFolder && device.loaded && device.folders.length === 0 && existingGuides.length === 0 && (
        <p className="py-10 text-center text-sm text-slate-600">
          Each video you add becomes a painting guide with its paints, steps and photos of the finished model. A PDF becomes one guide for each scheme inside it.
        </p>
      )}

      <Presence show={selectedCount > 0} exitMs={150}>
        <MakeGuidesBar
          selectedCount={selectedCount}
          pdfCount={selectedPdfCount}
          totalBytes={selectedBytes}
          hiddenCount={hiddenCount}
          isOpeningFiles={isOpeningFiles}
          withGuideCount={withGuideCount}
          redoCount={redoCount}
          redoBackups={draft.redoBackups}
          includeExisting={draft.includeExisting}
          repairGlare={draft.repairGlare}
          quickScan={draft.quickScan}
          localModel={localModel}
          driveNotice={selectedRows.some((row) => row.item.drive) ? (isLocalApp ? 'fetched-first' : 'an-hour') : null}
          instructor={draft.instructor}
          driveBlockedCount={accessToken ? 0 : selectedRows.filter((row) => row.item.drive).length}
          folderCount={new Set(selectedRows.map((row) => `${row.item.source}:${row.item.folder}`)).size}
          onIncludeExistingChange={(includeExisting) => updateDraft({ includeExisting })}
          onRedoBackupsChange={(redoBackups) => updateDraft({ redoBackups })}
          onRepairGlareChange={(repairGlare) => updateDraft({ repairGlare })}
          onQuickScanChange={(quickScan) => updateDraft({ quickScan })}
          startAt={draft.startAt}
          onStartAtChange={(startAt) => updateDraft({ startAt })}
          onInstructorChange={(instructor) => updateDraft({ instructor })}
          onClear={clearPicks}
          onConnectDrive={() => onReconnectDrive(false)}
          onMakeGuides={() => void handleMakeGuides()}
          onMakeWithoutDrive={() => void handleMakeGuides(true)}
        />
      </Presence>
    </div>
  );
}
