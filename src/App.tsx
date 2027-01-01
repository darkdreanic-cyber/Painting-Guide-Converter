import { useDialogFocus } from './hooks/useDialogFocus';
import { lazy, Suspense, useEffect, useMemo, useState, useRef, useCallback } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  CheckCircle2,
  Database,
  Gauge,
  Film,
  KeyRound,
  LogOut,
  Menu,
  Palette,
  Plus,
  X,
  AlertCircle,
  ListChecks,
  NotebookText,
  Search,
} from 'lucide-react';
import type {
  FinishedModelImage,
  GuideFilterQuery,
  PaintingGuide,
} from './types/paintingGuide';
import {
  DRIVE_DATABASE_FILENAME,
  DATABASE_SCHEMA_VERSION,
  buildFacetSummary,
  extractPaintCatalog,
  filterGuides,
  generateId,
  needsReview,
  withReviewFlag,
} from './utils/guideDb';
import {
  clearAccessToken,
  getGoogleAuthErrorDetails,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  DriveAuthError,
  exportGuideMarkdownToDrive,
  loadLibraryBackupFromDrive,
  saveLibraryBackupToDrive,
} from './services/driveApi';
import type { RestoreResult } from './library/guideLibrary';
import { useGuideLibrary } from './library/useGuideLibrary';
import { SyncStatus } from './components/SyncStatus';
import { SignedOutLanding } from './components/SignedOutLanding';
import { GuideLibraryView } from './components/GuideLibraryView';
import { carry } from './utils/carry';
import { formatRoute, parseRoute } from './utils/route';
import type { Tab } from './utils/route';
import type { StepViewAt } from './components/GuideDetailView';
import {
  listCollections,
  nextStepNumber,
  readRecentGuideIds,
  rememberRecentGuide,
} from './utils/libraryView';
import { Presence } from './components/Presence';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GeminiKeyDialog } from './components/GeminiKeyDialog';
import {
  getStoredGeminiKey,
  getServerInfo,
} from './services/analysisMode';
import { useScreenWakeLock } from './hooks/useScreenWakeLock';
import { isRedoCandidate } from './utils/guideMaker';
import { useExtractionQueue } from './hooks/useExtractionQueue';
import { useDeviceFolders } from './hooks/useDeviceFolders';
import { canReadNow, openDeviceFile } from './services/deviceFolders';
import { findGuideVideo, isFromVideo, locateGuideVideo } from './services/guideVideo';
import { backupBlob, backupDownloadedAt, backupIsDue, readBackupFile, getLocalBackups, noteBackupDownloaded, openLocalBackups, writeLocalBackup } from './services/localBackups';
import type { BackupsStanding } from './services/localBackups';
import { retakeStepPhotos, stepsToRetake } from './services/retakeStepPhotos';
import { guidesMissingPhotos } from './utils/missingPhotos';
import { nextTimeOfDay } from './utils/schedule';
import firebaseConfig from '../firebase-applet-config.json';
import { useLatest } from './hooks/useLatest';
import { nextDailyReset } from './services/geminiModels';
import { copyGuidePhotosToDrive, drivePhotosToPutBack, guidesSharingTitle, ensurePhotoFolder, listDrivePhotos, photosInDrive, photosToCopy, putBackDrivePhotos, setDrivePhotoToken, setPhotosInDrive } from './services/drivePhotos';
import { alsoMismatchedIn, paintMismatches, withPaintFixedEverywhere, withPaintKeptEverywhere } from './paints/mismatch';
import type { Paint } from './paints/core';
import type { DeviceFolder } from './services/deviceFolders';
import type { DeviceEntry } from './utils/videoLibrary';
import { useDragToDismiss } from './hooks/useDragToDismiss';
import { isActiveJob, isPdfFile, queueFraction } from './utils/extractionQueue';
import { EMPTY_DRAFT } from './components/addVideos/draft';
import type { GuideRequest, VideoDraft } from './components/addVideos/draft';

// Views other than the library load on demand, keeping the first page load small.
const GuideDetailView = lazy(() =>
  import('./components/GuideDetailView').then((m) => ({ default: m.GuideDetailView }))
);
const DriveVideosView = lazy(() =>
  import('./components/DriveVideosView').then((m) => ({ default: m.DriveVideosView }))
);
const PaintIndexView = lazy(() =>
  import('./components/PaintIndexView').then((m) => ({ default: m.PaintIndexView }))
);
const RecipeBookView = lazy(() =>
  import('./components/RecipeBookView').then((m) => ({ default: m.RecipeBookView }))
);
const ProjectsView = lazy(() =>
  import('./components/ProjectsView').then((m) => ({ default: m.ProjectsView }))
);
const StepSearchView = lazy(() =>
  import('./components/StepSearchView').then((m) => ({ default: m.StepSearchView }))
);
const SchemaView = lazy(() =>
  import('./components/SchemaView').then((m) => ({ default: m.SchemaView }))
);
const AccuracyView = lazy(() =>
  import('./components/AccuracyView').then((m) => ({ default: m.AccuracyView }))
);
const GuideEditorModal = lazy(() =>
  import('./components/GuideEditorModal').then((m) => ({ default: m.GuideEditorModal }))
);

