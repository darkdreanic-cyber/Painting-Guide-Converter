import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowUp,
  FolderOpen,
  ImagePlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FinishedModelImage,
  GuideDifficulty,
  GuideStep,
  PaintColor,
  PaintFinish,
  PaintingGuide,
} from '../types/paintingGuide';
import { generateId, normalizeHexColor, validateGuide } from '../utils/guideDb';
import {
  compressBlobToDataUrl,
  compressImageFileToDataUrl,
} from '../utils/imageUtils';
import {
  downloadDriveImageAsBlob,
} from '../services/driveApi';
import { pickDriveImages } from '../services/googlePicker';

interface GuideEditorModalProps {
  open: boolean;
  initialGuide?: PaintingGuide | null;
  accessToken?: string | null;
  onSave: (guide: PaintingGuide) => void;
  onClose: () => void;
}

const IMAGE_ANGLES = [
  'Front',
  'Back',
  'Side',
  'Close-up',
  'Squad / Group',
  'Showcase',
];

const DIFFICULTIES: Array<GuideDifficulty> = [
  'Beginner',
  'Intermediate',
  'Advanced',
  'Display',
];

const PAINT_FINISHES: Array<PaintFinish> = [
  'Matte',
  'Satin',
  'Gloss',
  'Metallic',
  'Wash / Shade',
  'Contrast / Speedpaint',
  'Technical',
  'Primer',
];

