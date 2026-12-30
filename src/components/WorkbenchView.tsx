import { useCallback, useEffect, useMemo, useState } from 'react';
import { PaintSwatch } from './PaintSwatch';
import { createPortal, flushSync } from 'react-dom';
import { ArrowLeft, ArrowRight, ExternalLink, Film, X } from 'lucide-react';
import type { GuideStep, PaintingGuide } from '../types/paintingGuide';
import { parseTimestampToSeconds } from '../utils/guideDb';
import { findStepPhoto, finishedPhotos } from '../utils/stepPhotos';
import { optionGroups, pathThrough, sectionLabel } from '../utils/variations';
import { useChoices } from '../hooks/useChoices';
import { useOwnedPaints } from '../hooks/useOwnedPaints';
import { useShowIn } from '../hooks/useShowIn';
import type { SwapTarget } from '../paints/swap';
import { PaintSwapLine } from './PaintSwapLine';
import { StepMixChip } from './StepMixChip';
import { useDragToDismiss } from '../hooks/useDragToDismiss';
import { useScreenWakeLock } from '../hooks/useScreenWakeLock';
import { PaintsSheet } from './library/PaintsSheet';
import { Presence } from './Presence';
import { StepPhoto } from './StepPhoto';
import { StepVideo } from './StepVideo';
import { BenchTools } from './BenchTools';
import { isFromVideo, rememberedVideo } from '../services/guideVideo';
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
  /** Finds the guide's video among the folders the app remembers. Call it from a click. */
  findVideo?: (guide: PaintingGuide) => Promise<File | null>;
  onClose: () => void;
}

/**
 * The guide one step at a time, for following with a brush in hand: large text, the
 * step's photo and paints, the screen kept on, and a swipe or an arrow key to move on.
 */
