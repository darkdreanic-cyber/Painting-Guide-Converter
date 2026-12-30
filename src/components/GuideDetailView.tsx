import { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import { isAppTag, reviewPoints, unseenPaints } from '../utils/reviewNotes';
import { findStepPhoto, finishedPhotos } from '../utils/stepPhotos';
import { StepPhoto } from './StepPhoto';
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
  ExternalLink,
  FolderPlus,
  Maximize2,
  Pencil,
  Printer,
  Trash2,
  Upload,
  UploadCloud,
  X,
  Brush,
} from 'lucide-react';
import type {
  FinishedModelImage,
  GuideStep,
  PaintingGuide,
} from '../types/paintingGuide';
import {
  needsReview,
  exportGuideToMarkdown, generateId } from '../utils/guideDb';
import { compressImageFileToDataUrl } from '../utils/imageUtils';
import { describeProgress, nextStepNumber } from '../utils/libraryView';
import { Presence } from './Presence';
import { CollectionsDialog } from './library/CollectionsDialog';

interface GuideDetailViewProps {
  guide: PaintingGuide;
  canExportToDrive: boolean;
  onBack: () => void;
  onEdit: (guide: PaintingGuide) => void;
  onDelete: (guide: PaintingGuide) => void;
  onMarkReviewed: (guide: PaintingGuide) => void;
  onExportToDrive: (guide: PaintingGuide) => void;
  onAddFinishedImages: (guide: PaintingGuide, newImages: Array<FinishedModelImage>) => void;
  onFilterByPaint: (paintName: string) => void;
  onFilterByFaction: (factionName: string) => void;
  /** Every collection already in the library. */
  collections: Array<string>;
  onSetCollections: (guide: PaintingGuide, names: Array<string>) => void;
  /** The last step finished, or null to stop tracking this guide. */
  onSetProgress: (guide: PaintingGuide, stepNumber: number | null) => void;
  /** Open straight into the step-by-step view at this step (counting from 0). */
  openAtStep?: number;
  /** How many guides, this one included, nobody has checked yet. */
  reviewLeft: number;
}

