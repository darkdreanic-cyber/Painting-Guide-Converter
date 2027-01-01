import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Plus,
  Trash2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { CommaListInput } from '../CommaListInput';
import { ALL_BENCH_TIPS, techniqueNamed, withTipInserted } from '../../utils/benchTips';
import type {
  GuideStep,
} from '../../types/paintingGuide';
import { changesProgress, crossesProgress, stepNeeds, stepsNeedingAttention, withStepMoved } from './stepFaults';
import type { EditorSectionProps } from './types';

/** Every bench tip, with the one for this step's own technique first. */
function tipsFor(technique: string | undefined) {
  const own = techniqueNamed(technique);
  return own ? [...ALL_BENCH_TIPS.filter((tip) => tip.technique === own), ...ALL_BENCH_TIPS.filter((tip) => tip.technique !== own)] : ALL_BENCH_TIPS;
}

/** Editor section: the step-by-step instructions. */
export function StepsSection({ draft, setDraft, errors }: EditorSectionProps) {
  /** Where the cursor was left in each step's instruction, for putting a bench tip in there. */
  const cursors = useRef(new Map<number, number>());
  /**
   * The step whose fields are showing, by its place. The rest are folded to one row
   * each: a guide of sixty steps was over five hundred fields, all open at once. What is
   * typed lives in the draft, not in the fields, so folding a step loses nothing.
   */
  const [openStep, setOpenStep] = useState<number | null>(() => (draft.steps.length === 1 ? 0 : null));
  // A save that was refused for want of a title or an instruction: the first step at
  // fault opens itself, in the same pass, so that its field is there to be given focus.
  const [errorsSeen, setErrorsSeen] = useState(errors);
  if (errors !== errorsSeen) {
    setErrorsSeen(errors);
    const atFault = errors.steps ? draft.steps.findIndex((step) => !step.title.trim() || !step.instruction.trim()) : -1;
    if (atFault !== -1) {setOpenStep(atFault);}
  }
  const updateStep = (idx: number, patch: Partial<GuideStep>) => {
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const addStepRow = () => {
    setDraft((prev) => ({
      ...prev,
      steps: [
        ...prev.steps,
        {
          stepNumber: prev.steps.length + 1,
          section: 'Layering',
          title: '',
          timestamp: '',
          instruction: '',
          paintsUsed: [],
          technique: '',
          thinningRatio: '',
          instructorTip: '',
        },
      ],
    }));
    // The new step is the one to be written.
    setOpenStep(draft.steps.length);
  };

  const [moved, setMoved] = useState('');
  /** Said once, and left in place: a step was moved across the place painting has reached. */
  const [crossedProgress, setCrossedProgress] = useState<'moved' | 'removed' | null>(null);
  const removeStepRow = (idx: number) => {
    // A step taken out from before the place painting has reached shifts which steps count as done.
    if (changesProgress(draft.progress?.stepNumber, idx)) {setCrossedProgress('removed');}
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps
        .filter((_, i) => i !== idx)
        .map((s, newIdx) => ({ ...s, stepNumber: newIdx + 1 })),
    }));
    // The step that was open is still the one open, wherever it now stands; if it was the one removed, none is.
    setOpenStep((open) => (open === null || open === idx ? null : open > idx ? open - 1 : open));
  };
  /** Moves a step one place up or down. The step that was open stays open, wherever it now stands. */
  const moveStep = (from: number, to: number) => {
    if (to < 0 || to >= draft.steps.length) {return;}
    setMoved(`Step ${from + 1} is now step ${to + 1}.`);
    // Progress is a place in the guide, not a tick on each step: a move across it changes which steps count as done.
    if (crossesProgress(draft.progress?.stepNumber, draft.steps.length, from, to)) {setCrossedProgress('moved');}
    setDraft((prev) => ({ ...prev, steps: withStepMoved(prev.steps, from, to) }));
    setOpenStep((open) => (open === from ? to : open === to ? from : open));
    // What was noted of the cursor belongs to the steps as they stood.
    cursors.current.clear();
  };
  const moveButton = 'flex size-11 shrink-0 items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link';
  return (
    <section className="space-y-4">
      {/* For a screen reader: where the step just moved has gone. */}
      <p role="status" aria-live="polite" className="sr-only" data-step-moved>{moved}</p>
      <div className="flex items-center justify-between pb-2 border-b border-slate-200">
        <h3 className="text-sm font-semibold text-slate-900">
          03. Steps *
        </h3>
        <button
          type="button"
          onClick={addStepRow}
          className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-semibold text-link bg-blue-50 hover:bg-blue-100 rounded-md press whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Step
        </button>
      </div>

      {crossedProgress && (
        <p role="status" className="text-sm text-slate-800" data-step-crossed-progress>
          {crossedProgress === 'moved'
            ? 'You have started painting this guide. Moving a step past the one you have reached changes which steps count as done.'
            : 'You have started painting this guide. Removing a step before the one you have reached changes which steps count as done.'}
        </p>
      )}

      {errors.steps && (
        <p className="text-xs text-red-600">{stepsNeedingAttention(draft.steps) ?? errors.steps}</p>
      )}

      <div className="space-y-4">
        {draft.steps.map((step, idx) => (
          <div
            key={idx}
            // Folded, a step is one ruled line of the ledger; open, it is marked down its side in oxblood.
            className={`space-y-3 border-b border-slate-200 ${
              openStep === idx ? 'rounded-md border-l-4 border-l-accent bg-slate-50 p-4' : 'px-1 py-1'
            }`}
          >
            <div className="flex flex-wrap items-center justify-end gap-x-2">
              {/* The step folded to a row: its number, its title and its paints. Pressing it opens or folds the step. */}
              <button
                type="button"
                aria-expanded={openStep === idx}
                aria-controls={`step-fields-${idx}`}
                onClick={() => setOpenStep((open) => (open === idx ? null : idx))}
                data-step-row
                // On a phone the open step's row takes the whole line, and its buttons sit beneath it.
                className={`flex min-h-14 min-w-0 flex-1 items-center gap-4 rounded-md px-2 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link ${openStep === idx ? 'basis-full sm:basis-0' : ''}`}
              >
                {/* What pressing it does, for a screen reader; the row's own words follow. */}
                <span className="sr-only">{openStep === idx ? `Close step ${idx + 1}` : `Edit step ${idx + 1}`}:</span>
                <span className="step-numeral w-9 shrink-0 text-2xl">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-base font-semibold ${step.title.trim() ? 'text-slate-900' : 'text-slate-500'}`}>
                    {step.title.trim() || 'No title yet'}
                  </span>
                  <span className="block truncate text-sm text-slate-600">{step.paintsUsed.length > 0 ? step.paintsUsed.join(', ') : 'No paint'}</span>
                  {errors.steps && stepNeeds(step, idx + 1) && (
                    <span className="block text-xs text-red-600" data-step-needs>{stepNeeds(step, idx + 1)}</span>
                  )}
                </span>
                {openStep === idx ? (
                  <span className="shrink-0 text-sm font-medium text-link" aria-hidden="true">Done</span>
                ) : (
                  <ChevronDown className="size-5 shrink-0 text-slate-500" aria-hidden="true" />
                )}
              </button>
              {/* Moving and removing: always there from a tablet up; on a phone, on the open step only, so a folded row keeps its title. */}
              <div className={`shrink-0 items-center gap-2 ${openStep === idx ? 'flex' : 'hidden sm:flex'}`}>
                <button type="button" onClick={() => moveStep(idx, idx - 1)} disabled={idx === 0} aria-label={`Move step ${idx + 1} up`} className={moveButton}>
                  <ArrowUp className="w-4 h-4" aria-hidden="true" />
                </button>
                <button type="button" onClick={() => moveStep(idx, idx + 1)} disabled={idx === draft.steps.length - 1} aria-label={`Move step ${idx + 1} down`} className={moveButton}>
                  <ArrowDown className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => removeStepRow(idx)}
                  disabled={draft.steps.length <= 1}
                  aria-label={`Remove step ${idx + 1}`}
                  className="flex size-11 shrink-0 items-center justify-center rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {openStep === idx && (
            <div id={`step-fields-${idx}`} className="unfold space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4">
                <label
                  htmlFor={`step-section-${idx}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Section
                </label>
                <input
                  id={`step-section-${idx}`}
                  type="text"
                  value={step.section}
                  onChange={(e) =>
                    updateStep(idx, { section: e.target.value })
                  }
                  placeholder="Armour, Metallics, Skin..."
                  className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-surface"
                />
              </div>
              <div className="sm:col-span-6">
                <label
                  htmlFor={`step-title-${idx}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Step Title *
                </label>
                <input
                  id={`step-title-${idx}`}
                  type="text"
                  value={step.title}
                  onChange={(e) =>
                    updateStep(idx, { title: e.target.value })
                  }
                  placeholder="e.g. Basecoat the armour"
                  className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-surface"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor={`step-time-${idx}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Timestamp
                </label>
                <input
                  id={`step-time-${idx}`}
                  type="text"
                  value={step.timestamp || ''}
                  onChange={(e) =>
                    updateStep(idx, { timestamp: e.target.value })
                  }
                  placeholder="03:15"
                  className="w-full px-2.5 py-1.5 text-sm font-mono rounded-md border border-slate-300 bg-surface"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor={`step-instruction-${idx}`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Instruction *
              </label>
              <textarea
                id={`step-instruction-${idx}`}
                rows={2}
                value={step.instruction}
                onChange={(e) =>
                  updateStep(idx, { instruction: e.target.value })
                }
                onBlur={(e) => cursors.current.set(idx, e.target.selectionStart)}
                placeholder="What to do, where, and what it should look like when right..."
                className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-surface"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor={`step-paints-${idx}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Paint, or the paints of a mix (comma-separated)
                </label>
                <CommaListInput
                  id={`step-paints-${idx}`}
                  value={step.paintsUsed}
                  onChange={(paintsUsed) => updateStep(idx, { paintsUsed })}
                  placeholder="Macragge Blue"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-surface"
                />
              </div>
              <div>
                <label
                  htmlFor={`step-technique-${idx}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Technique
                </label>
                <input
                  id={`step-technique-${idx}`}
                  type="text"
                  value={step.technique || ''}
                  onChange={(e) =>
                    updateStep(idx, { technique: e.target.value })
                  }
                  placeholder="Edge Highlighting, Glaze..."
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-surface"
                />
                {/* A standing reminder put into the instruction, where it becomes the guide's own words. */}
                <details className="mt-1.5 text-xs" data-bench-tips>
                  <summary className="inline-flex min-h-8 cursor-pointer items-center font-medium text-link hover:text-link-strong">
                    Add a bench tip
                  </summary>
                  <div className="mt-1.5 rounded-md border border-slate-300 bg-surface p-2">
                    <p className="px-1 pb-1 font-medium text-slate-700">Bench tips</p>
                    <ul className="max-h-56 overflow-y-auto">
                      {tipsFor(step.technique).map(({ technique, line }) => (
                        <li key={technique.id}>
                          <button
                            type="button"
                            onClick={(event) => {
                              // Where the cursor was when the instruction was last in use, or else at its end.
                              updateStep(idx, { instruction: withTipInserted(step.instruction, line, cursors.current.get(idx)) });
                              cursors.current.delete(idx);
                              event.currentTarget.closest('details')?.removeAttribute('open');
                            }}
                            className="block w-full rounded-sm px-1 py-1.5 text-left hover:bg-slate-100"
                          >
                            <span className="font-medium text-slate-900">{technique.name}</span>
                            <span className="block text-slate-600">{line}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              </div>
              <div>
                <label
                  htmlFor={`step-thinning-${idx}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Thinning Ratio
                </label>
                <input
                  id={`step-thinning-${idx}`}
                  type="text"
                  value={step.thinningRatio || ''}
                  onChange={(e) =>
                    updateStep(idx, { thinningRatio: e.target.value })
                  }
                  placeholder="1:1 water"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-surface"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor={`step-tip-${idx}`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Instructor Tip (optional)
              </label>
              <input
                id={`step-tip-${idx}`}
                type="text"
                value={step.instructorTip || ''}
                onChange={(e) =>
                  updateStep(idx, { instructorTip: e.target.value })
                }
                placeholder="Advice or a warning the instructor gives"
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-surface"
              />
            </div>
            </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
