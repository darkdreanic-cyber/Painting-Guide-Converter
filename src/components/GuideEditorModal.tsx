import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  X,
} from 'lucide-react';
import type {
  GuideDifficulty,
  PaintingGuide,
} from '../types/paintingGuide';
import {
  generateId,
  validateGuide,
} from '../utils/guideDb';
import { DIFFICULTIES } from './guideEditor/constants';
import { PaintsSection } from './guideEditor/PaintsSection';
import { StepsSection } from './guideEditor/StepsSection';
import { PhotosSection } from './guideEditor/PhotosSection';

interface GuideEditorModalProps {
  open: boolean;
  initialGuide?: PaintingGuide | null;
  accessToken?: string | null;
  onSave: (guide: PaintingGuide) => void;
  onClose: () => void;
}

function buildInitialState(initialGuide?: PaintingGuide | null): PaintingGuide {
  if (initialGuide) {
    return {
      ...initialGuide,
      model: { ...initialGuide.model },
      faction: { ...initialGuide.faction },
      metadata: {
        ...initialGuide.metadata,
        brushesAndTools: [...initialGuide.metadata.brushesAndTools],
        techniques: [...initialGuide.metadata.techniques],
      },
      sourceVideo: { ...initialGuide.sourceVideo },
      paints: initialGuide.paints.map((p) => ({ ...p })),
      steps: initialGuide.steps.map((s) => ({
        ...s,
        paintsUsed: [...s.paintsUsed],
      })),
      finishedImages: (initialGuide.finishedImages || []).map((img) => ({
        ...img,
      })),
      tags: [...initialGuide.tags],
    };
  }

  const now = new Date().toISOString();
  return {
    id: generateId('guide'),
    title: '',
    instructor: '',
    sourceVideo: {
      fileName: 'Manual entry',
    },
    model: {
      name: '',
      unitType: 'Infantry',
      scale: '28mm',
      gameSystem: 'Warhammer 40,000',
    },
    faction: {
      name: '',
      subfaction: '',
      colorSchemeSummary: '',
    },
    metadata: {
      difficulty: 'Intermediate',
      estimatedTimeMinutes: undefined,
      primer: '',
      brushesAndTools: [],
      techniques: [],
      basingNotes: '',
      additionalNotes: '',
    },
    paints: [
      {
        id: generateId('paint'),
        name: '',
        brand: 'Citadel',
        range: 'Base',
        finish: 'Matte',
        hexColor: '#1E3F7F',
        areaApplied: '',
      },
    ],
    steps: [
      {
        stepNumber: 1,
        section: 'Basecoat',
        title: '',
        timestamp: '',
        instruction: '',
        paintsUsed: [],
        technique: '',
        thinningRatio: '',
        instructorTip: '',
      },
    ],
    finishedImages: [],
    tags: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function GuideEditorModal({
  open,
  initialGuide,
  accessToken,
  onSave,
  onClose,
}: GuideEditorModalProps) {
  const [draft, setDraft] = useState<PaintingGuide>(() =>
    buildInitialState(initialGuide)
  );
  const [brushesInput, setBrushesInput] = useState<string>(() =>
    (initialGuide?.metadata.brushesAndTools || []).join(', ')
  );
  const [techniquesInput, setTechniquesInput] = useState<string>(() =>
    (initialGuide?.metadata.techniques || []).join(', ')
  );
  const [tagsInput, setTagsInput] = useState<string>(() =>
    (initialGuide?.tags || []).join(', ')
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!open) {return null;}

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const candidate: PaintingGuide = {
      ...draft,
      metadata: {
        ...draft.metadata,
        brushesAndTools: brushesInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        techniques: techniquesInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      },
      tags: tagsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };

    const validation = validateGuide(candidate);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    onSave(candidate);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-editor-title"
    >
      <div className="w-full max-w-3xl bg-white h-full flex flex-col border-l border-slate-200 shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2
              id="guide-editor-title"
              className="text-lg font-bold text-slate-900"
            >
              {initialGuide ? 'Edit Painting Guide' : 'Create Painting Guide'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Fields marked with * are required to index the guide by model,
              faction, and paint colours.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide editor"
            className="p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          id="guide-editor-form"
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 overflow-y-auto px-6 py-6 space-y-8"
        >
          {Object.keys(errors).length > 0 && (
            <div
              role="alert"
              className="p-4 rounded-md border border-red-200 bg-red-50 text-sm text-red-800 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
              <div>
                <p className="font-semibold">
                  Please fix the highlighted fields before saving:
                </p>
                <ul className="mt-1 list-disc list-inside text-xs space-y-0.5">
                  {Object.values(errors).map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Section 1: Core Guide & Model/Faction */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
              01. Overview, Model & Faction
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="guide-title-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Guide Title *
                </label>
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
                {errors.title && (
                  <p className="mt-1 text-xs text-red-600">{errors.title}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="guide-instructor-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Instructor *
                </label>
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
                {errors.instructor && (
                  <p className="mt-1 text-xs text-red-600">
                    {errors.instructor}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="guide-video-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Source Video Filename
                </label>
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
              </div>

              <div>
                <label
                  htmlFor="guide-model-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Model / Miniature Name *
                </label>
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
                {errors.modelName && (
                  <p className="mt-1 text-xs text-red-600">{errors.modelName}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="guide-gamesystem-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Game System
                </label>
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
              </div>

              <div>
                <label
                  htmlFor="guide-faction-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Faction / Army *
                </label>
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
                {errors.factionName && (
                  <p className="mt-1 text-xs text-red-600">
                    {errors.factionName}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="guide-subfaction-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Subfaction / Company / Variant
                </label>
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
              </div>

              <div>
                <label
                  htmlFor="guide-unittype-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Unit Type
                </label>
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
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="guide-scale-input"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Scale
                  </label>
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
                </div>
                <div>
                  <label
                    htmlFor="guide-difficulty-select"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Difficulty
                  </label>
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
                    {DIFFICULTIES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="guide-scheme-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Colour Scheme Summary
                </label>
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
              </div>

              <div>
                <label
                  htmlFor="guide-primer-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Primer / Undercoat
                </label>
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
              </div>

              <div>
                <label
                  htmlFor="guide-time-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Estimated Time (minutes)
                </label>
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
              </div>
            </div>
          </section>

          {/* Section 2: Paint Colours */}
          <PaintsSection draft={draft} setDraft={setDraft} errors={errors} />

          {/* Section 3: Instructor Steps */}
          <StepsSection draft={draft} setDraft={setDraft} errors={errors} />

          {/* Section 4: Finished Model Photos */}
          <PhotosSection
            draft={draft}
            setDraft={setDraft}
            errors={errors}
            accessToken={accessToken}
          />

          {/* Section 5: Tools, Techniques & Notes */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
              05. Brushes, Techniques & Basing Notes
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="guide-brushes-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Brushes & Tools (comma-separated)
                </label>
                <input
                  id="guide-brushes-input"
                  type="text"
                  value={brushesInput}
                  onChange={(e) => setBrushesInput(e.target.value)}
                  placeholder="Size 1 Sable, Small Drybrush, Airbrush 0.3mm"
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="guide-techniques-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Techniques (comma-separated)
                </label>
                <input
                  id="guide-techniques-input"
                  type="text"
                  value={techniquesInput}
                  onChange={(e) => setTechniquesInput(e.target.value)}
                  placeholder="Zenithal Priming, Recess Shading, Edge Highlighting"
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="guide-basing-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Basing Notes
                </label>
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
              </div>
              <div>
                <label
                  htmlFor="guide-tags-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Tags (comma-separated)
                </label>
                <input
                  id="guide-tags-input"
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="power-armor, tabletop-ready, grimdark"
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="guide-notes-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Additional Notes
                </label>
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
              </div>
            </div>
          </section>
        </form>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="guide-editor-form"
            className="px-5 py-2 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap"
          >
            {initialGuide ? 'Save Changes' : 'Save Guide'}
          </button>
        </div>
      </div>
    </div>
  );
}
