import { GUIDE_DIFFICULTIES } from '../../types/paintingGuide';
import type { GuideDifficulty } from '../../types/paintingGuide';
import { Field } from './Field';
import type { GuideSectionProps } from './types';

export function OverviewSection({ draft, setDraft, errors }: GuideSectionProps) {
  return (
    <section className="space-y-4">
      <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
        01. Overview, Model & Faction
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field
          id="guide-title-input"
          label="Guide Title *"
          className="sm:col-span-2"
          error={errors.title}
        >
          <input
            id="guide-title-input"
            type="text"
            value={draft.title}
            onChange={(e) =>
              setDraft((p) => ({ ...p, title: e.target.value }))
            }
            placeholder="e.g. Ultramarines 2nd Company Intercessor Armor"
            className={`w-full px-3 py-2 text-sm rounded-md border bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] ${
              errors.title ? 'border-red-400' : 'border-slate-300'
            }`}
          />
        </Field>

        <Field
          id="guide-instructor-input"
          label="Instructor *"
          error={errors.instructor}
        >
          <input
            id="guide-instructor-input"
            type="text"
            value={draft.instructor}
            onChange={(e) =>
              setDraft((p) => ({ ...p, instructor: e.target.value }))
            }
            placeholder="e.g. Duncan Rhodes"
            className={`w-full px-3 py-2 text-sm rounded-md border bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] ${
              errors.instructor ? 'border-red-400' : 'border-slate-300'
            }`}
          />
        </Field>

        <Field id="guide-video-input" label="Source Video Filename">
          <input
            id="guide-video-input"
            type="text"
            value={draft.sourceVideo.fileName}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                sourceVideo: { ...p.sourceVideo, fileName: e.target.value },
              }))
            }
            placeholder="e.g. ultramarines-tutorial.mp4"
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          />
        </Field>

        <Field
          id="guide-model-input"
          label="Model / Miniature Name *"
          error={errors.modelName}
        >
          <input
            id="guide-model-input"
            type="text"
            value={draft.model.name}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                model: { ...p.model, name: e.target.value },
              }))
            }
            placeholder="e.g. Primaris Intercessor"
            className={`w-full px-3 py-2 text-sm rounded-md border bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] ${
              errors.modelName ? 'border-red-400' : 'border-slate-300'
            }`}
          />
        </Field>

        <Field id="guide-gamesystem-input" label="Game System">
          <input
            id="guide-gamesystem-input"
            type="text"
            value={draft.model.gameSystem}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                model: { ...p.model, gameSystem: e.target.value },
              }))
            }
            placeholder="e.g. Warhammer 40,000"
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          />
        </Field>

        <Field
          id="guide-faction-input"
          label="Faction / Army *"
          error={errors.factionName}
        >
          <input
            id="guide-faction-input"
            type="text"
            value={draft.faction.name}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                faction: { ...p.faction, name: e.target.value },
              }))
            }
            placeholder="e.g. Ultramarines, Death Guard, Stormcast Eternals"
            className={`w-full px-3 py-2 text-sm rounded-md border bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] ${
              errors.factionName ? 'border-red-400' : 'border-slate-300'
            }`}
          />
        </Field>

        <Field id="guide-subfaction-input" label="Subfaction / Company / Variant">
          <input
            id="guide-subfaction-input"
            type="text"
            value={draft.faction.subfaction || ''}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                faction: { ...p.faction, subfaction: e.target.value },
              }))
            }
            placeholder="e.g. 2nd Company, Grimdark Variant"
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          />
        </Field>

        <Field id="guide-unittype-input" label="Unit Type">
          <input
            id="guide-unittype-input"
            type="text"
            value={draft.model.unitType}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                model: { ...p.model, unitType: e.target.value },
              }))
            }
            placeholder="Infantry, Character, Vehicle, Monster"
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field id="guide-scale-input" label="Scale">
            <input
              id="guide-scale-input"
              type="text"
              value={draft.model.scale}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  model: { ...p.model, scale: e.target.value },
                }))
              }
              placeholder="28mm"
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white text-slate-900"
            />
          </Field>
          <Field id="guide-difficulty-select" label="Difficulty">
            <select
              id="guide-difficulty-select"
              value={draft.metadata.difficulty}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  metadata: {
                    ...p.metadata,
                    difficulty: e.target.value as GuideDifficulty,
                  },
                }))
              }
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white text-slate-900"
            >
              {GUIDE_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field
          id="guide-scheme-input"
          label="Colour Scheme Summary"
          className="sm:col-span-2"
        >
          <input
            id="guide-scheme-input"
            type="text"
            value={draft.faction.colorSchemeSummary}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                faction: {
                  ...p.faction,
                  colorSchemeSummary: e.target.value,
                },
              }))
            }
            placeholder="e.g. Deep cobalt armor with antique gold trim and bone purity seals"
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white text-slate-900"
          />
        </Field>

        <Field id="guide-primer-input" label="Primer / Undercoat">
          <input
            id="guide-primer-input"
            type="text"
            value={draft.metadata.primer}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                metadata: { ...p.metadata, primer: e.target.value },
              }))
            }
            placeholder="e.g. Chaos Black with Grey Seer zenithal"
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white text-slate-900"
          />
        </Field>

        <Field id="guide-time-input" label="Estimated Time (minutes)">
          <input
            id="guide-time-input"
            type="number"
            min={1}
            max={2000}
            value={draft.metadata.estimatedTimeMinutes ?? ''}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                metadata: {
                  ...p.metadata,
                  estimatedTimeMinutes: e.target.value
                    ? Number(e.target.value)
                    : undefined,
                },
              }))
            }
            placeholder="60"
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white text-slate-900 tabular-nums"
          />
        </Field>
      </div>
    </section>
  );
}
