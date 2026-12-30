import { Play, X } from 'lucide-react';
import type { PaintingGuide } from '../../types/paintingGuide';
import { describeProgress, nextStepNumber } from '../../utils/libraryView';
import { GuideThumb } from './GuideThumb';
import { iconButton, primaryButton } from './styles';

interface ResumeStripProps {
  /** Guides being painted, most recent first. */
  inProgress: Array<PaintingGuide>;
  /** Guides last opened on this device, shown when nothing is being painted. */
  recent: Array<PaintingGuide>;
  onOpen: (guide: PaintingGuide) => void;
  onStopTracking: (guide: PaintingGuide) => void;
}

const MAX_OTHERS = 3;

function ProgressBar({ guide }: { guide: PaintingGuide }) {
  const total = guide.steps.length;
  const done = Math.min(guide.progress?.stepNumber ?? 0, total);
  return (
    <div
      role="progressbar"
      aria-label={`Steps done in ${guide.title}`}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      className="h-1 rounded-full bg-slate-200 overflow-hidden"
    >
      <div
        className="h-full rounded-full bg-link transition-[width] duration-300 ease-out"
        style={{ width: total > 0 ? `${(done / total) * 100}%` : '0%' }}
      />
    </div>
  );
}

function SmallGuide({
  guide,
  detail,
  onOpen,
}: {
  guide: PaintingGuide;
  detail: string;
  onOpen: (guide: PaintingGuide) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(guide)}
      aria-label={`${guide.title}. ${detail}`}
      className="w-full flex items-center gap-3 p-2 text-left rounded-md hover:bg-slate-100 press focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
    >
      <span className="block w-16 aspect-4/3 shrink-0 overflow-hidden rounded-md bg-slate-100 border border-slate-200">
        <GuideThumb guide={guide} swatches={4} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900 truncate">
          {guide.model.name}
          <span className="font-normal text-slate-600">
            <span aria-hidden="true"> · </span>
            {guide.faction.name}
          </span>
        </span>
        <span className="block text-xs text-slate-500 truncate">{detail}</span>
      </span>
    </button>
  );
}

/** First thing on screen: the guide on the bench, one tap from the step reached. */
export function ResumeStrip({ inProgress, recent, onOpen, onStopTracking }: ResumeStripProps) {
  const [lead, ...others] = inProgress;

  if (!lead) {
    if (recent.length === 0) {return null;}
    return (
      <section aria-labelledby="recent-heading" className="bg-surface border border-slate-200 rounded-lg p-3">
        <h2 id="recent-heading" className="px-2 pt-1 pb-1.5 text-sm font-semibold text-slate-900">
          Recently opened
        </h2>
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1">
          {recent.slice(0, 4).map((guide) => (
            <li key={guide.id} className="min-w-0">
              <SmallGuide guide={guide} detail={guide.title} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const next = nextStepNumber(lead);
  const nextStep = next === null ? undefined : lead.steps[next - 1];

  return (
    <section
      aria-labelledby="resume-heading"
      className="bg-surface border border-slate-200 rounded-lg grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_18rem]"
    >
      <div className="flex gap-3.5 sm:gap-5 p-3.5 sm:p-4">
        <div className="w-24 sm:w-36 xl:w-52 aspect-4/3 self-start shrink-0 overflow-hidden rounded-md bg-slate-100 border border-slate-200">
          <GuideThumb guide={lead} />
        </div>
        <div className="min-w-0 flex-1 flex flex-col">
          <div className="flex items-start justify-between gap-2">
            <h2
              id="resume-heading"
              className="text-base sm:text-lg font-bold leading-snug text-slate-900 line-clamp-2"
            >
              <span className="sr-only">Painting now: </span>
              {lead.title}
            </h2>
            <button
              type="button"
              onClick={() => onStopTracking(lead)}
              aria-label={`Stop tracking ${lead.title}`}
              title="Stop tracking this guide"
              className={`${iconButton} -mt-2.5 -mr-2.5`}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-600 truncate">
            <span className="font-medium text-slate-800">{lead.model.name}</span>
            <span aria-hidden="true"> · </span>
            {lead.faction.subfaction
              ? `${lead.faction.name} (${lead.faction.subfaction})`
              : lead.faction.name}
            {lead.faction.colorSchemeSummary && (
              <span className="text-slate-500">
                <span aria-hidden="true"> · </span>
                {lead.faction.colorSchemeSummary}
              </span>
            )}
          </p>
          <div className="mt-auto pt-2.5 xl:pt-4">
            <p className="mb-2 text-sm text-slate-800 truncate">
              <span className="font-semibold tabular-nums">{describeProgress(lead)}</span>
              {nextStep && next !== 1 && (
                <span className="text-slate-600">
                  <span aria-hidden="true"> · </span>
                  {nextStep.title}
                </span>
              )}
            </p>
            <ProgressBar guide={lead} />
            <button type="button" onClick={() => onOpen(lead)} className={`${primaryButton} mt-3 xl:mt-4 max-sm:w-full max-sm:px-3`}>
              <Play className="size-4" aria-hidden="true" />
              {next === null ? 'Open guide' : next === 1 ? 'Start painting' : `Continue at step ${next}`}
            </button>
          </div>
        </div>
      </div>

      {others.length > 0 && (
        <div className="border-t xl:border-t-0 xl:border-l border-slate-200 p-2">
          <h3 className="px-2 pt-1 pb-0.5 text-xs font-medium font-sans text-slate-500">
            Also on the bench
            {others.length > MAX_OTHERS && (
              <span className="tabular-nums"> · {others.length - MAX_OTHERS} more below</span>
            )}
          </h3>
          <ul className="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-1 gap-0.5">
            {others.slice(0, MAX_OTHERS).map((guide) => (
              <li key={guide.id} className="min-w-0">
                <SmallGuide guide={guide} detail={describeProgress(guide)} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
