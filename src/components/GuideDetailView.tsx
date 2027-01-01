import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react';
import { rememberVideo } from '../services/guideVideo';
import { retakeGuidePhotos, stepsToRetake, unmarkedStepPhotos, whatWasTaken } from '../services/retakeStepPhotos';
import { stepsMissingPhotos } from '../utils/missingPhotos';
import { namedOnly } from '../utils/naming';
import { madeBy } from '../utils/guideMaker';
import { CompareGuides } from './CompareGuides';
import { lookOf } from '../paints/look';
import { PaintSwatch } from './PaintSwatch';
import { PaintStandIns } from './PaintStandIns';
import { answerKeyOf } from '../utils/guideScore';
import { guideAsScheme } from '../utils/schemeExport';
import { getServerInfo } from '../services/analysisMode';
import { useFullPhoto } from '../services/drivePhotos';
import { ShareToTablet } from './ShareToTablet';
import { PaintSwapLine } from './PaintSwapLine';
import { StepMixChip } from './StepMixChip';
import { PaintMismatchBox } from './PaintMismatchBox';
import { mismatchKey, paintMismatches, withPaintFixed, withPaintKept } from '../paints/mismatch';
import { RANGES, RANGE_NAMES } from '../paints/data/index';
import { coverageOf } from '../paints/swap';
import type { SwapTarget } from '../paints/swap';
import { useOwnedPaints } from '../hooks/useOwnedPaints';
import { useShowIn } from '../hooks/useShowIn';
import type { ShowIn } from '../hooks/useShowIn';
import { isAppTag, reviewPoints, unseenPaints } from '../utils/reviewNotes';
import { findStepPhoto, finishedPhotos } from '../utils/stepPhotos';
import { StepPhoto } from './StepPhoto';
import { optionGroups, sectionLabel } from '../utils/variations';
import { useChoices } from '../hooks/useChoices';
import { ConfirmDialog } from './ConfirmDialog';
import { FramePickerDialog } from './FramePickerDialog';
import { WorkbenchView } from './WorkbenchView';
import { flushSync } from 'react-dom';
import { useDragToDismiss } from '../hooks/useDragToDismiss';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ClipboardCheck,
  ExternalLink,
  Film,
  FolderPlus,
  Maximize2,
  Palette,
  TabletSmartphone,
  Pencil,
  Printer,
  Trash2,
  Upload,
  UploadCloud,
  X,
  Brush,
  BookOpen,
  Columns2,
} from 'lucide-react';
import { useBenchTips } from '../hooks/useBenchTips';
import { benchTipFor } from '../utils/benchTips';
import type { FinishedModelImage, GuideStep, PaintColor, PaintingGuide } from '../types/paintingGuide';
import type { Paint } from '../paints/core';
import {
  needsReview,
  exportGuideToMarkdown, generateId } from '../utils/guideDb';
import { compressImageFileToDataUrl } from '../utils/imageUtils';
import { describeProgress, nextStepNumber } from '../utils/libraryView';
import { Presence } from './Presence';
import { ActionMenu } from './library/ActionMenu';
import { CollectionsDialog } from './library/CollectionsDialog';
import { PaintsSheet } from './library/PaintsSheet';
import { PotRow } from './library/PotRow';

/**
 * Where the step-by-step view opens: a step (counted from 0), 'resume' for the next step
 * not yet done, or 'saved' for wherever this device last had it open.
 */
export type StepViewAt = number | 'resume' | 'saved';

interface GuideDetailViewProps {
  guide: PaintingGuide;
  canExportToDrive: boolean;
  onBack: () => void;
  onEdit: (guide: PaintingGuide) => void;
  onDelete: (guide: PaintingGuide) => void;
  onMarkReviewed: (guide: PaintingGuide) => void;
  onExportToDrive: (guide: PaintingGuide) => void;
  onAddFinishedImages: (guide: PaintingGuide, newImages: Array<FinishedModelImage>) => void;
  /** Replaces all the guide's images, after a frame was picked from the video by hand. */
  onSetImages: (guide: PaintingGuide, images: Array<FinishedModelImage>, message: string) => void;
  /** Saves the guide after one of its paints was put right, or kept as written. */
  onFixPaints: (guide: PaintingGuide, message: string) => void;
  /** Says something to the owner in passing: that an answer key was saved, or could not be. */
  onNotice?: (tone: 'success' | 'error', message: string) => void;
  /** How many other guides write this paint the same wrong way. */
  otherGuidesWith: (paint: PaintColor) => number;
  /** The whole library, for comparing this guide with another. */
  allGuides: Array<PaintingGuide>;
  /** Opens any guide step by step, at the step chosen. */
  onOpenGuideStep: (guide: PaintingGuide, stepIndex: number) => void;
  /** Puts a paint right, or with null keeps it as written, in every guide that writes it the same way. */
  onFixPaintEverywhere: (key: string, to: Paint | null, name: string) => void;
  /** Finds a guide's video among the folders the app remembers. */
  findVideo?: (guide: PaintingGuide) => Promise<File | null>;
  onFilterByPaint: (paintName: string) => void;
  onFilterByFaction: (factionName: string) => void;
  /** Every collection already in the library. */
  collections: Array<string>;
  onSetCollections: (guide: PaintingGuide, names: Array<string>) => void;
  /** The last step finished, or null to stop tracking this guide. */
  /** `offerUndo` when a deliberate tap may have thrown away steps already marked done. */
  onSetProgress: (guide: PaintingGuide, stepNumber: number | null, offerUndo?: boolean) => void;
  /** The step the step-by-step view is open on; null when it is shut. */
  workbenchAt: StepViewAt | null;
  onWorkbench: (at: StepViewAt | null) => void;
  /** How many guides, this one included, nobody has checked yet. */
  reviewLeft: number;
}

