import { useMemo, useState } from 'react';
import { Palette, Search } from 'lucide-react';
import type { ColorFamily, PaintCatalogEntry } from '../types/paintingGuide';

interface PaintIndexViewProps {
  catalog: Array<PaintCatalogEntry>;
  onSelectPaint: (paintName: string) => void;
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

export function PaintIndexView({
  catalog,
  onSelectPaint,
}: PaintIndexViewProps) {
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [familyFilter, setFamilyFilter] = useState<ColorFamily | ''>('');

  const brands = useMemo(() => {
    const set = new Set(catalog.map((p) => p.brand));
    return Array.from(set).sort();
  }, [catalog]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((entry) => {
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
  }, [catalog, search, brandFilter, familyFilter]);

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6">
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
                className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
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
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white"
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
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white"
            >
              <option value="">All Families</option>
              {COLOR_FAMILIES.map((cf) => (
                <option key={cf} value={cf}>
                  {cf}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {catalog.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center">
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
        <div className="bg-white border border-slate-200 rounded-lg px-6 py-10 text-center text-sm text-slate-600">
          No indexed paints match your current filter.
        </div>
      ) : (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 pl-5 pr-3">Paint Colour</th>
                  <th className="py-2.5 px-3">Brand & Range</th>
                  <th className="py-2.5 px-3">Finish / Family</th>
                  <th className="py-2.5 px-3">Hex</th>
                  <th className="py-2.5 px-3">Used In Factions</th>
                  <th className="py-2.5 px-3 text-right">Guides</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((entry) => (
                  <tr key={entry.key} className="hover:bg-slate-50/80">
                    <td className="py-3 pl-5 pr-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-4 h-4 rounded-xs border border-slate-300 shrink-0"
                          style={{ backgroundColor: entry.hexColor }}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-slate-900">
                          {entry.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-700">
                      {entry.brand}
                      {entry.range ? ` · ${entry.range}` : ''}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      {entry.finish} · {entry.colorFamily}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-600 tabular-nums">
                      {entry.hexColor}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 max-w-xs truncate">
                      {entry.factions.join(', ') || '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {entry.usageCount}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectPaint(entry.name)}
                        className="text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF] whitespace-nowrap"
                      >
                        Find Guides
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
