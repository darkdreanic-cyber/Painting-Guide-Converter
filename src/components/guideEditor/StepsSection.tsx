import { Plus, Trash2 } from 'lucide-react';
import type { GuideStep } from '../../types/paintingGuide';
import { CommaListInput } from '../CommaListInput';
import { Field } from './Field';
import type { GuideSectionProps } from './types';

export function StepsSection({ draft, setDraft, errors }: GuideSectionProps) {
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
  };

  const removeStepRow = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps
        .filter((_, i) => i !== idx)
        .map((s, newIdx) => ({ ...s, stepNumber: newIdx + 1 })),
    }));
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-slate-200">
        <h3 className="text-sm font-semibold text-slate-900">
          03. Step-by-Step Instructions *
        </h3>
        <button
          type="button"
          onClick={addStepRow}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Step
        </button>
      </div>

      {errors.steps && (
        <p className="text-xs text-red-600">{errors.steps}</p>
      )}

      <div className="space-y-4">
        {draft.steps.map((step, idx) => (
          <div
            key={idx}
            className="p-4 rounded-md border border-slate-200 bg-slate-50/70 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-semibold text-slate-500">
                Step {String(idx + 1).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => removeStepRow(idx)}
                disabled={draft.steps.length <= 1}
                aria-label={`Remove step ${idx + 1}`}
                className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <Field
                id={`step-section-${idx}`}
                label="Section"
                className="sm:col-span-4"
              >
                <input
                  id={`step-section-${idx}`}
                  type="text"
                  value={step.section}
                  onChange={(e) =>
                    updateStep(idx, { section: e.target.value })
                  }
                  placeholder="Armor, Metallics, Skin..."
                  className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-white"
                />
              </Field>
              <Field
                id={`step-title-${idx}`}
                label="Step Title *"
                className="sm:col-span-6"
              >
                <input
                  id={`step-title-${idx}`}
                  type="text"
                  value={step.title}
                  onChange={(e) =>
                    updateStep(idx, { title: e.target.value })
                  }
                  placeholder="e.g. Apply two thin coats of basecoat"
                  className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-white"
                />
              </Field>
              <Field
                id={`step-time-${idx}`}
                label="Timestamp"
                className="sm:col-span-2"
              >
                <input
                  id={`step-time-${idx}`}
                  type="text"
                  value={step.timestamp || ''}
                  onChange={(e) =>
                    updateStep(idx, { timestamp: e.target.value })
                  }
                  placeholder="03:15"
                  className="w-full px-2.5 py-1.5 text-sm font-mono rounded-md border border-slate-300 bg-white"
                />
              </Field>
            </div>

            <Field id={`step-instruction-${idx}`} label="Instruction *">
              <textarea
                id={`step-instruction-${idx}`}
                rows={2}
                value={step.instruction}
                onChange={(e) =>
                  updateStep(idx, { instruction: e.target.value })
                }
                placeholder="Describe how and where the instructor applies the paint..."
                className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-white"
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field id={`step-paints-${idx}`} label="Paints Used (comma-separated)">
                <CommaListInput
                  id={`step-paints-${idx}`}
                  value={step.paintsUsed}
                  onChange={(paintsUsed) => updateStep(idx, { paintsUsed })}
                  placeholder="Macragge Blue, Nuln Oil"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
                />
              </Field>
              <Field id={`step-technique-${idx}`} label="Technique">
                <input
                  id={`step-technique-${idx}`}
                  type="text"
                  value={step.technique || ''}
                  onChange={(e) =>
                    updateStep(idx, { technique: e.target.value })
                  }
                  placeholder="Edge Highlighting, Glaze..."
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
                />
              </Field>
              <Field id={`step-thinning-${idx}`} label="Thinning Ratio">
                <input
                  id={`step-thinning-${idx}`}
                  type="text"
                  value={step.thinningRatio || ''}
                  onChange={(e) =>
                    updateStep(idx, { thinningRatio: e.target.value })
                  }
                  placeholder="1:1 water"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
                />
              </Field>
            </div>

            <Field id={`step-tip-${idx}`} label="Instructor Tip (optional)">
              <input
                id={`step-tip-${idx}`}
                type="text"
                value={step.instructorTip || ''}
                onChange={(e) =>
                  updateStep(idx, { instructorTip: e.target.value })
                }
                placeholder="Specific brushstroke advice or warning from the instructor"
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
              />
            </Field>
          </div>
        ))}
      </div>
    </section>
  );
}
