import { CommaListInput } from '../CommaListInput';
import { Field } from './Field';
import type { GuideSectionProps } from './types';

export function NotesSection({ draft, setDraft }: GuideSectionProps) {
  return (
    <section className="space-y-4">
      <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
        05. Brushes, Techniques & Basing Notes
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field id="guide-brushes-input" label="Brushes & Tools (comma-separated)">
          <CommaListInput
            id="guide-brushes-input"
            value={draft.metadata.brushesAndTools}
            onChange={(brushesAndTools) =>
              setDraft((p) => ({
                ...p,
                metadata: { ...p.metadata, brushesAndTools },
              }))
            }
            placeholder="Size 1 Sable, Small Drybrush, Airbrush 0.3mm"
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white"
          />
        </Field>
        <Field id="guide-techniques-input" label="Techniques (comma-separated)">
          <CommaListInput
            id="guide-techniques-input"
            value={draft.metadata.techniques}
            onChange={(techniques) =>
              setDraft((p) => ({
                ...p,
                metadata: { ...p.metadata, techniques },
              }))
            }
            placeholder="Zenithal Priming, Recess Shading, Edge Highlighting"
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white"
          />
        </Field>
        <Field id="guide-basing-input" label="Basing Notes">
          <input
            id="guide-basing-input"
            type="text"
            value={draft.metadata.basingNotes || ''}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                metadata: { ...p.metadata, basingNotes: e.target.value },
              }))
            }
            placeholder="Texture paste, drybrush tones, grass tufts..."
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white"
          />
        </Field>
        <Field id="guide-tags-input" label="Tags (comma-separated)">
          <CommaListInput
            id="guide-tags-input"
            value={draft.tags}
            onChange={(tags) => setDraft((p) => ({ ...p, tags }))}
            placeholder="power-armor, tabletop-ready, grimdark"
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white"
          />
        </Field>
        <Field
          id="guide-notes-input"
          label="Additional Notes"
          className="sm:col-span-2"
        >
          <textarea
            id="guide-notes-input"
            rows={2}
            value={draft.metadata.additionalNotes || ''}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                metadata: {
                  ...p.metadata,
                  additionalNotes: e.target.value,
                },
              }))
            }
            placeholder="Sub-assembly guidance, decals, matte varnish finish..."
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white"
          />
        </Field>
      </div>
    </section>
  );
}