/** A step's instruction, with its photo beside it when the guide has one. */
function StepBody({ guide, step }: { guide: PaintingGuide; step: GuideStep }) {
  const photo = findStepPhoto(guide, step);
  return (
    <div className="mt-2.5 flex flex-col gap-3 pl-7 sm:flex-row sm:items-start">
      <p className="min-w-0 flex-1 text-sm leading-relaxed text-slate-700">{step.instruction}</p>
      {photo && (
        <StepPhoto
          photo={photo}
          label={`The model after step ${step.stepNumber}: ${step.title}`}
          className="w-full shrink-0 sm:w-56"
        />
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
  onFilterByPaint,
  onFilterByFaction,
  collections,
  onSetCollections,
  onSetProgress,
  openAtStep,
  reviewLeft,
}: GuideDetailViewProps) {
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const stepsDone = guide.progress?.stepNumber ?? 0;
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
  /** The step the workbench is open on; 'resume' for wherever they left off; null when shut. */
  const [workbenchAt, setWorkbenchAt] = useState<number | 'resume' | null>(openAtStep ?? null);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const images = finishedPhotos(guide);
  const safeIndex = images.length > 0 ? Math.min(activeImageIndex, images.length - 1) : 0;
  const activeImage = images[safeIndex] || null;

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

  const handleDownloadMarkdown = () => {
    const md = exportGuideToMarkdown(guide);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${guide.title
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, '-')
      .replaceAll(/(^-|-$)/g, '') || 'painting-guide'}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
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
        error instanceof Error ? error.message : 'Could not add selected image.'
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
      {workbenchAt !== null && (
        <WorkbenchView
          guide={guide}
          startAt={
            workbenchAt === 'resume'
              ? guide.progress
                ? Math.min(stepsDone, guide.steps.length - 1)
                : undefined
              : workbenchAt
          }
          // Looking a step up from Find a Step is not painting; Start painting is.
          onPlace={workbenchAt === 'resume' || guide.progress ? recordPlace : undefined}
          onFinished={() => recordPlace(guide.steps.length, true)}
          onClose={() => setWorkbenchAt(null)}
        />
      )}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Guide Library
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCollectionsOpen(true)}
            aria-haspopup="dialog"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-surface border border-slate-300 rounded-md hover:bg-slate-50 press whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Collections
            {guide.collections && guide.collections.length > 0 && (
              <span className="font-mono tabular-nums text-slate-500">{guide.collections.length}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onEdit(guide)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-surface border border-slate-300 rounded-md hover:bg-slate-50 press whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-surface border border-slate-300 rounded-md hover:bg-slate-50 press whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download Markdown
          </button>
          {canExportToDrive && (
            <button
              type="button"
              onClick={() => onExportToDrive(guide)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-on-accent bg-accent hover:bg-accent-strong rounded-md press whitespace-nowrap"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              Save to Drive
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-surface border border-slate-300 rounded-md hover:bg-slate-50 press whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={() => onDelete(guide)}
            aria-label={`Delete guide ${guide.title}`}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-surface border border-red-200 rounded-md hover:bg-red-50 press whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        </div>
      </div>

      {needsReview(guide) && (
        <div className="no-print bg-amber-50 border border-amber-200 rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-amber-950">
              Extracted by Gemini — not checked yet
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
                the guide as reviewed.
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
              className="px-3 py-2 text-xs font-semibold text-on-accent bg-accent hover:bg-accent-strong rounded-md press whitespace-nowrap"
            >
              {reviewLeft > 1 ? `Looks right — next (${reviewLeft - 1} left)` : 'Looks right — mark reviewed'}
            </button>
          </div>
        </div>
      )}

      {/* The guide as the model on its plinth, with what it is and how to begin beside it. */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] md:items-stretch lg:gap-7">
        <div className="flex flex-col max-md:mx-auto max-md:w-full max-md:max-w-80">
          <div className="mx-5 aspect-4/3 overflow-hidden rounded-t-xs bg-slate-200">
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
          <div className="on-plinth stand flex-1 bg-surface px-3.5 pt-3.5 pb-4 rounded-xs">
            <div className="nameplate rounded-xs px-3 py-2 text-center">
              <p className="plate text-lg leading-tight">{guide.model.name}</p>
              <p className="mt-0.5 text-xs uppercase tracking-[0.08em]">
                {guide.faction.subfaction
                  ? `${guide.faction.name} · ${guide.faction.subfaction}`
                  : guide.faction.name}
              </p>
            </div>
            {guide.paints.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5" aria-hidden="true">
                {guide.paints.map((paint) => (
                  <span
                    key={paint.id}
                    className="dab size-6"
                    style={{ backgroundColor: paint.hexColor }}
                    title={paint.name}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="stand min-w-0 rounded-md bg-surface p-6">
        <h1
          className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900"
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
              {guide.model.unitType} · {guide.model.scale}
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
          <div className="no-print mt-6">
            <button
              type="button"
              onClick={() => setWorkbenchAt('resume')}
              className="inline-flex items-center gap-2 min-h-12 px-5 text-base font-semibold text-on-accent bg-accent hover:bg-accent-strong rounded-md press whitespace-nowrap"
            >
              <Brush className="size-4" />
              {guide.progress && nextStep !== null && nextStep > 1
                ? `Continue at step ${nextStep}`
                : 'Start painting'}
            </button>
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
                : 'Attach photos of the finished painted miniature or extract frames automatically from video tutorials.'}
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
              aria-label="Upload finished model photos"
            />
            <button
              type="button"
              disabled={isUploadingPhotos}
              onClick={() => quickPhotoInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-link bg-blue-50 hover:bg-blue-100 rounded-md press whitespace-nowrap disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              {isUploadingPhotos ? 'Adding...' : 'Add Finished Photos'}
            </button>
          </div>
        </div>

        {uploadError && (
          <div className="px-6 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-700">
            {uploadError}
          </div>
        )}

        {activeImage ? (
          <div className="p-6 space-y-4">
            <div className="relative w-full h-[300px] sm:h-[420px] rounded-lg overflow-hidden border border-slate-200 bg-slate-950 flex items-center justify-center">
              <img
                src={activeImage.dataUrl}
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

              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/65 to-transparent pt-10 px-5 pb-4 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-white">
                    {activeImage.caption}
                  </p>
                  <p className="text-xs text-white/80 mt-0.5">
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
                  <span className="text-xs font-mono text-white/80 tabular-nums">
                    {safeIndex + 1} / {images.length}
                  </span>
                )}
              </div>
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
                  Upload completed miniature photos from your computer, or edit
                  the guide to pick photos from Google Drive.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => quickPhotoInputRef.current?.click()}
              className="no-print px-3.5 py-2 text-xs font-medium text-slate-700 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md press whitespace-nowrap"
            >
              Upload Photos
            </button>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          <section className="bg-surface rounded-md stand divide-y divide-slate-200">
            <div className="px-6 py-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Instructor Steps
              </h2>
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
                    onClick={() => onSetProgress(guide, null)}
                    className="no-print inline-flex items-center justify-center min-h-11 px-4 text-sm font-medium rounded-md press whitespace-nowrap text-slate-700 bg-surface border border-slate-300 hover:bg-slate-50"
                  >
                    Stop tracking
                  </button>
                )}
              </div>
            </div>

            {guide.steps.map((step) => (
              <article
                key={step.stepNumber}
                id={`guide-step-${step.stepNumber}`}
                className="p-6 scroll-mt-20 flex items-start gap-4"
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
                        step.stepNumber === stepsDone ? stepsDone - 1 : step.stepNumber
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
                    <Check className="size-4" aria-hidden="true" />
                    {step.stepNumber <= stepsDone ? 'Done' : 'Mark done'}
                  </button>
                )}
                <div className="min-w-0 flex-1">
                <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-baseline gap-x-0">
                  <span className="text-sm font-semibold text-slate-500 tabular-nums">
                    {String(step.stepNumber).padStart(2, '0')}
                  </span>
                  <h3 className="text-base font-semibold text-slate-900">
                    {step.title}
                    <span className="ml-2 text-[13px] font-normal text-slate-500">{step.section}</span>
                  </h3>
                  <span className="pl-3 text-[13px] text-slate-500 tabular-nums">{step.timestamp ?? ''}</span>
                </div>

                <StepBody guide={guide} step={step} />

                <div className="mt-3 pl-7 space-y-2">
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
                            className="inline-flex items-center gap-2 min-h-9 text-sm text-slate-900 hover:text-link transition-colors"
                          >
                            <span
                              className="dab size-7"
                              style={{
                                backgroundColor: matched?.hexColor || '#94A3B8',
                              }}
                              aria-hidden="true"
                            />
                            <span className="font-medium">{paintName}</span>
                          </button>
                        );
                      })}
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
                    <div className="mt-2.5 p-3 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-900">
                        Instructor note:{' '}
                      </span>
                      {step.instructorTip}
                    </div>
                  )}
                </div>
                </div>
              </article>
            ))}
          </section>

          {(guide.metadata.basingNotes || guide.metadata.additionalNotes) && (
            <section className="bg-surface rounded-md stand p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900">
                Basing & Additional Information
              </h2>
              {guide.metadata.basingNotes && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500">
                    Basing Recipe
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

        <aside className="lg:col-span-4 space-y-6">
          <section className="bg-surface rounded-md stand overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Paint Colours
              </h2>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {guide.paints.length} total
              </span>
            </div>

            <ul className="divide-y divide-slate-100">
              {guide.paints.map((paint) => (
                <li key={paint.id} className="px-5 py-3.5 hover:bg-slate-50/70">
                  <div className="flex items-start gap-3">
                    <span
                      className="dab size-9"
                      style={{ backgroundColor: paint.hexColor }}
                      title={paint.hexColor}
                      aria-hidden="true"
                    />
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
                          {paint.hexColor}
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
                          Alt: {paint.alternatives.join(', ')}
                        </p>
                      )}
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
                  Brushes & Equipment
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
                className="p-2 rounded-md text-white/80 hover:text-white hover:bg-white/10 press"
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
                  className="absolute left-2 p-2.5 rounded-full bg-black/70 text-white hover:bg-black press"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <img
                src={activeImage.dataUrl}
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
                  className="absolute right-2 p-2.5 rounded-full bg-black/70 text-white hover:bg-black press"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        )}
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
