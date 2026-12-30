import { useEffect, useMemo, useState } from 'react';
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
  ExtractionJob,
  FinishedModelImage,
  GuideFilterQuery,
  PaintingGuide,
  PaintingGuideDatabase,
} from './types/paintingGuide';
import {
  buildFacetSummary,
  deleteGuideFromDb,
  extractPaintCatalog,
  filterGuides,
  generateId,
  sanitizeGuide,
  upsertGuideInDb,
} from './utils/guideDb';
import {
  clearAccessToken,
  getGoogleAuthErrorDetails,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  analyzeDriveVideoOnServer,
  analyzeLocalVideoOnServer,
  DriveAuthError,
  exportGuideMarkdownToDrive,
  loadDatabaseFromDrive,
  saveDatabaseToDrive,
} from './services/driveApi';
import {
  loadIndexedDbDatabase,
  loadLocalDatabase,
  mergeDatabases,
  saveLocalDatabase,
} from './services/storageService';
import {
  deleteGuideFromFirestore,
  formatFirestoreUserMessage,
  loadGuidesFromFirestore,
  saveGuideToFirestore,
} from './services/firestoreGuides';
import { SignedOutLanding } from './components/SignedOutLanding';
import { GuideLibraryView } from './components/GuideLibraryView';
import { GuideDetailView } from './components/GuideDetailView';
import { DriveVideosView } from './components/DriveVideosView';
import { PaintIndexView } from './components/PaintIndexView';
import { SchemaView } from './components/SchemaView';
import { GuideEditorModal } from './components/GuideEditorModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GeminiKeyDialog } from './components/GeminiKeyDialog';
import {
  GeminiKeyMissingError,
  getStoredGeminiKey,
  hasAnalysisServer,
} from './services/browserAnalysis';
import { useScreenWakeLock } from './hooks/useScreenWakeLock';

type ActiveTab = 'library' | 'drive' | 'paints' | 'schema';

interface ToastBanner {
  id: string;
  tone: 'success' | 'error';
  message: string;
}

interface PendingConfirm {
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}

const VIDEO_EXTENSIONS = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|flv|mpe?g|3gp)$/i;

/** Folder picks include every file; some video types (e.g. .mkv) report no MIME type. */
function isLikelyVideoFile(file: File): boolean {
  return file.type.startsWith('video/') || VIDEO_EXTENSIONS.test(file.name);
}

