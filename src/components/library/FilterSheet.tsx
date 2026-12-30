import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { GUIDE_DIFFICULTIES } from '../../types/paintingGuide';
import type {
  ColorFamily,
  FacetSummary,
  GuideDifficulty,
  GuideFilterQuery,
} from '../../types/paintingGuide';
import { usePresenceOpen } from '../Presence';
import { field, fieldLabel, iconButton, primaryButton, quietButton } from './styles';

const COLOR_FAMILIES: Array<ColorFamily> = [
  'Red',
  'Orange',
  'Yellow',
  'Green',
  'Cyan',
  'Blue',
  'Purple',
  'Brown',
  'Neutral / Grey',
  'Black & White',
  'Metallic',
];

interface FilterSheetProps {
  filters: GuideFilterQuery;
  facets: FacetSummary;
  resultCount: number;
  onChange: (next: GuideFilterQuery) => void;
  onReset: () => void;
  onClose: () => void;
}

/** The narrower filters, out of the way until asked for. Results update behind it as you choose. */
export function FilterSheet({
  filters,
  facets,
  resultCount,
  onChange,
  onReset,
  onClose,
}: FilterSheetProps) {
  const open = usePresenceOpen();
  const firstRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {return;}
    firstRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {onClose();}
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const set = <K extends keyof GuideFilterQuery>(key: K, value: GuideFilterQuery[K]) =>
    onChange({ ...filters, [key]: value });

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="filter-sheet-title"
    >
      <div className="fade-in-out absolute inset-0 bg-slate-950/40" onClick={onClose} aria-hidden="true" />
      <div className="sheet-right relative w-full max-w-sm bg-surface h-full flex flex-col border-l border-slate-200 shadow-xl">
        <div className="pl-5 pr-2.5 py-2.5 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <h2 id="filter-sheet-title" className="text-base font-semibold text-slate-900">
            Filters
          </h2>
          <button type="button" onClick={onClose} aria-label="Close filters" className={iconButton}>
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
          <div>
            <label htmlFor="filter-model-input" className={fieldLabel}>
              Model or unit
            </label>
            <input
              ref={firstRef}
              id="filter-model-input"
              type="text"
              value={filters.modelQuery || ''}
              onChange={(e) => set('modelQuery', e.target.value)}
              placeholder="e.g. Intercessor"
              className={field}
            />
          </div>
          <div>
            <label htmlFor="filter-paint-input" className={fieldLabel}>
              Paint colour
            </label>
            <input
              id="filter-paint-input"
              type="text"
              value={filters.paintQuery || ''}
              onChange={(e) => set('paintQuery', e.target.value)}
              placeholder="e.g. Macragge Blue"
              className={field}
            />
          </div>
          <div>
            <label htmlFor="filter-faction-select" className={fieldLabel}>
              Faction
            </label>
            <select
              id="filter-faction-select"
              value={filters.faction || ''}
              onChange={(e) => set('faction', e.target.value)}
              className={field}
            >
              <option value="">All factions</option>
              {facets.factions.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.value} ({f.count})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter-instructor-select" className={fieldLabel}>
              Instructor
            </label>
            <select
              id="filter-instructor-select"
              value={filters.instructor || ''}
              onChange={(e) => set('instructor', e.target.value)}
              className={field}
            >
              <option value="">All instructors</option>
              {facets.instructors.map((i) => (
                <option key={i.value} value={i.value}>
                  {i.value} ({i.count})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter-brand-select" className={fieldLabel}>
              Paint brand
            </label>
            <select
              id="filter-brand-select"
              value={filters.paintBrand || ''}
              onChange={(e) => set('paintBrand', e.target.value)}
              className={field}
            >
              <option value="">All brands</option>
              {facets.paintBrands.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.value} ({b.count})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter-colorfamily-select" className={fieldLabel}>
              Colour family
            </label>
            <select
              id="filter-colorfamily-select"
              value={filters.colorFamily || ''}
              onChange={(e) => set('colorFamily', e.target.value as ColorFamily | '')}
              className={field}
            >
              <option value="">Any colour family</option>
              {COLOR_FAMILIES.map((cf) => (
                <option key={cf} value={cf}>
                  {cf}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter-difficulty-select" className={fieldLabel}>
              Difficulty
            </label>
            <select
              id="filter-difficulty-select"
              value={filters.difficulty || ''}
              onChange={(e) => set('difficulty', e.target.value as GuideDifficulty | '')}
              className={field}
            >
              <option value="">All levels</option>
              {GUIDE_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <button type="button" onClick={onReset} className={quietButton}>
            Reset
          </button>
          <button type="button" onClick={onClose} className={primaryButton}>
            Show {resultCount} {resultCount === 1 ? 'guide' : 'guides'}
          </button>
        </div>
      </div>
    </div>
  );
}
