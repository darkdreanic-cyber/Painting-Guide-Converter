import { rearrange } from '../utils/carry';
import { PaintsToCheck } from './PaintsToCheck';
import type { Paint } from '../paints/core';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Film,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  FacetSummary,
  GuideFilterQuery,
  GuideSortOption,
  PaintingGuide,
} from '../types/paintingGuide';
import {
  GROUP_LABELS,
  GROUP_OPTIONS,
  groupGuides,
  guidesInProgress,
  listCollections,
  nextStepNumber,
} from '../utils/libraryView';
import type { GroupBy } from '../utils/libraryView';
import { Presence } from './Presence';
import { CollectionsDialog } from './library/CollectionsDialog';
import { FilterSheet } from './library/FilterSheet';
import { GuideCard, GuideRow } from './library/GuideCard';
import { GuideMenu } from './library/GuideMenu';
import { ResumeStrip } from './library/ResumeStrip';
import { field, primaryButton, secondaryButton } from './library/styles';

interface GuideLibraryViewProps {
  /** The guides that match the filters, in order. */
  guides: Array<PaintingGuide>;
  /** The whole library, whatever the filters say. */
  allGuides: Array<PaintingGuide>;
  /** Ids of guides last opened on this device, newest first. */
  recentGuideIds: Array<string>;
  /** Guides extracted by Gemini that have not been checked yet. */
  reviewCount: number;
  /** Unchecked guides a stand-in model made, which can be made again. */
  backupCount: number;
  /** Whether guides from a backup model are made again without asking, once Gemini's daily allowance returns. */
  autoRedo: boolean;
  onAutoRedoChange: (on: boolean) => void;
  /** How many guides have a paint that does not match the paint library. */
  mismatchCount: number;
  /** Puts a paint right, or with null keeps it as written, in every guide that writes it the same way. */
  onFixPaintEverywhere: (key: string, to: Paint | null, name: string) => void;
  onRedoBackupGuides: () => void;
  facets: FacetSummary;
  filters: GuideFilterQuery;
  onFiltersChange: (next: GuideFilterQuery) => void;
  onResetFilters: () => void;
  onOpenGuide: (guide: PaintingGuide, from?: Element | null) => void;
  /** Opens a guide being painted at the step reached. */
  onResumeGuide: (guide: PaintingGuide, from?: Element | null) => void;
  onEditGuide: (guide: PaintingGuide) => void;
  onDeleteGuide: (guide: PaintingGuide) => void;
  onSetCollections: (guide: PaintingGuide, names: Array<string>) => void;
  onCreateGuide: () => void;
  onGoToDriveVideos: () => void;
}

/** A drop-down sized to its own words, for a row of controls. */
const select =
  'min-h-11 pl-3 pr-8 text-base sm:text-sm text-slate-900 bg-surface border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-link/20 focus:border-link';

type ViewMode = 'gallery' | 'list';

interface LibraryPrefs {
  view: ViewMode;
  groupBy: GroupBy;
  /** Groups folded shut, as "grouping:key". */
  collapsed: Array<string>;
}

const PREFS_KEY = 'brushwork.libraryPrefs';
const DEFAULT_PREFS: LibraryPrefs = { view: 'gallery', groupBy: 'none', collapsed: [] };

