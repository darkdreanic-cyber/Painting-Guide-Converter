import { lazy, Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  CheckCircle2,
  Database,
  Film,
  KeyRound,
  LogOut,
  Menu,
  Palette,
  Plus,
  X,
  AlertCircle,
} from 'lucide-react';
import type {
  DriveFileItem,
  FinishedModelImage,
  GuideFilterQuery,
  PaintingGuide,
} from './types/paintingGuide';
import {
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
  loadDatabaseFromDrive,
  saveDatabaseToDrive,
} from './services/driveApi';
import { useGuideLibrary } from './hooks/useGuideLibrary';
import { SignedOutLanding } from './components/SignedOutLanding';
import { GuideLibraryView } from './components/GuideLibraryView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GeminiKeyDialog } from './components/GeminiKeyDialog';
import {
  getStoredGeminiKey,
  getServerInfo,
} from './services/analysisMode';
import { useScreenWakeLock } from './hooks/useScreenWakeLock';
import { useExtractionQueue } from './hooks/useExtractionQueue';
import { isActiveJob, isLikelyVideoFile } from './utils/extractionQueue';
import { parseDatabaseJson } from './utils/parseDatabase';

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
const SchemaView = lazy(() =>
  import('./components/SchemaView').then((m) => ({ default: m.SchemaView }))
);
const GuideEditorModal = lazy(() =>
  import('./components/GuideEditorModal').then((m) => ({ default: m.GuideEditorModal }))
);

