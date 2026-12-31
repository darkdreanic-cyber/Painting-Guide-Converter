import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { PART_IDS, subjectLabel, withPartNamed } from '../utils/parts';
import { ArrowRight, Search } from 'lucide-react';
import type { PaintingGuide } from '../types/paintingGuide';
import { buildRecipeBook, searchRecipes, subjectCounts } from '../utils/recipes';
import type { Recipe, SubjectId } from '../utils/recipes';
import { findStepPhoto } from '../utils/stepPhotos';
import { PaintSwatch } from './PaintSwatch';
import { StepPhoto } from './StepPhoto';
import { TechniquePages } from './TechniquePages';
import { textInput } from './addVideos/styles';

interface RecipeBookViewProps {
  guides: Array<PaintingGuide>;
  /** Opens a guide step by step, at the step chosen. */
  onOpenStep: (guide: PaintingGuide, stepIndex: number) => void;
  /** Saves a guide after one of its recipes was filed somewhere else. */
  onSaveGuide: (guide: PaintingGuide) => void;
  /** Whether the book is open at its search of single steps, which has an address of its own. */
  finding: boolean;
  onFindingChange: (finding: boolean) => void;
  /** The search of single steps, and the question box above it. */
  findStep: ReactNode;
}

/** How many recipes are shown before "Show more": a big library has thousands. */
const PAGE = 30;

