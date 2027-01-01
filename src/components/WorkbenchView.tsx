import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { PaintSwatch } from './PaintSwatch';
import { createPortal, flushSync } from 'react-dom';
import { ArrowLeft, ArrowRight, BookOpen, ExternalLink, Film, List, Square, X } from 'lucide-react';
import type { GuideStep, PaintingGuide } from '../types/paintingGuide';
import { parseTimestampToSeconds } from '../utils/guideDb';
import { findStepPhoto, finishedPhotos } from '../utils/stepPhotos';
import { optionGroups, pathThrough, sectionLabel } from '../utils/variations';
import { useBenchTips } from '../hooks/useBenchTips';
import { useChoices } from '../hooks/useChoices';
import { benchTipFor } from '../utils/benchTips';
import { useOwnedPaints } from '../hooks/useOwnedPaints';
import { useShowIn } from '../hooks/useShowIn';
import { useBenchView } from '../hooks/useBenchView';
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
import { brassButton, iconButton, secondaryButton } from './addVideos/styles';

const PLACE_KEY = 'brushwork_codex_workbench_place_';

const VIEWS = [
  { id: 'whole', label: 'Whole guide', Icon: List },
  { id: 'one', label: 'One step', Icon: Square },
] as const;

/** Where a part of the step stands in the order they arrive. */
const nth = (i: number) => ({ '--i': i }) as CSSProperties;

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
  // Which side the step on show was reached from, so it comes in from there. A swipe has
  // already carried it in, and gets no second entrance.
  // The step's photo, enlarged over the page until it is tapped away.
  const [photoOpen, setPhotoOpen] = useState(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [seen, setSeen] = useState(index);
  // None on opening: the book opens round the step, which is already lying there.
  const [entrance, setEntrance] = useState<'next' | 'back' | 'none'>('none');
  if (seen !== index) {
    setEntrance(index > seen ? 'next' : 'back');
    setSeen(index);
    setPhotoOpen(false);
  }
  const [paintsOpen, setPaintsOpen] = useState(false);
  // The whole guide with the step in hand lit, or one step at a time: whichever was used last.
  const { view, chosen, choose: chooseView } = useBenchView();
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
  const [tipsShown, showTips] = useBenchTips();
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

  // In the whole guide, the step in hand is brought to the head of the page as it changes.
  useEffect(() => {
    // One step at a time always opens at its head, wherever the whole guide had been scrolled to.
    if (view !== 'whole') {
      scrollerRef.current?.scrollTo({ top: 0 });
      return;
    }
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelector('[data-here]')?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  }, [index, view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // While a photo is enlarged the keys are its own: Escape puts it away and nothing else moves.
      if (photoOpen) {
        if (e.key === 'Escape') {setPhotoOpen(false);}
        return;
      }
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
  }, [along, onClose, photoOpen]);

  // The step follows the finger sideways; a flick left brings the next one in from the right.
  const swipeRef = useDragToDismiss({
    axis: 'x',
    towards: 0,
    touchAction: 'pan-y',
    reenter: true,
    canLeave: (direction) => (direction === -1 ? !isLast : !isFirst),
    onDismiss: (direction) => {
      const to = along(index, direction === -1 ? 1 : -1);
      // Flushed, so the new step is in place before it slides in.
      flushSync(() => {
        setSeen(to);
        setEntrance('none');
        setIndex(to);
      });
    },
  });

  if (!step) {return null;}
  const photo = findStepPhoto(guide, step);
  const paintByName = new Map(guide.paints.map((p) => [p.name.toLowerCase(), p]));
  const watch = watchLink(guide, step);
  const finished = finishedPhotos(guide)[0];

  const tray = step.paintsUsed.length > 0 && (
            <ul
              aria-label="Paints for this step"
              // With four paints or more the tray takes the leaf's whole width, so they sit side by side and not in one tall column.
              className={`paint-tray flex min-w-0 flex-1 flex-wrap gap-x-7 rounded-lg px-4 sm:px-5 ${view === 'whole' && step.paintsUsed.length > 3 ? 'basis-full' : ''} ${view === 'whole' ? 'clear-both mt-4 gap-y-2.5 py-3' : 'clear-both mt-5 gap-y-4 py-4 xl:mt-7 xl:py-5'}`}
              style={nth(2)}
            >
              {step.paintsUsed.map((name, order) => {
                const paint = paintByName.get(name.toLowerCase());
                return (
                  <li
                    key={name}
                    className="flex items-center gap-4"
                  >
                    <PaintSwatch
                      paint={paint ?? { name }}
                      size={view === 'whole' ? 'md' : 'lg'}
                      className="dab-in shadow-[0_3px_8px_rgb(0_0_0/0.3)]"
                      style={{ transitionDelay: `${220 + order * 70}ms` }}
                    />
                    <span className={`font-semibold leading-tight text-slate-900 ${view === 'whole' ? 'text-xl' : 'text-xl sm:text-2xl'}`}>
                      {name}
                      {paint && (
                        <span className="mt-1 block text-sm font-normal text-slate-700 sm:text-base">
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
          );
  const notes = (
          <dl className={`grid gap-x-10 text-lg text-slate-800 empty:hidden sm:grid-cols-2 ${view === 'whole' ? 'mt-4 gap-y-2' : 'mt-7 gap-y-4'}`} style={nth(3)}>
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
              <div className="border-l-2 border-slate-400 pl-4 sm:col-span-2">
                <dt className="text-sm text-slate-600">Tip from {guide.instructor}</dt>
                <dd>{step.instructorTip}</dd>
              </div>
            )}
          </dl>
  );
  const watchRow = (isFromVideo(guide) || watch) && (
            <div className={`flex flex-wrap items-center gap-x-5 gap-y-2 ${view === 'whole' ? 'mt-4' : 'mt-7'}`} style={nth(5)}>
              {isFromVideo(guide) && (
                <button
                  type="button"
                  aria-pressed={watching !== null}
                  onClick={() => void watchStep()}
                  className="press inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3.5 text-sm font-medium text-slate-900 hover:bg-slate-100"
                >
                  <Film className="size-4" aria-hidden="true" />
                  {watching ? 'Back to the photo' : 'Watch this step'}
                </button>
              )}
              {watch && (
                <a
                  href={watch}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-link hover:text-link-strong"
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  Watch this step in the video
                </a>
              )}
            </div>
          );

  const benchTip = tipsShown ? benchTipFor(step) : null;
  const tipRow = benchTip && (
            // The app's standing advice for the step's technique: after the instructor's
            // own tip and never in its container. Not read aloud.
            // Set as a note in the book's own hand: small red capitals for what it is, then the
            // line in italic, so it is never taken for the instructor's upright words.
            <div className={`tip-slip max-w-[66ch] py-0.5 pl-4 ${view === 'whole' ? 'mt-4' : 'mt-6'}`} style={nth(4)} data-bench-tip>
              <p className="label-caps text-xs">Bench tip · {benchTip.technique.name}</p>
              <p className={`mt-1.5 text-slate-800 ${view === 'whole' ? 'text-lg' : 'text-xl'}`}>{benchTip.line}</p>
            </div>
  );
  const leaf = (
        <article
          ref={view === 'one' ? swipeRef : undefined}
          key={index}
          data-from={entrance === 'back' ? 'back' : undefined}
          className={`illuminated stand min-w-0 flex-1 rounded-lg bg-surface ${
            view === 'whole' ? 'leaf-here px-5 py-5 sm:px-8 sm:py-6' : `px-6 py-7 sm:px-10 sm:py-8 xl:px-14 xl:py-11 ${entrance === 'none' ? '' : 'step-in'}`
          }`}
        >
          {watching ? (
            <StepVideo guide={guide} index={index} file={watching.file} onFile={(file) => setWatching({ file })} />
          ) : (
            photo && (
              // Beside the step, not above it, so the words and the paints are read without scrolling. A tap enlarges it.
              <div className={`plate-frame relative float-right mb-3 ml-5 ${view === 'whole' ? 'w-28 sm:w-40' : 'w-36 sm:w-52 xl:w-72'}`}>
                <StepPhoto photo={photo} label={`The model after step ${step.stepNumber}`} className="w-full rounded-none!" />
                <button
                  type="button"
                  onClick={() => setPhotoOpen(true)}
                  aria-label="Enlarge the photo of this step"
                  className="absolute inset-0 z-10 cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
                />
              </div>
            )
          )}
          {fork && (
            // A fork: the same part painted more than one way. One is followed; the others are skipped.
            <div role="group" aria-label={`Ways to paint: ${fork.part}`} className="mb-5 flex flex-wrap items-center gap-2">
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
          <div className="flex items-start gap-4 sm:gap-6" style={nth(0)}>
            {/* The number of the step, cut large: readable from where the model is being held. */}
            <span className="shrink-0">
              {view === 'whole' && (
                <span className="mb-1.5 block text-[13px] font-semibold text-accent">You are here</span>
              )}
              <span aria-hidden="true" className={`step-numeral block ${view === 'whole' ? 'text-5xl sm:text-6xl' : 'text-7xl xl:text-8xl'}`}>
                {String(place).padStart(2, '0')}
              </span>
            </span>
            <div className="min-w-0 pt-0.5">
              <h2 className={`font-bold leading-[1.05] tracking-tight text-slate-900 text-balance ${view === 'whole' ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl xl:text-5xl'}`}>
                {step.title}
              </h2>
              <p className="mt-2 text-sm text-slate-600 sm:text-base">
                {sectionLabel(step.section)}
                {step.timestamp && (
                  <>
                    {' '}
                    <span aria-hidden="true">·</span>{' '}
                    <span className="font-mono tabular-nums">{step.timestamp} in the video</span>
                  </>
                )}
              </p>
            </div>
          </div>
          <p className={`max-w-[62ch] text-xl text-slate-900 ${view === 'whole' ? 'mt-3 leading-normal' : 'mt-5 leading-relaxed xl:text-2xl xl:leading-relaxed'}`} style={nth(1)}>
            {step.instruction}
          </p>

          {view === 'whole' ? (
            // Folded tight: the paints and the way to watch share a line, so the steps ahead stay in sight.
            <>
              <div className="clear-both mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 *:mt-0!">
                {tray}
                {watchRow}
              </div>
              {notes}
              {tipRow}
            </>
          ) : (
            <>
              {tray}
              {notes}
              {tipRow}
              {watchRow}
            </>
          )}
        </article>
  );

  // The whole guide in one column, for reading ahead: the step in hand is its full leaf,
  // and every other step on the path is folded to a row that a tap makes the step in hand.
  // A step opened from elsewhere may be on a way not being followed: it still has its place.
  const shown = guide.steps.flatMap((_, i) => (path.includes(i) || i === index ? [i] : []));
  const wholeGuide = (
    <ol className="min-w-0 flex-1 space-y-3">
      {shown.map((i, order) => {
        const each = guide.steps[i];
        const section = sectionLabel(each.section);
        const opensSection = section !== '' && (order === 0 || sectionLabel(guide.steps[shown[order - 1]].section) !== section);
        const paints = each.paintsUsed.map((name) => paintByName.get(name.toLowerCase()) ?? { name });
        return (
          <li key={each.stepNumber} data-here={i === index ? '' : undefined} className="scroll-mt-4">
            {opensSection && (
              <p className={`flourish label-caps pb-2 text-sm ${order === 0 ? '' : 'pt-3'}`}>
                <span aria-hidden="true" />
                {section}
                <span aria-hidden="true" />
              </p>
            )}
            {i === index ? (
              leaf
            ) : (
              <button
                type="button"
                onClick={() => setIndex(i)}
                className="stand press flex min-h-16 w-full items-center gap-4 rounded-md bg-surface px-4 py-3 text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link sm:px-5"
              >
                <span
                  aria-hidden="true"
                  className={`step-numeral w-12 shrink-0 text-4xl ${i < index ? 'opacity-50' : ''}`}
                >
                  {String(order + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-semibold leading-snug text-slate-900">{each.title}</span>
                  <span className="block truncate text-base text-slate-600">{each.instruction}</span>
                </span>
                {paints.length > 0 && (
                  <span aria-hidden="true" className="paint-mount flex shrink-0 items-center gap-1.5 max-sm:hidden">
                    {paints.slice(0, 6).map((paint) => (
                      <PaintSwatch key={paint.name} paint={paint} size="sm" />
                    ))}
                    {paints.length > 6 && <span className="px-0.5 text-xs tabular-nums">+{paints.length - 6}</span>}
                  </span>
                )}
                {i < index && (
                  <span aria-hidden="true" className="seal seal-done size-7! shrink-0 text-sm!">
                    ✓
                  </span>
                )}
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );

  // On the page's own layer, clear of the spacing and stacking of wherever it was opened from.
  // Black above and below, as the rail is; the lit table between them, with the step on a card.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${guide.title}, step by step`}
      className="table-lit book-open fixed inset-0 z-50 flex flex-col px-(--rim)"
    >
      <div aria-hidden="true" className="rim" />
      <div className="on-plinth head-rule relative z-10 -mx-(--rim) bg-surface px-(--rim) pt-1 md:pt-2">
        <header className="flex items-center gap-3 px-3 py-2 sm:px-4">
          <button type="button" onClick={onClose} aria-label="Close" className={iconButton}>
            <X className="size-5" aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="plate text-base leading-tight text-brass-pale line-clamp-2 sm:text-xl sm:line-clamp-1">{guide.model.name}</p>
            <p className="flex min-w-0 text-[13px] text-slate-600 tabular-nums" aria-live="polite">
              <span className="shrink-0">
                Step {place} of {path.length}
              </span>
              {/* The guide's own title gives way first: a long one is cut short, never the count of steps. */}
              <span className="min-w-0 truncate max-sm:hidden">
                <span aria-hidden="true">&nbsp;· </span>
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
              className="h-11 w-14 shrink-0 rounded-xs object-cover max-[22rem]:hidden md:h-14 md:w-[4.75rem] xl:hidden"
            />
          )}
        </header>

        {guide.steps.length > 1 && view === 'one' && (
          <nav aria-label="Jump to a step" className="flex gap-1 overflow-x-auto px-3 pb-2 sm:px-4">
            {/* The steps of the ways not taken are left out; the one on show always has its place. */}
            {guide.steps.flatMap((each, i) => (path.includes(i) || i === index ? [{ each, i }] : [])).map(({ each, i }, order) => (
              <button
                key={each.stepNumber}
                ref={i === index ? (el) => el?.scrollIntoView({ inline: 'center', block: 'nearest' }) : undefined}
                type="button"
                // Numbered along the way taken, as the step's own numeral and "Step 3 of 9" are.
                aria-label={`Step ${order + 1}: ${each.title}`}
                aria-current={i === index ? 'step' : undefined}
                onClick={() => setIndex(i)}
                className={`flex size-11 shrink-0 items-center justify-center rounded-md text-sm font-semibold tabular-nums press focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link ${
                  i === index
                    ? 'brass-plate bg-brass text-plinth'
                    : i < index
                      ? 'bg-slate-200 text-brass-pale hover:bg-slate-300'
                      : 'text-slate-500 hover:bg-slate-100'
                }`}
              >
                {order + 1}
              </button>
            ))}
          </nav>
        )}
        <div
          role="progressbar"
          aria-label="Steps done"
          aria-valuemin={0}
          aria-valuemax={path.length}
          aria-valuenow={place - 1}
          className="h-1 bg-slate-200"
        >
          <div
            className="h-full origin-left bg-brass transition-transform duration-500 ease-(--ease-out)"
            style={{ transform: `scaleX(${(place - 1) / path.length})` }}
          />
        </div>
      </div>

      {photoOpen && photo && (
        <div className="fade-in-out fixed inset-0 z-[60] flex items-center justify-center bg-plinth/80 p-6 sm:p-12">
          <StepPhoto photo={photo} label={`Step ${step.stepNumber} enlarged`} className="photo-grow plate-frame max-h-full w-full max-w-4xl rounded-none!" />
          <button
            type="button"
            autoFocus
            onClick={() => setPhotoOpen(false)}
            aria-label="Close the photo"
            className="absolute inset-0 cursor-zoom-out"
          />
        </div>
      )}

      <Presence show={paintsOpen}>
        <PaintsSheet guide={guide} path={path} onClose={() => setPaintsOpen(false)} />
      </Presence>

      <BenchTools
        step={step}
        place={{ number: place, of: path.length }}
        onNext={() => setIndex((i) => along(i, 1))}
        onBack={() => setIndex((i) => along(i, -1))}
        onShowPaints={() => setPaintsOpen(true)}
        onWatch={isFromVideo(guide) ? () => void watchStep() : undefined}
        onView={chooseView}
      >
        <button
          type="button"
          aria-pressed={tipsShown}
          aria-label="Show bench tips"
          title="A standing reminder for the technique a step uses. These are the app’s words, not the instructor’s."
          onClick={() => showTips(!tipsShown)}
          className={`press inline-flex min-h-11 items-center gap-2 rounded-md border px-3.5 text-sm font-medium ${
            tipsShown ? 'border-accent bg-accent text-on-accent' : 'border-slate-300 bg-surface text-slate-900 hover:bg-slate-50'
          }`}
        >
          <BookOpen className="size-4" aria-hidden="true" />
          Bench tips
        </button>
        {guide.steps.length > 1 && (
          <div
            role="group"
            aria-label="How the steps are shown"
            className="ml-auto flex gap-0.5 rounded-md border border-slate-300 bg-surface p-0.5"
          >
            {VIEWS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                onClick={() => chooseView(id)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-sm px-3 text-sm whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link ${
                  view === id ? 'bg-plinth font-semibold text-brass-pale' : 'font-medium text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        )}
      </BenchTools>
      {!tipsShown && (
        // What the switch does, said where it is decided: only while tips are off.
        <p className="mx-auto w-full max-w-7xl px-3 pt-1.5 pb-2 text-[13px] text-slate-600 sm:px-6 lg:px-8">
          A standing reminder for the technique a step uses. These are the app’s words, not the instructor’s.
        </p>
      )}
      {!chosen && guide.steps.length > 1 && (
        <p className="mx-auto w-full max-w-7xl px-3 pt-1.5 pb-2 text-right text-[13px] text-slate-600 sm:px-6 lg:px-8">
          Whole guide keeps every step in view with the current one lit. One step shows only the step you are on.
        </p>
      )}

      <div ref={scrollerRef} className="mt-2 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain border-t border-slate-200">
        <div className={`mx-auto flex w-full max-w-7xl items-start gap-6 px-3 sm:px-6 lg:gap-8 lg:px-8 ${view === 'whole' ? 'py-3' : 'py-4 sm:py-5'}`}>
        {view === 'one' ? leaf : wholeGuide}
        {finished && (
          // On a wide screen the finished model stays beside the step, large enough to check the work against.
          <aside
            className="stand sticky top-0 w-[22rem] shrink-0 rounded-md bg-surface max-xl:hidden 2xl:w-[26rem]"
            data-carried=""
          >
            <img
              src={finished.dataUrl}
              alt={`The finished ${guide.model.name}`}
              className="mx-3.5 mt-3.5 block aspect-4/3 w-[calc(100%-1.75rem)] border border-plinth object-cover"
            />
            <div className="px-3.5 pt-3.5 pb-4">
              <div className="nameplate rounded-xs px-4 py-2 text-center">
                <p className="label-caps text-sm">Finished model</p>
              </div>
            </div>
          </aside>
        )}
        </div>
      </div>

      <footer className="on-plinth foot-rule relative z-10 -mx-(--rim) flex gap-3 bg-surface px-[calc(var(--rim)+0.75rem)] pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-4">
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
            className={`${brassButton} min-h-14 flex-[2] text-lg`}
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
            className={`${brassButton} min-h-14 flex-[2] text-lg`}
          >
            Finished
          </button>
        )}
      </footer>
    </div>,
    document.body
  );
}
