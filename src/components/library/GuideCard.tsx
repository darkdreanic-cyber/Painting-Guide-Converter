import type { ReactNode } from 'react';
import { PaintSwatch } from '../PaintSwatch';
import type { PaintingGuide } from '../../types/paintingGuide';
import { needsReview } from '../../utils/guideDb';
import { describeProgress, nextStepNumber } from '../../utils/libraryView';
import { GuideThumb } from './GuideThumb';

interface GuideCardProps {
  guide: PaintingGuide;
  /** `from` is the plinth tapped, so it can be carried across into the guide. */
  onOpen: (guide: PaintingGuide, from?: Element | null) => void;
  /** The overflow menu, which sits above the card's own tap target. */
  menu: ReactNode;
}

const factionOf = (guide: PaintingGuide) =>
  guide.faction.subfaction
    ? `${guide.faction.name} (${guide.faction.subfaction})`
    : guide.faction.name;

/** What needs the owner's attention about a guide, shown with its counts, never above its title. */
function Status({ guide }: { guide: PaintingGuide }) {
  return (
    <>
      {guide.progress && (
        <span
          className={`font-medium whitespace-nowrap ${
            nextStepNumber(guide) === null ? 'text-emerald-600' : 'text-link'
          }`}
        >
          {describeProgress(guide)}
        </span>
      )}
      {needsReview(guide) && (
        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-medium whitespace-nowrap">
          Needs review
        </span>
      )}
    </>
  );
}

/** A guide's paints as a row of swatches. One line high: one that doesn't fit drops out of sight whole. */
function Pots({ guide, max }: { guide: PaintingGuide; max: number }) {
  if (guide.paints.length === 0) {return null;}
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      <span className="paint-mount flex flex-wrap gap-1 overflow-hidden min-w-0 max-h-[1.375rem]">
        {guide.paints.slice(0, max).map((p) => (
          <PaintSwatch key={p.id} paint={p} size="xs" />
        ))}
      </span>
      {guide.paints.length > max && (
        <span className="pl-0.5 text-xs text-slate-600 tabular-nums shrink-0">
          +{guide.paints.length - max}
        </span>
      )}
    </span>
  );
}

const counts = (guide: PaintingGuide) =>
  `${guide.paints.length} ${guide.paints.length === 1 ? 'paint' : 'paints'} · ${guide.steps.length} ${
    guide.steps.length === 1 ? 'step' : 'steps'
  }`;

/**
 * A guide as a plate in the book: the model's picture in an inked frame, and under it a
 * lettered caption with its paints mounted on grey. A wax seal in the corner of the picture
 * says how the painting stands. The whole plate opens the guide.
 */
export function GuideCard({ guide, onOpen, menu }: GuideCardProps) {
  const total = guide.steps.length;
  const done = Math.min(guide.progress?.stepNumber ?? 0, total);
  const next = nextStepNumber(guide);
  return (
    <article data-guide={guide.id} className="plinth-card stand group relative flex flex-col rounded-md bg-surface p-2.5">
      <div className="plinth-photo plate-frame relative aspect-4/3 overflow-hidden bg-slate-200">
        <GuideThumb guide={guide} />
        {guide.progress && total > 0 && (
          // Red wax with the step to do next while it is being painted; green once every step is done.
          <span aria-hidden="true" className={`seal absolute right-1.5 bottom-1.5 ${next === null ? 'seal-done' : ''}`}>
            {next === null ? '✓' : next}
          </span>
        )}
      </div>
      {/* How far the painting has got, as a red ribbon under the picture. Kept in place when
          nothing is started, so every caption on a row sits at the same height. */}
      <span aria-hidden="true" className={`plinth-progress mt-2 ${guide.progress && total > 0 ? '' : 'invisible'}`}>
        <span style={{ transform: `scaleX(${total > 0 ? done / total : 0})` }} />
      </span>
      <div className="flex flex-1 flex-col gap-1 px-1 pt-2 min-w-0">
        <h3>
          <button
            type="button"
            onClick={(e) => onOpen(guide, e.currentTarget.closest('article'))}
            className="block w-full text-left after:absolute after:inset-0 after:rounded-sm focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-link"
          >
            <span className="plinth-name plate text-[1.375rem] leading-[1.05] text-accent line-clamp-2">
              {guide.model.name}
            </span>
            <span className="mt-1 block text-sm font-normal italic text-slate-700 truncate">
              {factionOf(guide)}
            </span>
            <span className="mt-0.5 text-[13px] font-normal leading-snug text-slate-600 line-clamp-2">{guide.title}</span>
          </button>
        </h3>
        <div className="mt-auto pt-2">
          <Pots guide={guide} max={8} />
        </div>
        <div className="flex items-center justify-between gap-2 -mr-2">
          <span className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
            <Status guide={guide} />
            {!guide.progress && <span className="truncate">{counts(guide)}</span>}
          </span>
          <div className="relative">{menu}</div>
        </div>
      </div>
    </article>
  );
}

/** The same guide as one compact row, for scanning by name. */
export function GuideRow({ guide, onOpen, menu }: GuideCardProps) {
  return (
    <article
      data-guide={guide.id}
      className="relative flex items-center gap-3.5 pl-3.5 pr-1.5 py-2.5 hover:bg-slate-50/70 transition-colors"
    >
      <div className="w-20 aspect-4/3 shrink-0 overflow-hidden rounded-md bg-slate-100 border border-slate-200">
        <GuideThumb guide={guide} swatches={4} />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-slate-900">
          <button
            type="button"
            onClick={() => onOpen(guide)}
            className="block w-full text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-link"
          >
            <span className="block truncate">{guide.title}</span>
          </button>
        </h3>
        <p className="mt-0.5 text-xs text-slate-600 truncate">
          <span className="font-medium text-slate-800">{guide.model.name}</span>
          <span aria-hidden="true"> · </span>
          {factionOf(guide)}
          <span aria-hidden="true"> · </span>
          {guide.instructor}
        </p>
        {guide.faction.colorSchemeSummary && (
          <p className="mt-0.5 text-xs text-slate-500 truncate">
            {guide.faction.colorSchemeSummary}
          </p>
        )}
        <p className="sm:hidden mt-1 flex items-center gap-2 text-xs empty:hidden">
          <Status guide={guide} />
        </p>
      </div>
      <div className="max-sm:hidden shrink-0 flex flex-col items-end gap-1.5">
        <Pots guide={guide} max={6} />
        <span className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
          <Status guide={guide} />
          {!guide.progress && !needsReview(guide) && counts(guide)}
        </span>
      </div>
      <div className="relative">{menu}</div>
    </article>
  );
}
