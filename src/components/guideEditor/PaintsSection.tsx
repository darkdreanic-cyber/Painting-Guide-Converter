import {
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  PaintColor,
  PaintFinish,
} from '../../types/paintingGuide';
import {
  generateId,
  normalizeHexColor,
} from '../../utils/guideDb';
import { PAINT_BRANDS } from './constants';
import { PAINT_FINISHES } from '../../types/paintingGuide';
import type { EditorSectionProps } from './types';

/** Editor section: the paint recipe table. */
export function PaintsSection({ draft, setDraft, errors }: EditorSectionProps) {
  const updatePaint = (idx: number, patch: Partial<PaintColor>) => {
    setDraft((prev) => ({
      ...prev,
      paints: prev.paints.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    }));
  };

  const addPaintRow = () => {
    setDraft((prev) => ({
      ...prev,
      paints: [
        ...prev.paints,
        {
          id: generateId('paint'),
          name: '',
          brand: 'Citadel',
          range: 'Layer',
          finish: 'Matte',
          hexColor: '#64748B',
          areaApplied: '',
        },
      ],
    }));
  };

  const removePaintRow = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      paints: prev.paints.filter((_, i) => i !== idx),
    }));
  };
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-slate-200">
        <h3 className="text-sm font-semibold text-slate-900">
          02. Paint List *
        </h3>
        <button
          type="button"
          onClick={addPaintRow}
          className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-semibold text-link bg-blue-50 hover:bg-blue-100 rounded-md press whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Paint
        </button>
      </div>

      {errors.paints && (
        <p className="text-xs text-red-600">{errors.paints}</p>
      )}

      <div className="space-y-3">
        {draft.paints.map((paint, idx) => (
          <div
            key={paint.id}
            className="p-3.5 rounded-md border border-slate-200 bg-slate-50/70 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4">
                <label
                  htmlFor={`paint-name-${idx}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Paint Name *
                </label>
                <input
                  id={`paint-name-${idx}`}
                  type="text"
                  value={paint.name}
                  onChange={(e) =>
                    updatePaint(idx, { name: e.target.value })
                  }
                  placeholder="e.g. Macragge Blue"
                  className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-surface"
                />
              </div>
              <div className="sm:col-span-3">
                <label
                  htmlFor={`paint-brand-${idx}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Brand
                </label>
                <select
                  id={`paint-brand-${idx}`}
                  value={
                    PAINT_BRANDS.includes(paint.brand)
                      ? paint.brand
                      : 'Other'
                  }
                  onChange={(e) =>
                    updatePaint(idx, { brand: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-surface"
                >
                  {PAINT_BRANDS.map((brand) => (
                    <option key={brand} value={brand}>
                      {brand}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label
                  htmlFor={`paint-finish-${idx}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Finish
                </label>
                <select
                  id={`paint-finish-${idx}`}
                  value={paint.finish}
                  onChange={(e) =>
                    updatePaint(idx, {
                      finish: e.target.value as PaintFinish,
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-surface"
                >
                  {PAINT_FINISHES.map((fin) => (
                    <option key={fin} value={fin}>
                      {fin}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 flex items-center gap-2">
                <input
                  type="color"
                  aria-label={`Swatch colour for paint ${idx + 1}`}
                  value={normalizeHexColor(paint.hexColor)}
                  onChange={(e) =>
                    updatePaint(idx, {
                      hexColor: normalizeHexColor(e.target.value),
                    })
                  }
                  className="w-9 h-8 rounded border border-slate-300 bg-surface cursor-pointer p-0.5"
                />
                <button
                  type="button"
                  onClick={() => removePaintRow(idx)}
                  disabled={draft.paints.length <= 1}
                  aria-label={`Remove paint ${idx + 1}`}
                  className="flex size-11 shrink-0 items-center justify-center rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor={`paint-range-${idx}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Range (Base, Layer, Shade, Contrast...)
                </label>
                <input
                  id={`paint-range-${idx}`}
                  type="text"
                  value={paint.range || ''}
                  onChange={(e) =>
                    updatePaint(idx, { range: e.target.value })
                  }
                  placeholder="Base"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-surface"
                />
              </div>
              <div>
                <label
                  htmlFor={`paint-area-${idx}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Area Applied
                </label>
                <input
                  id={`paint-area-${idx}`}
                  type="text"
                  value={paint.areaApplied}
                  onChange={(e) =>
                    updatePaint(idx, { areaApplied: e.target.value })
                  }
                  placeholder="e.g. Power armour panels"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-surface"
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
