import { AlertCircle, ExternalLink } from 'lucide-react';

interface DriveErrorPanelProps {
  error: string;
  onChooseFolder: () => void;
  onSignInAgain: () => void;
  /** Left out when there is no folder to scan again. */
  onRetry?: () => void;
}

export function DriveErrorPanel({
  error,
  onChooseFolder,
  onSignInAgain,
  onRetry,
}: DriveErrorPanelProps) {
  const isDriveApiDisabled =
    error.includes('drive.googleapis.com') ||
      error.includes('accessNotConfigured');

  return (
    <div className="p-6 flex items-start gap-3 text-sm text-red-800 bg-red-50/70">
      <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
      <div className="flex-1 space-y-2">
        <p className="font-semibold">
          {isDriveApiDisabled
            ? 'Google Drive API needs to be enabled in your Google Cloud project'
            : 'Unable to scan Google Drive folder'}
        </p>
        <p className="text-xs text-red-700 leading-relaxed break-words">
          {error}
        </p>
        {isDriveApiDisabled && (
          <div className="p-3 rounded-md bg-white border border-red-200 text-xs text-slate-700 space-y-2">
            <p className="font-semibold text-slate-900">
              One-time setup (takes ~1 minute):
            </p>
            <p>
              Open both links below, click <strong>Enable</strong>, wait
              about 30 seconds for Google to activate them, then click{' '}
              <strong>Retry</strong>:
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href="https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=168273700045"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md"
              >
                <span>1. Enable Google Drive API</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href="https://console.developers.google.com/apis/api/picker.googleapis.com/overview?project=168273700045"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md"
              >
                <span>2. Enable Google Picker API</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
        <div className="pt-1 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onChooseFolder}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md"
          >
            Choose Painting Folder
          </button>
          <button
            type="button"
            onClick={() => onSignInAgain()}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Re-sign in
          </button>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-3 py-1.5 text-xs font-semibold text-red-800 bg-white border border-red-300 rounded-md hover:bg-red-50"
            >
              Retry Scan
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
