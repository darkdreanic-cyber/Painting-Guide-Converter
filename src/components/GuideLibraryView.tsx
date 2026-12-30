import {
  BookOpen,
  Film,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { GUIDE_DIFFICULTIES } from '../types/paintingGuide';
import type {
  ColorFamily,
  FacetSummary,
  GuideDifficulty,
  GuideFilterQuery,
  PaintingGuide,
} from '../types/paintingGuide';
import { needsReview } from '../utils/guideDb';

interface GuideLibraryViewProps {
  guides: Array<PaintingGuide>;
  totalGuideCount: number;
  /** Guides extracted by Gemini that have not been checked yet. */
  reviewCount: number;
  /** Unchecked guides a stand-in model made, which can be made again. */
  backupCount: number;
  onRedoBackupGuides: () => void;
  facets: FacetSummary;
  filters: GuideFilterQuery;
  onFiltersChange: (next: GuideFilterQuery) => void;
  onResetFilters: () => void;
  onOpenGuide: (guide: PaintingGuide) => void;
  onEditGuide: (guide: PaintingGuide) => void;
  onDeleteGuide: (guide: PaintingGuide) => void;
  onCreateGuide: () => void;
  onGoToDriveVideos: () => void;
}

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

export function GuideLibraryView({
  guides,
  totalGuideCount,
  reviewCount,
  backupCount,
  onRedoBackupGuides,
  facets,
  filters,
  onFiltersChange,
  onResetFilters,
  onOpenGuide,
  onEditGuide,
  onDeleteGuide,
  onCreateGuide,
  onGoToDriveVideos,
}: GuideLibraryViewProps) {
  const hasActiveFilters = Boolean(
    filters.searchText ||
      filters.modelQuery ||
      filters.faction ||
      filters.gameSystem ||
      filters.instructor ||
      filters.paintQuery ||
      filters.paintBrand ||
      filters.colorFamily ||
      filters.difficulty ||
      filters.needsReview ||
      filters.backupModel
  );

  const updateFilter = <K extends keyof GuideFilterQuery>(
    key: K,
    value: GuideFilterQuery[K]
  ) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  return (
    <div className="space-y-6">
      <div className="bg-slate-200 border border-slate-200 rounded-lg overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px">
        <div className="bg-surface px-5 py-4">
          <p className="text-xs text-slate-500">Saved Guides</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {totalGuideCount}
          </p>
        </div>
        <div className="bg-surface px-5 py-4">
          <p className="text-xs text-slate-500">Indexed Models</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {facets.models.length}
          </p>
        </div>
        <div className="bg-surface px-5 py-4">
          <p className="text-xs text-slate-500">Factions</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {facets.factions.length}
          </p>
        </div>
        <div className="bg-surface px-5 py-4">
          <p className="text-xs text-slate-500">Unique Paint Colours</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {facets.paintNames.length}
          </p>
        </div>
      </div>

      <section
        aria-label="Search and filter painting guides"
        className="bg-surface border border-slate-200 rounded-lg p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <label
              htmlFor="search-all-input"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Search Guides, Instructors & Steps
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="search-all-input"
                type="search"
                value={filters.searchText || ''}
                onChange={(e) => updateFilter('searchText', e.target.value)}
                placeholder="Search title, instructor, technique, or step..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-slate-300 bg-surface text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-link/20 focus:border-link"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="filter-model-input"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Model
            </label>
            <input
              id="filter-model-input"
              type="text"
              list="indexed-models-list"
              value={filters.modelQuery || ''}
              onChange={(e) => updateFilter('modelQuery', e.target.value)}
              placeholder="e.g. Intercessor, Dreadnought"
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-surface text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-link/20 focus:border-link"
            />
            <datalist id="indexed-models-list">
              {facets.models.map((m) => (
                <option key={m.value} value={m.value} />
              ))}
            </datalist>
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="filter-paint-input"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Paint Colour Used
            </label>
            <input
              id="filter-paint-input"
              type="text"
              list="indexed-paints-list"
              value={filters.paintQuery || ''}
              onChange={(e) => updateFilter('paintQuery', e.target.value)}
              placeholder="e.g. Macragge Blue, Nuln Oil, Retributor"
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-surface text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-link/20 focus:border-link"
            />
            <datalist id="indexed-paints-list">
              {facets.paintNames.map((p) => (
                <option key={p.value} value={p.value} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
          <div>
            <label
              htmlFor="filter-faction-select"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Faction
            </label>
            <select
              id="filter-faction-select"
              value={filters.faction || ''}
              onChange={(e) => updateFilter('faction', e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/20 focus:border-link"
            >
              <option value="">All Factions</option>
              {facets.factions.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.value} ({f.count})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-brand-select"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Paint Brand
            </label>
            <select
              id="filter-brand-select"
              value={filters.paintBrand || ''}
              onChange={(e) => updateFilter('paintBrand', e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/20 focus:border-link"
            >
              <option value="">All Brands</option>
              {facets.paintBrands.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.value} ({b.count})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-colorfamily-select"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Colour Family
            </label>
            <select
              id="filter-colorfamily-select"
              value={filters.colorFamily || ''}
              onChange={(e) =>
                updateFilter('colorFamily', e.target.value as ColorFamily | '')
              }
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/20 focus:border-link"
            >
              <option value="">Any Colour Family</option>
              {COLOR_FAMILIES.map((cf) => (
                <option key={cf} value={cf}>
                  {cf}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-difficulty-select"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Difficulty
            </label>
            <select
              id="filter-difficulty-select"
              value={filters.difficulty || ''}
              onChange={(e) =>
                updateFilter('difficulty', e.target.value as GuideDifficulty | '')
              }
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/20 focus:border-link"
            >
              <option value="">All Levels</option>
              {GUIDE_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-sort-select"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Sort By
            </label>
            <select
              id="filter-sort-select"
              value={filters.sortBy || 'updatedDesc'}
              onChange={(e) =>
                updateFilter(
                  'sortBy',
                  e.target.value as GuideFilterQuery['sortBy']
                )
              }
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/20 focus:border-link"
            >
              <option value="updatedDesc">Recently Updated</option>
              <option value="modelAsc">Model (A–Z)</option>
              <option value="factionAsc">Faction (A–Z)</option>
              <option value="titleAsc">Title (A–Z)</option>
              <option value="stepsDesc">Most Steps</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
          <p className="tabular-nums">
            Showing <strong className="text-slate-900">{guides.length}</strong>{' '}
            of <strong className="text-slate-900">{totalGuideCount}</strong>{' '}
            {totalGuideCount === 1 ? 'guide' : 'guides'}
          </p>
          {(reviewCount > 0 || filters.needsReview) && (
            <button
              type="button"
              aria-pressed={Boolean(filters.needsReview)}
              onClick={() => updateFilter('needsReview', !filters.needsReview)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border press ${
                filters.needsReview
                  ? 'bg-amber-100 border-amber-300 text-amber-950'
                  : 'bg-surface border-amber-300 text-amber-900 hover:bg-amber-50'
              }`}
            >
              {reviewCount} to review
            </button>
          )}
          {(backupCount > 0 || filters.backupModel) && (
            <button
              type="button"
              aria-pressed={Boolean(filters.backupModel)}
              onClick={() => updateFilter('backupModel', !filters.backupModel)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border press ${
                filters.backupModel
                  ? 'bg-slate-200 border-slate-400 text-slate-950'
                  : 'bg-surface border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {backupCount} by a backup model
            </button>
          )}
          {filters.backupModel && backupCount > 0 && (
            <button
              type="button"
              onClick={onRedoBackupGuides}
              className="inline-flex items-center gap-1.5 font-medium text-link hover:text-link-strong transition-colors"
            >
              Make {backupCount === 1 ? 'it' : 'them'} again with the main model
            </button>
          )}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 font-medium text-link hover:text-link-strong transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear filters
            </button>
          )}
        </div>
      </section>

      {totalGuideCount === 0 ? (
        <div className="bg-surface border border-slate-200 rounded-lg px-6 py-14 text-center">
          <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-600 mx-auto flex items-center justify-center">
            <BookOpen className="w-5 h-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">
            No painting guides in your library yet
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            Scan your painting tutorial videos in Google Drive to automatically
            extract instructor steps, models, factions, and paint colours—or log
            a guide manually.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoToDriveVideos}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-accent hover:bg-accent-strong rounded-md press whitespace-nowrap"
            >
              <Film className="w-4 h-4" />
              Add Videos
            </button>
            <button
              type="button"
              onClick={onCreateGuide}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md press whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Create Guide Manually
            </button>
          </div>
        </div>
      ) : guides.length === 0 ? (
        <div className="bg-surface border border-slate-200 rounded-lg px-6 py-12 text-center">
          <h2 className="text-base font-bold text-slate-900">
            No guides match your current search
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Try clearing a model, faction, or paint colour filter to broaden the
            results.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-accent hover:bg-accent-strong rounded-md press"
          >
            <RotateCcw className="w-4 h-4" />
            Reset Filters
          </button>
        </div>
      ) : (
        <div
          data-testid="guide-library-list"
          className="bg-surface border border-slate-200 rounded-lg divide-y divide-slate-200"
        >
          {guides.map((guide) => {
            const primaryImage = guide.finishedImages?.[0];
            return (
              <article
                key={guide.id}
                className="p-5 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="flex flex-col sm:flex-row items-start gap-4 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onOpenGuide(guide)}
                      aria-label={`Open ${guide.title} finished model gallery`}
                      className="w-full sm:w-36 h-40 sm:h-28 rounded-md overflow-hidden border border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center group"
                    >
                      {primaryImage ? (
                        <img
                          src={primaryImage.dataUrl}
                          alt={`Finished ${guide.model.name} — ${primaryImage.caption}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200 ease-out"
                        />
                      ) : (
                        <div className="text-center px-3">
                          <div className="flex items-center justify-center gap-1 mb-1.5">
                            {guide.paints.slice(0, 4).map((p) => (
                              <span
                                key={p.id}
                                className="w-3 h-3 rounded-xs border border-slate-300"
                                style={{ backgroundColor: p.hexColor }}
                                aria-hidden="true"
                              />
                            ))}
                          </div>
                          <span className="text-[11px] font-medium text-slate-500">
                            No model photo
                          </span>
                        </div>
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span>{guide.model.gameSystem}</span>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateFilter('faction', guide.faction.name)
                          }
                          className="font-medium text-slate-700 hover:text-link"
                        >
                          {guide.faction.name}
                          {guide.faction.subfaction
                            ? ` (${guide.faction.subfaction})`
                            : ''}
                        </button>
                        <span aria-hidden="true">·</span>
                        <span>Instructor: {guide.instructor}</span>
                        {needsReview(guide) && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-medium">
                            Needs review
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{guide.metadata.difficulty}</span>
                      </div>

                      <h3 className="mt-1.5 text-lg font-bold text-slate-900">
                        <button
                          type="button"
                          onClick={() => onOpenGuide(guide)}
                          className="text-left hover:text-link transition-colors"
                        >
                          {guide.title}
                        </button>
                      </h3>

                      <p className="mt-1 text-sm text-slate-600">
                        <span className="font-medium text-slate-800">
                          {guide.model.name}
                        </span>{' '}
                        ({guide.model.unitType}, {guide.model.scale})
                        {guide.faction.colorSchemeSummary
                          ? ` — ${guide.faction.colorSchemeSummary}`
                          : ''}
                      </p>

                      <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                        <div
                          className="flex items-center gap-1"
                          aria-label={`Paint swatches for ${guide.title}`}
                        >
                          {guide.paints.slice(0, 10).map((paint) => (
                            <button
                              key={paint.id}
                              type="button"
                              onClick={() =>
                                updateFilter('paintQuery', paint.name)
                              }
                              title={`${paint.name} (${paint.brand}) — ${paint.areaApplied}`}
                              aria-label={`Filter by paint ${paint.name}`}
                              className="relative w-4 h-4 rounded-xs border border-slate-300 hover:scale-110 transition-transform ease-out after:absolute after:-inset-x-[3px] after:-inset-y-2"
                              style={{ backgroundColor: paint.hexColor }}
                            />
                          ))}
                          {guide.paints.length > 10 && (
                            <span className="text-xs font-mono text-slate-500 pl-1 tabular-nums">
                              +{guide.paints.length - 10}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums">
                          <span>
                            {guide.paints.length}{' '}
                            {guide.paints.length === 1 ? 'paint' : 'paints'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {guide.steps.length}{' '}
                            {guide.steps.length === 1 ? 'step' : 'steps'}
                          </span>
                          {guide.finishedImages &&
                            guide.finishedImages.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {guide.finishedImages.length}{' '}
                                  {guide.finishedImages.length === 1
                                    ? 'photo'
                                    : 'photos'}
                                </span>
                              </>
                            )}
                          {guide.metadata.estimatedTimeMinutes && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {guide.metadata.estimatedTimeMinutes} min
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenGuide(guide)}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-accent hover:bg-accent-strong rounded-md press whitespace-nowrap"
                    >
                      Open Guide
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditGuide(guide)}
                      aria-label={`Edit guide ${guide.title}`}
                      className="p-2 text-slate-600 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md press"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGuide(guide)}
                      aria-label={`Delete guide ${guide.title}`}
                      className="p-2 text-slate-500 bg-surface border border-slate-300 hover:text-red-600 hover:border-red-300 hover:bg-red-50 rounded-md press"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
