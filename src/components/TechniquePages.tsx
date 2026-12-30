import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { PaintingGuide } from '../types/paintingGuide';
import { findStepPhoto } from '../utils/stepPhotos';
import { stepsUsing, techniqueCounts } from '../utils/techniques';
import { sectionLabel } from '../utils/variations';
import { StepPhoto } from './StepPhoto';

const PAGE = 20;

/**
 * Each painting technique with what it is, and every step in the library that uses it:
 * the same technique in several instructors' hands.
 */
export function TechniquePages({ guides, onOpenStep }: { guides: Array<PaintingGuide>; onOpenStep: (guide: PaintingGuide, stepIndex: number) => void }) {
  const counts = useMemo(() => techniqueCounts(guides), [guides]);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const chosen = counts.find(({ technique }) => technique.id === chosenId)?.technique ?? counts[0]?.technique;
  const steps = useMemo(() => (chosen ? stepsUsing(guides, chosen) : []), [guides, chosen]);

  if (!chosen) {
    return <p className="text-sm text-slate-700">Once your guides have steps, the techniques they use are gathered here.</p>;
  }

  return (
    <div className="space-y-5">
      <div role="group" aria-label="Techniques" className="flex flex-wrap gap-2">
        {counts.map(({ technique, count }) => {
          const isOn = technique.id === chosen.id;
          return (
            <button
              key={technique.id}
              type="button"
              aria-pressed={isOn}
              onClick={() => {
                setChosenId(technique.id);
                setShown(PAGE);
              }}
              className={`press inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm ${
                isOn ? 'border-accent bg-accent font-medium text-on-accent' : 'border-slate-300 text-slate-800 hover:bg-slate-50'
              }`}
            >
              {technique.name}
              <span className={`text-xs tabular-nums ${isOn ? '' : 'text-slate-500'}`}>{count}</span>
            </button>
          );
        })}
      </div>

      <section aria-labelledby="technique-title" className="stand rounded-md bg-surface p-5">
        <h2 id="technique-title" className="text-lg font-bold text-slate-900">{chosen.name}</h2>
        <p className="mt-1 max-w-3xl text-[15px] leading-relaxed text-slate-700">{chosen.means}</p>
      </section>

      <ul aria-label={`Steps that use ${chosen.name}`} className="divide-y divide-slate-200 rounded-md bg-surface stand">
        {steps.slice(0, shown).map(({ guide, step, index }) => {
          const photo = findStepPhoto(guide, step);
          return (
            <li key={`${guide.id}:${index}`}>
              <button
                type="button"
                onClick={() => onOpenStep(guide, index)}
                className="flex w-full flex-col gap-4 p-4 text-left hover:bg-slate-50/70 sm:flex-row sm:items-start"
              >
                {photo && <StepPhoto photo={photo} label="The model after this step" className="w-full shrink-0 sm:w-44" />}
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold text-slate-900">{step.title}</span>
                  <span className="mt-0.5 block text-[13px] text-slate-600">
                    {sectionLabel(step.section)} · {guide.model.name} · {guide.instructor}
                  </span>
                  <span className="mt-2 line-clamp-3 block text-sm leading-relaxed text-slate-700">{step.instruction}</span>
                  {step.paintsUsed.length > 0 && <span className="mt-1.5 block text-[13px] text-slate-800">{step.paintsUsed.join(' · ')}</span>}
                </span>
                <ArrowRight className="mt-1 size-4 shrink-0 text-slate-500 max-sm:hidden" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      {steps.length > shown && (
        <button
          type="button"
          onClick={() => setShown((was) => was + PAGE)}
          className="press inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-4 text-sm text-slate-800 hover:bg-slate-50"
        >
          Show {Math.min(PAGE, steps.length - shown)} more of {steps.length}
        </button>
      )}
    </div>
  );
}
