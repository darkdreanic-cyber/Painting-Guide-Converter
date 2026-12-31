import { useMemo, useState } from 'react';
import { lookOf } from '../paints/look';
import { PaintSwatch } from './PaintSwatch';
import { PaintStandIns } from './PaintStandIns';
import { rangeOf } from '../paints/data/index';
import { ownedKeyOf, searchCatalogue } from '../paints/swap';
import { useOwnedPaints } from '../hooks/useOwnedPaints';
import { ShelfPhotoReader } from './ShelfPhotoReader';
import { Check, ChevronDown, ClipboardList, Copy, Palette, Search } from 'lucide-react';
import { openPanels, setPanelOpen } from '../utils/openPanels';
import type {
  ColorFamily,
  PaintCatalogEntry,
  PaintingGuide,
} from '../types/paintingGuide';
import {
  buildShoppingList,
  formatShoppingList,
} from '../utils/paintShopping';
import { checkbox } from './addVideos/styles';

interface PaintIndexViewProps {
  catalog: Array<PaintCatalogEntry>;
  guides: Array<PaintingGuide>;
  onSelectPaint: (paintName: string) => void;
}

/** A colour to stand for each family, beside its name. */
const FAMILY_COLOR: Record<ColorFamily, string> = {
  Red: '#c23b2e',
  Orange: '#e07b28',
  Yellow: '#e3c02f',
  Green: '#4f9d4a',
  Cyan: '#3fb3b8',
  Blue: '#3a66c4',
  Purple: '#7c4bb0',
  Brown: '#7a5234',
  'Neutral / Grey': '#8d8c88',
  // Two halves, not a blend: the family holds both.
  'Black & White': 'linear-gradient(90deg, #111111 50%, #f2f2f2 50%)',
  Metallic: '#b9b4a3',
};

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

