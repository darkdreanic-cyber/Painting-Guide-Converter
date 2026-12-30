import type { ReactNode } from 'react';
import type { PaintingGuide } from '../../types/paintingGuide';
import { needsReview } from '../../utils/guideDb';
import { describeProgress, nextStepNumber } from '../../utils/libraryView';
import { GuideThumb } from './GuideThumb';

interface GuideCardProps {
  guide: PaintingGuide;
  onOpen: (guide: PaintingGuide) => void;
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

function Swatches({ guide, max }: { guide: PaintingGuide; max: number }) {
  if (guide.paints.length === 0) {return null;}
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {/* One line high: a swatch that doesn't fit wraps out of sight whole, never cut in half. */}
      <span className="flex flex-wrap gap-1 h-4 overflow-hidden min-w-0">
        {guide.paints.slice(0, max).map((p) => (
          <span
            key={p.id}
            className="size-4 rounded-xs border border-slate-300 shrink-0"
            style={{ backgroundColor: p.hexColor }}
          />
        ))}
      </span>
      {guide.paints.length > max && (
        <span className="pl-0.5 text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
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

/** A guide recognised by its finished model. The whole card opens it. */
export function GuideCard({ guide, onOpen, menu }: GuideCardProps) {
  return (
    <article className="group relative flex flex-col bg-surface border border-slate-200 rounded-lg hover:border-slate-300 transition-colors">
      <div className="aspect-4/3 overflow-hidden rounded-t-[7px] bg-slate-100 border-b border-slate-200">
        <GuideThumb guide={guide} />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3 sm:p-3.5 pb-1.5 sm:pb-1.5 min-w-0">
        <h3 className="text-sm font-semibold text-slate-900">
          <button
            type="button"
            onClick={() => onOpen(guide)}
            className="block w-full text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-link"
          >
            <span className="line-clamp-3 sm:line-clamp-2">{guide.title}</span>
          </button>
        </h3>
        <p className="text-xs text-slate-600">
          <span className="font-medium text-slate-800">{guide.model.name}</span>
          <span aria-hidden="true"> · </span>
          {factionOf(guide)}
        </p>
        {guide.faction.colorSchemeSummary && (
          <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
            {guide.faction.colorSchemeSummary}
          </p>
        )}
        <div className="mt-auto pt-1.5">
          <Swatches guide={guide} max={8} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 pl-3 sm:pl-3.5 pr-1 pb-1">
        <span className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
          <Status guide={guide} />
          {!guide.progress && <span className="truncate">{counts(guide)}</span>}
        </span>
        <div className="relative">{menu}</div>
      </div>
    </article>
  );
}

/** The same guide as one compact row, for scanning by name. */
export function GuideRow({ guide, onOpen, menu }: GuideCardProps) {
  return (
    <article className="relative flex items-center gap-3.5 pl-3.5 pr-1.5 py-2.5 hover:bg-slate-50/70 transition-colors">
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
        <Swatches guide={guide} max={6} />
        <span className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
          <Status guide={guide} />
          {!guide.progress && !needsReview(guide) && counts(guide)}
        </span>
      </div>
      <div className="relative">{menu}</div>
    </article>
  );
}
