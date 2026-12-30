import { useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, X } from 'lucide-react';
import type { PaintingGuide } from '../types/paintingGuide';
import { validateGuide } from '../utils/guideDb';
import { createDraftGuide } from './guideEditor/draftGuide';
import { NotesSection } from './guideEditor/NotesSection';
import { OverviewSection } from './guideEditor/OverviewSection';
import { PaintsSection } from './guideEditor/PaintsSection';
import { PhotosSection } from './guideEditor/PhotosSection';
import { StepsSection } from './guideEditor/StepsSection';

interface GuideEditorModalProps {
  initialGuide?: PaintingGuide | null;
  accessToken?: string | null;
  onSave: (guide: PaintingGuide) => void;
  onClose: () => void;
}

export function GuideEditorModal({
  initialGuide,
  accessToken,
  onSave,
  onClose,
}: GuideEditorModalProps) {
  const [draft, setDraft] = useState<PaintingGuide>(() =>
    createDraftGuide(initialGuide)
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const validation = validateGuide(draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    onSave(draft);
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

          <OverviewSection draft={draft} setDraft={setDraft} errors={errors} />

          <PaintsSection draft={draft} setDraft={setDraft} errors={errors} />

          <StepsSection draft={draft} setDraft={setDraft} errors={errors} />

          <PhotosSection draft={draft} setDraft={setDraft} errors={errors} accessToken={accessToken} />

          <NotesSection draft={draft} setDraft={setDraft} errors={errors} />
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