export function WorkbenchView({ guide, startAt, onPlace, onFinished, findVideo, onClose }: WorkbenchViewProps) {
  const [index, setIndex] = useState(() =>
    startAt !== undefined && startAt >= 0 && startAt < guide.steps.length ? startAt : savedPlace(guide)
  );
  const [paintsOpen, setPaintsOpen] = useState(false);
  // The tutorial itself in place of the photo: null while it is not being watched.
  const [watching, setWatching] = useState<{ file: File | null } | null>(null);
  const watchStep = async () => {
    if (watching) {
      setWatching(null);
      return;
    }
    const file = rememberedVideo(guide.id) ?? (await findVideo?.(guide).catch(() => null)) ?? null;
    setWatching({ file });
  };
  // The paints to reach for, when the guide is being shown in another range or in the painter's own.
  const { owned } = useOwnedPaints();
  const [showIn] = useShowIn();
  const swapTarget = useMemo<SwapTarget | null>(
    () => (showIn === '' ? null : showIn === 'owned' ? { kind: 'owned', keys: owned } : { kind: 'range', range: showIn }),
    [showIn, owned]
  );
  // Where the guide shows a part painted more than one way, one way is followed and the others skipped.
  const [choices, choose] = useChoices(guide.id);
  const forks = useMemo(() => optionGroups(guide.steps), [guide.steps]);
  const path = useMemo(() => pathThrough(guide.steps, choices), [guide.steps, choices]);
  /** The step after this one on the path, or before it; the same step at either end. */
  const along = useCallback(
    (from: number, direction: 1 | -1) =>
      (direction === 1 ? path.find((i) => i > from) : path.filter((i) => i < from).at(-1)) ?? from,
    [path]
  );
  const step = guide.steps[Math.min(index, guide.steps.length - 1)];
  const isLast = along(index, 1) === index;
  const isFirst = along(index, -1) === index;
  /** How far along the path this step is, counting from 1. A step off the path counts as the last one before it. */
  const place = Math.max(1, path.filter((i) => i <= index).length);
  const fork = forks.find((group) => group.steps.some((each) => each.index === index));
  const way = fork?.steps.find((each) => each.index === index)?.option;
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
      if (e.key === 'ArrowRight') {setIndex((i) => along(i, 1));}
      if (e.key === 'ArrowLeft') {setIndex((i) => along(i, -1));}
    };
    window.addEventListener('keydown', onKey);
    // The page behind must not scroll under the workbench.
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [along, onClose]);

  // The step follows the finger sideways; a flick left brings the next one in from the right.
  const swipeRef = useDragToDismiss({
    axis: 'x',
    towards: 0,
    touchAction: 'pan-y',
    reenter: true,
    canLeave: (direction) => (direction === -1 ? !isLast : !isFirst),
    onDismiss: (direction) =>
      // Flushed, so the new step is in place before it slides in.
      flushSync(() => setIndex((i) => along(i, direction === -1 ? 1 : -1))),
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
            Step {place} of {path.length}
            <span className="max-sm:hidden">
              <span aria-hidden="true"> · </span>
              {guide.title}
            </span>
          </p>
        </div>
        {guide.paints.length > 0 && (
          <button
            type="button"
            onClick={() => setPaintsOpen(true)}
            className="inline-flex min-h-11 shrink-0 items-center rounded-md border border-slate-300 px-3.5 text-sm font-medium text-slate-900 press hover:bg-slate-100"
          >
            All paints
          </button>
        )}
        {finished && (
          // The finished model stays in sight, to check the work against.
          <img
            src={finished.dataUrl}
            alt={`The finished ${guide.model.name}`}
            className="h-12 w-16 shrink-0 rounded-xs object-cover lg:hidden"
          />
        )}
      </header>
      <div
        role="progressbar"
        aria-label="Steps done"
        aria-valuemin={0}
        aria-valuemax={path.length}
        aria-valuenow={place - 1}
        className="h-1.5 bg-slate-200"
      >
        <div
          className="h-full origin-left bg-plinth transition-transform duration-300"
          style={{ transform: `scaleX(${(place - 1) / path.length})` }}
        />
      </div>

      <Presence show={paintsOpen}>
        <PaintsSheet guide={guide} onClose={() => setPaintsOpen(false)} />
      </Presence>

      {guide.steps.length > 1 && (
        <nav aria-label="Jump to a step" className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3 py-1.5">
          {/* The steps of the ways not taken are left out; the one on show always has its place. */}
          {guide.steps.flatMap((each, i) => (path.includes(i) || i === index ? [{ each, i }] : [])).map(({ each, i }) => (
            <button
              key={each.stepNumber}
              type="button"
              aria-label={`Step ${i + 1}: ${each.title}`}
              aria-current={i === index ? 'step' : undefined}
              onClick={() => setIndex(i)}
              className={`flex size-11 shrink-0 items-center justify-center rounded-md text-sm font-semibold tabular-nums press focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link ${
                i === index
                  ? 'bg-plinth text-brass-pale'
                  : i < index
                    ? 'bg-slate-100 text-slate-900 hover:bg-slate-200'
                    : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {i + 1}
            </button>
          ))}
        </nav>
      )}

      <BenchTools
        step={step}
        place={{ number: place, of: path.length }}
        onNext={() => setIndex((i) => along(i, 1))}
        onBack={() => setIndex((i) => along(i, -1))}
        onShowPaints={() => setPaintsOpen(true)}
        onWatch={isFromVideo(guide) ? () => void watchStep() : undefined}
      />

      <div className="flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
        <div className="mx-auto flex w-full max-w-6xl items-start">
        <article ref={swipeRef} key={index} className="min-w-0 flex-1 px-5 py-6 lg:px-8">
          {watching ? (
            <StepVideo guide={guide} index={index} file={watching.file} onFile={(file) => setWatching({ file })} />
          ) : (
            photo && (
              <StepPhoto
                photo={photo}
                label={`The model after step ${step.stepNumber}`}
                className="mx-auto mb-5 w-full max-w-xl"
              />
            )
          )}
          {isFromVideo(guide) && (
            <button
              type="button"
              aria-pressed={watching !== null}
              onClick={() => void watchStep()}
              className="press mb-3 inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3.5 text-sm font-medium text-slate-900 hover:bg-slate-100"
            >
              <Film className="size-4" aria-hidden="true" />
              {watching ? 'Back to the photo' : 'Watch this step'}
            </button>
          )}
          {fork && (
            // A fork: the same part painted more than one way. One is followed; the others are skipped.
            <div role="group" aria-label={`Ways to paint: ${fork.part}`} className="mb-4 flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-600">{fork.part}, painted {fork.options.length} ways:</span>
              {fork.options.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={option === way}
                  onClick={() => {
                    choose(fork.steps[0].index, option);
                    setIndex(fork.steps.find((each) => each.option === option)?.index ?? index);
                  }}
                  className={`press inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${
                    option === way ? 'border-accent bg-accent font-medium text-on-accent' : 'border-slate-300 text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">{step.title}</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            {sectionLabel(step.section)}
            {step.timestamp && (
              <>
                {' '}
                <span aria-hidden="true">·</span>{' '}
                <span className="font-mono tabular-nums">{step.timestamp} in the video</span>
              </>
            )}
          </p>
          <p className="mt-4 text-lg leading-relaxed text-slate-800">{step.instruction}</p>

          {step.paintsUsed.length > 0 && (
            <ul aria-label="Paints for this step" className="mt-7 flex flex-wrap gap-x-8 gap-y-5">
              {step.paintsUsed.map((name, order) => {
                const paint = paintByName.get(name.toLowerCase());
                return (
                  <li
                    key={name}
                    className="flex items-center gap-4"
                  >
                    <PaintSwatch
                      paint={paint ?? { name }}
                      size="xl"
                      className="dab-in"
                      style={{ transitionDelay: `${120 + order * 70}ms` }}
                    />
                    <span className="text-xl font-semibold leading-tight text-slate-900">
                      {name}
                      {paint && (
                        <span className="mt-0.5 block text-sm font-normal text-slate-600">
                          {[paint.brand, paint.range].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {swapTarget && <PaintSwapLine paint={paint ?? { name }} target={swapTarget} className="mt-1 font-normal" />}
                    </span>
                  </li>
                );
              })}
              <StepMixChip step={step} paints={guide.paints} large />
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
        {finished && (
          // On a wide screen the finished model stays beside the step, large enough to check the work against.
          <aside
            className="sticky top-0 w-80 shrink-0 py-6 pr-8 max-lg:hidden"
            data-carried=""
          >
            <img
              src={finished.dataUrl}
              alt={`The finished ${guide.model.name}`}
              className="mx-4 block aspect-4/3 w-[calc(100%-2rem)] rounded-t-xs object-cover"
            />
            <div className="on-plinth stand rounded-xs bg-surface px-3 py-2.5 text-center">
              <p className="plate text-xs text-brass-pale">Finished model</p>
            </div>
          </aside>
        )}
        </div>
      </div>

      <footer className="flex gap-3 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={isFirst}
          onClick={() => setIndex((i) => along(i, -1))}
          className={`${secondaryButton} min-h-14 flex-1 text-base`}
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
          Back
        </button>
        {!isLast ? (
          <button
            type="button"
            onClick={() => setIndex((i) => along(i, 1))}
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