function readPrefs(): LibraryPrefs {
  try {
    const stored = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') as Partial<LibraryPrefs>;
    return {
      view: stored.view === 'list' ? 'list' : 'gallery',
      groupBy: GROUP_OPTIONS.find((option) => option === stored.groupBy) ?? 'none',
      collapsed: Array.isArray(stored.collapsed)
        ? stored.collapsed.filter((key) => typeof key === 'string')
        : [],
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Where the library was scrolled to when it was last left, so coming back lands in the same place. */
let leftAtScroll = 0;

const SORT_LABELS: Record<GuideSortOption, string> = {
  updatedDesc: 'Recently updated',
  titleAsc: 'Title (A–Z)',
  modelAsc: 'Model (A–Z)',
  factionAsc: 'Faction (A–Z)',
  stepsDesc: 'Most steps',
};

/** The filters kept in the sheet, with the words used for their chips. */
const SHEET_FILTERS = [
  ['modelQuery', 'Model'],
  ['paintQuery', 'Paint'],
  ['faction', 'Faction'],
  ['gameSystem', 'Game system'],
  ['instructor', 'Instructor'],
  ['paintBrand', 'Brand'],
  ['colorFamily', 'Colour'],
  ['difficulty', 'Difficulty'],
] as const;

const segment = (selected: boolean) =>
  `inline-flex items-center justify-center gap-1.5 min-h-11 px-2 sm:px-3 text-sm rounded whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link ${
    selected
      ? 'bg-plinth text-brass-pale font-semibold'
      : 'font-medium text-slate-600 hover:text-slate-900'
  }`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function GuideLibraryView({
  guides,
  allGuides,
  recentGuideIds,
  reviewCount,
  backupCount,
  autoRedo,
  onAutoRedoChange,
  mismatchCount,
  onFixPaintEverywhere,
  onRedoBackupGuides,
  facets,
  filters,
  onFiltersChange,
  onResetFilters,
  onOpenGuide,
  onResumeGuide,
  onEditGuide,
  onDeleteGuide,
  onSetCollections,
  onCreateGuide,
  onGoToDriveVideos,
}: GuideLibraryViewProps) {
  const [prefs, setPrefs] = useState(readPrefs);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [collecting, setCollecting] = useState<PaintingGuide | null>(null);
  const [collectionsOpen, setCollectionsOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Private browsing: the arrangement simply lasts for this visit.
    }
  }, [prefs]);

  useLayoutEffect(() => {
    window.scrollTo(0, leftAtScroll);
    const remember = () => {
      leftAtScroll = window.scrollY;
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, []);

  const inProgress = useMemo(() => guidesInProgress(allGuides), [allGuides]);
  const unfinishedCount = inProgress.filter((g) => nextStepNumber(g) !== null).length;
  const recent = useMemo(() => {
    const byId = new Map(allGuides.map((g) => [g.id, g]));
    return recentGuideIds.flatMap((id) => byId.get(id) ?? []);
  }, [allGuides, recentGuideIds]);
  const collections = useMemo(() => listCollections(allGuides), [allGuides]);
  const groups = useMemo(() => groupGuides(guides, prefs.groupBy), [guides, prefs.groupBy]);

  const activeSheetFilters = SHEET_FILTERS.filter(([key]) => filters[key]);
  const hasActiveFilters = Boolean(
    filters.searchText ||
      filters.needsReview ||
      filters.inProgress ||
      filters.backupModel ||
      filters.paintMismatch ||
      activeSheetFilters.length > 0
  );

  const updateFilter = <K extends keyof GuideFilterQuery>(key: K, value: GuideFilterQuery[K]) =>
    onFiltersChange({ ...filters, [key]: value });

  const toggleGroup = (key: string) =>
    setPrefs((was) => ({
      ...was,
      collapsed: was.collapsed.includes(key)
        ? was.collapsed.filter((k) => k !== key)
        : [...was.collapsed, key],
    }));

  const menuFor = (guide: PaintingGuide) => (
    <GuideMenu
      guide={guide}
      onEdit={onEditGuide}
      onDelete={onDeleteGuide}
      onCollections={(g) => {
        setCollecting(g);
        setCollectionsOpen(true);
      }}
    />
  );

  const layoutToggle = (
    <div
      role="group"
      aria-label="Layout"
      className="flex items-center p-0.5 gap-0.5 bg-surface border border-slate-300 rounded-md shrink-0"
    >
      <button
        type="button"
        aria-pressed={prefs.view === 'gallery'}
        aria-label="Photo gallery"
        title="Photo gallery"
        onClick={() => rearrange(() => setPrefs((was) => ({ ...was, view: 'gallery' })))}
        className={segment(prefs.view === 'gallery')}
      >
        <LayoutGrid className="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-pressed={prefs.view === 'list'}
        aria-label="Compact list"
        title="Compact list"
        onClick={() => rearrange(() => setPrefs((was) => ({ ...was, view: 'list' })))}
        className={segment(prefs.view === 'list')}
      >
        <List className="size-4" aria-hidden="true" />
      </button>
    </div>
  );

  const renderGuides = (list: Array<PaintingGuide>) =>
    prefs.view === 'gallery' ? (
      <div className="rise-each grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-3 gap-y-6 sm:gap-x-4">
        {list.map((guide) => (
          <GuideCard key={guide.id} guide={guide} onOpen={onOpenGuide} menu={menuFor(guide)} />
        ))}
      </div>
    ) : (
      <div className="bg-surface rounded-md stand divide-y divide-slate-100">
        {list.map((guide) => (
          <GuideRow key={guide.id} guide={guide} onOpen={onOpenGuide} menu={menuFor(guide)} />
        ))}
      </div>
    );

  if (allGuides.length === 0) {
    return (
      <div className="bg-surface rounded-md stand px-6 py-14 text-center">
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
          <button type="button" onClick={onGoToDriveVideos} className={primaryButton}>
            <Film className="size-4" aria-hidden="true" />
            Add Videos
          </button>
          <button type="button" onClick={onCreateGuide} className={secondaryButton}>
            <Plus className="size-4" aria-hidden="true" />
            Create Guide Manually
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ResumeStrip
        inProgress={inProgress}
        recent={recent}
        onOpen={onOpenGuide}
        onResume={onResumeGuide}
      />

      <section aria-label="Find a guide" className="space-y-3">
        {/* On a phone the search sits here; from tablet up it is in the bar at the top of the page. */}
        <div className="relative sm:hidden">
          <Search
            className="size-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="filter-search-input"
            type="search"
            aria-label="Search guides"
            value={filters.searchText || ''}
            onChange={(e) => updateFilter('searchText', e.target.value)}
            placeholder="Search guides, models, paints"
            className={`${field} pl-10`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <h2 className="label-caps flourish mr-auto min-w-40 flex-1 text-base">Your guides</h2>
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            aria-haspopup="dialog"
            className={secondaryButton}
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            Filters
            {activeSheetFilters.length > 0 && (
              <span className="min-w-5 px-1 py-0.5 rounded-full bg-link/15 text-link text-xs font-semibold tabular-nums">
                {activeSheetFilters.length}
              </span>
            )}
          </button>
          <label htmlFor="library-group-select" className="sr-only">
            Group guides by
          </label>
          <select
            id="library-group-select"
            value={prefs.groupBy}
            onChange={(e) => {
              const groupBy = GROUP_OPTIONS.find((option) => option === e.target.value) ?? 'none';
              setPrefs((was) => ({ ...was, groupBy }));
            }}
            className={select}
          >
            {GROUP_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option === 'none' ? 'Not grouped' : `By ${GROUP_LABELS[option].toLowerCase()}`}
              </option>
            ))}
          </select>
          <label htmlFor="filter-sort-select" className="sr-only">
            Sort guides
          </label>
          <select
            id="filter-sort-select"
            value={filters.sortBy || 'updatedDesc'}
            onChange={(e) => updateFilter('sortBy', e.target.value as GuideSortOption)}
            className={select}
          >
            {Object.entries(SORT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {layoutToggle}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-3 text-xs text-slate-500">
          <p className="tabular-nums" aria-live="polite">
            {hasActiveFilters ? (
              <>
                Showing <strong className="font-semibold text-slate-900">{guides.length}</strong> of{' '}
                {plural(allGuides.length, 'guide', 'guides')}
              </>
            ) : (
              <strong className="font-semibold text-slate-900">
                {plural(allGuides.length, 'guide', 'guides')}
              </strong>
            )}
            <span aria-hidden="true"> · </span>
            {plural(facets.models.length, 'model', 'models')}
            <span aria-hidden="true"> · </span>
            {plural(facets.factions.length, 'faction', 'factions')}
            <span aria-hidden="true"> · </span>
            {plural(facets.paintNames.length, 'paint colour', 'paint colours')}
          </p>

          {(unfinishedCount > 1 || filters.inProgress) && (
            <button
              type="button"
              aria-pressed={Boolean(filters.inProgress)}
              onClick={() => updateFilter('inProgress', !filters.inProgress)}
              className={`relative inline-flex items-center min-h-8 px-3 rounded-full font-medium border press after:absolute after:-inset-y-1.5 after:inset-x-0 ${
                filters.inProgress
                  ? 'bg-blue-100 border-blue-200 text-link-strong'
                  : 'bg-surface border-blue-200 text-link hover:bg-blue-50'
              }`}
            >
              {unfinishedCount} in progress
            </button>
          )}
          {reviewCount > 0 && (
            <button
              type="button"
              aria-pressed={Boolean(filters.needsReview)}
              onClick={() => updateFilter('needsReview', !filters.needsReview)}
              className={`relative inline-flex items-center min-h-8 px-3 rounded-full font-medium border press after:absolute after:-inset-y-1.5 after:inset-x-0 ${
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
              className={`relative inline-flex items-center min-h-8 px-3 rounded-full font-medium border press after:absolute after:-inset-y-1.5 after:inset-x-0 ${
                filters.backupModel
                  ? 'bg-slate-200 border-slate-400 text-slate-950'
                  : 'bg-surface border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {backupCount} by a backup model
            </button>
          )}
          {(mismatchCount > 0 || filters.paintMismatch) && (
            <button
              type="button"
              aria-pressed={Boolean(filters.paintMismatch)}
              onClick={() => updateFilter('paintMismatch', !filters.paintMismatch)}
              className={`relative inline-flex items-center min-h-8 px-3 rounded-full font-medium border press after:absolute after:-inset-y-1.5 after:inset-x-0 ${
                filters.paintMismatch
                  ? 'bg-amber-100 border-amber-400 text-amber-950'
                  : 'bg-surface border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {mismatchCount} with paints to check
            </button>
          )}
          {filters.backupModel && backupCount > 0 && (
            <button
              type="button"
              onClick={onRedoBackupGuides}
              className="relative after:absolute after:-inset-y-1.5 after:-inset-x-1 inline-flex items-center min-h-8 px-1 font-medium text-link hover:text-link-strong transition-colors"
            >
              Make {backupCount === 1 ? 'it' : 'them'} again with the main model
            </button>
          )}
          {filters.backupModel && backupCount > 0 && (
            <label className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-slate-700">
              <input type="checkbox" checked={autoRedo} onChange={(e) => onAutoRedoChange(e.target.checked)} className="size-4 accent-link" />
              Do this by itself when Gemini’s allowance is back
            </label>
          )}
          {activeSheetFilters.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => updateFilter(key, undefined)}
              aria-label={`Remove filter ${label}: ${filters[key]}`}
              className="relative after:absolute after:-inset-y-1.5 after:inset-x-0 inline-flex items-center gap-1.5 min-h-8 pl-3 pr-2 rounded-full font-medium text-slate-800 bg-surface border border-slate-300 hover:bg-slate-50 press max-w-full"
            >
              <span className="truncate">
                <span className="text-slate-500">{label}:</span> {filters[key]}
              </span>
              <X className="size-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            </button>
          ))}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="relative after:absolute after:-inset-y-1.5 after:-inset-x-1 inline-flex items-center gap-1.5 min-h-8 px-1 font-medium text-link hover:text-link-strong transition-colors"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Reset Filters
            </button>
          )}
        </div>
      </section>

      {filters.paintMismatch && <PaintsToCheck guides={allGuides} onFix={onFixPaintEverywhere} />}

      {guides.length === 0 ? (
        <div className="bg-surface rounded-md stand px-6 py-12 text-center">
          <h2 className="text-base font-bold text-slate-900">No guides match your current search</h2>
          <p className="mt-1 text-sm text-slate-600">
            Try clearing a model, faction, or paint colour filter to broaden the results.
          </p>
          <button type="button" onClick={onResetFilters} className={`${primaryButton} mt-4`}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Reset Filters
          </button>
        </div>
      ) : prefs.groupBy === 'none' ? (
        <div data-testid="guide-library-list">{renderGuides(guides)}</div>
      ) : (
        <div data-testid="guide-library-list" className="space-y-2">
          {groups.map((group) => {
            const key = `${prefs.groupBy}:${group.key}`;
            const folded = prefs.collapsed.includes(key);
            return (
              <section key={key} aria-label={group.label}>
                <h2 className="sticky top-16 z-10 -mx-1 px-1 bg-page font-sans tracking-normal">
                  <button
                    type="button"
                    aria-expanded={!folded}
                    onClick={() => toggleGroup(key)}
                    className="w-full flex items-center justify-between gap-3 min-h-11 px-2 rounded-md text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <ChevronDown
                        className={`size-4 shrink-0 text-slate-500 transition-transform duration-200 ease-out ${
                          folded ? '-rotate-90' : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold truncate">{group.label}</span>
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {group.guides.length}
                    </span>
                  </button>
                </h2>
                <Presence show={!folded} exitMs={220}>
                  <div className="fold">
                    {/* Room inside the clip for the plinths' shadows. */}
                    <div className="-mx-5 min-h-0 overflow-hidden px-5 pt-1 pb-7">
                      {renderGuides(group.guides)}
                    </div>
                  </div>
                </Presence>
              </section>
            );
          })}
        </div>
      )}

      <Presence show={filtersOpen}>
        <FilterSheet
          filters={filters}
          facets={facets}
          resultCount={guides.length}
          onChange={onFiltersChange}
          onReset={onResetFilters}
          onClose={() => setFiltersOpen(false)}
        />
      </Presence>

      <Presence show={collectionsOpen} resetOnReopen>
        {collecting && (
          <CollectionsDialog
            guide={collecting}
            collections={collections}
            onSave={onSetCollections}
            onClose={() => setCollectionsOpen(false)}
          />
        )}
      </Presence>
    </div>
  );
}