function ViewLoading() {
  return (
    <div className="py-16 flex justify-center" role="status" aria-label="Loading">
      <div className="w-6 h-6 border-2 border-link border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

type ActiveTab = Tab;

const AUTO_REDO_KEY = 'brushwork_codex_auto_redo';
/** In the bar: a little room and a hairline above the first of a new kind of place. */
const GROUP_LINE = 'mt-4 before:absolute before:inset-x-2 before:-top-2 before:h-px before:bg-slate-200';

interface ToastBanner {
  id: string;
  tone: 'success' | 'error';
  message: string;
  /** A way to take back what the notice reports, offered while it shows. */
  action?: { label: string; run: () => void };
}

interface PendingConfirm {
  title: string;
  description: string;
  details?: Array<string>;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}

const SKIP_SIGN_IN_KEY = 'brushwork_codex_skip_sign_in';

function readLocalFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeLocalFlag(key: string, on: boolean): void {
  try {
    if (on) {window.localStorage.setItem(key, '1');}
    else {window.localStorage.removeItem(key);}
  } catch {
    // Private browsing: the choice just lasts for this visit.
  }
}

function isAutostartWorkspaceEnabled(): boolean {
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

/** Sits along the bottom of a menu item. The item's count says the same in words. */
function NavProgress({ value, paused }: { value: number | undefined; paused: boolean }) {
  return (
    <Presence show={value !== undefined}>
      <span
        aria-hidden="true"
        className="fade-in-out absolute inset-x-3 bottom-1 h-0.5 overflow-hidden rounded-full bg-slate-200"
      >
        <span
          className={`block h-full rounded-full transition-transform duration-300 ease-out ${
            paused ? 'bg-amber-600' : 'bg-link'
          }`}
          style={{ transform: `translateX(${Math.round((value ?? 0) * 100) - 100}%)` }}
        />
      </span>
    </Presence>
  );
}

function FullPageSpinner({ message }: { message: string }) {
  return (
    <div className="min-h-dvh flex items-center justify-center p-6">
      <div className="text-center space-y-2">
        <div className="w-8 h-8 border-2 border-link border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-sm text-slate-600">{message}</p>
      </div>
    </div>
  );
}

function describeRestore({ added, updated, kept, skipped }: RestoreResult): string {
  return `Backup restored: ${added} added, ${updated} updated, ${kept} kept${
    skipped > 0 ? `, ${skipped} unreadable` : ''
  }.`;
}

export default function App() {
  const autostart = useMemo(() => isAutostartWorkspaceEnabled(), []);

  const [isCheckingAuth, setIsCheckingAuth] = useState(!autostart);
  const [needsAuth, setNeedsAuth] = useState(!autostart);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  // Photos whose full size is in Drive can be fetched while Drive is connected.
  useEffect(() => {
    setDrivePhotoToken(token);
  }, [token]);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Where the address says to begin, so a reload or a link lands in the same place.
  const [startAt] = useState(() => parseRoute(window.location.hash));
  const [activeTab, setActiveTab] = useState<ActiveTab>(startAt.tab);
  /** A step chosen in Find a Step: its guide opens step by step, there. */
  /** The guide open in its step-by-step view, and the step to open it at. */
  const [openStep, setOpenStep] = useState<{ guideId: string; at: StepViewAt } | null>(
    startAt.guideId && startAt.painting ? { guideId: startAt.guideId, at: 'saved' } : null
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  useEffect(() => {
    if (!mobileNavOpen) {return undefined;}
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {setMobileNavOpen(false);}
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileNavOpen]);
  const [filters, setFilters] = useState<GuideFilterQuery>({
    sortBy: 'updatedDesc',
  });
  const [selectedGuideId, setSelectedGuideId] = useState<string | null>(startAt.guideId);

  // Each place has its own address: moving on adds a step to the browser's history, and Back
  // (or a swipe back on a tablet) returns through them instead of leaving the app.
  // Fetched ahead of need, so the first guide opened is there for its plinth to land on.
  useEffect(() => {
    void import('./components/GuideDetailView');
  }, []);

  // "/" goes to the search field of whichever page is showing, as it does on most sites.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) {return;}
      const at = document.activeElement;
      if (at?.closest('input, textarea, select, [contenteditable], [role="dialog"]')) {return;}
      if (document.querySelector('[role="dialog"]')) {return;}
      const fields = document.querySelectorAll<HTMLInputElement>('input[type="search"]');
      const field = [...fields].find((each) => each.offsetParent !== null);
      if (!field) {return;}
      e.preventDefault();
      field.focus();
      field.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const addressNamed = useRef(false);
  useEffect(() => {
    const address = formatRoute({
      tab: activeTab,
      guideId: selectedGuideId,
      painting: openStep !== null && openStep.guideId === selectedGuideId,
    });
    if (!addressNamed.current) {
      // The first address only names where the app opened; it is not a step to go back to.
      addressNamed.current = true;
      window.history.replaceState(null, '', address);
      return;
    }
    if (window.location.hash !== address) {window.history.pushState(null, '', address);}
  }, [activeTab, selectedGuideId, openStep]);

  useEffect(() => {
    const follow = () => {
      const route = parseRoute(window.location.hash);
      setActiveTab(route.tab);
      setSelectedGuideId(route.guideId);
      setOpenStep((was) =>
        route.guideId && route.painting
          ? was?.guideId === route.guideId
            ? was
            : { guideId: route.guideId, at: 'saved' }
          : null
      );
    };
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, []);
  const [recentGuideIds, setRecentGuideIds] = useState(readRecentGuideIds);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingGuide, setEditingGuide] = useState<PaintingGuide | null>(null);
  const [videoDraft, setVideoDraft] = useState<VideoDraft>(EMPTY_DRAFT);
  const [keepScreenAwake, setKeepScreenAwake] = useState(true);
  const [isUsingDriveBackup, setIsUsingDriveBackup] = useState(false);
  // Photos kept at full size in Drive: the setting, and the copying of photos there.
  const [keepsPhotosInDrive, setKeepsPhotosInDrive] = useState(photosInDrive);
  const [photoCopy, setPhotoCopy] = useState<{ done: number; of: number } | null>(null);
  const [photoCopyProblem, setPhotoCopyProblem] = useState<string | null>(null);
  const photoCopyAbort = useRef<AbortController | null>(null);
  /** Putting lost photos back: what is being done now, what was done, and what went wrong. */
  const [mending, setMending] = useState<string | null>(null);
  const [mended, setMended] = useState<string | null>(null);
  const [mendProblem, setMendProblem] = useState<string | null>(null);
  const mendAbort = useRef<AbortController | null>(null);
  /** The retake could open no video because no folder is remembered: a button to choose one is offered. */
  const [mendNeedsFolder, setMendNeedsFolder] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(
    null
  );
  const [isConfirmBusy, setIsConfirmBusy] = useState(false);
  const [toast, setToast] = useState<ToastBanner | null>(null);
  // Static hosting (no Express backend): Gemini runs in the browser with the user's own key.
  const [needsOwnGeminiKey, setNeedsOwnGeminiKey] = useState(false);
  const [geminiKeyDialogOpen, setGeminiKeyDialogOpen] = useState(false);
  // Every dialog, sheet and drawer: focus goes in as it opens, stays in, and comes back as it closes.
  useDialogFocus();

  // Local app (bun run app): may be used for local videos without a Google account.
  const [isLocalApp, setIsLocalApp] = useState(false);
  const [signInSkipped, setSignInSkipped] = useState(
    () => readLocalFlag(SKIP_SIGN_IN_KEY)
  );

  useEffect(() => {
    void getServerInfo().then((info) => {
      setNeedsOwnGeminiKey(!info.available);
      setIsLocalApp(info.local);
    });
  }, []);

  /** Returns false (and opens the key dialog) when a Gemini key is required but missing. */
  const ensureGeminiReady = (): boolean => {
    if (needsOwnGeminiKey && !getStoredGeminiKey()) {
      setGeminiKeyDialogOpen(true);
      return false;
    }
    return true;
  };

  const showToast = (
    tone: 'success' | 'error',
    message: string,
    action?: ToastBanner['action']
  ) => {
    const id = generateId('toast');
    setToast({ id, tone, message, action });
    // Something that can be undone stays up longer, so there is time to reach it.
    window.setTimeout(
      () => {
        setToast((current) => (current?.id === id ? null : current));
      },
      action ? 9000 : 4500
    );
  };

  const isSignedOut = needsAuth && !(isLocalApp && signInSkipped);
  const [libraryState, library] = useGuideLibrary(
    isCheckingAuth || isSignedOut ? undefined : (user?.uid ?? null)
  );

  // --- Backups on this computer (the local app) ---------------------------------------
  const [localBackups, setLocalBackups] = useState<BackupsStanding | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [backupDownloadedOn, setBackupDownloadedOn] = useState(backupDownloadedAt);
  /**
   * Writes the library as it is now to the backups folder on this computer. The text is
   * taken at once, so what follows (a restore, a delete) cannot change what is kept; the
   * writing goes on behind. Never throws, and does nothing on the site or with no guides.
   */
  const backUpHere = useCallback(
    async (always: boolean) => {
      if (!isLocalApp || library.getState().guides.length === 0) {return;}
      // Built a guide at a time: as one text a large library would not fit in the browser's memory.
      const backup = backupBlob(library.getState().guides, DATABASE_SCHEMA_VERSION);
      setBackingUp(true);
      const standing = await writeLocalBackup(backup, always);
      if (standing) {setLocalBackups(standing);}
      setBackingUp(false);
    },
    [isLocalApp, library]
  );
  const libraryOpen = libraryState.open;
  // Once a day, without being asked: on opening if the last is a day old, and looked at each hour after.
  useEffect(() => {
    if (!isLocalApp || !libraryOpen) {return undefined;}
    const daily = async () => {
      const standing = await getLocalBackups();
      if (standing) {setLocalBackups((was) => (was?.error ? { ...standing, error: was.error } : standing));}
      if (backupIsDue(standing)) {await backUpHere(false);}
    };
    void daily();
    const timer = window.setInterval(() => void daily(), 60 * 60_000);
    return () => window.clearInterval(timer);
  }, [isLocalApp, libraryOpen, backUpHere]);
  const { guides } = libraryState;

  useEffect(() => {
    // Both auth flags already start out false in autostart mode.
    if (autostart) {return;}

    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, [autostart]);

  const handleAuthExpired = () => {
    clearAccessToken();
    setToken(null);
    if (user || signInSkipped) {
      showToast(
        'error',
        'Google Drive has signed you out. Tap Connect Google Drive in Add Videos to carry on.'
      );
    } else {
      setNeedsAuth(true);
      setAuthNotice(
        'Your Google Drive session expired. Please sign in again to continue.'
      );
    }
  };

  const handleRestoreFromDrive = async () => {
    if (!token) {return;}
    setIsUsingDriveBackup(true);
    try {
      const backup = await loadLibraryBackupFromDrive(token);
      if (backup) {void backUpHere(true);}
      showToast(
        'success',
        backup
          ? describeRestore(library.restore(backup))
          : 'No library backup found in Google Drive yet.'
      );
    } catch (error) {
      if (error instanceof DriveAuthError) {
        handleAuthExpired();
        return;
      }
      showToast(
        'error',
        error instanceof SyntaxError
          ? 'The backup in Google Drive is damaged and could not be read.'
          : error instanceof Error
            ? error.message
            : 'Could not restore the library backup from Google Drive.'
      );
    } finally {
      setIsUsingDriveBackup(false);
    }
  };

  const handleLogin = async (forceConsent = false) => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    const wasAlreadySignedIn = Boolean(user);
    try {
      const result = await googleSignIn({ forceConsent });
      if (!result) {return;}
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
      if (wasAlreadySignedIn) {
        showToast('success', 'Google Drive connected.');
      }
    } catch (error) {
      const details = getGoogleAuthErrorDetails(error);
      if (!details.isUserCancellation) {
        console.warn('Google Sign-In notice:', details.message);
      }
      if (wasAlreadySignedIn) {
        showToast('error', details.message);
      } else {
        setAuthNotice(details.message);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    // Unfinished extractions belong to the account that is leaving.
    queue.cancelAll();
    await logout();
    writeLocalFlag(SKIP_SIGN_IN_KEY, false);
    setSignInSkipped(false);
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setSelectedGuideId(null);
    setVideoDraft(EMPTY_DRAFT);
  };

  const facets = useMemo(() => buildFacetSummary(guides), [guides]);
  const filteredGuides = useMemo(
    () => filterGuides(guides, filters),
    [guides, filters]
  );
  const paintCatalog = useMemo(
    () => extractPaintCatalog(guides),
    [guides]
  );
  const selectedGuide = useMemo(
    () => guides.find((g) => g.id === selectedGuideId) || null,
    [guides, selectedGuideId]
  );
  const queue = useExtractionQueue({
    guides,
    getDriveToken: () => token,
    onGuide: (extracted) => {
      // Saved straight away so a long batch never loses work, but flagged until a person checks it.
      library.save(withReviewFlag(extracted, true));
    },
    // A better model has made this video's guide again; the stand-in's version goes.
    onReplaceGuide: (guideId) => library.remove(guideId),
    onDriveAuthExpired: () => handleAuthExpired(),
    onGeminiKeyMissing: () => setGeminiKeyDialogOpen(true),
    onDrained: ({ succeeded, failed, lastGuide, lastError }) => {
      // A batch of new guides is worth a backup at once, not at the next daily one.
      if (succeeded > 0) {void backUpHere(false);}
      if (succeeded + failed === 1) {
        if (lastGuide) {showToast('success', `Made a guide: "${lastGuide.title}".`);}
        else {showToast('error', lastError || 'Could not make a guide from that file.');}
        return;
      }
      showToast(
        failed === 0 ? 'success' : 'error',
        failed === 0
          ? `Made ${succeeded} guides.`
          : `Made ${succeeded} ${succeeded === 1 ? 'guide' : 'guides'}. ${failed} failed; retry them in Add Videos.`
      );
    },
  });
  const jobs = queue.jobs;

  // The phone menu can be dragged or flicked shut; the dimming behind it lifts as it goes.
  const drawerScrimRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useDragToDismiss({
    axis: 'x',
    towards: -1,
    onDismiss: () => setMobileNavOpen(false),
    onProgress: (progress) => {
      const scrim = drawerScrimRef.current;
      if (scrim) {
        scrim.style.transition = progress > 0 ? 'none' : '';
        scrim.style.opacity = progress > 0 ? String(1 - progress) : '';
      }
    },
  });

  // Pick the queue back up as soon as Google Drive is connected again.
  const { pauseReason: queuePauseReason, resume: resumeQueue } = queue;
  useEffect(() => {
    if (token && queuePauseReason === 'drive-auth') {
      resumeQueue();
    }
  }, [token, queuePauseReason, resumeQueue]);

  const hasActiveExtractionJobs = useMemo(
    () =>
      jobs.some(isActiveJob),
    [jobs]
  );
  const wakeLock = useScreenWakeLock(
    keepScreenAwake && hasActiveExtractionJobs
  );

  // The queue lives in this tab, so closing it would drop everything still waiting.
  useEffect(() => {
    if (!hasActiveExtractionJobs) {return;}
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasActiveExtractionJobs]);

  const handleSaveGuide = (guide: PaintingGuide) => {
    // Saving from the editor means a person has been through it.
    const saved = library.save(withReviewFlag(guide, false));
    setEditorOpen(false);
    setEditingGuide(null);
    setSelectedGuideId(saved.id);
    setActiveTab('library');
    showToast('success', `Saved "${saved.title}" to your guide library.`);
  };

  const handleAddFinishedImages = (
    guide: PaintingGuide,
    newImages: Array<FinishedModelImage>
  ) => {
    const updated = library.save({
      ...guide,
      finishedImages: [...(guide.finishedImages || []), ...newImages],
    });
    showToast(
      'success',
      `Added ${newImages.length} finished model ${
        newImages.length === 1 ? 'photo' : 'photos'
      } to "${updated.title}".`
    );
  };

  const handleSetImages = (guide: PaintingGuide, images: Array<FinishedModelImage>, message: string) => {
    library.save({ ...guide, finishedImages: images });
    showToast('success', message);
  };

  const handleSetProgress = (
    guide: PaintingGuide,
    stepNumber: number | null,
    offerUndo = false
  ) => {
    const before = guide.progress;
    library.save({
      ...guide,
      progress:
        stepNumber === null ? undefined : { stepNumber, at: new Date().toISOString() },
    });
    // Going backwards throws away steps that were marked done, so it can be taken back.
    if (!offerUndo || !before || (stepNumber !== null && stepNumber >= before.stepNumber)) {return;}
    showToast(
      'success',
      stepNumber === null
        ? `Stopped tracking ${guide.model.name}.`
        : `${guide.model.name}: back to ${stepNumber} of ${guide.steps.length} steps done.`,
      {
        label: 'Undo',
        run: () => {
          const latest = library.getState().guides.find((g) => g.id === guide.id);
          if (latest) {library.save({ ...latest, progress: before });}
        },
      }
    );
  };

  const handleSetCollections = (guide: PaintingGuide, names: Array<string>) => {
    library.save({ ...guide, collections: names });
  };

  /** `from` is the plinth that was tapped; it is carried across into the guide. */
  const openGuide = (guide: PaintingGuide, from?: Element | null) => {
    carry(from, () => {
      setRecentGuideIds(rememberRecentGuide(guide.id));
      setOpenStep(null);
      setSelectedGuideId(guide.id);
    });
  };

  /** Opens a guide being painted straight into the step-by-step view, at the step reached. */
  const resumeGuide = (guide: PaintingGuide, from?: Element | null) => {
    const next = nextStepNumber(guide);
    carry(from, () => {
      setRecentGuideIds(rememberRecentGuide(guide.id));
      setSelectedGuideId(guide.id);
      setOpenStep(next === null ? null : { guideId: guide.id, at: next - 1 });
    });
  };

  /** Back to the shelf, with the guide's plinth returning to its place there. */
  const closeGuide = () => {
    const id = selectedGuideId;
    carry(
      document.querySelector('[data-carried]'),
      () => {
        setSelectedGuideId(null);
        setOpenStep(null);
      },
      () => (id ? document.querySelector(`[data-guide="${CSS.escape(id)}"]`) : null)
    );
  };

  /** Marks a guide as checked and moves straight on to the next one that is not. */
  const handleMarkReviewed = (guide: PaintingGuide) => {
    library.save(withReviewFlag(guide, false));
    const waiting = guides.filter((g) => g.id !== guide.id && needsReview(g));
    // The one after this in the library's order, or back round to the first.
    const after = guides.findIndex((g) => g.id === guide.id);
    const next = waiting.find((g) => guides.indexOf(g) > after) ?? waiting[0];
    if (next) {
      setOpenStep(null);
      setSelectedGuideId(next.id);
      window.scrollTo({ top: 0 });
    } else {
      showToast('success', 'Every guide has been checked.');
    }
  };

  const collections = useMemo(() => listCollections(guides), [guides]);

  const reviewCount = useMemo(
    () => guides.filter(needsReview).length,
    [guides]
  );
  const backupCount = useMemo(() => guides.filter(isRedoCandidate).length, [guides]);
  /** Counts up each time the allowance has come back and guides are due to be made again. */
  const [redoDue, setRedoDue] = useState(0);
  // Guides a backup model made are made again by themselves once Gemini's daily allowance
  // returns (midnight, Pacific time), if asked to and while this page is open.
  const [autoRedo, setAutoRedo] = useState(() => {
    try {
      return window.localStorage.getItem(AUTO_REDO_KEY) === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!autoRedo || backupCount === 0) {return undefined;}
    // A couple of minutes past the reset, so the allowance is surely back.
    const timer = window.setTimeout(() => setRedoDue((n) => n + 1), nextDailyReset(Date.now()) + 2 * 60_000 - Date.now());
    return () => window.clearTimeout(timer);
  }, [autoRedo, backupCount]);
  /** Puts a paint right, or with null keeps it as written, in every guide that writes it the same wrong way. */
  const fixPaintEverywhere = (key: string, to: Paint | null, name: string) => {
    const changed = to ? withPaintFixedEverywhere(guides, key, to) : withPaintKeptEverywhere(guides, key);
    for (const guide of changed) {library.save(guide);}
    const where = changed.length === 1 ? '' : ` in ${changed.length} guides`;
    showToast('success', to ? `“${name}” is now ${to.name}${where}.` : `“${name}” is kept as written${where}.`);
  };
  const mismatchCount = useMemo(() => guides.filter((guide) => paintMismatches(guide).length > 0).length, [guides]);

  const requestDeleteGuide = (guide: PaintingGuide) => {
    setPendingConfirm({
      title: `Delete "${guide.title}"?`,
      description:
        'This removes the guide, with its paints, steps and photos, from your guide library on all your devices. The video it was made from is not touched.',
      details: [
        `Model: ${guide.model.name}`,
        `Faction: ${guide.faction.name}`,
        `Paints: ${guide.paints.length} · Steps: ${guide.steps.length}`,
      ],
      confirmLabel: 'Delete Guide',
      destructive: true,
      onConfirm: () => {
        if (selectedGuideId === guide.id) {
          setSelectedGuideId(null);
        }
        library.remove(guide.id);
        showToast('success', `Deleted "${guide.title}".`);
      },
    });
  };

  const requestDeleteAllGuides = () => {
    const count = guides.length;
    if (count === 0) {return;}
    setPendingConfirm({
      title: count === 1 ? 'Delete your guide?' : `Delete all ${count} guides?`,
      description: `This removes every painting guide, with its paints, steps and photos, from your guide library${
        libraryState.usesCloud ? ' on all your devices' : ''
      }. A backup file is downloaded first: Restore from File brings them back. Your videos and PDFs are not touched.`,
      details: [`Guides: ${count}`, `Backup file: ${DRIVE_DATABASE_FILENAME}`],
      confirmLabel: count === 1 ? 'Delete the Guide' : `Delete All ${count} Guides`,
      destructive: true,
      onConfirm: () => {
        handleDownloadBackup();
        // And a copy on this computer, taken before anything is deleted.
        void backUpHere(true);
        setSelectedGuideId(null);
        const removed = library.removeAll();
        showToast('success', `Deleted ${removed} ${removed === 1 ? 'guide' : 'guides'}. The backup is in your downloads.`);
      },
    });
  };

  const requestSaveLibraryToDrive = () => {
    if (!token) {
      handleAuthExpired();
      return;
    }

    setPendingConfirm({
      title: 'Save a library backup to Google Drive?',
      description:
        'This saves a copy of your guide library as brushwork-codex-guides.json in your Google Drive, replacing the previous backup if there is one.',
      details: [
        `File: brushwork-codex-guides.json`,
        `Guides included: ${guides.length}`,
      ],
      confirmLabel: 'Save Backup',
      onConfirm: async () => {
        setIsUsingDriveBackup(true);
        try {
          await saveLibraryBackupToDrive(token, library.makeBackup());
          showToast('success', 'Saved a library backup to Google Drive.');
        } catch (error) {
          if (error instanceof DriveAuthError) {
            handleAuthExpired();
            return;
          }
          showToast(
            'error',
            error instanceof Error
              ? error.message
              : 'Could not save the library backup to Google Drive.'
          );
        } finally {
          setIsUsingDriveBackup(false);
        }
      },
    });
  };

  const requestExportGuideToDrive = (guide: PaintingGuide) => {
    if (!token) {
      handleAuthExpired();
      return;
    }

    setPendingConfirm({
      title: `Save "${guide.title}" to Google Drive?`,
      description:
        'This saves the guide as a Markdown file in your Google Drive, with its model, faction, paint list and steps.',
      details: [
        `Guide: ${guide.title}`,
        `Instructor: ${guide.instructor}`,
        `Paints: ${guide.paints.length} · Steps: ${guide.steps.length}`,
      ],
      confirmLabel: 'Save Markdown to Drive',
      onConfirm: async () => {
        try {
          await exportGuideMarkdownToDrive(token, guide);
          showToast(
            'success',
            `Saved "${guide.title}" as Markdown in Google Drive.`
          );
        } catch (error) {
          if (error instanceof DriveAuthError) {
            handleAuthExpired();
            return;
          }
          showToast(
            'error',
            error instanceof Error
              ? error.message
              : 'Could not save guide to Google Drive.'
          );
        }
      },
    });
  };

  /** Queues the picked videos. Returns false when something has to be set up first. */
  const handleMakeGuides = ({
    videos,
    files,
    pdfs,
    instructorHint,
    includeExisting,
    repairGlare,
    quickScan,
    redoBackups,
    startAt,
  }: GuideRequest): boolean => {
    if (videos.length > 0 && !token) {
      handleAuthExpired();
      return false;
    }
    if (!ensureGeminiReady()) {return false;}
    if (keepScreenAwake) {void wakeLock.requestNow();}
    // An overnight run: the queue is held before anything is added, so nothing starts early.
    const startTime = startAt ? nextTimeOfDay(startAt) : null;
    if (startTime !== null) {queue.holdUntil(startTime);}
    const options = { includeExisting, repairGlare, quickScan, redoBackups };
    const fromDrive = queue.enqueueDriveVideos(videos, 'Google Drive', instructorHint, options);
    const fromDevice = queue.enqueueLocalFiles(files, instructorHint, options);
    const fromPdfs = queue.enqueuePdfFiles(pdfs, instructorHint, options);
    if (fromDrive.added + fromDevice.added + fromPdfs.added === 0) {
      showToast('error', 'Nothing added. These already have guides or are already in the queue.');
    }
    return true;
  };

  /** Copies every photo not yet in Drive there, a guide at a time, saving each guide as it is done. */
  const handleCopyPhotosToDrive = async () => {
    if (!token) {
      handleAuthExpired();
      return;
    }
    const abort = new AbortController();
    photoCopyAbort.current = abort;
    const waiting = guides.filter((guide) => photosToCopy([guide]) > 0);
    let done = 0;
    setPhotoCopyProblem(null);
    setPhotoCopy({ done, of: photosToCopy(waiting) });
    try {
      const folderId = await ensurePhotoFolder(token);
      for (const guide of waiting) {
        if (abort.signal.aborted) {break;}
        const copied = await copyGuidePhotosToDrive(token, folderId, guide, {
          signal: abort.signal,
          onPhoto: () => {
            done += 1;
            setPhotoCopy((was) => (was ? { ...was, done } : was));
          },
        });
        library.save(copied);
      }
      if (!abort.signal.aborted) {showToast('success', `Copied ${done} ${done === 1 ? 'photo' : 'photos'} to Google Drive.`);}
    } catch (error) {
      if (error instanceof DriveAuthError) {handleAuthExpired();}
      else if (!abort.signal.aborted) {setPhotoCopyProblem(error instanceof Error ? error.message : 'The photos could not be copied to Google Drive.');}
    } finally {
      setPhotoCopy(null);
    }
  };

  /** The guide as the library holds it now, not as it was when a long job began. */
  const guideNow = (id: string) => library.getState().guides.find((guide) => guide.id === id);

  /** Takes missing step photos again for every guide whose video is in a remembered folder. */
  /**
   * Takes step photos again for every guide that wants them and whose video is in a
   * remembered folder. `better`: also those an earlier retake took, with the local model
   * choosing each frame.
   */
  const handleRetakeStepPhotos = async (better = false) => {
    const abort = new AbortController();
    mendAbort.current = abort;
    setMendProblem(null);
    setMended(null);
    setMendNeedsFolder(false);
    // First of all, while the tap still counts as one: a folder the browser wants asking
    // about again is asked about now. Anything slow before this, and the browser no longer
    // lets the app ask, which is how every video once came to be "not found".
    for (const folder of device.folders) {
      if (folder.handle && !(await canReadNow(folder))) {await device.recheck(folder.id);}
    }
    void backUpHere(true);
    const wanting = guides.filter((guide) => isFromVideo(guide) && stepsToRetake(guide, better).length > 0);
    let [taken, mendedGuides, notThere] = [0, 0, 0];
    const locked = new Set<string>();
    let noFolders = false;
    let chosenBy: string | undefined;
    try {
      for (const [i, guide] of wanting.entries()) {
        if (abort.signal.aborted) {break;}
        setMending(`Guide ${i + 1} of ${wanting.length}: ${guide.title}`);
        const found = await locateGuideVideo(guide, device.folders);
        const now = guideNow(guide.id);
        if (!('file' in found) || !now) {
          if ('why' in found) {
            if (found.why === 'no-folders') {noFolders = true;}
            else if (found.why === 'needs-permission') {locked.add(found.folder);}
            else {notThere += 1;}
          }
          continue;
        }
        const result = await retakeStepPhotos(now, found.file, {
          better,
          signal: abort.signal,
          onStep: (done, of) => setMending(`Guide ${i + 1} of ${wanting.length}: ${guide.title}. Step photo ${done} of ${of}`),
        }).catch((error: unknown) => {
          // No local model to choose with: the same for every guide, so said once and stopped.
          if (error instanceof Error && error.name === 'NoLocalModelError') {throw error;}
          return null;
        });
        const latest = guideNow(guide.id);
        if (!result || result.taken === 0 || !latest || latest.finishedImages !== now.finishedImages) {continue;}
        // Saved guide by guide, so that stopping, or closing the page, keeps what is done.
        library.save({ ...latest, finishedImages: result.images });
        taken += result.taken;
        mendedGuides += 1;
        chosenBy = result.chosenBy ?? chosenBy;
      }
      const said = [
        `Took ${taken} step ${taken === 1 ? 'photo' : 'photos'} again in ${mendedGuides} ${mendedGuides === 1 ? 'guide' : 'guides'}${chosenBy ? `, each chosen by ${chosenBy}` : ''}.`,
        abort.signal.aborted ? 'Stopped there: the guides done are saved.' : '',
        notThere > 0 ? `${notThere} ${notThere === 1 ? 'guide’s video is' : 'guides’ videos are'} not in the folders the app remembers. Open each of those guides and use the button there that takes its step photos from the video: it asks you for the video.` : '',
      ].filter(Boolean).join(' ');
      if (taken > 0 || notThere > 0 || abort.signal.aborted) {setMended(said);}
      // Said as what it is, not as videos gone missing.
      if (noFolders) {
        setMendNeedsFolder(true);
        setMendProblem('No folder of videos is remembered in this browser, so no video could be opened. Choose the folder your videos are in, then tap the button again.');
      } else if (locked.size > 0) {
        const names = [...locked].map((name) => `“${name}”`).join(' and ');
        setMendProblem(`Brushwork Codex needs leave to read ${names} again. Tap the button again and choose Allow when the browser asks.`);
      }
    } catch (error) {
      setMendProblem(error instanceof Error ? error.message : 'The step photos could not be taken again. Nothing was changed; try again.');
    } finally {
      setMending(null);
    }
  };

  /** Finds the finished model at the close of the video, for every guide with no photo of it. The local model looks; only adds. */
  const handleRetakeFinished = async () => {
    const abort = new AbortController();
    mendAbort.current = abort;
    setMendProblem(null);
    setMended(null);
    setMendNeedsFolder(false);
    for (const folder of device.folders) {
      if (folder.handle && !(await canReadNow(folder))) {await device.recheck(folder.id);}
    }
    void backUpHere(true);
    const wanting = guidesMissingPhotos(guides).flatMap((each) => (each.noFinishedPhoto ? [each.guide] : []));
    let [added, done, unopened, notFound] = [0, 0, 0, 0];
    try {
      const { retakeFinishedPhotos } = await import('./services/retakeFinishedPhotos');
      for (const [i, guide] of wanting.entries()) {
        if (abort.signal.aborted) {break;}
        setMending(`Guide ${i + 1} of ${wanting.length}: ${guide.title}`);
        const found = await locateGuideVideo(guide, device.folders);
        const now = guideNow(guide.id);
        if (!('file' in found) || !now) {
          unopened += 1;
          if ('why' in found && found.why === 'no-folders') {setMendNeedsFolder(true);}
          continue;
        }
        const result = await retakeFinishedPhotos(now, found.file, { signal: abort.signal }).catch((error: unknown) => {
          // No local model: the same for every guide, so said once and stopped.
          if (error instanceof Error && /No local model/.test(error.message)) {throw error;}
          return null;
        });
        const latest = guideNow(guide.id);
        if (!result) {notFound += 1;}
        if (!result || !latest || latest.finishedImages !== now.finishedImages) {continue;}
        library.save({ ...latest, finishedImages: result.images });
        added += result.added;
        done += 1;
      }
      setMended(
        [
          `Added ${added} ${added === 1 ? 'photo' : 'photos'} of the finished model in ${done} ${done === 1 ? 'guide' : 'guides'}.`,
          notFound > 0 ? `In ${notFound} ${notFound === 1 ? 'video' : 'videos'} the finished model was not found: open ${notFound === 1 ? 'that guide' : 'those guides'} and use Pick from Video.` : '',
          unopened > 0 ? `${unopened} ${unopened === 1 ? 'guide’s video' : 'guides’ videos'} could not be opened from the folders the app remembers.` : '',
        ].filter(Boolean).join(' ')
      );
    } catch (error) {
      setMendProblem(error instanceof Error ? error.message : 'The finished model’s photos could not be taken again. Nothing was changed; try again.');
    } finally {
      setMending(null);
    }
  };

  /** Puts back, from the Drive folder, the finished and added photos of guides that have lost photos. */
  const handlePutBackFromDrive = async () => {
    if (!token) {
      handleAuthExpired();
      return;
    }
    void backUpHere(true);
    const abort = new AbortController();
    mendAbort.current = abort;
    setMendProblem(null);
    setMended(null);
    setMending('Looking in Google Drive...');
    try {
      const files = await listDrivePhotos(token, abort.signal);
      const damaged = guidesMissingPhotos(guides).map((each) => each.guide);
      const found = drivePhotosToPutBack(damaged, files, guides);
      const alike = guidesSharingTitle(damaged, guides);
      let [photos, sheets, done] = [0, 0, 0];
      for (const each of found) {
        if (abort.signal.aborted) {break;}
        sheets += each.sheets;
        const now = guideNow(each.guide.id);
        if (!now || each.photos.length === 0) {continue;}
        setMending(`Fetching photos from Google Drive: ${each.guide.title}`);
        const withPhotos = await putBackDrivePhotos(token, { ...each, guide: now }, { signal: abort.signal });
        const latest = guideNow(each.guide.id);
        if (!latest || latest.finishedImages !== now.finishedImages) {continue;}
        library.save(withPhotos);
        photos += withPhotos.finishedImages.length - now.finishedImages.length;
        done += 1;
      }
      setMended(
        `Put back ${photos} ${photos === 1 ? 'photo' : 'photos'} from Google Drive in ${done} ${done === 1 ? 'guide' : 'guides'}.${
          sheets > 0 ? ` Step photos cannot be put back from Drive (${sheets} ${sheets === 1 ? 'sheet of them is' : 'sheets of them are'} there, but not which step each is): use Take step photos again for those.` : ''
        }${
          alike > 0 ? ` ${alike} ${alike === 1 ? 'guide shares' : 'guides share'} a title with another, so ${alike === 1 ? 'its' : 'their'} photos in Drive could not be told apart and were left.` : ''
        }`
      );
    } catch (error) {
      if (error instanceof DriveAuthError) {handleAuthExpired();}
      else if (!abort.signal.aborted) {setMendProblem(error instanceof Error ? error.message : 'The photos could not be fetched from Google Drive. Nothing was changed; try again.');}
    } finally {
      setMending(null);
    }
  };

  /** New files have settled in a watched folder: their guides are made without being asked for. */
  const handleWatchedArrivals = async (folder: DeviceFolder, entries: Array<DeviceEntry>) => {
    // Nobody is there to give a key to; the files stay in the folder's list to be chosen by hand.
    if (needsOwnGeminiKey && !getStoredGeminiKey()) {return;}
    const opened = (
      await Promise.all(entries.map((entry) => openDeviceFile(folder, entry.path).catch(() => 'missing' as const)))
    ).filter((file) => typeof file !== 'string');
    const pdfs = opened.filter(isPdfFile);
    const videos = opened.filter((file) => !isPdfFile(file));
    const added =
      queue.enqueueLocalFiles(videos, '', { redoBackups: false }).added +
      queue.enqueuePdfFiles(pdfs, '', { redoBackups: false }).added;
    if (added === 0) {return;}
    if (keepScreenAwake) {void wakeLock.requestNow();}
    showToast('success', `${added} new ${added === 1 ? 'file' : 'files'} in “${folder.name}”. Making ${added === 1 ? 'its guide' : 'their guides'}.`);
  };
  const device = useDeviceFolders({ onNewFiles: (folder, entries) => void handleWatchedArrivals(folder, entries) });

  /** Queues every unchecked guide a stand-in model made, to be made again by the main model. */
  const handleRedoBackupGuides = async () => {
    const candidates = guides.filter(isRedoCandidate);
    const fromDrive = candidates.filter((g) => g.sourceVideo.driveFileId);
    const onDevice = candidates.filter((g) => !g.sourceVideo.driveFileId);
    if (fromDrive.length > 0 && !token) {
      handleAuthExpired();
      return;
    }
    if (!ensureGeminiReady()) {return;}
    // Videos in a folder the app remembers are opened from there; the rest have to be chosen again.
    const files = (await Promise.all(onDevice.map((g) => findGuideVideo(g, device.folders).catch(() => null)))).filter((file) => file !== null);
    if (keepScreenAwake && fromDrive.length + files.length > 0) {void wakeLock.requestNow();}
    if (fromDrive.length > 0) {
      queue.enqueueDriveVideos(
        fromDrive.map((g) => ({
          id: g.sourceVideo.driveFileId ?? '',
          name: g.sourceVideo.fileName,
          mimeType: g.sourceVideo.mimeType || 'video/mp4',
          size: g.sourceVideo.sizeBytes === undefined ? undefined : String(g.sourceVideo.sizeBytes),
          webViewLink: g.sourceVideo.webViewLink,
          folderPath: g.sourceVideo.folderPath,
        })),
        'Google Drive',
        ''
      );
    }
    if (files.length > 0) {queue.enqueueLocalFiles(files, '');}
    setActiveTab('drive');
    const queued = fromDrive.length + files.length;
    const unfound = onDevice.length - files.length;
    showToast(
      'success',
      [
        queued > 0 ? `Queued ${queued} to be made again.` : '',
        unfound > 0
          ? `${unfound} ${unfound === 1 ? 'is' : 'are'} from this device and not in a folder the app remembers: choose ${unfound === 1 ? 'the video' : 'their folder'} again here and ${unfound === 1 ? 'it is' : 'they are'} made again.`
          : '',
      ]
        .filter(Boolean)
        .join(' ')
    );
  };
  // The allowance is back: whichever of these is current makes the guides again.
  const redoBackups = useLatest(handleRedoBackupGuides);
  useEffect(() => {
    if (redoDue > 0) {void redoBackups.current();}
  }, [redoDue, redoBackups]);

  const handleRestoreFromFile = async (file: File, lostPhotos = false) => {
    try {
      // The library as it stands is kept first, on this computer.
      void backUpHere(true);
      const result: RestoreResult = { added: 0, updated: 0, kept: 0, skipped: 0 };
      // A large backup comes a batch of guides at a time.
      await readBackupFile(file, (backup) => {
        const part = library.restore(backup, { lostPhotos });
        result.added += part.added;
        result.updated += part.updated;
        result.kept += part.kept;
        result.skipped += part.skipped;
      });
      showToast('success', lostPhotos ? `Photos put back in ${result.updated} ${result.updated === 1 ? 'guide' : 'guides'}. ${result.added} ${result.added === 1 ? 'guide that was missing was' : 'guides that were missing were'} added too.` : describeRestore(result));
    } catch (error) {
      showToast(
        'error',
        error instanceof Error
            ? error.message
            : 'Could not restore the selected backup.'
      );
    }
  };

  const handleDownloadBackup = () => {
    // Built a guide at a time, as the backups on this computer are: a large library does not fit in one text.
    const url = URL.createObjectURL(backupBlob(library.getState().guides, DATABASE_SCHEMA_VERSION));
    const a = document.createElement('a');
    a.href = url;
    a.download = DRIVE_DATABASE_FILENAME;
    a.click();
    URL.revokeObjectURL(url);
    noteBackupDownloaded();
    setBackupDownloadedOn(Date.now());
  };

  const handleClaim = async () => {
    setIsConfirmBusy(true);
    try {
      await library.claim();
    } catch {
      showToast('error', 'Could not add the guides from this browser. They are still stored here.');
    } finally {
      setIsConfirmBusy(false);
    }
  };

  const handleRunPendingConfirm = async () => {
    if (!pendingConfirm) {return;}
    setIsConfirmBusy(true);
    try {
      await pendingConfirm.onConfirm();
    } finally {
      setIsConfirmBusy(false);
      setPendingConfirm(null);
    }
  };

  if (isCheckingAuth) {
    return <FullPageSpinner message="Checking Google Drive session..." />;
  }

  if (isSignedOut) {
    return (
      <SignedOutLanding
        onSignIn={() => handleLogin(false)}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        onContinueWithoutSignIn={
          isLocalApp
            ? () => {
                writeLocalFlag(SKIP_SIGN_IN_KEY, true);
                setSignInSkipped(true);
              }
            : undefined
        }
      />
    );
  }

  if (!libraryState.open) {
    return <FullPageSpinner message="Loading your guide library..." />;
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof BookOpen;
    count?: number;
    /** Another place that belongs to this one in the bar. */
    also?: ActiveTab;
    /** A line is drawn above it, between two kinds of place. */
    startsGroup?: boolean;
    /** 0..1, shown as a thin line while there is work under way. */
    progress?: number;
  }> = [
    {
      id: 'library',
      label: 'Guide Library',
      icon: BookOpen,
      count: guides.length,
    },
    // Looking a step up is part of the recipe book: its own address, the book's place in the bar.
    { id: 'recipes', label: 'Recipe Book', icon: NotebookText, also: 'steps' },
    { id: 'projects', label: 'Projects', icon: ListChecks },
    {
      id: 'paints',
      label: 'Paint Index',
      icon: Palette,
      count: paintCatalog.length,
    },
    {
      id: 'drive',
      label: 'Add Videos',
      icon: Film,
      // What follows makes and keeps guides; what came before is for painting from them.
      startsGroup: true,
      // Videos still in the queue, so progress shows from every page.
      count: jobs.filter(isActiveJob).length || undefined,
      progress: jobs.some(isActiveJob) ? queueFraction(jobs) : undefined,
    },
    { id: 'schema', label: 'Backups', icon: Database },
    // Scoring is done by the app on this computer, from the videos themselves.
    ...(isLocalApp ? [{ id: 'accuracy' as const, label: 'Accuracy', icon: Gauge }] : []),
  ];

  // The guide's own title lives on its page; the bar only says which place this is.
  const breadcrumbLabel = navItems.find((item) => item.id === activeTab || item.also === activeTab)?.label || 'Guide Library';

  return (
    <div className="min-h-dvh text-slate-900 flex">
      {/* For a keyboard: straight past the spine to the page. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-md focus:bg-raised focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-slate-900 focus:outline-2 focus:outline-link"
      >
        Skip to the content
      </a>
      <aside className="on-plinth margin-rule no-print hidden lg:flex lg:flex-col sticky top-0 h-dvh w-[5.5rem] xl:w-60 shrink-0 bg-surface pt-2 pb-3 pr-2.5">
        <div className="h-16 px-2 xl:px-5 flex items-center lg:max-xl:justify-center">
          <button
            type="button"
            onClick={() => {
              setActiveTab('library');
              setSelectedGuideId(null);
            }}
            className="font-display text-lg font-semibold leading-[1.05] text-brass-pale lg:max-xl:text-center xl:text-[1.625rem] xl:whitespace-nowrap"
          >
            Brush<br className="xl:hidden" />work <br className="xl:hidden" />Codex
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto p-2 xl:p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id || activeTab === item.also;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'library') {setSelectedGuideId(null);}
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`${item.startsGroup ? GROUP_LINE : ''} relative w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-sm font-medium transition-colors lg:max-xl:flex-col lg:max-xl:justify-center lg:max-xl:gap-1.5 lg:max-xl:px-1 lg:max-xl:py-3 lg:max-xl:text-xs lg:max-xl:leading-tight xl:whitespace-nowrap ${
                  isActive
                    ? 'brass-plate bg-brass text-plinth font-semibold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 active:bg-slate-200'
                }`}
              >
                <span className="flex items-center gap-2.5 lg:max-xl:flex-col lg:max-xl:gap-1.5 lg:max-xl:text-center">
                  <Icon className="size-5 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span className="text-xs font-mono tabular-nums opacity-75 lg:max-xl:hidden">
                    {item.count}
                  </span>
                )}
                <NavProgress value={item.progress} paused={queue.pauseReason !== null} />
              </button>
            );
          })}
        </nav>

        <div className="p-2 xl:p-4 border-t border-slate-200 space-y-2 xl:space-y-3">
          {(needsOwnGeminiKey || isLocalApp) && (
            <button
              type="button"
              onClick={() => {
                setGeminiKeyDialogOpen(true);
              }}
              aria-label={needsOwnGeminiKey ? 'Gemini API key' : 'Gemini models'}
              title={needsOwnGeminiKey ? 'Gemini API key' : 'Gemini models'}
              className="w-full flex items-center gap-2 min-h-11 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors lg:max-xl:justify-center"
            >
              <KeyRound className="size-4 shrink-0" aria-hidden="true" />
              <span className="lg:max-xl:hidden">{needsOwnGeminiKey ? 'Gemini API key' : 'Gemini models'}</span>
            </button>
          )}
          {user ? (
            <div className="flex items-center justify-between gap-2 lg:max-xl:justify-center">
              <div className="min-w-0 lg:max-xl:hidden">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {user.displayName || 'Google Account'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sign out"
                title="Sign out"
                className="flex size-11 items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 press shrink-0"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleLogin(false)}
              className="w-full min-h-11 px-2 text-xs font-semibold text-link bg-blue-50 hover:bg-blue-100 rounded-md press leading-tight"
            >
              Sign in<span className="lg:max-xl:hidden"> with Google</span>
            </button>
          )}
        </div>
      </aside>

      <Presence show={mobileNavOpen}>
        <div
          className="no-print fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            ref={drawerScrimRef}
            className="fade-in-out scrim-blur fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <div
            ref={drawerRef}
            className="on-plinth sheet-left relative w-64 max-w-[80vw] bg-surface h-full flex flex-col z-10"
          >
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-2xl font-semibold text-brass-pale">
                Brushwork Codex
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className={"flex size-11 items-center justify-center rounded-md text-slate-500 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"}
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id || activeTab === item.also;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      if (item.id !== 'library') {setSelectedGuideId(null);}
                      setMobileNavOpen(false);
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={`${item.startsGroup ? GROUP_LINE : ''} relative w-full flex min-h-11 items-center justify-between gap-2 px-3 py-2.5 rounded-md text-sm font-medium ${
                      isActive
                        ? 'brass-plate bg-brass font-semibold text-plinth'
                        : 'text-slate-600 hover:bg-slate-100 active:bg-slate-200/60'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="size-5 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && (
                      <span className="text-xs font-mono tabular-nums">
                        {item.count}
                      </span>
                    )}
                    <NavProgress value={item.progress} paused={queue.pauseReason !== null} />
                  </button>
                );
              })}
            </nav>
            <div className="px-3 pb-2">
              {(needsOwnGeminiKey || isLocalApp) && (
                <button
                  type="button"
                  onClick={() => {
                    setGeminiKeyDialogOpen(true);
                    setMobileNavOpen(false);
                  }}
                  className="w-full flex min-h-11 items-center gap-2 px-3 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {needsOwnGeminiKey ? 'Gemini API key' : 'Gemini models'}
                </button>
              )}
            </div>
            {user && (
              <div className="p-4 border-t border-slate-200 flex items-center justify-between">
                <span className="text-xs text-slate-600 truncate">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-slate-700 hover:text-red-600"
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </Presence>

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Stays put while the page scrolls underneath it. */}
        <header className="on-plinth head-rule no-print sticky top-0 z-30 h-16 bg-surface px-4 sm:px-8 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className={"lg:hidden -ml-2 flex size-11 items-center justify-center rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"}
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <span className="label-caps text-sm whitespace-nowrap">{breadcrumbLabel}</span>
          </div>

          {activeTab === 'library' && !selectedGuide && guides.length > 0 && (
            <div className="relative min-w-0 flex-1 max-w-md max-sm:hidden">
              <Search
                className="size-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search guides"
                value={filters.searchText || ''}
                onChange={(e) => setFilters((was) => ({ ...was, searchText: e.target.value }))}
                aria-keyshortcuts="/"
                placeholder="Search guides, models, paints"
                className="w-full min-h-11 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-500 bg-surface border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-link/45 focus:border-link"
              />
              {!filters.searchText && (
                <kbd
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-sm border border-slate-300 font-sans text-xs text-slate-600 max-lg:hidden"
                >
                  /
                </kbd>
              )}
            </div>
          )}

          <div className="flex items-center gap-4 shrink-0">
            <SyncStatus library={libraryState} onRetry={() => void library.sync(true)} />
            <button
              type="button"
              onClick={() => {
                setEditingGuide(null);
                setEditorOpen(true);
              }}
              className="inline-flex items-center gap-1.5 min-h-11 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md press whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              New Guide
            </button>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 outline-none">
          {/* The name of the page, for a screen reader: these four have no heading of their own. */}
          {!selectedGuide && ['library', 'paints', 'drive', 'schema'].includes(activeTab) && (
            <h1 className="sr-only">{breadcrumbLabel}</h1>
          )}
          <Suspense fallback={<ViewLoading />}>
          {activeTab === 'library' && selectedGuide ? (
            <GuideDetailView
              key={selectedGuide.id}
              guide={selectedGuide}
              workbenchAt={openStep?.guideId === selectedGuide.id ? openStep.at : null}
              onWorkbench={(at) =>
                setOpenStep(at === null ? null : { guideId: selectedGuide.id, at })
              }
              reviewLeft={reviewCount}
              canExportToDrive={Boolean(token)}
              onNotice={showToast}
              onBack={closeGuide}
              onEdit={(g) => {
                setEditingGuide(g);
                setEditorOpen(true);
              }}
              onDelete={requestDeleteGuide}
              onMarkReviewed={handleMarkReviewed}
              onExportToDrive={requestExportGuideToDrive}
              onAddFinishedImages={handleAddFinishedImages}
              onSetImages={handleSetImages}
              onFixPaints={(fixed, message) => {
                library.save(fixed);
                showToast('success', message);
              }}
              otherGuidesWith={(paint) => alsoMismatchedIn(guides, selectedGuide, paint)}
              allGuides={guides}
              onOpenGuideStep={(guide, index) => {
                setOpenStep({ guideId: guide.id, at: index });
                setSelectedGuideId(guide.id);
              }}
              onFixPaintEverywhere={fixPaintEverywhere}
              findVideo={(guide) => findGuideVideo(guide, device.folders)}
              onFilterByPaint={(paintName) => {
                setSelectedGuideId(null);
                setFilters({ paintQuery: paintName, sortBy: 'updatedDesc' });
              }}
              onFilterByFaction={(factionName) => {
                setSelectedGuideId(null);
                setFilters({ faction: factionName, sortBy: 'updatedDesc' });
              }}
              collections={collections}
              onSetCollections={handleSetCollections}
              onSetProgress={handleSetProgress}
            />
          ) : activeTab === 'library' ? (
            <GuideLibraryView
              guides={filteredGuides}
              allGuides={guides}
              recentGuideIds={recentGuideIds}
              reviewCount={reviewCount}
              backupCount={backupCount}
              autoRedo={autoRedo}
              onAutoRedoChange={(on) => {
                setAutoRedo(on);
                try {
                  window.localStorage.setItem(AUTO_REDO_KEY, on ? '1' : '0');
                } catch {
                  // Private browsing: it lasts for this visit.
                }
              }}
              mismatchCount={mismatchCount}
              onFixPaintEverywhere={fixPaintEverywhere}
              onRedoBackupGuides={() => void handleRedoBackupGuides()}
              facets={facets}
              filters={filters}
              onFiltersChange={setFilters}
              onResetFilters={() => setFilters({ sortBy: 'updatedDesc' })}
              onOpenGuide={openGuide}
              onResumeGuide={resumeGuide}
              onSetCollections={handleSetCollections}
              onEditGuide={(guide) => {
                setEditingGuide(guide);
                setEditorOpen(true);
              }}
              onDeleteGuide={requestDeleteGuide}
              onCreateGuide={() => {
                setEditingGuide(null);
                setEditorOpen(true);
              }}
              onGoToDriveVideos={() => setActiveTab('drive')}
            />
          ) : activeTab === 'drive' ? (
            <DriveVideosView
              accessToken={token}
              existingGuides={guides}
              draft={videoDraft}
              onDraftChange={setVideoDraft}
              queue={queue}
              device={device}
              onOpenGeminiKey={() => setGeminiKeyDialogOpen(true)}
              onMakeGuides={handleMakeGuides}
              onOpenGuideById={(guideId) => {
                setSelectedGuideId(guideId);
                setActiveTab('library');
              }}
              onAuthExpired={handleAuthExpired}
              onReconnectDrive={(forceConsent?: boolean) =>
                handleLogin(Boolean(forceConsent))
              }
              keepScreenAwake={keepScreenAwake}
              onToggleKeepScreenAwake={setKeepScreenAwake}
              wakeLockActive={wakeLock.active}
              wakeLockBlocked={wakeLock.blocked}
            />
          ) : activeTab === 'recipes' || activeTab === 'steps' ? (
            <RecipeBookView
              guides={guides}
              finding={activeTab === 'steps'}
              onFindingChange={(finding) => setActiveTab(finding ? 'steps' : 'recipes')}
              findStep={
    <StepSearchView
                  guides={guides}
                  onNeedsKey={() => setGeminiKeyDialogOpen(true)}
                  onOpenStep={(guide, index) => {
                    setOpenStep({ guideId: guide.id, at: index });
                    setSelectedGuideId(guide.id);
                    setActiveTab('library');
                  }}
                />
              }
              onSaveGuide={(guide) => library.save(guide)}
              onOpenStep={(guide, index) => {
                setOpenStep({ guideId: guide.id, at: index });
                setSelectedGuideId(guide.id);
                setActiveTab('library');
              }}
            />
          ) : activeTab === 'projects' ? (
            <ProjectsView
              guides={guides}
              onOpenStep={(guide, index) => {
                setOpenStep({ guideId: guide.id, at: index });
                setSelectedGuideId(guide.id);
                setActiveTab('library');
              }}
            />
          ) : activeTab === 'paints' ? (
            <PaintIndexView
              catalog={paintCatalog}
              guides={guides}
              onSelectPaint={(paintName) => {
                setFilters({ paintQuery: paintName, sortBy: 'updatedDesc' });
                setSelectedGuideId(null);
                setActiveTab('library');
              }}
            />
          ) : activeTab === 'accuracy' ? (
            <AccuracyView />
          ) : (
            <SchemaView
              guides={guides}
              cloud={{
                library: libraryState,
                project: firebaseConfig.projectId,
                database: firebaseConfig.firestoreDatabaseId,
                onSync: () => void library.sync(true),
              }}
              canUseDrive={Boolean(token)}
              isUsingDrive={isUsingDriveBackup}
              onRestoreFromDrive={handleRestoreFromDrive}
              onSaveToDrive={requestSaveLibraryToDrive}
              onDownloadBackup={handleDownloadBackup}
              onRestoreFromFile={handleRestoreFromFile}
              onDeleteAll={requestDeleteAllGuides}
              drivePhotos={{
                on: keepsPhotosInDrive,
                toCopy: photosToCopy(guides),
                progress: photoCopy,
                problem: photoCopyProblem,
                onToggle: (on) => {
                  setPhotosInDrive(on);
                  setKeepsPhotosInDrive(on);
                  // Guides whose photos are in Drive go to the cloud again, as previews or whole.
                  library.photoPolicyChanged();
                },
                onCopy: () => void handleCopyPhotosToDrive(),
                onStop: () => photoCopyAbort.current?.abort(),
                onConnect: () => void handleLogin(false),
              }}
              mend={{
                damaged: guidesMissingPhotos(guides),
                working: mending,
                done: mended,
                problem: mendProblem,
                onRetake: () => void handleRetakeStepPhotos(false),
                // Only the app on this computer has a model to choose frames with.
                better: isLocalApp ? guides.reduce((sum, guide) => sum + (isFromVideo(guide) ? stepsToRetake(guide, true).length - stepsToRetake(guide).length : 0), 0) : 0,
                onRetakeBetter: () => void handleRetakeStepPhotos(true),
                // The local model looks for the finished model: only in the app on this computer.
                onRetakeFinished: isLocalApp ? () => void handleRetakeFinished() : null,
                needsFolder: mendNeedsFolder,
                onChooseFolder: () => void device.choose().then(() => setMendNeedsFolder(false)),
                onFromDrive: () => void handlePutBackFromDrive(),
                onStop: () => mendAbort.current?.abort(),
              }}
              localBackups={
                isLocalApp
                  ? { standing: localBackups, working: backingUp, onBackUp: () => void backUpHere(true), onOpen: () => void openLocalBackups() }
                  : null
              }
              downloadedAt={backupDownloadedOn}
            />
          )}
          </Suspense>
        </main>
      </div>

      {/* Floats over the header, so a message never pushes the page down. */}
      <div
        role="status"
        className="no-print pointer-events-none fixed inset-x-4 top-2 z-[60] flex justify-center"
      >
        <Presence show={toast !== null}>
          {toast && (
            <div
              className={`toast pointer-events-auto max-w-lg px-4 py-3 rounded-md border shadow-lg text-sm flex items-center justify-between gap-3 ${
                toast.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {toast.tone === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                )}
                <span>{toast.message}</span>
              </div>
              {toast.action && (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.run();
                    setToast(null);
                  }}
                  className="-my-1.5 inline-flex min-h-11 shrink-0 items-center px-3 font-semibold underline underline-offset-4"
                >
                  {toast.action.label}
                </button>
              )}
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
                className="-m-2 flex size-11 shrink-0 items-center justify-center opacity-70 hover:opacity-100 transition-opacity"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </Presence>
      </div>

      <Suspense fallback={null}>
      <Presence show={editorOpen} resetOnReopen>
        <GuideEditorModal
          initialGuide={editingGuide}
          accessToken={token}
          onSave={handleSaveGuide}
          onClose={() => {
            setEditorOpen(false);
            setEditingGuide(null);
          }}
        />
      </Presence>
      </Suspense>

      <Presence show={geminiKeyDialogOpen} resetOnReopen>
        <GeminiKeyDialog
          usesServerKey={!needsOwnGeminiKey}
          onClose={() => setGeminiKeyDialogOpen(false)}
          onSaved={() => {
            showToast('success', 'Gemini settings saved in this browser.');
            if (queue.pauseReason === 'gemini-key') {queue.resume();}
          }}
        />
      </Presence>

      <Presence show={libraryState.unclaimedCount > 0 && !pendingConfirm}>
        <ConfirmDialog
          title={`Add ${libraryState.unclaimedCount} ${
            libraryState.unclaimedCount === 1 ? 'guide' : 'guides'
          } from this browser?`}
          description="This browser has guides that were saved without an account. If they are yours, add them. Otherwise they stay here for whoever they belong to, and you won't be asked again."
          confirmLabel="Add to My Library"
          isBusy={isConfirmBusy}
          onConfirm={handleClaim}
          onCancel={() => void library.declineClaim()}
        />
      </Presence>

      <Presence show={pendingConfirm !== null}>
        <ConfirmDialog
          title={pendingConfirm?.title || ''}
          description={pendingConfirm?.description || ''}
          details={pendingConfirm?.details}
          confirmLabel={pendingConfirm?.confirmLabel || 'Confirm'}
          destructive={pendingConfirm?.destructive}
          isBusy={isConfirmBusy}
          onConfirm={handleRunPendingConfirm}
          onCancel={() => setPendingConfirm(null)}
        />
      </Presence>
    </div>
  );
}
