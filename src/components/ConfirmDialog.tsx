import { useEffect, useRef } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { usePresenceOpen } from './Presence';

interface ConfirmDialogProps {
  title: string;
  description: string;
  details?: Array<string>;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  isBusy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  description,
  details,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  isBusy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const open = usePresenceOpen();
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (open) {cancelBtnRef.current?.focus();}
  }, [open]);

  useEffect(() => {
    if (!open) {return;}
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, isBusy, onCancel]);

  return (
    <div
      className="fade-in-out scrim-blur fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-description"
    >
      <div className="dialog-panel stand w-full max-w-md rounded-lg bg-surface p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 p-2 rounded-md shrink-0 ${
                destructive
                  ? 'bg-red-50 text-red-700'
                  : 'bg-blue-50 text-link'
              }`}
            >
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="confirm-dialog-title"
                className="text-base font-semibold text-slate-900"
              >
                {title}
              </h2>
              <p
                id="confirm-dialog-description"
                className="mt-1.5 text-sm text-slate-600 leading-relaxed"
              >
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            aria-label="Close confirmation dialog"
            className="flex size-11 shrink-0 items-center justify-center -mt-2 -mr-2 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 press focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {details && details.length > 0 && (
          <ul className="mt-4 p-3 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1 font-mono">
            {details.map((item, idx) => (
              <li key={idx} className="truncate">
                {item}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            className="min-h-11 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 rounded-md hover:bg-slate-50 press whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isBusy}
            className={`btn-block min-h-11 px-5 text-sm font-semibold text-on-accent rounded-md whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link ${
              destructive
                ? 'bg-danger hover:bg-danger-strong'
                : 'bg-accent hover:bg-accent-strong'
            }`}
          >
            {isBusy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
