import { useRef } from 'react';
import type { CSSProperties } from 'react';
import { PaintSwatch } from '../PaintSwatch';
import { Play } from 'lucide-react';
import type { PaintColor, PaintingGuide } from '../../types/paintingGuide';
import { describeProgress, nextStepNumber } from '../../utils/libraryView';
import { GuideThumb } from './GuideThumb';
import { PotRow } from './PotRow';
import { primaryButton } from './styles';

interface ResumeStripProps {
  /** Guides being painted, most recent first. */
  inProgress: Array<PaintingGuide>;
  /** Guides last opened on this device, shown when nothing is being painted. */
  recent: Array<PaintingGuide>;
  onOpen: (guide: PaintingGuide, from?: Element | null) => void;
  /** Opens the leading guide at the step reached. `from` is its plinth. */
  onResume: (guide: PaintingGuide, from?: Element | null) => void;
}

const MAX_OTHERS = 3;

const factionOf = (guide: PaintingGuide) =>
  guide.faction.subfaction
    ? `${guide.faction.name} · ${guide.faction.subfaction}`
    : guide.faction.name;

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
      aria-label={`${guide.model.name}, ${guide.faction.name}. ${detail}`}
      className="w-full flex items-center gap-3 p-1.5 text-left rounded-md hover:bg-slate-100 press focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
    >
      <span className="block w-14 aspect-4/3 shrink-0 overflow-hidden rounded-sm bg-slate-100">
        <GuideThumb guide={guide} swatches={4} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900 truncate">{guide.model.name}</span>
        <span className="block text-xs text-slate-600 truncate">{detail}</span>
      </span>
    </button>
  );
}

/** The paints a step calls for, matched to the guide's own paints for their colour. */
function paintsFor(guide: PaintingGuide, names: Array<string>): Array<Pick<PaintColor, 'name' | 'hexColor' | 'brand' | 'finish'>> {
  const byName = new Map(guide.paints.map((p) => [p.name.toLowerCase(), p]));
  return names.flatMap((name) => byName.get(name.toLowerCase()) ?? []);
}

/**
 * The bench: the model being painted on its plinth, and beside it the next step with the
 * paints it needs, one tap from carrying on.
 */
export function ResumeStrip({ inProgress, recent, onOpen, onResume }: ResumeStripProps) {
  const [lead, ...others] = inProgress;
  const plinthRef = useRef<HTMLDivElement | null>(null);

  if (!lead) {
    if (recent.length === 0) {return null;}
    return (
      <section aria-labelledby="recent-heading" className="rise stand bg-surface rounded-md p-3">
        <h2 id="recent-heading" className="plate px-1.5 pt-1 pb-1.5 text-xl text-slate-900">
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

  const total = lead.steps.length;
  const done = Math.min(lead.progress?.stepNumber ?? 0, total);
  const next = nextStepNumber(lead);
  const step = next === null ? undefined : lead.steps[next - 1];
  const paints = step ? paintsFor(lead, step.paintsUsed) : [];

  return (
    <section
      aria-labelledby="resume-heading"
      className="grid grid-cols-1 gap-5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-stretch lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-7"
    >
      <h2 id="resume-heading" className="sr-only">
        On the bench
      </h2>

      <div ref={plinthRef} className="rise stand flex flex-col rounded-md bg-surface max-sm:mx-auto max-sm:w-full max-sm:max-w-72">
        <div className="plate-frame mx-3 mt-3 aspect-4/3 overflow-hidden bg-slate-200 sm:mx-3.5 sm:mt-3.5">
          <GuideThumb guide={lead} />
        </div>
        <div className="flex-1 px-3.5 pt-3.5 pb-4">
          <div className="nameplate rounded-xs px-3 py-2 text-center">
            <p className="plate text-xl leading-[1.05] sm:text-2xl">{lead.model.name}</p>
            <p className="mt-0.5 text-xs uppercase tracking-[0.08em]">{factionOf(lead)}</p>
          </div>
          <PotRow paints={lead.paints.slice(0, 12)} label={`Paints for ${lead.model.name}`} />
        </div>
      </div>

      <div className="rise illuminated stand flex min-w-0 flex-col rounded-md bg-surface" style={{ '--i': 1 } as CSSProperties}>
        <div className="flex-1 px-6 pt-6 pb-5 sm:px-10 sm:pt-9">
          <div className="flex items-start gap-4 sm:gap-5">
            {step && next !== null && (
              // The number of the step in hand, cut large: what the eye finds first from across the bench.
              <span aria-hidden="true" className="step-numeral shrink-0 pt-1 text-5xl sm:text-6xl">
                {String(next).padStart(2, '0')}
              </span>
            )}
            <div className="min-w-0">
              <p className="font-display text-3xl font-bold leading-none text-slate-900 sm:text-[2.5rem] text-balance">
                {step ? step.title : lead.title}
              </p>
              {step ? (
                <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-slate-700 line-clamp-3">
                  {step.instruction}
                </p>
              ) : (
                <p className="mt-2 text-[15px] text-slate-700">Every step is done.</p>
              )}
            </div>
          </div>

          {paints.length > 0 && (
            <ul aria-label="Paints for this step" className="paint-tray mt-5 flex flex-wrap gap-x-7 gap-y-3 rounded-md px-4 py-3.5">
              {paints.slice(0, 4).map((paint) => (
                <li key={paint.name} className="flex min-w-0 items-center gap-3">
                  <PaintSwatch paint={paint} size="lg" />
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold text-slate-900">{paint.name}</span>
                    <span className="block text-[13px] text-slate-600">
                      {paint.brand}
                      <span aria-hidden="true"> · </span>
                      {paint.finish}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <button
              type="button"
              onClick={() => onResume(lead, plinthRef.current)}
              className={`${primaryButton} min-h-13 px-6 text-base max-sm:w-full`}
            >
              <Play className="size-4" aria-hidden="true" />
              {next === null ? 'Open guide' : next === 1 ? 'Start painting' : `Continue at step ${next}`}
            </button>
            <div className="min-w-40 flex-1">
              <p className="mb-1.5 text-[13px] text-slate-600 tabular-nums">
                {done} of {total} steps done
                {step?.timestamp && (
                  <>
                    <span aria-hidden="true"> · </span>
                    next is at {step.timestamp} in the video
                  </>
                )}
              </p>
              <div
                role="progressbar"
                aria-label={`Steps done in ${lead.title}`}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={done}
                className="h-2 rounded-full bg-slate-200 overflow-hidden"
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out"
                  style={{ width: total > 0 ? `${(done / total) * 100}%` : '0%' }}
                />
              </div>
            </div>
          </div>
        </div>

        {others.length > 0 && (
          <div className="border-t border-slate-200 px-5 py-3 sm:px-9 sm:pb-6">
            <h3 className="plate px-1.5 pb-1 text-lg text-slate-800">Also on the bench</h3>
            <ul className="grid grid-cols-1 gap-x-2 sm:grid-cols-3">
              {others.slice(0, MAX_OTHERS).map((guide) => (
                <li key={guide.id} className="min-w-0">
                  <SmallGuide guide={guide} detail={describeProgress(guide)} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