/** Saves text as a file in the browser's downloads. */
function download(text: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** A step's instruction, with its photo beside it when the guide has one. */
function StepBody({
  guide,
  step,
  onPickPhoto,
}: {
  guide: PaintingGuide;
  step: GuideStep;
  /** Opens the video to pick this step's photo by hand. Absent where that cannot be done. */
  onPickPhoto?: () => void;
}) {
  const photo = findStepPhoto(guide, step);
  const pick = onPickPhoto && (
    <button
      type="button"
      onClick={onPickPhoto}
      className="no-print inline-flex min-h-11 items-center gap-1.5 self-start rounded-md px-2.5 text-[13px] font-medium text-link hover:bg-blue-50 press"
    >
      <Film className="size-3.5" aria-hidden="true" />
      {photo ? 'Change photo' : 'Pick a photo from the video'}
      <span className="sr-only"> for step {step.stepNumber}</span>
    </button>
  );
  return (
    <div className="mt-2.5 flex flex-col gap-3 pl-11 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-relaxed text-slate-700">{step.instruction}</p>
        {!photo && pick && <div className="-ml-2 mt-1.5">{pick}</div>}
      </div>
      {photo && (
        <div className="flex w-full shrink-0 flex-col gap-1 sm:w-56">
          <StepPhoto photo={photo} label={`The model after step ${step.stepNumber}: ${step.title}`} className="w-full" />
          {pick}
        </div>
      )}
    </div>
  );
}

export function GuideDetailView({
  guide,
  canExportToDrive,
  onBack,
  onEdit,
  onDelete,
  onMarkReviewed,
  onExportToDrive,
  onAddFinishedImages,
  onSetImages,
  onFixPaints,
  otherGuidesWith,
  onNotice,
  allGuides,
  onOpenGuideStep,
  onFixPaintEverywhere,
  findVideo,
  onFilterByPaint,
  onFilterByFaction,
  collections,
  onSetCollections,
  onSetProgress,
  workbenchAt,
  onWorkbench: setWorkbenchAt,
  reviewLeft,
}: GuideDetailViewProps) {
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  // Sharing to a tablet over Wi-Fi is the local app's to do: only it runs on this computer.
  const [isSharing, setIsSharing] = useState(false);
  const [isComparing, setIsComparing] = useState(false);
  const [isLocalApp, setIsLocalApp] = useState(false);
  useEffect(() => {
    void getServerInfo().then((info) => setIsLocalApp(info.local));
  }, []);
  // The guide rewritten in another range, or in the painter's own paints.
  const { owned } = useOwnedPaints();
  const [showIn, setShowIn] = useShowIn();
  const swapTarget = useMemo<SwapTarget | null>(
    () => (showIn === '' ? null : showIn === 'owned' ? { kind: 'owned', keys: owned } : { kind: 'range', range: showIn }),
    [showIn, owned]
  );
  const shelf = useMemo(() => coverageOf(guide.paints, owned), [guide.paints, owned]);
  // Paints that do not agree with the paint library, by the paint's id.
  const mismatchOf = useMemo(() => new Map(paintMismatches(guide).map((each) => [each.paint.id, each])), [guide]);
  // Where the guide shows a part painted more than one way (light skin, dark skin), and which way is on show.
  const forks = useMemo(() => optionGroups(guide.steps), [guide.steps]);
  const [choices, choose] = useChoices(guide.id);
  const [tipsShown] = useBenchTips();
  /** The frame picker: open for one step, or (step null) for a photo of the finished model. */
  const [framePick, setFramePick] = useState<{ step: GuideStep | null } | null>(null);
  // A frame can only be picked for a guide that came from a video.
  const isFromVideo = guide.sourceVideo.mimeType !== 'application/pdf' && !/\.pdf$/i.test(guide.sourceVideo.fileName);
  const stepsDone = guide.progress?.stepNumber ?? 0;
  // Steps that have a time and no photo: their frames can be taken from the video again.
  const missingStepPhotos = stepsMissingPhotos(guide).length;
  const retakeInputRef = useRef<HTMLInputElement>(null);
  const [retaking, setRetaking] = useState<string | null>(null);
  /** Steps whose photo an earlier retake took: a better one may take its place. */
  const retakenStepPhotos = stepsToRetake(guide, true).length - missingStepPhotos;
  /** Step photos that do not say where they came from: replaced only when the owner says so, of this guide. */
  const unmarked = unmarkedStepPhotos(guide);
  const [askingAll, setAskingAll] = useState(false);
  const wantsUnmarked = useRef(false);
  /** The local app, with its model to choose frames, is what better photos need. */
  const [onThisComputer, setOnThisComputer] = useState(false);
  useEffect(() => {
    void getServerInfo().then((info) => setOnThisComputer(info.local));
  }, []);
  const retakeAbort = useRef<AbortController | null>(null);
  /** Which of the two buttons the video, once chosen, is for. */
  const wantsBetter = useRef(false);
  const retakeFrom = async (video: File, better = wantsBetter.current) => {
    rememberVideo(guide.id, video);
    const abort = new AbortController();
    retakeAbort.current = abort;
    setRetaking('Taking step photos...');
    try {
      // One retake: the step photos, and the finished model's where the guide has no photo of it.
      const result = await retakeGuidePhotos(guide, video, { better, unmarkedToo: better && wantsUnmarked.current, signal: abort.signal, onStep: (done, of) => setRetaking(`Taking step photos: ${done} of ${of}`) });
      if (result.taken + result.finished > 0) {
        onSetImages(
          guide,
          result.images,
          `Took ${whatWasTaken(result.taken, result.finished)} again from the video${result.chosenBy ? `, chosen by ${result.chosenBy}` : ''}.${result.left > 0 ? ` ${result.left} step ${result.left === 1 ? 'photo' : 'photos'} could not be taken.` : ''}${result.finishedProblem ? ` ${result.finishedProblem}` : ''}`
        );
      } else if (abort.signal.aborted) {
        onNotice?.('success', 'Stopped. Nothing was changed.');
      } else {
        onNotice?.('error', 'No step photo could be taken from that video, so nothing was changed. Is it this guide’s video?');
      }
    } catch (error) {
      if (abort.signal.aborted) {onNotice?.('success', 'Stopped. Nothing was changed.');}
      else {onNotice?.('error', error instanceof Error ? error.message : 'The step photos could not be taken.');}
    } finally {
      setRetaking(null);
    }
  };
  const finishedInputRef = useRef<HTMLInputElement>(null);
  const [findingFinished, setFindingFinished] = useState<string | null>(null);
  /** Photos of the finished model taken again from the close of the video, found by the local model. Only adds. */
  const retakeFinishedFrom = async (video: File) => {
    rememberVideo(guide.id, video);
    setFindingFinished('Looking for the finished model...');
    try {
      const { retakeFinishedPhotos } = await import('../services/retakeFinishedPhotos');
      const result = await retakeFinishedPhotos(guide, video, { onProgress: (message) => setFindingFinished(message) });
      onSetImages(guide, result.images, `Added ${result.added} ${result.added === 1 ? 'photo' : 'photos'} of the finished model from the video.`);
    } catch (error) {
      onNotice?.('error', error instanceof Error ? error.message : 'The finished model could not be found in that video.');
    } finally {
      setFindingFinished(null);
    }
  };
  const retakeFinishedNow = async () => {
    const video = (await findVideo?.(guide).catch(() => null)) ?? null;
    if (video) {await retakeFinishedFrom(video);}
    else {finishedInputRef.current?.click();}
  };
  /** From a remembered folder if the video is in one; otherwise the owner is asked for the file. */
  const retakeStepPhotosNow = async (better = false, unmarkedToo = false) => {
    wantsBetter.current = better;
    wantsUnmarked.current = unmarkedToo;
    const video = (await findVideo?.(guide).catch(() => null)) ?? null;
    if (video) {await retakeFrom(video, better);}
    else {retakeInputRef.current?.click();}
  };
  const nextStep = guide.progress ? nextStepNumber(guide) : null;

  // Opens at the step reached; a guide not being painted opens at the top.
  const scrollToStep = useRef(nextStep !== null && nextStep > 1 ? nextStep : null);
  useLayoutEffect(() => {
    const target =
      scrollToStep.current === null
        ? null
        : document.getElementById(`guide-step-${scrollToStep.current}`);
    if (target) {target.scrollIntoView({ block: 'start' });}
    else {window.scrollTo(0, 0);}
  }, []);

  // The workbench reports the step it is on. Flicking through steps settles before it is
  // saved, so only the place someone stops at is recorded and synced.
  const placeTimer = useRef<number | undefined>(undefined);
  const latest = useRef({ guide, onSetProgress });
  useEffect(() => {
    latest.current = { guide, onSetProgress };
  }, [guide, onSetProgress]);
  const recordPlace = useCallback((stepsDone: number, now = false) => {
    window.clearTimeout(placeTimer.current);
    const save = () => {
      const current = latest.current;
      if (current.guide.progress?.stepNumber !== stepsDone) {
        current.onSetProgress(current.guide, stepsDone);
      }
    };
    if (now) {save();}
    else {placeTimer.current = window.setTimeout(save, 1500);}
  }, []);
  useEffect(() => () => window.clearTimeout(placeTimer.current), []);

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [paintsOpen, setPaintsOpen] = useState(false);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const images = finishedPhotos(guide);
  const safeIndex = images.length > 0 ? Math.min(activeImageIndex, images.length - 1) : 0;
  const activeImage = images[safeIndex] || null;
  // Where this device has only a preview, the full photo from Drive once it is fetched.
  const activePicture = useFullPhoto(activeImage ?? undefined);

  useEffect(() => {
    if (!lightboxOpen) {return;}
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {setLightboxOpen(false);}
      if (e.key === 'ArrowRight' && images.length > 1) {
        setActiveImageIndex((idx) => (idx + 1) % images.length);
      }
      if (e.key === 'ArrowLeft' && images.length > 1) {
        setActiveImageIndex((idx) => (idx - 1 + images.length) % images.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen, images.length]);

  const paintColorLookup = new Map(
    guide.paints.map((p) => [p.name.toLowerCase(), p])
  );

  /** The guide's title as a file name. */
  const fileStem = guide.title.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replaceAll(/(^-|-$)/g, '') || 'painting-guide';
  const handleDownloadMarkdown = () => download(exportGuideToMarkdown(guide), 'text/markdown;charset=utf-8', `${fileStem}.md`);
  // For the scored test set (bun run eval): this guide, as checked, is what its video should make.
  // For the Kill Team dashboard's painting pages, which keep the same list of paints.
  const handleSaveScheme = () => download(JSON.stringify(guideAsScheme(guide), null, 2), 'application/json', `${fileStem}.scheme.json`);
  const handleSaveAnswerKey = () => {
    const key = answerKeyOf(guide);
    // On the site there is nowhere to keep it but a file. The app on this computer keeps it
    // where the scoring looks for it, so there is nothing to download and move.
    if (!isLocalApp) {
      download(JSON.stringify(key, null, 2), 'application/json', `${fileStem}.case.json`);
      return;
    }
    void fetch('/api/answer-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: guide.title, key }),
    })
      .then(async (res) => {
        const data = (await res.json()) as { count?: number; error?: string };
        if (!res.ok) {throw new Error(data.error || 'The answer key could not be saved.');}
        const count = data.count ?? 1;
        onNotice?.('success', `Saved as an answer key. ${count === 1 ? 'It is the first: the Accuracy page scores the app against it.' : `There are ${count} now: the Accuracy page scores the app against them.`}`);
      })
      .catch((error: unknown) => onNotice?.('error', error instanceof Error ? error.message : 'The answer key could not be saved.'));
  };

  const handleQuickPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) {return;}

    setIsUploadingPhotos(true);
    setUploadError(null);
    try {
      const added: Array<FinishedModelImage> = [];
      for (const file of files) {
        const dataUrl = await compressImageFileToDataUrl(file, 960, 0.84);
        added.push({
          id: generateId('img'),
          dataUrl,
          caption: file.name.replace(/\.[^.]+$/, '').replaceAll(/[-_]+/g, ' '),
          angle: 'Showcase',
          source: 'uploaded',
        });
      }
      if (added.length > 0) {
        onAddFinishedImages(guide, added);
        setActiveImageIndex(images.length);
      }
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : 'That picture could not be added.'
      );
    } finally {
      setIsUploadingPhotos(false);
    }
  };

  const visibleTags = guide.tags.filter((t) => !isAppTag(t));
  const toCheck = needsReview(guide) ? reviewPoints(guide) : [];
  const unseen = new Set(needsReview(guide) ? unseenPaints(guide) : []);

  // The photo can be dragged or flicked away, up or down; the backdrop clears as it goes.
  const lightboxRef = useRef<HTMLDivElement | null>(null);
  const dismissRef = useDragToDismiss({
    axis: 'y',
    towards: 0,
    touchAction: 'none',
    onDismiss: () => setLightboxOpen(false),
    onProgress: (progress) => {
      const backdrop = lightboxRef.current;
      if (backdrop) {
        // Only the backdrop clears; the photo itself stays solid under the finger.
        backdrop.style.transition = progress > 0 ? 'none' : '';
        backdrop.style.backgroundColor =
          progress > 0 ? `rgb(13 12 11 / ${(0.9 * (1 - progress)).toFixed(3)})` : '';
      }
    },
  });
  // Sideways, the photo is swiped to the next or the one before: out one side, the
  // neighbour in from the other. With a single photo it resists and comes back.
  const swipeRef = useDragToDismiss({
    axis: 'x',
    towards: 0,
    touchAction: 'none',
    reenter: true,
    canLeave: () => images.length > 1,
    onDismiss: (direction) =>
      // Flushed, so the new photo is in place before it slides in.
      flushSync(() =>
        setActiveImageIndex((idx) => (idx - direction + images.length) % images.length)
      ),
  });
  const photoRef = useCallback(
    (el: HTMLImageElement | null) => {
      const stopDismiss = dismissRef(el);
      const stopSwipe = swipeRef(el);
      return () => {
        stopDismiss?.();
        stopSwipe?.();
      };
    },
    [dismissRef, swipeRef]
  );

  return (
    <div className="space-y-6">
      <Presence show={paintsOpen}>
        <PaintsSheet guide={guide} onClose={() => setPaintsOpen(false)} />
      </Presence>
      {workbenchAt !== null && (
        <WorkbenchView
          guide={guide}
          findVideo={findVideo}
          startAt={
            workbenchAt === 'resume'
              ? guide.progress
                ? Math.min(stepsDone, guide.steps.length - 1)
                : undefined
              : workbenchAt === 'saved'
                ? undefined
                : workbenchAt
          }
          // Looking a step up from Find a Step is not painting; Start painting is.
          onPlace={workbenchAt === 'resume' || guide.progress ? recordPlace : undefined}
          onFinished={() => recordPlace(guide.steps.length, true)}
          onClose={() => setWorkbenchAt(null)}
        />
      )}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 min-h-11 text-sm font-medium text-slate-800 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Guide Library
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onEdit(guide)}
            className="inline-flex items-center justify-center gap-2 min-h-11 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md press whitespace-nowrap"
          >
            <Pencil className="size-4" aria-hidden="true" />
            Edit
          </button>
          <ActionMenu
            label={`More actions for ${guide.title}`}
            actions={[
              {
                label:
                  guide.collections && guide.collections.length > 0
                    ? `Collections (${guide.collections.length})`
                    : 'Collections',
                icon: FolderPlus,
                onSelect: () => setCollectionsOpen(true),
              },
              ...(allGuides.length > 1 ? [{ label: 'Compare with another guide', icon: Columns2, onSelect: () => setIsComparing(true) }] : []),
              { label: 'Download as Markdown', icon: Download, onSelect: handleDownloadMarkdown },
              { label: 'Save as a dashboard scheme', icon: Palette, onSelect: handleSaveScheme },
              ...(isLocalApp ? [{ label: 'Open on a tablet', icon: TabletSmartphone, onSelect: () => setIsSharing(true) }] : []),
              ...(isFromVideo ? [{ label: 'Save as answer key', icon: ClipboardCheck, onSelect: handleSaveAnswerKey }] : []),
              ...(canExportToDrive
                ? [{ label: 'Save to Drive', icon: UploadCloud, onSelect: () => onExportToDrive(guide) }]
                : []),
              { label: 'Print', icon: Printer, onSelect: () => window.print() },
              { label: 'Delete guide', icon: Trash2, onSelect: () => onDelete(guide), danger: true },
            ]}
          />
        </div>
      </div>

      {needsReview(guide) && (
        <div className="no-print bg-amber-50 border border-amber-200 rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-amber-950">
              {madeBy(guide) === 'local' ? 'Written by the local model' : 'Written by Gemini'}, not checked yet
            </p>
            {toCheck.length > 0 ? (
              <ul aria-label="What to check" className="mt-1.5 max-w-2xl list-disc space-y-1 pl-4 text-xs leading-relaxed text-amber-900">
                {toCheck.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-0.5 text-xs text-amber-900 leading-relaxed max-w-2xl">
                Nothing stands out. Paint names, brands and colour swatches are still where
                mistakes are most likely: glance over them against the step photos, then mark
                the guide as checked.
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onEdit(guide)}
              className="px-3 py-2 text-xs font-medium text-amber-950 bg-surface border border-amber-300 rounded-md hover:bg-amber-100 press whitespace-nowrap"
            >
              Fix in editor
            </button>
            <button
              type="button"
              onClick={() => onMarkReviewed(guide)}
              className="min-h-11 px-4 text-sm font-semibold text-on-accent bg-accent hover:bg-accent-strong rounded-md press whitespace-nowrap"
            >
              {reviewLeft > 1 ? `Looks right: next (${reviewLeft - 1} left)` : 'Looks right: mark as checked'}
            </button>
          </div>
        </div>
      )}

      {/* The guide as the model on its plinth, with what it is and how to begin beside it. */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] md:items-stretch lg:gap-7">
        <div
          className="stand flex flex-col rounded-md bg-surface max-md:mx-auto max-md:w-full max-md:max-w-80"
          // The plinth tapped on the shelf lands here. Not while the step view covers it.
          data-carried={workbenchAt === null ? '' : undefined}
        >
          <div className="plate-frame mx-3.5 mt-3.5 aspect-4/3 overflow-hidden bg-slate-200">
            {images[0] ? (
              <button
                type="button"
                onClick={() => {
                  setActiveImageIndex(0);
                  setLightboxOpen(true);
                }}
                aria-label={`Look closely at the finished ${guide.model.name}`}
                className="block size-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plinth"
              >
                <img src={images[0].dataUrl} alt="" className="size-full object-cover" />
              </button>
            ) : (
              <span className="flex size-full items-center justify-center px-4 text-center text-sm text-slate-600">
                No photo of the finished model yet
              </span>
            )}
          </div>
          <div className="flex-1 px-3.5 pt-3.5 pb-4">
            <div className="nameplate rounded-xs px-3 py-2 text-center">
              <p className="plate text-xl leading-tight">{guide.model.name}</p>
              <p className="mt-0.5 text-xs uppercase tracking-[0.08em]">
                {guide.faction.subfaction
                  ? `${guide.faction.name} · ${guide.faction.subfaction}`
                  : guide.faction.name}
              </p>
            </div>
            <PotRow paints={guide.paints} label={`Paints for ${guide.model.name}`} />
          </div>
        </div>

        <div className="illuminated stand min-w-0 rounded-md bg-surface p-7 sm:p-11">
        <h1
          className="text-3xl sm:text-[2.5rem] font-bold leading-[1.08] tracking-tight text-slate-900"
          style={{ textWrap: 'balance' }}
        >
          {guide.title}
        </h1>

        <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-slate-600">
          <span>{guide.model.gameSystem}</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onFilterByFaction(guide.faction.name)}
            className="font-medium text-link hover:underline"
          >
            {guide.faction.name}
          </button>
          {guide.faction.subfaction && (
            <>
              <span aria-hidden="true">/</span>
              <span>{guide.faction.subfaction}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>Instructor: {guide.instructor}</span>
        </div>

        {guide.faction.colorSchemeSummary && (
          <p className="mt-2 text-sm text-slate-600 max-w-3xl leading-relaxed">
            {guide.faction.colorSchemeSummary}
          </p>
        )}

        <dl className="mt-6 pt-5 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-5 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Model</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {guide.model.name}
            </dd>
            <dd className="text-xs text-slate-500">
              {namedOnly([guide.model.unitType, guide.model.scale])}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Primer</dt>
            <dd className="mt-1 font-medium text-slate-900">
              {guide.metadata.primer}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Difficulty & Time</dt>
            <dd className="mt-1 font-medium text-slate-900 tabular-nums">
              {guide.metadata.difficulty}
              {guide.metadata.estimatedTimeMinutes
                ? ` · ${guide.metadata.estimatedTimeMinutes} min`
                : ''}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Source Video</dt>
            <dd className="mt-1 font-medium text-slate-900 truncate">
              {guide.sourceVideo.webViewLink ? (
                <a
                  href={guide.sourceVideo.webViewLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-link hover:underline"
                >
                  <span className="truncate">{guide.sourceVideo.fileName}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              ) : (
                <span>{guide.sourceVideo.fileName}</span>
              )}
            </dd>
            {guide.sourceVideo.durationLabel && (
              <dd className="text-xs text-slate-500 font-mono tabular-nums">
                Duration {guide.sourceVideo.durationLabel}
              </dd>
            )}
          </div>
        </dl>
        {guide.steps.length > 0 && (
          <div className="no-print mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setWorkbenchAt('resume')}
              className="btn-block inline-flex items-center gap-2 min-h-13 px-6 text-base font-semibold text-on-accent bg-accent hover:bg-accent-strong rounded-md whitespace-nowrap"
            >
              <Brush className="size-4" />
              {guide.progress && nextStep !== null && nextStep > 1
                ? `Continue at step ${nextStep}`
                : 'Start painting'}
            </button>
            {guide.progress && nextStep === null && guide.steps.length > 0 && (
              <p role="status" className="text-sm font-medium text-slate-800" data-all-steps-done>{describeProgress(guide)}.</p>
            )}
            {guide.paints.length > 0 && (
              <button
                type="button"
                onClick={() => setPaintsOpen(true)}
                className="inline-flex items-center min-h-12 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md press whitespace-nowrap"
              >
                Lay out the {guide.paints.length} paints
              </button>
            )}
          </div>
        )}
        </div>
      </div>

      <section
        aria-label="Finished model images"
        className="bg-surface rounded-md stand overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Finished Model Photos
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {images.length > 0
                ? `${images.length} reference ${
                    images.length === 1 ? 'photo' : 'photos'
                  } showing the completed ${guide.model.name}.`
                : 'Add your own photos of the finished model, or pick frames from the video.'}
            </p>
          </div>

          <div className="no-print flex items-center gap-2">
            <input
              ref={quickPhotoInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleQuickPhotoUpload}
              className="hidden"
              aria-label="Add finished model photos"
            />
            <button
              type="button"
              disabled={isUploadingPhotos}
              onClick={() => quickPhotoInputRef.current?.click()}
              className="inline-flex items-center gap-2 min-h-11 px-3.5 text-sm font-semibold text-link bg-blue-50 hover:bg-blue-100 rounded-md press whitespace-nowrap disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              {isUploadingPhotos ? 'Adding...' : 'Add Finished Photos'}
            </button>
            {isFromVideo && (
              <button
                type="button"
                onClick={() => setFramePick({ step: null })}
                className="inline-flex items-center gap-2 min-h-11 px-3.5 text-sm font-semibold text-link bg-blue-50 hover:bg-blue-100 rounded-md press whitespace-nowrap"
              >
                <Film className="w-3.5 h-3.5" />
                Pick from Video
              </button>
            )}
            {/* A guide with no photo of the finished model at all: the app on this computer looks for it at the close of the video. */}
            {isFromVideo && onThisComputer && images.length === 0 && missingStepPhotos === 0 && (
              <>
                <input
                  ref={finishedInputRef}
                  type="file"
                  accept="video/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {void retakeFinishedFrom(file);}
                    e.target.value = '';
                  }}
                  className="hidden"
                  aria-label="Choose this guide’s video, to find the finished model in"
                />
                <button
                  type="button"
                  disabled={findingFinished !== null}
                  onClick={() => void retakeFinishedNow()}
                  className="inline-flex items-center gap-2 min-h-11 px-3.5 text-sm font-semibold text-link bg-blue-50 hover:bg-blue-100 rounded-md press whitespace-nowrap disabled:opacity-60"
                  data-retake-finished
                >
                  {findingFinished ?? 'Find the finished model in the video'}
                </button>
              </>
            )}
          </div>
        </div>

        {uploadError && (
          <div className="px-6 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-700">
            {uploadError}
          </div>
        )}

        {activeImage ? (
          <div className="p-6 space-y-4">
            <div className="relative w-full h-[260px] sm:h-[340px] rounded-sm overflow-hidden bg-page flex items-center justify-center">
              <img
                src={activePicture ?? activeImage.dataUrl}
                alt={`${guide.model.name} — ${activeImage.caption}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />

              <div className="no-print absolute top-3 right-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="Inspect finished model photo full size"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-950/75 hover:bg-slate-950 rounded-md press"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Inspect
                </button>
              </div>

            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-slate-900">
                  {activeImage.caption}
                </p>
                <p className="text-[13px] text-slate-600 mt-0.5">
                  {activeImage.angle || 'Showcase'}
                  {activeImage.timestamp
                    ? ` · Captured at ${activeImage.timestamp}`
                    : ''}
                  {activeImage.source === 'video-frame'
                    ? ' · Auto-captured from video'
                    : activeImage.source === 'drive'
                    ? ' · From Google Drive'
                    : ''}
                </p>
              </div>
              {images.length > 1 && (
                <span className="text-[13px] text-slate-600 tabular-nums">
                  {safeIndex + 1} / {images.length}
                </span>
              )}
            </div>

            {images.length > 1 && (
              <div className="no-print flex items-center gap-3 overflow-x-auto pb-1">
                {images.map((img, idx) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setActiveImageIndex(idx)}
                    aria-label={`Show finished model photo ${idx + 1}: ${img.caption}`}
                    aria-pressed={idx === safeIndex}
                    className={`relative w-28 h-20 rounded-md overflow-hidden border-2 shrink-0 bg-slate-950 press ${
                      idx === safeIndex
                        ? 'border-link'
                        : 'border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <img
                      src={img.dataUrl}
                      alt={img.caption}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute inset-x-0 bottom-0 bg-slate-950/75 text-[10px] text-white px-1.5 py-0.5 truncate">
                      {img.angle || `View ${idx + 1}`}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/50">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500 shrink-0">
                <Camera className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-medium text-slate-900">
                  No finished model photos attached yet
                </p>
                <p className="text-xs text-slate-500">
                  Add your own photos of the finished model from this device, or edit
                  the guide to pick photos from Google Drive.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => quickPhotoInputRef.current?.click()}
              className="inline-flex items-center no-print px-3.5 min-h-11 text-sm font-medium text-slate-700 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md press whitespace-nowrap"
            >
              Add Finished Photos
            </button>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          <section className="bg-surface rounded-md stand divide-y divide-slate-200">
            <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                Steps
              </h2>
              {isFromVideo && (missingStepPhotos > 0 || (onThisComputer && retakenStepPhotos + unmarked > 0)) && (
                <span className="no-print flex flex-wrap items-center gap-2" data-retake-step-photos>
                  <input
                    ref={retakeInputRef}
                    type="file"
                    accept="video/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {void retakeFrom(file);}
                      e.target.value = '';
                    }}
                    className="hidden"
                    aria-label="Choose this guide’s video"
                  />
                  {retaking ? (
                    <>
                      <span role="status" className="text-sm text-slate-800 tabular-nums">{retaking}</span>
                      <button type="button" onClick={() => retakeAbort.current?.abort()} className="inline-flex items-center min-h-11 px-3.5 text-sm font-medium text-slate-800 border border-slate-300 bg-surface hover:bg-slate-50 rounded-md press">
                        Stop
                      </button>
                    </>
                  ) : (
                    <>
                      {missingStepPhotos > 0 && (
                        <button
                          type="button"
                          onClick={() => void retakeStepPhotosNow(false)}
                          className="inline-flex items-center min-h-11 px-3.5 text-sm font-semibold text-link bg-blue-50 hover:bg-blue-100 rounded-md press whitespace-nowrap"
                        >
                          {`Take ${missingStepPhotos} missing step ${missingStepPhotos === 1 ? 'photo' : 'photos'} from the video`}
                        </button>
                      )}
                      {/* Slower and better: the local model chooses each frame from several. It may replace what an earlier retake took, and nothing else. */}
                      {onThisComputer && retakenStepPhotos + unmarked > 0 && (
                        <button
                          type="button"
                          // Photos that do not say where they came from are only replaced once the owner has said so.
                          onClick={() => (unmarked > 0 ? setAskingAll(true) : void retakeStepPhotosNow(true))}
                          className="inline-flex items-center min-h-11 px-3.5 text-sm font-semibold text-link bg-blue-50 hover:bg-blue-100 rounded-md press whitespace-nowrap"
                        >
                          Take better step photos
                        </button>
                      )}
                    </>
                  )}
                </span>
              )}
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500 tabular-nums">
                  {guide.progress ? (
                    <span className="font-medium text-link">{describeProgress(guide)}</span>
                  ) : (
                    <span className="font-mono">
                      {guide.steps.length} {guide.steps.length === 1 ? 'step' : 'steps'}
                    </span>
                  )}
                </span>
                {guide.progress && (
                  <button
                    type="button"
                    onClick={() => onSetProgress(guide, null, true)}
                    className="no-print inline-flex items-center justify-center min-h-11 px-4 text-sm font-medium rounded-md press whitespace-nowrap text-slate-700 bg-surface border border-slate-300 hover:bg-slate-50"
                  >
                    Stop tracking
                  </button>
                )}
              </div>
            </div>

            {guide.steps.map((step, stepIndex) => {
              const fork = forks.find((group) => group.steps.some((each) => each.index === stepIndex));
              const taken = fork ? choices[fork.steps[0].index] : undefined;
              const way = fork?.steps.find((each) => each.index === stepIndex)?.option;
              // Once a way is chosen at a fork, the steps of the other ways are folded away.
              const isHidden = fork !== undefined && taken !== undefined && taken !== way;
              return (
              <Fragment key={step.stepNumber}>
              {fork && fork.steps[0].index === stepIndex && (
                <div role="group" aria-label={`Ways to paint: ${fork.part}`} className="no-print flex flex-wrap items-center gap-2 px-6 py-3 bg-slate-50/70">
                  <span className="text-sm text-slate-700">
                    <span className="font-semibold text-slate-900">{fork.part}</span> is shown painted {fork.options.length} ways. Show:
                  </span>
                  {[...fork.options, undefined].map((option) => (
                    <button
                      key={option ?? 'all'}
                      type="button"
                      aria-pressed={taken === option}
                      onClick={() => choose(fork.steps[0].index, option)}
                      className={`press inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${
                        taken === option ? 'border-accent bg-accent font-medium text-on-accent' : 'border-slate-300 text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      {option ?? 'All of them'}
                    </button>
                  ))}
                </div>
              )}
              <article
                id={`guide-step-${step.stepNumber}`}
                hidden={isHidden}
                className={`relative p-6 scroll-mt-20 items-start gap-4 ${isHidden ? '' : 'flex'} ${
                  guide.progress && step.stepNumber === nextStep ? 'bg-blue-50/60 shadow-[inset_3px_0_0_var(--color-brass)]' : ''
                }`}
              >
                {guide.progress && (
                  <button
                    type="button"
                    aria-pressed={step.stepNumber <= stepsDone}
                    aria-label={
                      step.stepNumber <= stepsDone
                        ? `Step ${step.stepNumber} done. Mark as not done`
                        : `Mark step ${step.stepNumber} done`
                    }
                    onClick={() =>
                      onSetProgress(
                        guide,
                        step.stepNumber === stepsDone ? stepsDone - 1 : step.stepNumber,
                        true
                      )
                    }
                    className={`no-print order-last shrink-0 -mt-1.5 -mr-1.5 inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 text-sm font-medium rounded-md border press whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link ${
                      step.stepNumber <= stepsDone
                        ? 'text-link bg-blue-50 border-blue-200'
                        : step.stepNumber === nextStep
                          ? 'text-on-accent bg-accent border-accent hover:bg-accent-strong hover:border-accent-strong'
                          : 'text-slate-700 bg-surface border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {/* Remade when the step is ticked, so the tick draws itself in. */}
                    <Check
                      key={step.stepNumber <= stepsDone ? 'done' : 'todo'}
                      className={`size-4 ${step.stepNumber <= stepsDone ? 'tick-draw' : ''}`}
                      aria-hidden="true"
                    />
                    {step.stepNumber <= stepsDone ? 'Done' : 'Mark done'}
                  </button>
                )}
                <div className="min-w-0 flex-1">
                <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-baseline gap-x-0">
                  <span
                    className={`step-numeral text-2xl ${guide.progress && step.stepNumber <= stepsDone ? 'opacity-50' : ''}`}
                  >
                    {String(step.stepNumber).padStart(2, '0')}
                  </span>
                  <h3 className="text-lg font-semibold text-slate-900">
                    {step.title}
                    <span className="ml-2 text-[13px] font-normal text-slate-500">{sectionLabel(step.section)}</span>
                  </h3>
                  <span className="pl-3 text-[13px] text-slate-500 tabular-nums">{step.timestamp ?? ''}</span>
                </div>

                <StepBody
                  guide={guide}
                  step={step}
                  onPickPhoto={isFromVideo && step.timestamp?.trim() ? () => setFramePick({ step }) : undefined}
                />

                <div className="mt-3 pl-11 space-y-2">
                  {step.paintsUsed.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                      <span className="text-slate-500 font-medium">Paints:</span>
                      {step.paintsUsed.map((paintName) => {
                        const matched = paintColorLookup.get(
                          paintName.toLowerCase()
                        );
                        return (
                          <button
                            key={paintName}
                            type="button"
                            onClick={() => onFilterByPaint(paintName)}
                            className="inline-flex items-center gap-2 min-h-11 text-left text-sm text-slate-900 hover:text-link transition-colors"
                          >
                            <PaintSwatch paint={matched ?? { name: paintName }} size="sm" />
                            <span className="font-medium">{paintName}</span>
                          </button>
                        );
                      })}
                      <StepMixChip step={step} paints={guide.paints} />
                    </div>
                  )}

                  {(step.technique || step.thinningRatio) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      {step.technique && (
                        <span>
                          <strong className="font-medium text-slate-700">
                            Technique:
                          </strong>{' '}
                          {step.technique}
                        </span>
                      )}
                      {step.technique && step.thinningRatio && (
                        <span aria-hidden="true">·</span>
                      )}
                      {step.thinningRatio && (
                        <span>
                          <strong className="font-medium text-slate-700">
                            Thinning:
                          </strong>{' '}
                          {step.thinningRatio}
                        </span>
                      )}
                    </div>
                  )}

                  {step.instructorTip && (
                    <div className="mt-2.5 border-l-2 border-slate-400 py-0.5 pl-3 text-[13px] text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-900">
                        Instructor tip:{' '}
                      </span>
                      {step.instructorTip}
                    </div>
                  )}
                  {tipsShown && benchTipFor(step) && (
                    // The app's own reminder for the technique, apart from the instructor's note. Not printed.
                    <p className="tip-slip no-print mt-2.5 flex items-start gap-2 py-0.5 pl-3 text-sm text-slate-800" data-bench-tip>
                      <BookOpen className="mt-0.5 size-4 shrink-0 text-brass-deep" aria-hidden="true" />
                      <span>
                        <span className="label-caps text-[10px]">Bench tip · {benchTipFor(step)?.technique.name}:</span>{' '}
                        {benchTipFor(step)?.line}
                      </span>
                    </p>
                  )}
                </div>
                </div>
              </article>
              </Fragment>
              );
            })}
          </section>

          {(guide.metadata.basingNotes || guide.metadata.additionalNotes) && (
            <section className="bg-surface rounded-md stand p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900">
                Basing & Additional Information
              </h2>
              {guide.metadata.basingNotes && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500">
                    Basing Notes
                  </h3>
                  <p className="mt-1 text-sm text-slate-700 leading-relaxed">
                    {guide.metadata.basingNotes}
                  </p>
                </div>
              )}
              {guide.metadata.additionalNotes && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500">
                    Additional Notes
                  </h3>
                  <p className="mt-1 text-sm text-slate-700 leading-relaxed">
                    {guide.metadata.additionalNotes}
                  </p>
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-20 lg:max-h-[calc(100dvh_-_6rem_-_var(--rim))] lg:overflow-y-auto lg:-m-4 lg:p-4">
          <section className="bg-surface rounded-md stand overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Paint List
              </h2>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {guide.paints.length} total
              </span>
            </div>

            <div className="no-print space-y-2 border-b border-slate-200 px-5 py-3">
              <label htmlFor="show-paints-in" className="block text-xs font-medium text-slate-600">
                Show what to use from
              </label>
              <select
                id="show-paints-in"
                value={showIn}
                onChange={(e) => setShowIn(e.target.value as ShowIn)}
                className="min-h-11 w-full rounded-md border border-slate-300 bg-surface px-3 text-sm"
              >
                <option value="">The paints as written</option>
                <option value="owned">My paints</option>
                {RANGES.map((range) => (
                  <option key={range.id} value={range.id}>
                    {RANGE_NAMES[range.id]}
                  </option>
                ))}
              </select>
              {owned.size > 0 ? (
                <p className="text-xs text-slate-700 tabular-nums" aria-label="How much of this guide you own">
                  On your shelf: <span className="font-semibold text-slate-900">{shelf.have} of {shelf.total}</span>
                  {shelf.close > 0 && <> · {shelf.close} close {shelf.close === 1 ? 'match' : 'matches'}</>}
                  {shelf.need > 0 && <> · {shelf.need} to buy</>}
                </p>
              ) : (
                showIn === 'owned' && (
                  <p className="text-xs text-slate-600">Tick the paints you own in the Paint Index, and they are matched here.</p>
                )
              )}
            </div>

            <ul className="divide-y divide-slate-100">
              {guide.paints.map((paint) => (
                <li key={paint.id} className="px-5 py-3.5 hover:bg-slate-50/70">
                  <div className="flex items-start gap-3">
                    <PaintSwatch paint={paint} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <button
                          type="button"
                          onClick={() => onFilterByPaint(paint.name)}
                          className="text-[15px] font-semibold text-slate-900 hover:text-link text-left"
                        >
                          {paint.name}
                        </button>
                        <span className="text-xs font-mono text-slate-500 shrink-0">
                          {lookOf(paint).hex}
                        </span>
                      </div>
                      {unseen.has(paint.name) && (
                        <p className="mt-0.5 text-xs font-medium text-amber-800">
                          Name only heard: check it
                        </p>
                      )}
                      <p className="text-xs text-slate-500 mt-0.5">
                        {paint.brand}
                        {paint.range ? ` · ${paint.range}` : ''} · {paint.finish}
                      </p>
                      <p className="text-xs text-slate-700 mt-1">
                        {paint.areaApplied}
                      </p>
                      {paint.alternatives && paint.alternatives.length > 0 && (
                        <p className="text-xs text-slate-500 mt-1">
                          Stand-ins: {paint.alternatives.join(', ')}
                        </p>
                      )}
                      {mismatchOf.get(paint.id) && (
                        <PaintMismatchBox
                          mismatch={mismatchOf.get(paint.id)}
                          others={otherGuidesWith(paint)}
                          onAccept={(to, everywhere) =>
                            everywhere
                              ? onFixPaintEverywhere(mismatchKey(paint), to, paint.name)
                              : onFixPaints(withPaintFixed(guide, paint.id, to), `“${paint.name}” is now ${to.name}.`)
                          }
                          onKeep={(everywhere) =>
                            everywhere
                              ? onFixPaintEverywhere(mismatchKey(paint), null, paint.name)
                              : onFixPaints(withPaintKept(guide, paint.name), `“${paint.name}” is kept as written.`)
                          }
                        />
                      )}
                      {swapTarget && <PaintSwapLine paint={paint} target={swapTarget} className="mt-1.5" />}
                      <PaintStandIns paint={paint} className="mt-0.5" />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="bg-surface rounded-md stand p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Tools, Techniques & Tags
            </h2>

            {guide.metadata.brushesAndTools.length > 0 && (
              <div>
                <h3 className="text-xs font-medium text-slate-500">
                  Brushes & Tools
                </h3>
                <ul className="mt-1.5 space-y-1 text-sm text-slate-700">
                  {guide.metadata.brushesAndTools.map((tool, idx) => (
                    <li key={idx}>{tool}</li>
                  ))}
                </ul>
              </div>
            )}

            {guide.metadata.techniques.length > 0 && (
              <div>
                <h3 className="text-xs font-medium text-slate-500">
                  Techniques
                </h3>
                <p className="mt-1 text-sm text-slate-700 leading-relaxed">
                  {guide.metadata.techniques.join(' · ')}
                </p>
              </div>
            )}

            {visibleTags.length > 0 && (
              <div>
                <h3 className="text-xs font-medium text-slate-500">Tags</h3>
                <p className="mt-1 text-xs font-mono text-slate-600">
                  {visibleTags.join(' / ')}
                </p>
              </div>
            )}
          </section>
        </aside>
      </div>

      <Presence show={lightboxOpen && activeImage !== null}>
        {activeImage && (
          <div
            ref={lightboxRef}
            className="fade-in-out scrim-blur no-print fixed inset-0 z-50 bg-slate-950/90 flex flex-col items-center justify-center p-4 sm:p-8"
            role="dialog"
            aria-modal="true"
            aria-label="Finished model photo inspector"
          >
            <div className="w-full max-w-5xl flex items-center justify-between text-white mb-4">
              <div>
                <p className="text-sm font-semibold">{activeImage.caption}</p>
                <p className="text-xs text-white/80">
                  {guide.model.name} · {activeImage.angle || 'Showcase'}
                  {activeImage.timestamp ? ` · ${activeImage.timestamp}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close photo inspector"
                className="flex size-11 items-center justify-center rounded-md text-white/80 hover:text-white hover:bg-white/10 press"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative w-full max-w-5xl flex-1 min-h-0 flex items-center justify-center">
              {images.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveImageIndex(
                      (idx) => (idx - 1 + images.length) % images.length
                    )
                  }
                  aria-label="Previous finished model photo"
                  className="absolute left-2 flex size-11 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black press"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <img
                src={activePicture ?? activeImage.dataUrl}
                alt={`${guide.model.name} — ${activeImage.caption}`}
                referrerPolicy="no-referrer"
                ref={photoRef}
                draggable={false}
                className="dialog-panel max-h-[78vh] max-w-full cursor-grab object-contain rounded-md select-none active:cursor-grabbing"
              />

              {images.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveImageIndex((idx) => (idx + 1) % images.length)
                  }
                  aria-label="Next finished model photo"
                  className="absolute right-2 flex size-11 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black press"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        )}
      </Presence>
      <Presence show={askingAll}>
        <ConfirmDialog
          title="Take this guide’s step photos again?"
          description={`${unmarked} of this guide’s step ${unmarked === 1 ? 'photo does' : 'photos do'} not say where ${unmarked === 1 ? 'it' : 'they'} came from. If ${unmarked === 1 ? 'it was' : 'they were'} taken again after the photos were lost, ${unmarked === 1 ? 'a better one' : 'better ones'} can take ${unmarked === 1 ? 'its' : 'their'} place: the model on this computer chooses each from several moments of its step. Photos this guide had from the start, and any you picked by hand before 1 January, are among them and would be replaced too.`}
          confirmLabel="Replace them"
          cancelLabel="Leave them"
          onConfirm={() => {
            setAskingAll(false);
            void retakeStepPhotosNow(true, true);
          }}
          onCancel={() => setAskingAll(false)}
        />
      </Presence>
      <Presence show={framePick !== null} resetOnReopen>
        {framePick && (
          <FramePickerDialog
            guide={guide}
            step={framePick.step}
            findVideo={findVideo}
            onPick={(picked, message) => {
              onSetImages(guide, picked, message);
              // A new finished photo is the last one: show it.
              if (!framePick.step) {setActiveImageIndex(images.length);}
            }}
            onClose={() => setFramePick(null)}
          />
        )}
      </Presence>

      <Presence show={isComparing} resetOnReopen>
        <CompareGuides
          guide={guide}
          guides={allGuides}
          onClose={() => setIsComparing(false)}
          onOpenStep={(which, index) => {
            setIsComparing(false);
            onOpenGuideStep(which, index);
          }}
        />
      </Presence>
      <Presence show={isSharing} resetOnReopen>
        <ShareToTablet guide={guide} onClose={() => setIsSharing(false)} />
      </Presence>

      <Presence show={collectionsOpen} resetOnReopen>
        <CollectionsDialog
          guide={guide}
          collections={collections}
          onSave={onSetCollections}
          onClose={() => setCollectionsOpen(false)}
        />
      </Presence>
    </div>
  );
}