const PAINT_BRANDS = [
  'Citadel',
  'Vallejo',
  'AK Interactive',
  'Army Painter',
  'Pro Acryl',
  'Two Thin Coats',
  'Scale75',
  'P3',
  'Other',
];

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
  const [imageError, setImageError] = useState<string | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const photoUploadRef = useRef<HTMLInputElement | null>(null);

  if (!open) {return null;}

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) {return;}

    setIsProcessingImage(true);
    setImageError(null);
    try {
      const added: Array<FinishedModelImage> = [];
      for (const file of files) {
        const dataUrl = await compressImageFileToDataUrl(file, 960, 0.84);
        added.push({
          id: generateId('img'),
          dataUrl,
          caption: file.name.replace(/\.[^.]+$/, '').replaceAll(/[-_]+/g, ' '),
          angle: 'Front',
          source: 'uploaded',
        });
      }
      setDraft((prev) => ({
        ...prev,
        finishedImages: [...prev.finishedImages, ...added],
      }));
    } catch (error) {
      setImageError(
        error instanceof Error ? error.message : 'Failed to process selected image.'
      );
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handlePickDrivePhotos = async () => {
    if (!accessToken) {return;}
    setIsProcessingImage(true);
    setImageError(null);
    try {
      const picked = await pickDriveImages(accessToken);
      if (picked.length === 0) {return;}

      const added: Array<FinishedModelImage> = [];
      for (const file of picked) {
        const blob = await downloadDriveImageAsBlob(accessToken, file.id);
        const dataUrl = await compressBlobToDataUrl(blob, 960, 0.84);
        added.push({
          id: generateId('img'),
          dataUrl,
          caption: file.name.replace(/\.[^.]+$/, '').replaceAll(/[-_]+/g, ' '),
          angle: 'Showcase',
          source: 'drive',
          driveFileId: file.id,
        });
      }
      setDraft((prev) => ({
        ...prev,
        finishedImages: [...prev.finishedImages, ...added],
      }));
    } catch (error) {
      setImageError(
        error instanceof Error
          ? error.message
          : 'Could not import selected photo from Google Drive.'
      );
    } finally {
      setIsProcessingImage(false);
    }
  };

  const updateFinishedImage = (
    idx: number,
    patch: Partial<FinishedModelImage>
  ) => {
    setDraft((prev) => ({
      ...prev,
      finishedImages: prev.finishedImages.map((img, i) =>
        i === idx ? { ...img, ...patch } : img
      ),
    }));
  };

  const promoteImageToPrimary = (idx: number) => {
    if (idx <= 0) {return;}
    setDraft((prev) => {
      const list = [...prev.finishedImages];
      const [picked] = list.splice(idx, 1);
      list.unshift(picked);
      return { ...prev, finishedImages: list };
    });
  };

  const removeFinishedImage = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      finishedImages: prev.finishedImages.filter((_, i) => i !== idx),
    }));
  };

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

  const updateStep = (idx: number, patch: Partial<GuideStep>) => {
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const addStepRow = () => {
    setDraft((prev) => ({
      ...prev,
      steps: [
        ...prev.steps,
        {
          stepNumber: prev.steps.length + 1,
          section: 'Layering',
          title: '',
          timestamp: '',
          instruction: '',
          paintsUsed: [],
          technique: '',
          thinningRatio: '',
          instructorTip: '',
        },
      ],
    }));
  };

  const removeStepRow = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps
        .filter((_, i) => i !== idx)
        .map((s, newIdx) => ({ ...s, stepNumber: newIdx + 1 })),
    }));
  };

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
          <section className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                02. Paint Colours Used *
              </h3>
              <button
                type="button"
                onClick={addPaintRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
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
                        className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-white"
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
                        className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-white"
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
                        className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-white"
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
                        className="w-9 h-8 rounded border border-slate-300 bg-white cursor-pointer p-0.5"
                      />
                      <button
                        type="button"
                        onClick={() => removePaintRow(idx)}
                        disabled={draft.paints.length <= 1}
                        aria-label={`Remove paint ${idx + 1}`}
                        className="p-2 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30"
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
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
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
                        placeholder="e.g. Power armor panels"
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Section 3: Instructor Steps */}
          <section className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                03. Step-by-Step Instructions *
              </h3>
              <button
                type="button"
                onClick={addStepRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Step
              </button>
            </div>

            {errors.steps && (
              <p className="text-xs text-red-600">{errors.steps}</p>
            )}

            <div className="space-y-4">
              {draft.steps.map((step, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-md border border-slate-200 bg-slate-50/70 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-slate-500">
                      Step {String(idx + 1).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeStepRow(idx)}
                      disabled={draft.steps.length <= 1}
                      aria-label={`Remove step ${idx + 1}`}
                      className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-4">
                      <label
                        htmlFor={`step-section-${idx}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Section
                      </label>
                      <input
                        id={`step-section-${idx}`}
                        type="text"
                        value={step.section}
                        onChange={(e) =>
                          updateStep(idx, { section: e.target.value })
                        }
                        placeholder="Armor, Metallics, Skin..."
                        className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label
                        htmlFor={`step-title-${idx}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Step Title *
                      </label>
                      <input
                        id={`step-title-${idx}`}
                        type="text"
                        value={step.title}
                        onChange={(e) =>
                          updateStep(idx, { title: e.target.value })
                        }
                        placeholder="e.g. Apply two thin coats of basecoat"
                        className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`step-time-${idx}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Timestamp
                      </label>
                      <input
                        id={`step-time-${idx}`}
                        type="text"
                        value={step.timestamp || ''}
                        onChange={(e) =>
                          updateStep(idx, { timestamp: e.target.value })
                        }
                        placeholder="03:15"
                        className="w-full px-2.5 py-1.5 text-sm font-mono rounded-md border border-slate-300 bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`step-instruction-${idx}`}
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Instruction *
                    </label>
                    <textarea
                      id={`step-instruction-${idx}`}
                      rows={2}
                      value={step.instruction}
                      onChange={(e) =>
                        updateStep(idx, { instruction: e.target.value })
                      }
                      placeholder="Describe how and where the instructor applies the paint..."
                      className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label
                        htmlFor={`step-paints-${idx}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Paints Used (comma-separated)
                      </label>
                      <input
                        id={`step-paints-${idx}`}
                        type="text"
                        value={step.paintsUsed.join(', ')}
                        onChange={(e) =>
                          updateStep(idx, {
                            paintsUsed: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="Macragge Blue, Nuln Oil"
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`step-technique-${idx}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Technique
                      </label>
                      <input
                        id={`step-technique-${idx}`}
                        type="text"
                        value={step.technique || ''}
                        onChange={(e) =>
                          updateStep(idx, { technique: e.target.value })
                        }
                        placeholder="Edge Highlighting, Glaze..."
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`step-thinning-${idx}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Thinning Ratio
                      </label>
                      <input
                        id={`step-thinning-${idx}`}
                        type="text"
                        value={step.thinningRatio || ''}
                        onChange={(e) =>
                          updateStep(idx, { thinningRatio: e.target.value })
                        }
                        placeholder="1:1 water"
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`step-tip-${idx}`}
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Instructor Tip (optional)
                    </label>
                    <input
                      id={`step-tip-${idx}`}
                      type="text"
                      value={step.instructorTip || ''}
                      onChange={(e) =>
                        updateStep(idx, { instructorTip: e.target.value })
                      }
                      placeholder="Specific brushstroke advice or warning from the instructor"
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Section 4: Finished Model Photos */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                04. Finished Model Photos
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={photoUploadRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleUploadPhotos}
                  className="hidden"
                  aria-label="Upload finished model photos from computer"
                />
                <button
                  type="button"
                  disabled={isProcessingImage}
                  onClick={() => photoUploadRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  {isProcessingImage ? 'Processing...' : 'Upload Photos'}
                </button>
                {accessToken && (
                  <button
                    type="button"
                    disabled={isProcessingImage}
                    onClick={handlePickDrivePhotos}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Pick from Drive
                  </button>
                )}
              </div>
            </div>

            {imageError && (
              <p className="text-xs text-red-600">{imageError}</p>
            )}

            {draft.finishedImages.length === 0 ? (
              <p className="text-xs text-slate-500">
                No finished model images attached yet. Videos analyzed from
                Google Drive automatically capture finished showcase frames, and
                you can upload photos here at any time.
              </p>
            ) : (
              <div className="space-y-3">
                {draft.finishedImages.map((img, idx) => (
                  <div
                    key={img.id}
                    className="p-3 rounded-md border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row gap-3 items-start"
                  >
                    <div className="w-full sm:w-28 h-24 rounded overflow-hidden border border-slate-200 bg-slate-950 shrink-0">
                      <img
                        src={img.dataUrl}
                        alt={img.caption}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 w-full space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <div className="sm:col-span-8">
                          <label
                            htmlFor={`img-caption-${idx}`}
                            className="block text-[11px] font-medium text-slate-600 mb-0.5"
                          >
                            Caption
                          </label>
                          <input
                            id={`img-caption-${idx}`}
                            type="text"
                            value={img.caption}
                            onChange={(e) =>
                              updateFinishedImage(idx, {
                                caption: e.target.value,
                              })
                            }
                            placeholder="e.g. Finished front armor and shoulder heraldry"
                            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label
                            htmlFor={`img-angle-${idx}`}
                            className="block text-[11px] font-medium text-slate-600 mb-0.5"
                          >
                            Angle
                          </label>
                          <select
                            id={`img-angle-${idx}`}
                            value={
                              IMAGE_ANGLES.includes(img.angle || '')
                                ? img.angle
                                : 'Showcase'
                            }
                            onChange={(e) =>
                              updateFinishedImage(idx, {
                                angle: e.target.value,
                              })
                            }
                            className="w-full px-2 py-1.5 text-xs rounded-md border border-slate-300 bg-white"
                          >
                            {IMAGE_ANGLES.map((ang) => (
                              <option key={ang} value={ang}>
                                {ang}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>
                          {idx === 0
                            ? 'Primary library thumbnail'
                            : `Photo ${idx + 1}`}
                          {img.timestamp ? ` · Video ${img.timestamp}` : ''}
                        </span>
                        <div className="flex items-center gap-2">
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => promoteImageToPrimary(idx)}
                              className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline"
                            >
                              <ArrowUp className="w-3 h-3" />
                              Set Primary
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => removeFinishedImage(idx)}
                            aria-label={`Remove finished model photo ${idx + 1}`}
                            className="text-red-600 hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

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