function ViewLoading() {
  return (
    <div className="py-16 flex justify-center" role="status" aria-label="Loading">
      <div className="w-6 h-6 border-2 border-[#1D4ED8] border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

type ActiveTab = 'library' | 'drive' | 'paints' | 'schema';

interface ToastBanner {
  id: string;
  tone: 'success' | 'error';
  message: string;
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

function FullPageSpinner({ message }: { message: string }) {
  return (
    <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
      <div className="text-center space-y-2">
        <div className="w-8 h-8 border-2 border-[#1D4ED8] border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-sm text-slate-600">{message}</p>
      </div>
    </div>
  );
}

export default function App() {
  const autostart = useMemo(() => isAutostartWorkspaceEnabled(), []);

  const [isCheckingAuth, setIsCheckingAuth] = useState(!autostart);
  const [needsAuth, setNeedsAuth] = useState(!autostart);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('library');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [filters, setFilters] = useState<GuideFilterQuery>({
    sortBy: 'updatedDesc',
  });
  const [selectedGuideId, setSelectedGuideId] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingGuide, setEditingGuide] = useState<PaintingGuide | null>(null);
  const [keepScreenAwake, setKeepScreenAwake] = useState(true);
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(
    null
  );
  const [isConfirmBusy, setIsConfirmBusy] = useState(false);
  const [toast, setToast] = useState<ToastBanner | null>(null);
  // Static hosting (no Express backend): Gemini runs in the browser with the user's own key.
  const [needsOwnGeminiKey, setNeedsOwnGeminiKey] = useState(false);
  const [geminiKeyDialogOpen, setGeminiKeyDialogOpen] = useState(false);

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

  const showToast = (tone: 'success' | 'error', message: string) => {
    const id = generateId('toast');
    setToast({ id, tone, message });
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 4500);
  };

  const isSignedOut = needsAuth && !(isLocalApp && signInSkipped);
  const library = useGuideLibrary(
    isCheckingAuth || isSignedOut ? undefined : (user?.uid ?? null),
    (message) => showToast('error', message)
  );
  const db = library.db;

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
        'Your Google Drive session expired. Click Connect Google Drive in Add Videos to refresh it.'
      );
    } else {
      setNeedsAuth(true);
      setAuthNotice(
        'Your Google Drive session expired. Please sign in again to continue.'
      );
    }
  };

  const syncFromDriveWithToken = async (accessToken: string, quiet = false) => {
    setIsSyncingDrive(true);
    try {
      const remote = await loadDatabaseFromDrive(accessToken);
      if (remote) {
        library.mergeIn(remote.db, { restoreDeleted: !quiet });
        if (!quiet) {
          showToast(
            'success',
            `Loaded ${remote.db.guides.length} painting ${
              remote.db.guides.length === 1 ? 'guide' : 'guides'
            } from Google Drive.`
          );
        }
      } else if (!quiet) {
        showToast(
          'success',
          'No saved library file found in Google Drive yet. Save your library to create one.'
        );
      }
    } catch (error) {
      if (error instanceof DriveAuthError) {
        handleAuthExpired();
        return;
      }
      if (!quiet) {
        showToast(
          'error',
          error instanceof Error
            ? error.message
            : 'Could not load library from Google Drive.'
        );
      }
    } finally {
      setIsSyncingDrive(false);
    }
  };

  // Quietly check for a library file saved in Drive, once per Drive connection
  const checkedDriveTokenRef = useRef<string | null>(null);
  const checkDriveQuietly = useEffectEvent((accessToken: string) =>
    syncFromDriveWithToken(accessToken, true)
  );
  const isLibraryReady = library.isReady;
  useEffect(() => {
    if (!token || !isLibraryReady || checkedDriveTokenRef.current === token) {return;}
    checkedDriveTokenRef.current = token;
    void checkDriveQuietly(token);
  }, [token, isLibraryReady]);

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
  };

  const facets = useMemo(() => buildFacetSummary(db.guides), [db.guides]);
  const filteredGuides = useMemo(
    () => filterGuides(db.guides, filters),
    [db.guides, filters]
  );
  const paintCatalog = useMemo(
    () => extractPaintCatalog(db.guides),
    [db.guides]
  );
  const selectedGuide = useMemo(
    () => db.guides.find((g) => g.id === selectedGuideId) || null,
    [db.guides, selectedGuideId]
  );
  const queue = useExtractionQueue({
    guides: db.guides,
    getDriveToken: () => token,
    onGuide: (extracted) => {
      // Saved straight away so a long batch never loses work, but flagged until a person checks it.
      library.saveGuide(withReviewFlag(extracted, true));
    },
    onDriveAuthExpired: () => handleAuthExpired(),
    onGeminiKeyMissing: () => setGeminiKeyDialogOpen(true),
    onDrained: ({ succeeded, failed, lastGuide, lastError }) => {
      if (succeeded + failed === 1) {
        if (lastGuide) {showToast('success', `Extracted "${lastGuide.title}".`);}
        else {showToast('error', lastError || 'Failed to analyze video.');}
        return;
      }
      showToast(
        failed === 0 ? 'success' : 'error',
        failed === 0
          ? `Extracted ${succeeded} guides.`
          : `Extracted ${succeeded} of ${succeeded + failed} guides; ${failed} failed. Use Retry failed in the job list.`
      );
    },
  });
  const jobs = queue.jobs;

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

  const handleSaveGuide = (guide: PaintingGuide) => {
    // Saving from the editor means a person has been through it.
    const cleanGuide = library.saveGuide(withReviewFlag(guide, false));
    setEditorOpen(false);
    setEditingGuide(null);
    setSelectedGuideId(cleanGuide.id);
    setActiveTab('library');
    showToast('success', `Saved "${cleanGuide.title}" to your guide database.`);
  };

  const handleAddFinishedImages = (
    guide: PaintingGuide,
    newImages: Array<FinishedModelImage>
  ) => {
    const updated = library.saveGuide({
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

  const handleMarkReviewed = (guide: PaintingGuide) => {
    library.saveGuide(withReviewFlag(guide, false));
  };

  const reviewCount = useMemo(
    () => db.guides.filter(needsReview).length,
    [db.guides]
  );

  const requestDeleteGuide = (guide: PaintingGuide) => {
    setPendingConfirm({
      title: `Delete "${guide.title}"?`,
      description:
        'This removes the painting guide, its paint recipe records, and its steps from your painting guide database. Your original video in Google Drive will not be modified.',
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
        library.removeGuide(guide.id);
        showToast('success', `Deleted "${guide.title}".`);
      },
    });
  };

  const requestSaveLibraryToDrive = () => {
    if (!token) {
      handleAuthExpired();
      return;
    }

    setPendingConfirm({
      title: db.driveSyncFileId
        ? 'Update painting guides library in Google Drive?'
        : 'Save painting guides library to Google Drive?',
      description: db.driveSyncFileId
        ? 'This will overwrite your existing brushwork-codex-guides.json file in Google Drive with your current guide database.'
        : 'This will create brushwork-codex-guides.json in your Google Drive containing your saved guides.',
      details: [
        `File: brushwork-codex-guides.json`,
        `Guides included: ${db.guides.length}`,
      ],
      confirmLabel: db.driveSyncFileId ? 'Overwrite in Drive' : 'Save to Drive',
      onConfirm: async () => {
        setIsSyncingDrive(true);
        try {
          const result = await saveDatabaseToDrive(
            token,
            db,
            db.driveSyncFileId
          );
          library.setDriveSyncFileId(result.fileId);
          showToast(
            'success',
            'Saved painting guide library to Google Drive.'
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
              : 'Failed to save library to Google Drive.'
          );
        } finally {
          setIsSyncingDrive(false);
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
        'This will create a Markdown painting recipe file in your Google Drive containing the model, faction, paint list, and instructor steps.',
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

  /** Tells the user what happened when videos were added to the queue. */
  const reportEnqueue = (result: { added: number; skipped: number }, sawVideos: boolean) => {
    if (!sawVideos) {
      showToast('error', 'No video files were found in that selection.');
      return;
    }
    const skippedNote =
      result.skipped > 0
        ? ` Skipped ${result.skipped} that ${result.skipped === 1 ? 'already has a guide or is' : 'already have guides or are'} already queued.`
        : '';
    if (result.added === 0) {
      showToast(
        'error',
        `Nothing to analyze.${skippedNote} Tick "Re-analyze videos that already have guides" to run them again.`
      );
    } else if (result.skipped > 0) {
      showToast(
        'success',
        `Queued ${result.added} ${result.added === 1 ? 'video' : 'videos'}.${skippedNote}`
      );
    }
  };

  const handleAnalyzeDriveVideos = (
    videosToProcess: Array<DriveFileItem>,
    folderPath: string,
    instructorHint: string,
    includeExisting: boolean
  ) => {
    if (!token) {
      handleAuthExpired();
      return;
    }
    if (!ensureGeminiReady()) {return;}
    if (keepScreenAwake) {void wakeLock.requestNow();}
    reportEnqueue(
      queue.enqueueDriveVideos(videosToProcess, folderPath, instructorHint, includeExisting),
      videosToProcess.length > 0
    );
  };

  const handleAnalyzeLocalVideos = (
    files: Array<File>,
    instructorHint: string,
    includeExisting: boolean
  ) => {
    if (!ensureGeminiReady()) {return;}
    if (keepScreenAwake) {void wakeLock.requestNow();}
    reportEnqueue(
      queue.enqueueLocalFiles(files, instructorHint, includeExisting),
      files.some(isLikelyVideoFile)
    );
  };

  const handleImportDatabaseJson = async (file: File) => {
    try {
      const { db: imported, skipped } = parseDatabaseJson(await file.text());
      library.mergeIn(imported, { restoreDeleted: true });
      const count = imported.guides.length;
      showToast(
        'success',
        `Imported ${count} painting ${count === 1 ? 'guide' : 'guides'}.${
          skipped > 0
            ? ` Skipped ${skipped} unreadable ${skipped === 1 ? 'entry' : 'entries'}.`
            : ''
        }`
      );
    } catch (error) {
      showToast(
        'error',
        error instanceof Error
          ? error.message
          : 'Could not parse the selected JSON backup.'
      );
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

  if (!library.isReady) {
    return <FullPageSpinner message="Loading your guide library..." />;
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof BookOpen;
    count?: number;
  }> = [
    {
      id: 'library',
      label: 'Guide Library',
      icon: BookOpen,
      count: db.guides.length,
    },
    { id: 'drive', label: 'Add Videos', icon: Film },
    {
      id: 'paints',
      label: 'Paint Index',
      icon: Palette,
      count: paintCatalog.length,
    },
    { id: 'schema', label: 'Database Schema', icon: Database },
  ];

  const breadcrumbLabel =
    selectedGuide && activeTab === 'library'
      ? `Guide Library / ${selectedGuide.title}`
      : navItems.find((item) => item.id === activeTab)?.label || 'Guide Library';

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => {
              setActiveTab('library');
              setSelectedGuideId(null);
            }}
            className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap"
          >
            Brushwork Codex
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'library') {setSelectedGuideId(null);}
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#1D4ED8]/10 text-[#1D4ED8]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span className="text-xs font-mono tabular-nums opacity-75">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          {needsOwnGeminiKey && (
            <button
              type="button"
              onClick={() => {
                setGeminiKeyDialogOpen(true);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Gemini API key
            </button>
          )}
          {user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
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
                className="p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleLogin(false)}
              className="w-full px-3 py-2 text-xs font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
            >
              Connect Google Drive
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div
          className="no-print fixed inset-0 z-40 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="font-[family-name:var(--font-display)] text-base font-bold text-slate-900">
                Brushwork Codex
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      if (item.id !== 'library') {setSelectedGuideId(null);}
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-sm font-medium ${
                      isActive
                        ? 'bg-[#1D4ED8]/10 text-[#1D4ED8]'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && (
                      <span className="text-xs font-mono tabular-nums">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="px-3 pb-2">
              {needsOwnGeminiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setGeminiKeyDialogOpen(true);
                    setMobileNavOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Gemini API key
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
                  className="text-xs font-medium text-slate-700 hover:text-red-600"
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold text-slate-900 truncate">
              {breadcrumbLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingGuide(null);
              setEditorOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Guide
          </button>
        </header>

        {toast && (
          <div
            role="status"
            className={`no-print mx-4 sm:mx-8 mt-4 px-4 py-3 rounded-md border text-sm flex items-center justify-between gap-3 ${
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
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="p-1 opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6">
          <Suspense fallback={<ViewLoading />}>
          {activeTab === 'library' && selectedGuide ? (
            <GuideDetailView
              key={selectedGuide.id}
              guide={selectedGuide}
              canExportToDrive={Boolean(token)}
              onBack={() => setSelectedGuideId(null)}
              onEdit={(g) => {
                setEditingGuide(g);
                setEditorOpen(true);
              }}
              onDelete={requestDeleteGuide}
              onMarkReviewed={handleMarkReviewed}
              onExportToDrive={requestExportGuideToDrive}
              onAddFinishedImages={handleAddFinishedImages}
              onFilterByPaint={(paintName) => {
                setSelectedGuideId(null);
                setFilters({ paintQuery: paintName, sortBy: 'updatedDesc' });
              }}
              onFilterByFaction={(factionName) => {
                setSelectedGuideId(null);
                setFilters({ faction: factionName, sortBy: 'updatedDesc' });
              }}
            />
          ) : activeTab === 'library' ? (
            <GuideLibraryView
              guides={filteredGuides}
              totalGuideCount={db.guides.length}
              reviewCount={reviewCount}
              facets={facets}
              filters={filters}
              onFiltersChange={setFilters}
              onResetFilters={() => setFilters({ sortBy: 'updatedDesc' })}
              onOpenGuide={(guide) => setSelectedGuideId(guide.id)}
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
              existingGuides={db.guides}
              jobs={jobs}
              queue={queue}
              onOpenGeminiKey={() => setGeminiKeyDialogOpen(true)}
              onAnalyzeDriveVideos={handleAnalyzeDriveVideos}
              onAnalyzeLocalVideos={handleAnalyzeLocalVideos}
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
          ) : activeTab === 'paints' ? (
            <PaintIndexView
              catalog={paintCatalog}
              guides={db.guides}
              onSelectPaint={(paintName) => {
                setFilters({ paintQuery: paintName, sortBy: 'updatedDesc' });
                setSelectedGuideId(null);
                setActiveTab('library');
              }}
            />
          ) : (
            <SchemaView
              db={db}
              canSyncDrive={Boolean(token)}
              isSyncingDrive={isSyncingDrive}
              onSyncFromDrive={() => {
                if (token) {void syncFromDriveWithToken(token, false);}
              }}
              onRequestSaveToDrive={requestSaveLibraryToDrive}
              onImportDatabaseJson={handleImportDatabaseJson}
            />
          )}
          </Suspense>
        </main>
      </div>

      <Suspense fallback={null}>
      {editorOpen && (
        <GuideEditorModal
          initialGuide={editingGuide}
          accessToken={token}
          onSave={handleSaveGuide}
          onClose={() => {
            setEditorOpen(false);
            setEditingGuide(null);
          }}
        />
      )}
      </Suspense>

      {geminiKeyDialogOpen && (
        <GeminiKeyDialog
          onClose={() => setGeminiKeyDialogOpen(false)}
          onSaved={() => {
            showToast('success', 'Gemini settings saved in this browser.');
            if (queue.pauseReason === 'gemini-key') {queue.resume();}
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        details={pendingConfirm?.details}
        confirmLabel={pendingConfirm?.confirmLabel || 'Confirm'}
        destructive={pendingConfirm?.destructive}
        isBusy={isConfirmBusy}
        onConfirm={handleRunPendingConfirm}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
