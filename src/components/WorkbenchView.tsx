import { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { ArrowLeft, ArrowRight, ExternalLink, X } from 'lucide-react';
import type { GuideStep, PaintingGuide } from '../types/paintingGuide';
import { parseTimestampToSeconds } from '../utils/guideDb';
import { findStepPhoto, finishedPhotos } from '../utils/stepPhotos';
import { useDragToDismiss } from '../hooks/useDragToDismiss';
import { useScreenWakeLock } from '../hooks/useScreenWakeLock';
import { StepPhoto } from './StepPhoto';
import { iconButton, primaryButton, secondaryButton } from './addVideos/styles';

const PLACE_KEY = 'brushwork_codex_workbench_place_';

/** The step someone was on when they last had this guide open at the workbench. */
function savedPlace(guide: PaintingGuide): number {
  try {
    const place = Number(window.localStorage.getItem(PLACE_KEY + guide.id));
    return Number.isInteger(place) && place >= 0 && place < guide.steps.length ? place : 0;
  } catch {
    return 0;
  }
}

/** A link that opens the Drive video at this step, when the guide came from Drive. */
function watchLink(guide: PaintingGuide, step: GuideStep): string | null {
  const link = guide.sourceVideo.webViewLink;
  const seconds = parseTimestampToSeconds(step.timestamp);
  if (!link || seconds === null) {return null;}
  try {
    const url = new URL(link);
    url.searchParams.set('t', String(Math.floor(seconds)));
    return url.toString();
  } catch {
    return null;
  }
}

interface WorkbenchViewProps {
  guide: PaintingGuide;
  /** The step to open on, counting from 0. Otherwise where they left off. */
  startAt?: number;
  /** Told the step being shown, counting from 0, whenever it changes. */
  onPlace?: (index: number) => void;
  /** Told when "Finished" is pressed on the last step, before the view closes. */
  onFinished?: () => void;
  onClose: () => void;
}

/**
 * The guide one step at a time, for following with a brush in hand: large text, the
 * step's photo and paints, the screen kept on, and a swipe or an arrow key to move on.
 */
export function WorkbenchView({ guide, startAt, onPlace, onFinished, onClose }: WorkbenchViewProps) {
  const [index, setIndex] = useState(() =>
    startAt !== undefined && startAt >= 0 && startAt < guide.steps.length ? startAt : savedPlace(guide)
  );
  const last = guide.steps.length - 1;
  const step = guide.steps[Math.min(index, last)];
  useScreenWakeLock(true);

  useEffect(() => {
    try {
      window.localStorage.setItem(PLACE_KEY + guide.id, String(index));
    } catch {
      // Private browsing: the place is simply not remembered.
    }
  }, [guide.id, index]);

  useEffect(() => {
    onPlace?.(index);
  }, [index, onPlace]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {onClose();}
      if (e.key === 'ArrowRight') {setIndex((i) => Math.min(last, i + 1));}
      if (e.key === 'ArrowLeft') {setIndex((i) => Math.max(0, i - 1));}
    };
    window.addEventListener('keydown', onKey);
    // The page behind must not scroll under the workbench.
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [last, onClose]);

  // The step follows the finger sideways; a flick left brings the next one in from the right.
  const swipeRef = useDragToDismiss({
    axis: 'x',
    towards: 0,
    touchAction: 'pan-y',
    reenter: true,
    canLeave: (direction) => (direction === -1 ? index < last : index > 0),
    onDismiss: (direction) =>
      // Flushed, so the new step is in place before it slides in.
      flushSync(() => setIndex((i) => Math.min(last, Math.max(0, i - direction)))),
  });

  if (!step) {return null;}
  const photo = findStepPhoto(guide, step);
  const paintByName = new Map(guide.paints.map((p) => [p.name.toLowerCase(), p]));
  const watch = watchLink(guide, step);
  const finished = finishedPhotos(guide)[0];

  // On the page's own layer, clear of the spacing and stacking of wherever it was opened from.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${guide.title}, step by step`}
      className="fixed inset-0 z-50 flex flex-col bg-surface"
    >
      <header className="on-plinth flex items-center gap-3 bg-surface px-4 py-2">
        <button type="button" onClick={onClose} aria-label="Close" className={iconButton}>
          <X className="size-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="plate truncate text-sm text-brass-pale">{guide.model.name}</p>
          <p className="text-[13px] text-slate-600 tabular-nums" aria-live="polite">
            Step {index + 1} of {guide.steps.length}
            <span className="max-sm:hidden">
              <span aria-hidden="true"> · </span>
              {guide.title}
            </span>
          </p>
        </div>
        {finished && (
          // The finished model stays in sight, to check the work against.
          <img
            src={finished.dataUrl}
            alt={`The finished ${guide.model.name}`}
            className="h-12 w-16 shrink-0 rounded-xs object-cover"
          />
        )}
      </header>
      <div
        role="progressbar"
        aria-label="Steps done"
        aria-valuemin={0}
        aria-valuemax={guide.steps.length}
        aria-valuenow={index}
        className="h-1.5 bg-slate-200"
      >
        <div
          className="h-full origin-left bg-brass-deep transition-transform duration-300"
          style={{ transform: `scaleX(${index / guide.steps.length})` }}
        />
      </div>

      <div className="flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
        <article ref={swipeRef} key={index} className="mx-auto w-full max-w-3xl px-5 py-6">
          {photo && (
            <StepPhoto
              photo={photo}
              label={`The model after step ${step.stepNumber}`}
              className="mx-auto mb-5 w-full max-w-xl"
            />
          )}
          <p className="text-sm text-slate-600">
            {step.section}
            {step.timestamp && (
              <>
                {' '}
                <span aria-hidden="true">·</span>{' '}
                <span className="font-mono tabular-nums">{step.timestamp}</span>
              </>
            )}
          </p>
          <h2 className="mt-1 text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">{step.title}</h2>
          <p className="mt-4 text-lg leading-relaxed text-slate-800">{step.instruction}</p>

          {step.paintsUsed.length > 0 && (
            <ul aria-label="Paints for this step" className="mt-7 flex flex-wrap gap-x-8 gap-y-5">
              {step.paintsUsed.map((name) => {
                const paint = paintByName.get(name.toLowerCase());
                return (
                  <li
                    key={name}
                    className="flex items-center gap-4"
                  >
                    <span
                      aria-hidden="true"
                      className="dab size-20 border-4"
                      style={{ backgroundColor: paint?.hexColor ?? 'transparent' }}
                    />
                    <span className="text-xl font-semibold leading-tight text-slate-900">
                      {name}
                      {paint && (
                        <span className="mt-0.5 block text-sm font-normal text-slate-600">
                          {[paint.brand, paint.range].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          <dl className="mt-6 space-y-3 text-base text-slate-800">
            {step.technique && (
              <div>
                <dt className="text-sm text-slate-600">Technique</dt>
                <dd>{step.technique}</dd>
              </div>
            )}
            {step.thinningRatio && (
              <div>
                <dt className="text-sm text-slate-600">Thinning</dt>
                <dd>{step.thinningRatio}</dd>
              </div>
            )}
            {step.instructorTip && (
              <div>
                <dt className="text-sm text-slate-600">Tip from {guide.instructor}</dt>
                <dd>{step.instructorTip}</dd>
              </div>
            )}
          </dl>

          {watch && (
            <a
              href={watch}
              target="_blank"
              rel="noreferrer"
              className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-link hover:text-link-strong"
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              Watch this step in the video
            </a>
          )}
        </article>
      </div>

      <footer className="flex gap-3 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          className={`${secondaryButton} min-h-14 flex-1 text-base`}
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
          Back
        </button>
        {index < last ? (
          <button
            type="button"
            onClick={() => setIndex((i) => Math.min(last, i + 1))}
            className={`${primaryButton} min-h-14 flex-[2] text-base`}
          >
            Next step
            <ArrowRight className="size-5" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onFinished?.();
              onClose();
            }}
            className={`${primaryButton} min-h-14 flex-[2] text-base`}
          >
            Finished
          </button>
        )}
      </footer>
    </div>,
    document.body
  );
}
