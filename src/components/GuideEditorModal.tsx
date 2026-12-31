import { useCallback, useEffect, useRef, useState } from 'react';
import { finishedPhotos, isStepSheet } from '../utils/stepPhotos';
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
import { CommaListInput } from './CommaListInput';
import { ConfirmDialog } from './ConfirmDialog';
import { Presence, usePresenceOpen } from './Presence';
import { GUIDE_DIFFICULTIES } from '../types/paintingGuide';
import { PaintsSection } from './guideEditor/PaintsSection';
import { StepsSection } from './guideEditor/StepsSection';
import { stepsNeedingAttention } from './guideEditor/stepFaults';
import { PhotosSection } from './guideEditor/PhotosSection';

interface GuideEditorModalProps {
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
      // Step-photo sheets are not edited here; they are put back when the guide is saved.
      finishedImages: finishedPhotos(initialGuide).map((img) => ({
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

/**
 * The field each kind of fault belongs to, by its id, in the order the form has them.
 * For paints and steps, the first one left without what it needs.
 */
const ERROR_FIELDS: { [fault: string]: string } = {
  title: '#guide-title-input',
  instructor: '#guide-instructor-input',
  modelName: '#guide-model-input',
  factionName: '#guide-faction-input',
  paints: '[id^="paint-name-"]',
  steps: '[id^="step-title-"], [id^="step-instruction-"]',
};

/** The field to go to for a fault: the first of its kind that is empty, or the first of its kind. */
function fieldAtFault(fault: string): HTMLElement | null {
  const fields = Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(ERROR_FIELDS[fault] ?? 'never'));
  return fields.find((field) => !field.value.trim()) ?? fields[0] ?? null;
}

export function GuideEditorModal({
  initialGuide,
  accessToken,
  onSave,
  onClose,
}: GuideEditorModalProps) {
  const [draft, setDraft] = useState<PaintingGuide>(() =>
    buildInitialState(initialGuide)
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const open = usePresenceOpen();
  /** The guide as the editor opened with it, to tell whether anything has been changed since. */
  const opened = useRef(JSON.stringify(draft));
  const [askingToDiscard, setAskingToDiscard] = useState(false);

  /** Closes the editor, asking first if that would throw away changes. */
  const close = useCallback(() => {
    if (JSON.stringify(draft) === opened.current) {onClose();}
    else {setAskingToDiscard(true);}
  }, [draft, onClose]);

  // Escape closes it, as it does every other dialog; with changes made, it asks first.
  useEffect(() => {
    if (!open || askingToDiscard) {return;}
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) {return;}
      // Another dialog on top of the editor has the first claim on Escape.
      if (Array.from(document.querySelectorAll('[role="dialog"]')).some((dialog) => !dialog.closest('[inert]') && !dialog.querySelector('#guide-editor-form'))) {return;}
      close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, askingToDiscard, close]);

  // After a save that was refused: the first field at fault is brought into view and
  // given focus, and each is tied to its message, so the fault is found without
  // scrolling a long form or guessing which field was meant.
  useEffect(() => {
    const faults = Object.keys(errors);
    for (const key of Object.keys(ERROR_FIELDS)) {
      const field = fieldAtFault(key);
      if (!field) {continue;}
      if (faults.includes(key)) {
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', `guide-error-${key}`);
      } else if (field.getAttribute('aria-describedby') === `guide-error-${key}`) {
        field.removeAttribute('aria-invalid');
        field.removeAttribute('aria-describedby');
      }
    }
    const first = Object.keys(ERROR_FIELDS).find((key) => faults.includes(key));
    const field = first ? fieldAtFault(first) : null;
    if (field) {
      field.scrollIntoView({ block: 'center' });
      field.focus({ preventScroll: true });
    }
  }, [errors]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const validation = validateGuide(draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    const sheets = (initialGuide?.finishedImages || []).filter(isStepSheet);
    onSave({ ...draft, finishedImages: [...draft.finishedImages, ...sheets] });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-editor-title"
    >
      <div className="fade-in-out scrim-blur absolute inset-0 bg-slate-950/50" aria-hidden="true" />
      <div className="sheet-right relative w-full max-w-3xl bg-surface h-full flex flex-col border-l border-slate-200 shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2
              id="guide-editor-title"
              className="text-lg font-bold text-slate-900"
            >
              {initialGuide ? 'Edit Painting Guide' : 'Create Painting Guide'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Fields marked with * are needed, so the guide can be found by model,
              faction and paint.
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close guide editor"
            className="flex size-11 shrink-0 items-center justify-center rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 press focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          id="guide-editor-form"
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 overflow-y-auto overscroll-contain px-6 py-6 space-y-8"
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
                  {Object.entries(errors).map(([key, msg]) => (
                    // For steps, which ones: "2 steps need attention: 3 and 7."
                    <li key={key} id={`guide-error-${key}`}>{key === 'steps' ? (stepsNeedingAttention(draft.steps) ?? msg) : msg}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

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
                  placeholder="e.g. Ultramarines 2nd Company Intercessor Armour"
                  className={`w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/45 focus:border-link ${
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
                  className={`w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/45 focus:border-link ${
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
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/45 focus:border-link"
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
                  className={`w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/45 focus:border-link ${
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
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/45 focus:border-link"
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
                  className={`w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/45 focus:border-link ${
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
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/45 focus:border-link"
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
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface text-slate-900 focus:outline-none focus:ring-2 focus:ring-link/45 focus:border-link"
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
                    className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface text-slate-900"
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
                    className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface text-slate-900"
                  >
                    {GUIDE_DIFFICULTIES.map((d) => (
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
                  placeholder="e.g. Deep cobalt armour with antique gold trim and bone purity seals"
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface text-slate-900"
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
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface text-slate-900"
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
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface text-slate-900 tabular-nums"
                />
              </div>
            </div>
          </section>

          <PaintsSection draft={draft} setDraft={setDraft} errors={errors} />

          <StepsSection draft={draft} setDraft={setDraft} errors={errors} />

          <PhotosSection
            draft={draft}
            setDraft={setDraft}
            errors={errors}
            accessToken={accessToken}
          />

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
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface"
                />
              </div>
              <div>
                <label
                  htmlFor="guide-techniques-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Techniques (comma-separated)
                </label>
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
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface"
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
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface"
                />
              </div>
              <div>
                <label
                  htmlFor="guide-tags-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Tags (comma-separated)
                </label>
                <CommaListInput
                  id="guide-tags-input"
                  value={draft.tags}
                  onChange={(tags) => setDraft((p) => ({ ...p, tags }))}
                  placeholder="power-armour, tabletop-ready, grimdark"
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface"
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
                  placeholder="Sub-assembly guidance, decals, matt varnish finish..."
                  className="w-full min-h-11 px-3 py-2 text-base sm:text-sm rounded-md border border-slate-300 bg-surface"
                />
              </div>
            </div>
          </section>
        </form>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={close}
            className="min-h-11 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 rounded-md hover:bg-slate-50 press whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="guide-editor-form"
            className="btn-block min-h-11 px-5 text-sm font-semibold text-on-accent bg-accent hover:bg-accent-strong rounded-md whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
          >
            {initialGuide ? 'Save Changes' : 'Save Guide'}
          </button>
        </div>
      </div>
      <Presence show={askingToDiscard}>
        <ConfirmDialog
          title="Leave without saving?"
          description={initialGuide ? 'Your changes to this guide have not been saved.' : 'This guide has not been saved.'}
          confirmLabel="Leave without saving"
          cancelLabel="Keep editing"
          destructive
          onConfirm={() => {
            setAskingToDiscard(false);
            onClose();
          }}
          onCancel={() => setAskingToDiscard(false)}
        />
      </Presence>
    </div>
  );
}
