import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ExternalLink } from 'lucide-react';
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
import { isActiveJob, isPdfFile } from '../utils/extractionQueue';
import { readDroppedFiles } from '../utils/droppedFiles';
import {
  addPdfFiles,
  addVideoFiles,
  countRedoable,
  countWithGuides,
  newestGuideByVideo,
  searchVideos,
  videosInTab,
} from '../utils/videoPicks';
import { getServerInfo } from '../services/analysisMode';
import type { LocalModelInfo } from '../services/analysisMode';
import type { ExtractionQueue } from '../hooks/useExtractionQueue';
import { isRedoCandidate } from '../utils/guideMaker';
import { DriveCard } from './addVideos/DriveCard';
import { LeftOverCard } from './addVideos/LeftOverCard';
import { LocalVideosCard } from './addVideos/LocalVideosCard';
import { MakeGuidesBar } from './addVideos/MakeGuidesBar';
import { PdfGuidesCard } from './addVideos/PdfGuidesCard';
import { VideoList } from './addVideos/VideoList';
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
  useEffect(() => {
    void getServerInfo().then((info) => setLocalModel(info.localModel));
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
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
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

  const guideByVideo = useMemo(() => newestGuideByVideo(existingGuides), [existingGuides]);
  const activeJobByVideo = useMemo(
    () => new Map(queue.jobs.filter(isActiveJob).map((j) => [j.fileId, j])),
    [queue.jobs]
  );

  const { byTab, shownVideos } = useMemo(() => {
    const matching = searchVideos(allVideos, draft.search);
    // A stand-in's unchecked guide still leaves the video to do: it can be made again.
    const hasGuide = (v: DriveFileItem) => {
      const guide = guideByVideo.get(v.id);
      return guide !== undefined && !isRedoCandidate(guide);
    };
    const tabs = {
      todo: videosInTab(matching, 'todo', hasGuide),
      done: videosInTab(matching, 'done', hasGuide),
      all: matching,
    };
    return { byTab: tabs, shownVideos: tabs[draft.tab] };
  }, [allVideos, draft.search, draft.tab, guideByVideo]);

  const selectedVideos = useMemo(
    () => allVideos.filter((v) => draft.selectedIds.has(v.id) && !activeJobByVideo.has(v.id)),
    [allVideos, draft.selectedIds, activeJobByVideo]
  );
  const hiddenCount = useMemo(() => {
    const shownIds = new Set(shownVideos.map((v) => v.id));
    return selectedVideos.filter((v) => !shownIds.has(v.id)).length;
  }, [selectedVideos, shownVideos]);
  const withGuideCount = useMemo(
    () => countWithGuides(selectedVideos, [...draft.files, ...draft.pdfs], existingGuides),
    [selectedVideos, draft.files, draft.pdfs, existingGuides]
  );
  const redoCount = useMemo(
    () => countRedoable(selectedVideos, draft.files, existingGuides),
    [selectedVideos, draft.files, existingGuides]
  );
  const selectedCount = selectedVideos.length + draft.files.length + draft.pdfs.length;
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

  /** Sorts whatever was chosen or dropped into videos and PDFs. `from` says which card to tell if it held neither. */
  const handleAddFiles = (chosen: Array<File>, from: 'videos' | 'pdfs' = 'videos') => {
    const hasVideos = addVideoFiles([], chosen).length > 0;
    const hasPdfs = addPdfFiles([], chosen).length > 0;
    setLocalNotice(
      from === 'pdfs' || hasVideos || hasPdfs ? null : 'No videos or PDFs found in what you chose.'
    );
    setPdfNotice(from === 'videos' || hasPdfs ? null : 'No PDFs found in what you chose.');
    onDraftChange((prev) => ({
      ...prev,
      // The PDF card's own pickers take PDFs only; a folder chosen there may hold anything.
      files: from === 'pdfs' ? prev.files : addVideoFiles(prev.files, chosen),
      pdfs: addPdfFiles(prev.pdfs, chosen),
    }));
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDropTarget(false);
    try {
      handleAddFiles(await readDroppedFiles(e.dataTransfer));
    } catch {
      setLocalNotice('Those files could not be read. Try choosing them with the buttons below.');
    }
  };

  const clearPicks = () => {
    updateDraft({
      selectedIds: EMPTY_DRAFT.selectedIds,
      files: EMPTY_DRAFT.files,
      pdfs: EMPTY_DRAFT.pdfs,
      instructor: '',
      includeExisting: false,
    });
  };

  const handleMakeGuides = () => {
    const queued = onMakeGuides({
      videos: selectedVideos,
      files: draft.files,
      pdfs: draft.pdfs,
      instructorHint: draft.instructor.trim(),
      includeExisting: draft.includeExisting,
      repairGlare: draft.repairGlare,
      quickScan: draft.quickScan,
      redoBackups: draft.redoBackups,
    });
    if (!queued) {return;}
    clearPicks();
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

      <div className="grid gap-4 lg:grid-cols-2">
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
        <LocalVideosCard
          files={draft.files}
          isDropTarget={isDropTarget}
          notice={localNotice}
          onAddFiles={handleAddFiles}
          onRemoveFile={(file) =>
            updateDraft({ files: draft.files.filter((f) => f !== file) })
          }
        />
        <div className="lg:col-span-2">
          <PdfGuidesCard
            files={draft.pdfs}
            isDropTarget={isDropTarget}
            notice={pdfNotice}
            onAddFiles={(chosen) => handleAddFiles(chosen, 'pdfs')}
            onRemoveFile={(file) =>
              updateDraft({ pdfs: draft.pdfs.filter((f) => f !== file) })
            }
          />
        </div>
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

      {allVideos.length > 0 && (
        <VideoList
          videos={shownVideos}
          counts={{
            todo: byTab.todo.length,
            done: byTab.done.length,
            all: byTab.all.length,
          }}
          tab={draft.tab}
          search={draft.search}
          rootName={rootFolder?.name}
          selectedIds={draft.selectedIds}
          guideFor={(video) => guideByVideo.get(video.id)}
          jobFor={(video) => activeJobByVideo.get(video.id)}
          onTabChange={(tab) => updateDraft({ tab })}
          onSearchChange={(search) => updateDraft({ search })}
          onSelect={selectVideos}
          onOpenGuide={onOpenGuideById}
        />
      )}

      {allVideos.length === 0 && rootFolder && accessToken && !scanProgress && !checkingScopes && !problem && (
        <p className="py-10 text-center text-sm text-slate-600">
          There are no videos or PDFs in “{rootFolder.name}”. Choose a different folder, or add files from this device.
        </p>
      )}

      {allVideos.length === 0 && !rootFolder && existingGuides.length === 0 && (
        <p className="py-10 text-center text-sm text-slate-600">
          Each video you add becomes a painting guide with its paints, steps and photos of the finished model. A PDF becomes one guide for each scheme inside it.
        </p>
      )}

      <Presence show={selectedCount > 0} exitMs={150}>
        <MakeGuidesBar
          selectedCount={selectedCount}
          pdfCount={draft.pdfs.length + selectedVideos.filter(isDrivePdf).length}
          hiddenCount={hiddenCount}
          withGuideCount={withGuideCount}
          redoCount={redoCount}
          redoBackups={draft.redoBackups}
          includeExisting={draft.includeExisting}
          repairGlare={draft.repairGlare}
          quickScan={draft.quickScan}
          localModel={localModel}
          instructor={draft.instructor}
          needsDrive={selectedVideos.length > 0 && !accessToken}
          onIncludeExistingChange={(includeExisting) => updateDraft({ includeExisting })}
          onRedoBackupsChange={(redoBackups) => updateDraft({ redoBackups })}
          onRepairGlareChange={(repairGlare) => updateDraft({ repairGlare })}
          onQuickScanChange={(quickScan) => updateDraft({ quickScan })}
          onInstructorChange={(instructor) => updateDraft({ instructor })}
          onClear={clearPicks}
          onConnectDrive={() => onReconnectDrive(false)}
          onMakeGuides={handleMakeGuides}
        />
      </Presence>
    </div>
  );
}