function RecipeCard({ recipe, onOpen, onFile }: { recipe: Recipe; onOpen: () => void; onFile: (part: SubjectId) => void }) {
  // The result of the recipe is on its last step that has a photo.
  const photo = recipe.steps.flatMap(({ step }) => findStepPhoto(recipe.guide, step) ?? []).at(-1);
  return (
    <li className="stand flex flex-col gap-4 rounded-md bg-surface p-4 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <h3 className="text-base font-semibold text-slate-900">
          {recipe.colour && recipe.colour !== 'Neutral / Grey' ? `${recipe.colour} · ` : ''}
          {recipe.section}
        </h3>
        <p className="mt-0.5 text-[13px] text-slate-600">
          {recipe.guide.model.name} · {recipe.guide.instructor}
        </p>

        {recipe.paints.length > 0 && (
          <ol aria-label="Paints, in the order they are used" className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-2">
            {recipe.paints.map((paint, i) => (
              <li key={paint.name} className="flex items-center gap-1.5">
                {i > 0 && <ArrowRight className="size-3.5 shrink-0 text-slate-400" aria-hidden="true" />}
                <PaintSwatch paint={paint} />
                <span className="text-[13px] font-medium leading-tight text-slate-900">{paint.name}</span>
              </li>
            ))}
          </ol>
        )}

        <ol className="mt-3 space-y-1 text-sm text-slate-700">
          {recipe.steps.map(({ step, index }) => (
            <li key={index} className="flex gap-2">
              <span className="w-5 shrink-0 text-right font-mono text-xs leading-5 text-slate-500 tabular-nums">{index + 1}</span>
              <span>
                <span className="font-medium text-slate-900">{step.title}</span>
                {step.technique ? <span className="text-slate-600"> · {step.technique}</span> : null}
              </span>
            </li>
          ))}
        </ol>

        <button
          type="button"
          onClick={onOpen}
          className="press mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-link hover:text-link-strong"
        >
          Open at step {recipe.steps[0].index + 1}
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
        {/* Where the book has it: what the guide's maker said, or a guess from its words, to be put right here. */}
        <label className="no-print ml-4 inline-flex min-h-11 items-center gap-2 text-[13px] text-slate-600">
          Filed under
          <select
            value={recipe.subject}
            onChange={(e) => onFile(e.target.value as SubjectId)}
            aria-label={`Where ${recipe.section} of ${recipe.guide.model.name} is filed`}
            className="min-h-11 rounded-md border border-slate-300 bg-surface px-2 text-base sm:text-sm text-slate-900"
          >
            {PART_IDS.map((id) => (
              <option key={id} value={id}>
                {subjectLabel(id)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {photo && <StepPhoto photo={photo} label={`${recipe.section} on the ${recipe.guide.model.name}`} className="w-full shrink-0 sm:w-56" />}
    </li>
  );
}

/**
 * Every guide's steps regrouped by what is being painted, so all the ways of painting
 * gold, or leather, or skin in the library can be read side by side.
 */
export function RecipeBookView({ guides, onOpenStep, onSaveGuide, finding, onFindingChange, findStep }: RecipeBookViewProps) {
  const [subject, setSubject] = useState<SubjectId | null>(null);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [arranged, setArranged] = useState<'subject' | 'technique'>('subject');
  const mode = finding ? 'find' : arranged;

  const book = useMemo(() => buildRecipeBook(guides), [guides]);
  const found = useMemo(() => searchRecipes(book, query), [book, query]);
  const counts = useMemo(() => subjectCounts(found), [found]);
  const recipes = subject ? found.filter((recipe) => recipe.subject === subject) : found;

  if (book.length === 0) {
    return (
      <p className="text-sm leading-relaxed text-slate-700">
        The Recipe Book fills itself in from your guides: the steps of every guide, regrouped by what is being painted. Make a
        guide and its recipes appear here.
      </p>
    );
  }

  const modes = (
    <div role="group" aria-label="How the book is arranged" className="inline-flex rounded-md border border-slate-300 p-0.5">
      {([['subject', 'By what is painted'], ['technique', 'By technique'], ['find', 'Find a step']] as const).map(([id, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={mode === id}
          onClick={() => {
            if (id !== 'find') {setArranged(id);}
            onFindingChange(id === 'find');
          }}
          className={`press min-h-10 rounded-[5px] px-3.5 text-sm ${mode === id ? 'bg-accent font-medium text-on-accent' : 'text-slate-800 hover:bg-slate-50'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (mode === 'find') {
    return (
      <div className="space-y-5">
        <h1 className="sr-only">Recipe Book</h1>
        {modes}
        {findStep}
      </div>
    );
  }

  if (mode === 'technique') {
    return (
      <div className="space-y-5">
        <h1 className="sr-only">Recipe Book</h1>
        {modes}
        <TechniquePages guides={guides} onOpenStep={onOpenStep} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {modes}
      <div>
        <h1 className="sr-only">Recipe Book</h1>
        <p className="text-sm text-slate-700">
          {book.length} {book.length === 1 ? 'recipe' : 'recipes'} from {guides.length} {guides.length === 1 ? 'guide' : 'guides'},
          grouped by what is being painted.
        </p>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShown(PAGE);
          }}
          placeholder="gold, Rhinox Hide, cloak, an instructor…"
          aria-label="Search recipes"
          className={`${textInput} pl-9`}
        />
      </div>

      <div role="group" aria-label="What is being painted" className="flex flex-wrap gap-2">
        {[{ id: null, label: 'All', count: found.length }, ...counts].map((item) => {
          const isOn = subject === item.id;
          return (
            <button
              key={item.id ?? 'all'}
              type="button"
              aria-pressed={isOn}
              onClick={() => {
                setSubject(item.id);
                setShown(PAGE);
              }}
              className={`press inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm ${
                isOn ? 'border-accent bg-accent font-medium text-on-accent' : 'border-slate-300 text-slate-800 hover:bg-slate-50'
              }`}
            >
              {item.label}
              <span className={`text-xs tabular-nums ${isOn ? '' : 'text-slate-500'}`}>{item.count}</span>
            </button>
          );
        })}
      </div>

      {recipes.length === 0 ? (
        <p role="status" className="text-sm text-slate-600">
          No recipe has all of those words. Try fewer, or another way of saying it.
        </p>
      ) : (
        <>
          <ul aria-label="Recipes" className="space-y-3">
            {recipes.slice(0, shown).map((recipe) => (
              <RecipeCard
                key={recipe.id}
                recipe={recipe}
                onOpen={() => onOpenStep(recipe.guide, recipe.steps[0].index)}
                onFile={(part) => onSaveGuide(withPartNamed(recipe.guide, recipe.steps[0].step.section, part))}
              />
            ))}
          </ul>
          {recipes.length > shown && (
            <button
              type="button"
              onClick={() => setShown((was) => was + PAGE)}
              className="press inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-4 text-sm text-slate-800 hover:bg-slate-50"
            >
              Show {Math.min(PAGE, recipes.length - shown)} more of {recipes.length}
            </button>
          )}
        </>
      )}
    </div>
  );
}
