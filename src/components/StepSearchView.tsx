import { useMemo, useState } from 'react';
import { lookOf } from '../paints/look';
import { Search } from 'lucide-react';
import type { PaintingGuide } from '../types/paintingGuide';
import { searchSteps } from '../utils/stepSearch';
import { findStepPhoto } from '../utils/stepPhotos';
import { StepPhoto } from './StepPhoto';
import { AskLibrary } from './AskLibrary';
import { textInput } from './addVideos/styles';

const EXAMPLES = ['gold trim', 'edge highlight', 'red cloak', 'skin', 'base'];

interface StepSearchViewProps {
  guides: Array<PaintingGuide>;
  /** Opens a guide step by step, at the step chosen. */
  onOpenStep: (guide: PaintingGuide, stepIndex: number) => void;
  /** Opens the place a Gemini key is entered, when asking a question needs one. */
  onNeedsKey?: () => void;
}

/** Finds steps across every guide, so different instructors' ways can be read side by side. */
export function StepSearchView({ guides, onOpenStep, onNeedsKey }: StepSearchViewProps) {
  const [query, setQuery] = useState('');
  const hits = useMemo(() => searchSteps(guides, query), [guides, query]);
  const guideCount = new Set(hits.map((hit) => hit.guide.id)).size;
  const stepCount = guides.reduce((sum, guide) => sum + guide.steps.length, 0);

  return (
    <div className="space-y-5">
      {guides.length > 0 && <AskLibrary guides={guides} onOpenStep={onOpenStep} onNeedsKey={onNeedsKey} />}
      <div>
        <h1 className="sr-only">Find a step</h1>
        <p className="text-sm text-slate-700">
          Search the {stepCount} {stepCount === 1 ? 'step' : 'steps'} in your guides by what is being
          painted, a paint or a technique.
        </p>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="gold trim, Nuln Oil, edge highlight…"
          aria-label="Search steps in every guide"
          className={`${textInput} pl-9`}
        />
      </div>

      {query.trim() === '' ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <span>Try</span>
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => setQuery(example)}
              className="press rounded-full border border-slate-300 px-3 py-1.5 text-slate-800 hover:bg-slate-50"
            >
              {example}
            </button>
          ))}
        </div>
      ) : (
        <p role="status" className="text-sm text-slate-600 tabular-nums">
          {hits.length === 0
            ? 'No step has all of those words. Try fewer, or another way of saying it.'
            : `${hits.length} ${hits.length === 1 ? 'step' : 'steps'} in ${guideCount} ${guideCount === 1 ? 'guide' : 'guides'}`}
        </p>
      )}

      {hits.length > 0 && (
        <ul aria-label="Matching steps" className="divide-y divide-slate-200 rounded-md bg-surface stand">
          {hits.map(({ guide, step, index }) => {
            const photo = findStepPhoto(guide, step);
            const paintByName = new Map(guide.paints.map((p) => [p.name.toLowerCase(), p]));
            return (
              <li key={`${guide.id}:${index}`}>
                <button
                  type="button"
                  onClick={() => onOpenStep(guide, index)}
                  className="flex w-full flex-col gap-4 p-4 text-left hover:bg-slate-50/70 sm:flex-row sm:items-start"
                >
                  {photo && (
                    <StepPhoto
                      photo={photo}
                      label={`The model after this step`}
                      className="w-full shrink-0 sm:w-44"
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold text-slate-900">{step.title}</span>
                    <span className="mt-0.5 block text-[13px] text-slate-600">
                      {guide.model.name} · {guide.instructor} · step {index + 1} of {guide.steps.length}
                    </span>
                    <span className="mt-2 line-clamp-3 block text-sm leading-relaxed text-slate-700">
                      {step.instruction}
                    </span>
                    {step.paintsUsed.length > 0 && (
                      <span className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-slate-800">
                        {step.paintsUsed.map((name) => (
                          <span key={name} className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="dab size-5"
                              style={{ background: lookOf(paintByName.get(name.toLowerCase()) ?? { name }).fill }}
                            />
                            {name}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