export function PaintIndexView({
  catalog,
  guides,
  onSelectPaint,
}: PaintIndexViewProps) {
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [familyFilter, setFamilyFilter] = useState<ColorFamily | ''>('');

  const [ownedFilter, setOwnedFilter] = useState<'' | 'owned' | 'missing'>('');
  const { owned, toggle: toggleOwned, setMany: setManyOwned } = useOwnedPaints();
  const [shelfSearch, setShelfSearch] = useState('');
  const shelfFound = useMemo(() => searchCatalogue(shelfSearch, 30), [shelfSearch]);
  const [planOpen, setPlanOpen] = useState(false);
  // The paints being looked up come first: the two tallies stay folded until opened, and stay as left.
  const [open, setOpen] = useState(() => openPanels(window.localStorage));
  const toggle = (name: string) => setOpen((was) => setPanelOpen(window.localStorage, name, !was.includes(name)));
  const mineOpen = open.includes('my-paints');
  const listOpen = open.includes('shopping-list');
  const [plannedGuideIds, setPlannedGuideIds] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);


  const togglePlanned = (guideId: string) =>
    setPlannedGuideIds((prev) => {
      const next = new Set(prev);
      if (next.has(guideId)) {next.delete(guideId);}
      else {next.add(guideId);}
      return next;
    });

  // Guides deleted since they were ticked should not linger in the plan.
  const activePlanIds = useMemo(
    () => guides.filter((g) => plannedGuideIds.has(g.id)).map((g) => g.id),
    [guides, plannedGuideIds]
  );
  const planning = activePlanIds.length > 0;
  const shopping = useMemo(
    () => buildShoppingList(catalog, activePlanIds, owned),
    [catalog, activePlanIds, owned]
  );
  const neededKeys = useMemo(
    () => new Set(shopping.needed.map((e) => e.key)),
    [shopping]
  );

  const copyShoppingList = async () => {
    const titles = guides.filter((g) => plannedGuideIds.has(g.id)).map((g) => g.title);
    try {
      await navigator.clipboard.writeText(formatShoppingList(shopping.missing, titles));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const brands = useMemo(() => {
    const set = new Set(catalog.map((p) => p.brand));
    return Array.from(set).sort();
  }, [catalog]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((entry) => {
      if (planning && !neededKeys.has(entry.key)) {return false;}
      if (ownedFilter === 'owned' && !owned.has(entry.key)) {return false;}
      if (ownedFilter === 'missing' && owned.has(entry.key)) {return false;}
      if (brandFilter && entry.brand !== brandFilter) {return false;}
      if (familyFilter && entry.colorFamily !== familyFilter) {return false;}
      if (q) {
        const hay = [
          entry.name,
          entry.brand,
          entry.range || '',
          entry.finish,
          entry.hexColor,
          ...entry.factions,
          ...entry.models,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) {return false;}
      }
      return true;
    });
  }, [catalog, search, brandFilter, familyFilter, ownedFilter, owned, planning, neededKeys]);

  return (
    <div className="space-y-6">
      <section className="bg-surface rounded-md stand p-5">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-4">
            <label
              htmlFor="paint-index-search"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Search Paint Colours, Hex, Faction, or Model
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="paint-index-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="e.g. Nuln Oil, Citadel, #1E3F7F, Ultramarines..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-slate-300 bg-surface focus:outline-none focus:ring-2 focus:ring-link/45 focus:border-link"
              />
            </div>
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor="paint-index-brand"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Brand
            </label>
            <select
              id="paint-index-brand"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-surface"
            >
              <option value="">All Brands</option>
              {brands.map((brand) => (
                <option key={brand} value={brand}>
                  {brand}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor="paint-index-family"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Colour Family
            </label>
            <select
              id="paint-index-family"
              value={familyFilter}
              onChange={(e) =>
                setFamilyFilter(e.target.value as ColorFamily | '')
              }
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-surface"
            >
              <option value="">All Families</option>
              {COLOR_FAMILIES.map((cf) => (
                <option key={cf} value={cf}>
                  {cf}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="paint-index-owned"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              My paints
            </label>
            <select
              id="paint-index-owned"
              value={ownedFilter}
              onChange={(e) =>
                setOwnedFilter(e.target.value as '' | 'owned' | 'missing')
              }
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-surface"
            >
              <option value="">All Paints</option>
              <option value="owned">Owned</option>
              <option value="missing">Not Owned</option>
            </select>
          </div>
        </div>
      </section>

      <section aria-label="My paints" className="bg-surface rounded-md stand p-5">
        <h2 id="my-paints-title" className="text-sm font-bold text-slate-900">
          <button
            type="button"
            aria-expanded={mineOpen}
            aria-label={mineOpen ? 'Hide my paints' : 'Show my paints'}
            onClick={() => toggle('my-paints')}
            className="-m-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2 rounded-md p-2 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
          >
            <ChevronDown className={`size-4 shrink-0 text-slate-500 transition-transform duration-200 ease-out ${mineOpen ? '' : '-rotate-90'}`} aria-hidden="true" />
            <span className="shrink-0">My paints</span>
            <span className="min-w-0 font-normal text-slate-600 tabular-nums">
              {owned.size === 0
                ? 'No paints ticked yet. Tick what you own and guides show what you already have.'
                : `${owned.size} ${owned.size === 1 ? 'paint' : 'paints'} on your shelf.`}
            </span>
          </button>
        </h2>
        {mineOpen && (
        <div className="fold"><div className="min-h-0 overflow-hidden">
        <p className="mt-2.5 text-[13px] text-slate-600">
          Tick what is on your shelf, from any maker. Guides then show how much of them you already have, and what you own
          that will do in place of a paint you lack.
        </p>
        <ShelfPhotoReader owned={owned} onAdd={(keys) => setManyOwned(keys, true)} />
        <label htmlFor="shelf-search" className="mt-3 block text-xs font-medium text-slate-600">
          Find a paint to add
        </label>
        <input
          id="shelf-search"
          type="search"
          value={shelfSearch}
          onChange={(e) => setShelfSearch(e.target.value)}
          placeholder="mephiston red, vallejo bone white, pro acryl…"
          className="mt-1 min-h-11 w-full rounded-md border border-slate-300 bg-surface px-3 text-sm"
        />
        {shelfFound.length > 0 && (
          <ul aria-label="Paints found" className="mt-2 grid grid-cols-1 gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
            {shelfFound.map((paint) => {
              const key = ownedKeyOf(paint);
              const range = rangeOf(paint.range);
              return (
                <li key={paint.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-1 text-sm text-slate-900 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={owned.has(key)}
                      onChange={() => toggleOwned(key)}
                      aria-label={`I own ${paint.name} (${range.label})`}
                      className={checkbox}
                    />
                    <PaintSwatch size="sm" paint={{ name: paint.name, brand: paint.brand, range: range.label }} />
                    <span className="min-w-0 truncate">
                      {paint.name}
                      <span className="text-slate-600"> · {range.short}{paint.type !== range.short ? ` ${paint.type}` : ''}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {shelfSearch.trim() !== '' && shelfFound.length === 0 && (
          <p role="status" className="mt-2 text-sm text-slate-600">No paint in the paint library has all of those words.</p>
        )}
        </div></div>
        )}
      </section>

      {guides.length > 0 && (
        <section className="bg-surface rounded-md stand overflow-hidden">
          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                <button
                  type="button"
                  aria-expanded={listOpen}
                  aria-label={listOpen ? 'Hide the shopping list' : 'Show the shopping list'}
                  onClick={() => toggle('shopping-list')}
                  className="-m-2 flex min-h-11 items-center gap-2 rounded-md p-2 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
                >
                  <ChevronDown className={`size-4 shrink-0 text-slate-500 transition-transform duration-200 ease-out ${listOpen ? '' : '-rotate-90'}`} aria-hidden="true" />
                  <ClipboardList className="w-4 h-4 text-link" aria-hidden="true" />
                  <span className="shrink-0">Shopping List</span>
                  <span className="min-w-0 font-normal text-slate-600 tabular-nums">
                    {!planning
                      ? 'Choose guides to see what they need.'
                      : `${activePlanIds.length === 1 ? 'This guide needs' : `${activePlanIds.length} guides need`} ${shopping.needed.length} ${shopping.needed.length === 1 ? 'paint' : 'paints'}${
                          shopping.missing.length === 0
                            ? ', and you have them all.'
                            : `: ${shopping.needed.length - shopping.missing.length} on your shelf, ${shopping.missing.length} to buy.`
                        }`}
                  </span>
                </button>
              </h2>
              <p className={`mt-1.5 text-xs text-slate-600 ${listOpen ? '' : 'hidden'}`} aria-live="polite">
                {planning
                  ? `${activePlanIds.length === 1 ? 'This guide needs' : `These ${activePlanIds.length} guides need`} ${shopping.needed.length} ${shopping.needed.length === 1 ? 'paint' : 'paints'}. You own ${
                      shopping.needed.length - shopping.missing.length
                    }; ${shopping.missing.length} to buy.`
                  : 'Pick the guides you plan to paint to see which paints you still need. Tick "Owned" on paints you have.'}
              </p>
            </div>
            <div className={`items-center gap-2 shrink-0 ${listOpen ? 'flex' : 'hidden'}`}>
              {planning && (
                <button
                  type="button"
                  onClick={copyShoppingList}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-on-accent bg-accent hover:bg-accent-strong rounded-md press whitespace-nowrap"
                >
                  {/* Both labels share one cell, so the button keeps its width. */}
                  <span className="grid">
                    <span
                      aria-hidden={copied}
                      className={`col-start-1 row-start-1 inline-flex items-center gap-1.5 transition-opacity ${copied ? 'opacity-0' : ''}`}
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy list ({shopping.missing.length})
                    </span>
                    <span
                      aria-hidden={!copied}
                      className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5 transition-opacity ${copied ? '' : 'opacity-0'}`}
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Copied
                    </span>
                  </span>
                </button>
              )}
              <button
                type="button"
                aria-expanded={planOpen}
                onClick={() => setPlanOpen((open) => !open)}
                className="min-h-11 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 rounded-md hover:bg-slate-50 press whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
              >
                {planOpen ? 'Hide guides' : planning ? 'Change guides' : 'Choose guides'}
              </button>
            </div>
          </div>
          {planOpen && listOpen && (
            <div className="border-t border-slate-200 px-5 py-3">
              <ul className="max-h-56 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5">
                {guides.map((guide) => (
                  <li key={guide.id}>
                    <label className="flex items-start gap-2 text-sm text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={plannedGuideIds.has(guide.id)}
                        onChange={() => togglePlanned(guide.id)}
                        className="mt-0.5 rounded border-slate-300 text-link focus:ring-link"
                      />
                      <span className="min-w-0">
                        <span className="block truncate">{guide.title}</span>
                        <span className="block text-xs text-slate-500 truncate">
                          {guide.model.name} · {guide.paints.length} paints
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {planning && (
                <button
                  type="button"
                  onClick={() => setPlannedGuideIds(new Set())}
                  className="mt-3 text-xs font-medium text-link hover:text-link-strong"
                >
                  Clear selection
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {catalog.length === 0 ? (
        <div className="bg-surface rounded-md stand px-6 py-12 text-center">
          <Palette className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold text-slate-900">
            Paint colour index is empty
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
            Once you extract or add painting guides, every unique paint colour,
            brand, hex swatch, and faction reference is indexed automatically
            here.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-surface rounded-md stand px-6 py-10 text-center text-sm text-slate-600">
          No indexed paints match your current filter.
        </div>
      ) : (
        // The paints as a rack: grouped by colour family, each one a pot you can recognise by eye.
        <div className="space-y-6">
          {COLOR_FAMILIES.map((family) => {
            const inFamily = filtered.filter((entry) => entry.colorFamily === family);
            if (inFamily.length === 0) {return null;}
            return (
              <section key={family} aria-label={`${family} paints`}>
                <h2 className="label-caps mb-2.5 flex items-center gap-2 text-sm">
                  <PaintSwatch hex={FAMILY_COLOR[family]} size="xs" />
                  {family}
                  <span className="font-sans text-xs tracking-normal text-slate-600 tabular-nums">
                    {inFamily.length}
                  </span>
                </h2>
                <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {inFamily.map((entry) => (
                    <li
                      key={entry.key}
                      data-paint
                      className="stand flex items-start gap-3 rounded-md bg-surface p-3"
                    >
                      <PaintSwatch paint={entry} size="lg" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold leading-snug text-slate-900">{entry.name}</p>
                        <p className="text-[13px] text-slate-600">
                          {entry.brand}
                          {entry.range ? ` · ${entry.range}` : ''}
                          <span aria-hidden="true"> · </span>
                          {entry.finish}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">{lookOf(entry).hex}</p>
                        <PaintStandIns paint={entry} />
                        <div className="mt-1 flex flex-wrap items-center gap-x-3">
                          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-[13px] text-slate-800">
                            <input
                              type="checkbox"
                              aria-label={`I own ${entry.name} (${entry.brand})`}
                              checked={owned.has(entry.key)}
                              onChange={() => toggleOwned(entry.key)}
                              className={checkbox}
                            />
                            Owned
                          </label>
                          <button
                            type="button"
                            onClick={() => onSelectPaint(entry.name)}
                            aria-label={`Find the ${entry.usageCount} ${
                              entry.usageCount === 1 ? 'guide' : 'guides'
                            } that use ${entry.name}`}
                            title={entry.factions.join(', ')}
                            className="inline-flex min-h-11 items-center text-[13px] font-semibold text-link underline underline-offset-4 hover:text-link-strong tabular-nums"
                          >
                            In {entry.usageCount} {entry.usageCount === 1 ? 'guide' : 'guides'}
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
