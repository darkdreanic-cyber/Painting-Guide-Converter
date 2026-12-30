import { useEffect, useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import {
  getStoredGeminiKey,
  getStoredGeminiModel,
  saveGeminiSettings,
} from '../services/browserAnalysis';
import { DEFAULT_GEMINI_MODEL } from '../services/guideExtraction';

interface GeminiKeyDialogProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function GeminiKeyDialog({ open, onClose, onSaved }: GeminiKeyDialogProps) {
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(DEFAULT_GEMINI_MODEL);

  useEffect(() => {
    if (!open) {return;}
    setApiKey(getStoredGeminiKey());
    setModel(getStoredGeminiModel());
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {onClose();}
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) {return null;}

  const inputClass =
    'mt-1.5 w-full px-3 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gemini-key-dialog-title"
    >
      <form
        className="w-full max-w-md rounded-lg bg-white border border-slate-200 shadow-lg p-6"
        onSubmit={(e) => {
          e.preventDefault();
          saveGeminiSettings(apiKey, model || DEFAULT_GEMINI_MODEL);
          onSaved();
          onClose();
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 p-2 rounded-md shrink-0 bg-blue-50 text-[#1D4ED8]">
              <KeyRound className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="gemini-key-dialog-title"
                className="text-base font-semibold text-slate-900"
              >
                Gemini API key
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Videos are analysed by Gemini directly from your browser. The key
                is stored only in this browser and sent only to Google.{' '}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-[#1D4ED8] hover:underline"
                >
                  Get a key
                </a>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Gemini API key dialog"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="mt-5 block text-xs font-semibold text-slate-700">
          API key
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder="AIza..."
            className={inputClass}
          />
        </label>

        <label className="mt-4 block text-xs font-semibold text-slate-700">
          Model
          <input
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            spellCheck={false}
            placeholder={DEFAULT_GEMINI_MODEL}
            className={inputClass}
          />
        </label>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold text-white rounded-md transition-colors bg-[#1D4ED8] hover:bg-[#1E40AF]"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
