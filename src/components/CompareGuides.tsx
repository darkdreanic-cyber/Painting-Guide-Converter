import { ArrowRight, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { PaintColor, PaintingGuide } from '../types/paintingGuide';
import { comparableGuides, compareParts, comparePaints } from '../utils/compareGuides';
import type { Recipe } from '../utils/recipes';
import { finishedPhotos } from '../utils/stepPhotos';
import { iconButton } from './library/styles';
import { PaintSwatch } from './PaintSwatch';

interface CompareGuidesProps {
  guide: PaintingGuide;
  /** The whole library, to choose the other guide from. */
  guides: Array<PaintingGuide>;
  onClose: () => void;
  /** Opens a guide step by step, at the step chosen. */
  onOpenStep: (guide: PaintingGuide, stepIndex: number) => void;
}

const option = ({ guide: each }: { guide: PaintingGuide }) => (
  <option key={each.id} value={each.id}>
    {each.model.name}: {each.title} ({each.instructor})
  </option>
);

function Summary({ guide }: { guide: PaintingGuide }) {
  const [photo] = finishedPhotos(guide);
  const minutes = guide.metadata.estimatedTimeMinutes;
  return (
    <div className="flex items-start gap-3">
      {photo && <img src={photo.dataUrl} alt="" className="size-20 shrink-0 rounded-md object-cover" />}
      <div className="min-w-0">
        <p className="font-semibold leading-tight text-slate-900">{guide.title}</p>
        <p className="mt-0.5 text-[13px] text-slate-600">{guide.instructor}</p>
        <p className="mt-1 text-[13px] text-slate-700 tabular-nums">
          {guide.metadata.difficulty} · {guide.steps.length} steps · {guide.paints.length} paints
          {minutes ? ` · about ${minutes >= 90 ? `${Math.round(minutes / 30) / 2} h` : `${minutes} min`}` : ''}
        </p>
      </div>
    </div>
  );
}

function Paints({ label, paints }: { label: string; paints: Array<PaintColor> }) {
  if (paints.length === 0) {return null;}
  return (
    <div>
      <h4 className="text-[13px] font-semibold text-slate-800">
        {label} <span className="font-normal text-slate-600 tabular-nums">{paints.length}</span>
      </h4>
      <ul aria-label={label} className="mt-1.5 flex flex-wrap gap-x-4 gap-y-2">
        {paints.map((paint) => (
          <li key={paint.id} className="flex items-center gap-1.5 text-[13px] text-slate-900">
            <PaintSwatch paint={paint} size="sm" />
            {paint.name}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Way({ recipes, onOpen, none }: { recipes: Array<Recipe>; onOpen: (index: number) => void; none: string }) {
  if (recipes.length === 0) {return <p className="text-[13px] text-slate-500">{none}</p>;}
  return (
    <div className="space-y-4">
      {recipes.map((recipe) => (
        <div key={recipe.id}>
          <p className="text-sm font-semibold text-slate-900">{recipe.section}</p>
          {recipe.paints.length > 0 && (
            <ol aria-label="Paints, in the order they are used" className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
              {recipe.paints.map((paint, i) => (
                <li key={paint.name} className="flex items-center gap-1.5 text-[13px] text-slate-900">
                  {i > 0 && <ArrowRight className="size-3 shrink-0 text-slate-400" aria-hidden="true" />}
                  <PaintSwatch paint={paint} size="sm" />
                  {paint.name}
                </li>
              ))}
            </ol>
          )}
          <ol className="mt-1.5 space-y-0.5 text-[13px] text-slate-700">
            {recipe.steps.map(({ step, index }) => (
              <li key={index} className="flex gap-2">
                <span className="w-5 shrink-0 text-right font-mono text-xs leading-5 text-slate-500 tabular-nums">{index + 1}</span>
                <span>
                  {step.title}
                  {step.technique ? <span className="text-slate-500"> · {step.technique}</span> : null}
                </span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={() => onOpen(recipe.steps[0].index)}
            className="press mt-0.5 inline-flex min-h-11 items-center gap-1.5 rounded-md text-[13px] font-medium text-link hover:text-link-strong"
          >
            Open at step {recipe.steps[0].index + 1}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Two guides side by side: what they share and where they part, paint by paint and part
 * by part. For a kit with more than one tutorial, to choose between them or take the
 * best of each.
 */
export function CompareGuides({ guide, guides, onClose, onOpenStep }: CompareGuidesProps) {
  const others = useMemo(() => comparableGuides(guides, guide), [guides, guide]);
  const [otherId, setOtherId] = useState(() => others[0]?.guide.id ?? '');
  const other = others.find((each) => each.guide.id === otherId)?.guide;
  const paints = useMemo(() => (other ? comparePaints(guide, other) : null), [guide, other]);
  const parts = useMemo(() => (other ? compareParts(guide, other) : []), [guide, other]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {onClose();}
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const sameModel = others.filter((each) => each.sameModel);
  const rest = others.filter((each) => !each.sameModel);

  return (
    <div className="fade-in-out scrim-blur no-print fixed inset-0 z-50 flex items-stretch justify-center bg-slate-950/50 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="compare-title">
      <div className="dialog-panel flex max-h-full w-full max-w-5xl flex-col border-slate-200 bg-page shadow-lg sm:rounded-lg sm:border">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-surface py-2 pl-5 pr-2 sm:rounded-t-lg">
          <h2 id="compare-title" className="text-base font-semibold text-slate-900">
            Compare guides
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className={iconButton}>
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {others.length === 0 ? (
            <p className="text-sm text-slate-700">There is no other guide to compare this one with yet.</p>
          ) : (
            <>
              <section aria-label="The two guides" className="stand grid gap-5 rounded-md bg-surface p-4 md:grid-cols-2">
                <Summary guide={guide} />
                <div>
                  <label className="mb-2 flex flex-col gap-1 text-[13px] font-medium text-slate-700">
                    Compare with
                    <select
                      value={otherId}
                      onChange={(e) => setOtherId(e.target.value)}
                      className="min-h-11 w-full rounded-md border border-slate-300 bg-surface px-3 text-sm text-slate-900"
                    >
                      {sameModel.length > 0 && <optgroup label={`Also ${guide.model.name}`}>{sameModel.map(option)}</optgroup>}
                      {rest.length > 0 && <optgroup label={sameModel.length > 0 ? 'Other guides' : 'Your guides'}>{rest.map(option)}</optgroup>}
                    </select>
                  </label>
                  {other && <Summary guide={other} />}
                </div>
              </section>

              {other && paints && (
                <section aria-labelledby="compare-paints" className="stand space-y-4 rounded-md bg-surface p-4">
                  <h3 id="compare-paints" className="plate text-[13px] text-slate-800">
                    Paints
                  </h3>
                  <Paints label="In both" paints={paints.shared} />
                  {paints.close.length > 0 && (
                    <div>
                      <h4 className="text-[13px] font-semibold text-slate-800">
                        A different paint for the same job <span className="font-normal text-slate-600 tabular-nums">{paints.close.length}</span>
                      </h4>
                      <ul aria-label="A different paint for the same job" className="mt-1.5 grid gap-x-6 gap-y-2 md:grid-cols-2">
                        {paints.close.map((pair) => (
                          <li key={pair.left.id} className="flex flex-wrap items-center gap-1.5 text-[13px] text-slate-900">
                            <PaintSwatch paint={pair.left} size="sm" />
                            {pair.left.name}
                            <span className="text-slate-500">here,</span>
                            <PaintSwatch paint={pair.right} size="sm" />
                            {pair.right.name}
                            <span className="text-slate-500">there</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="grid gap-4 md:grid-cols-2">
                    <Paints label="Only in this guide" paints={paints.onlyLeft} />
                    <Paints label="Only in the other" paints={paints.onlyRight} />
                  </div>
                </section>
              )}

              {other &&
                parts.map((part) => (
                  <section key={part.subject} aria-label={part.label} className="stand rounded-md bg-surface p-4">
                    <h3 className="plate text-[13px] text-slate-800">{part.label}</h3>
                    <div className="mt-3 grid gap-5 md:grid-cols-2">
                      <div>
                        <p className="mb-1.5 text-xs uppercase tracking-[0.06em] text-slate-500">{guide.instructor}</p>
                        <Way recipes={part.left} onOpen={(index) => onOpenStep(guide, index)} none="This guide does not paint it as a part of its own." />
                      </div>
                      <div>
                        <p className="mb-1.5 text-xs uppercase tracking-[0.06em] text-slate-500">{other.instructor}</p>
                        <Way recipes={part.right} onOpen={(index) => onOpenStep(other, index)} none="The other guide does not paint it as a part of its own." />
                      </div>
                    </div>
                  </section>
                ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