function isAutostartWorkspaceEnabled(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  } catch {
    return false;
  }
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
  const [db, setDb] = useState<PaintingGuideDatabase>(() =>
    loadLocalDatabase()
  );
  const [isIdbHydrated, setIsIdbHydrated] = useState(false);
  const [filters, setFilters] = useState<GuideFilterQuery>({
    sortBy: 'updatedDesc',
  });
  const [selectedGuideId, setSelectedGuideId] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingGuide, setEditingGuide] = useState<PaintingGuide | null>(null);
  const [jobs, setJobs] = useState<ExtractionJob[]>([]);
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

  useEffect(() => {
    void hasAnalysisServer().then((hasServer) => setNeedsOwnGeminiKey(!hasServer));
  }, []);

  const setJobMessage = (jobId: string, message: string) =>
    setJobs((prev) =>
      prev.map((j) => (j.id === jobId ? { ...j, message } : j))
    );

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

  useEffect(() => {
    let cancelled = false;
    loadIndexedDbDatabase()
      .then((idbDb) => {
        if (cancelled) return;
        if (idbDb && idbDb.guides.length > 0) {
          setDb((prev) => mergeDatabases(prev, idbDb));
        }
      })
      .finally(() => {
        if (!cancelled) setIsIdbHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isIdbHydrated) return;
    saveLocalDatabase(db);
  }, [db, isIdbHydrated]);

  useEffect(() => {
    if (autostart) {
      setIsCheckingAuth(false);
      setNeedsAuth(false);
      return;
    }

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

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || !isIdbHydrated) return;
    let cancelled = false;

    const syncCloudGuides = async () => {
      try {
        const [remoteGuides, idbDb] = await Promise.all([
          loadGuidesFromFirestore(uid),
          loadIndexedDbDatabase(),
        ]);
        if (cancelled) return;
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
          if (cancelled) break;
          await saveGuideToFirestore(uid, localGuide);
        }
      } catch (err) {
        if (!cancelled) {
          showToast('error', formatFirestoreUserMessage(err));
        }
      }
    };

    void syncCloudGuides();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, isIdbHydrated]);

  const handleAuthExpired = () => {
    clearAccessToken();
    setToken(null);
    if (user) {
      showToast(
        'error',
        'Your Google Drive session expired. Click Connect Google Drive in Drive Videos to refresh it.'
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
        setDb((prev) => mergeDatabases(prev, remote.db));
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
    } catch (err) {
      if (err instanceof DriveAuthError) {
        handleAuthExpired();
        return;
      }
      if (!quiet) {
        showToast(
          'error',
          err instanceof Error
            ? err.message
            : 'Could not load library from Google Drive.'
        );
      }
    } finally {
      setIsSyncingDrive(false);
    }
  };

  const handleLogin = async (forceConsent = false) => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    const wasAlreadySignedIn = Boolean(user);
    try {
      const result = await googleSignIn({ forceConsent });
      if (!result) return;
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
      if (wasAlreadySignedIn) {
        showToast('success', 'Google Drive connected.');
      }
      // Quietly check if an existing library file is already saved in Drive
      syncFromDriveWithToken(result.accessToken, true);
    } catch (err) {
      const details = getGoogleAuthErrorDetails(err);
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
    await logout();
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
  const hasActiveExtractionJobs = useMemo(
    () =>
      jobs.some(
        (j) =>
          j.status === 'queued' ||
          j.status === 'downloading' ||
          j.status === 'analyzing'
      ),
    [jobs]
  );
  const wakeLock = useScreenWakeLock(
    keepScreenAwake && hasActiveExtractionJobs
  );

  const persistGuideToCloud = (guide: PaintingGuide) => {
    const uid = user?.uid;
    if (!uid) return;
    void saveGuideToFirestore(uid, guide).catch((err) => {
      showToast('error', formatFirestoreUserMessage(err));
    });
  };

  const handleSaveGuide = (guide: PaintingGuide) => {
    const cleanGuide = sanitizeGuide(guide);
    setDb((prev) => upsertGuideInDb(prev, cleanGuide));
    persistGuideToCloud(cleanGuide);
    setEditorOpen(false);
    setEditingGuide(null);
    setSelectedGuideId(cleanGuide.id);
    setActiveTab('library');
    showToast('success', `Saved "${cleanGuide.title}" to your guide database.`);
  };

  const handleAddFinishedImages = (
    guide: PaintingGuide,
    newImages: FinishedModelImage[]
  ) => {
    const updated = sanitizeGuide({
      ...guide,
      finishedImages: [...(guide.finishedImages || []), ...newImages],
    });
    setDb((prev) => upsertGuideInDb(prev, updated));
    persistGuideToCloud(updated);
    showToast(
      'success',
      `Added ${newImages.length} finished model ${
        newImages.length === 1 ? 'photo' : 'photos'
      } to "${updated.title}".`
    );
  };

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
      onConfirm: async () => {
        setDb((prev) => deleteGuideFromDb(prev, guide.id));
        if (selectedGuideId === guide.id) {
          setSelectedGuideId(null);
        }
        if (user?.uid) {
          try {
            await deleteGuideFromFirestore(user.uid, guide.id);
          } catch (err) {
            showToast('error', formatFirestoreUserMessage(err));
            return;
          }
        }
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
          setDb((prev) => ({ ...prev, driveSyncFileId: result.fileId }));
          showToast(
            'success',
            'Saved painting guide library to Google Drive.'
          );
        } catch (err) {
          if (err instanceof DriveAuthError) {
            handleAuthExpired();
            return;
          }
          showToast(
            'error',
            err instanceof Error
              ? err.message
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
        } catch (err) {
          if (err instanceof DriveAuthError) {
            handleAuthExpired();
            return;
          }
          showToast(
            'error',
            err instanceof Error
              ? err.message
              : 'Could not save guide to Google Drive.'
          );
        }
      },
    });
  };

  const handleAnalyzeDriveVideos = async (
    videosToProcess: DriveFileItem[],
    folderPath: string,
    instructorHint: string
  ) => {
    if (!token) {
      handleAuthExpired();
      return;
    }
    if (!ensureGeminiReady()) return;

    if (keepScreenAwake) {
      void wakeLock.requestNow();
    }

    const createdJobs: ExtractionJob[] = videosToProcess.map((v) => ({
      id: generateId('job'),
      fileId: v.id,
      fileName: v.name,
      status: 'queued',
      message: 'Queued for extraction...',
    }));
    setJobs((prev) => [...createdJobs, ...prev]);

    for (let i = 0; i < videosToProcess.length; i += 1) {
      const video = videosToProcess[i];
      const jobId = createdJobs[i].id;

      setJobs((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? {
                ...j,
                status: 'analyzing',
                message:
                  'Downloading from Google Drive & extracting steps, paints, model, and faction...',
              }
            : j
        )
      );

      try {
        const extractedGuide = await analyzeDriveVideoOnServer({
          accessToken: token,
          video,
          folderPath: video.folderPath || folderPath,
          instructorHint: instructorHint || undefined,
          onProgress: (message) => setJobMessage(jobId, message),
        });

        setDb((prev) => upsertGuideInDb(prev, extractedGuide));
        persistGuideToCloud(extractedGuide);

        setJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: 'completed',
                  guideId: extractedGuide.id,
                  message: `Extracted ${extractedGuide.paints.length} paints, ${extractedGuide.steps.length} steps, and ${extractedGuide.finishedImages.length} model ${
                    extractedGuide.finishedImages.length === 1
                      ? 'photo'
                      : 'photos'
                  } for ${extractedGuide.model.name} (${extractedGuide.faction.name}).`,
                }
              : j
          )
        );
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleAuthExpired();
          return;
        }
        if (err instanceof GeminiKeyMissingError) {
          setGeminiKeyDialogOpen(true);
        }
        const msg =
          err instanceof Error ? err.message : 'Failed to analyze video.';
        setJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? { ...j, status: 'error', error: msg, message: msg }
              : j
          )
        );
      }
    }
  };

  const handleAnalyzeLocalVideos = async (files: File[], instructorHint: string) => {
    const videos = files
      .filter(isLikelyVideoFile)
      .sort((x, y) =>
        (x.webkitRelativePath || x.name).localeCompare(
          y.webkitRelativePath || y.name,
          undefined,
          { numeric: true }
        )
      );
    if (videos.length === 0) {
      showToast('error', 'No video files were found in that selection.');
      return;
    }
    if (!ensureGeminiReady()) return;
    if (keepScreenAwake) {
      void wakeLock.requestNow();
    }

    const createdJobs: ExtractionJob[] = videos.map((file) => ({
      id: generateId('job'),
      fileName: file.name,
      status: 'queued',
      message: 'Queued for extraction...',
    }));
    setJobs((prev) => [...createdJobs, ...prev]);

    let succeeded = 0;
    let lastError = '';
    // One at a time: keeps memory, upload bandwidth and Gemini rate limits in check.
    for (let i = 0; i < videos.length; i += 1) {
      const file = videos[i];
      const jobId = createdJobs[i].id;
      // "Tutorials/Space Marines/video.mp4" -> "Tutorials/Space Marines" as context for Gemini
      const folderPath = file.webkitRelativePath
        ? file.webkitRelativePath.split('/').slice(0, -1).join(' / ')
        : undefined;

      setJobs((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? {
                ...j,
                status: 'analyzing',
                message:
                  'Uploading video & extracting instructor steps, paint colours, model, and faction...',
              }
            : j
        )
      );

      try {
        const extractedGuide = await analyzeLocalVideoOnServer({
          file,
          folderPath: folderPath || undefined,
          instructorHint: instructorHint || undefined,
          onProgress: (message) => setJobMessage(jobId, message),
        });
        setDb((prev) => upsertGuideInDb(prev, extractedGuide));
        persistGuideToCloud(extractedGuide);
        succeeded += 1;
        setJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: 'completed',
                  guideId: extractedGuide.id,
                  message: `Extracted ${extractedGuide.paints.length} paints & ${extractedGuide.steps.length} steps for ${extractedGuide.model.name}.`,
                }
              : j
          )
        );
        if (videos.length === 1) {
          showToast('success', `Extracted "${extractedGuide.title}".`);
        }
      } catch (err) {
        if (err instanceof GeminiKeyMissingError) {
          setGeminiKeyDialogOpen(true);
        }
        lastError =
          err instanceof Error ? err.message : 'Failed to analyze local video.';
        const msg = lastError;
        setJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? { ...j, status: 'error', error: msg, message: msg }
              : j
          )
        );
      }
    }

    if (videos.length === 1) {
      if (lastError) showToast('error', lastError);
      return;
    }
    const failed = videos.length - succeeded;
    showToast(
      failed === 0 ? 'success' : 'error',
      failed === 0
        ? `Extracted ${succeeded} guides.`
        : `Extracted ${succeeded} of ${videos.length} guides; ${failed} failed. See the job list for details.`
    );
  };

  const handleImportDatabaseJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as PaintingGuideDatabase;
      if (!parsed || !Array.isArray(parsed.guides)) {
        throw new Error('JSON file does not contain a valid guides array.');
      }
      setDb((prev) => mergeDatabases(prev, parsed));
      if (user?.uid) {
        for (const importedGuide of parsed.guides) {
          persistGuideToCloud(importedGuide);
        }
      }
      showToast(
        'success',
        `Imported ${parsed.guides.length} painting ${
          parsed.guides.length === 1 ? 'guide' : 'guides'
        }.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Could not parse the selected JSON backup.'
      );
    }
  };

  const handleRunPendingConfirm = async () => {
    if (!pendingConfirm) return;
    setIsConfirmBusy(true);
    try {
      await pendingConfirm.onConfirm();
    } finally {
      setIsConfirmBusy(false);
      setPendingConfirm(null);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#1D4ED8] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600">Checking Google Drive session...</p>
        </div>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <SignedOutLanding
        onSignIn={() => handleLogin(false)}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: typeof BookOpen;
    count?: number;
  }[] = [
    {
      id: 'library',
      label: 'Guide Library',
      icon: BookOpen,
      count: db.guides.length,
    },
    { id: 'drive', label: 'Drive Videos', icon: Film },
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
                  if (item.id !== 'library') setSelectedGuideId(null);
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
                      if (item.id !== 'library') setSelectedGuideId(null);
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
          {activeTab === 'library' && selectedGuide ? (
            <GuideDetailView
              guide={selectedGuide}
              canExportToDrive={Boolean(token)}
              onBack={() => setSelectedGuideId(null)}
              onEdit={(g) => {
                setEditingGuide(g);
                setEditorOpen(true);
              }}
              onDelete={requestDeleteGuide}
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
                if (token) syncFromDriveWithToken(token, false);
              }}
              onRequestSaveToDrive={requestSaveLibraryToDrive}
              onImportDatabaseJson={handleImportDatabaseJson}
            />
          )}
        </main>
      </div>

      {editorOpen && (
        <GuideEditorModal
          open={editorOpen}
          initialGuide={editingGuide}
          accessToken={token}
          onSave={handleSaveGuide}
          onClose={() => {
            setEditorOpen(false);
            setEditingGuide(null);
          }}
        />
      )}

      <GeminiKeyDialog
        open={geminiKeyDialogOpen}
        onClose={() => setGeminiKeyDialogOpen(false)}
        onSaved={() => showToast('success', 'Gemini settings saved in this browser.')}
      />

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
