import type { ReactNode } from 'react';
import type { PaintingGuide } from '../../types/paintingGuide';
import { needsReview } from '../../utils/guideDb';
import { describeProgress } from '../../utils/libraryView';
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

function Status({ guide }: { guide: PaintingGuide }) {
  if (!guide.progress && !needsReview(guide)) {return null;}
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium">
      {guide.progress && <span className="text-link">{describeProgress(guide)}</span>}
      {needsReview(guide) && (
        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">Needs review</span>
      )}
    </span>
  );
}

function Swatches({ guide, max }: { guide: PaintingGuide; max: number }) {
  if (guide.paints.length === 0) {return null;}
  return (
    <span className="flex items-center gap-1 overflow-hidden" aria-hidden="true">
      {guide.paints.slice(0, max).map((p) => (
        <span
          key={p.id}
          className="size-4 rounded-xs border border-slate-300 shrink-0"
          style={{ backgroundColor: p.hexColor }}
        />
      ))}
      {guide.paints.length > max && (
        <span className="pl-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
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
        <Status guide={guide} />
        <h3 className="text-sm font-semibold text-slate-900 line-clamp-3 sm:line-clamp-2">
          <button
            type="button"
            onClick={() => onOpen(guide)}
            className="text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-link"
          >
            {guide.title}
          </button>
        </h3>
        <p className="text-xs text-slate-600">
          <span className="font-medium text-slate-800">{guide.model.name}</span>
          <span aria-hidden="true"> · </span>
          {factionOf(guide)}
        </p>
        {guide.faction.colorSchemeSummary && (
          <p className="text-xs text-slate-500 leading-relaxed line-clamp-2 max-sm:hidden">
            {guide.faction.colorSchemeSummary}
          </p>
        )}
        <div className="mt-auto pt-1.5">
          <Swatches guide={guide} max={8} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 pl-3 sm:pl-3.5 pr-1 pb-1">
        <span className="text-xs text-slate-500 tabular-nums truncate">{counts(guide)}</span>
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
        <Status guide={guide} />
        <h3 className="text-sm font-semibold text-slate-900 truncate">
          <button
            type="button"
            onClick={() => onOpen(guide)}
            className="text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-link"
          >
            {guide.title}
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
          <p className="mt-0.5 text-xs text-slate-500 truncate max-md:hidden">
            {guide.faction.colorSchemeSummary}
          </p>
        )}
      </div>
      <div className="max-sm:hidden shrink-0 flex flex-col items-end gap-1.5">
        <Swatches guide={guide} max={6} />
        <span className="text-xs text-slate-500 tabular-nums">{counts(guide)}</span>
      </div>
      <div className="relative">{menu}</div>
    </article>
  );
}
