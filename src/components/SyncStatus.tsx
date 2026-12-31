import { AlertCircle, CheckCircle2, CloudUpload, HardDrive, RefreshCw } from 'lucide-react';
import type { LibraryState } from '../library/guideLibrary';

interface SyncStatusProps {
  library: LibraryState;
  onRetry: () => void;
}

const guides = (n: number) => `${n} ${n === 1 ? 'guide' : 'guides'}`;

function describe(library: LibraryState): {
  label: string;
  detail?: string;
  icon: typeof AlertCircle;
  tone: string;
} {
  const { unsyncedCount, partlySynced, syncProblem } = library;
  if (!library.open) {return { label: 'Opening library…', icon: RefreshCw, tone: 'text-slate-500' };}
  if (!library.keptOnDevice) {
    return {
      label: 'Not saved in this browser',
      detail: `This browser is blocking storage, so guides are lost on reload unless they reach the cloud.${
        unsyncedCount > 0 ? ` ${guides(unsyncedCount)} not in the cloud yet.` : ''
      }`,
      icon: AlertCircle,
      tone: 'text-red-700',
    };
  }
  if (!library.usesCloud) {
    return {
      label: 'Only in this browser',
      detail: 'Sign in to keep your guides in the cloud.',
      icon: HardDrive,
      tone: 'text-slate-600',
    };
  }
  if (library.syncing) {
    return {
      // The number goes down as guides arrive, so a long first upload is seen to be moving.
      label: unsyncedCount > 0 ? `Syncing… ${guides(unsyncedCount)} to go` : 'Syncing…',
      detail: `${syncProblem ? `${syncProblem} ` : ''}Guides go to the cloud one at a time, each with its photos. They are safe in this browser meanwhile.`,
      icon: RefreshCw,
      tone: 'text-slate-500',
    };
  }
  if (unsyncedCount > 0) {
    return {
      label: `${guides(unsyncedCount)} not synced yet`,
      detail: `${syncProblem ? `${syncProblem} ` : ''}Your changes are saved in this browser. Tap to try again.`,
      icon: CloudUpload,
      tone: 'text-amber-800',
    };
  }
  if (syncProblem) {
    return {
      label: 'Could not check the cloud',
      detail: `${syncProblem} Tap to try again.`,
      icon: AlertCircle,
      tone: 'text-amber-800',
    };
  }
  if (partlySynced.length > 0) {
    return {
      label: `${guides(partlySynced.length)} too big for the cloud`,
      detail: `Only in this browser: ${partlySynced
        .map((g) => `${g.missing.join(', ')} of "${g.title}"`)
        .join('; ')}`,
      icon: AlertCircle,
      tone: 'text-amber-800',
    };
  }
  if (library.cloudLeavesOut) {
    return {
      label: 'Synced, but not everything',
      detail: `The cloud would not take ${library.cloudLeavesOut}: its security rules are older than this app. They are kept in this browser. Backups says how to put it right.`,
      icon: AlertCircle,
      tone: 'text-amber-800',
    };
  }
  return { label: 'All synced', icon: CheckCircle2, tone: 'text-slate-500' };
}

/** Always visible, so an unsynced guide can't go unnoticed. */
export function SyncStatus({ library, onRetry }: SyncStatusProps) {
  const { label, detail, icon: Icon, tone } = describe(library);
  return (
    <button
      type="button"
      onClick={onRetry}
      disabled={!library.usesCloud || library.syncing}
      title={detail}
      aria-label={detail ? `${label}. ${detail}` : label}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link ${tone}`}
    >
      <Icon
        className={`w-4 h-4 shrink-0 ${library.syncing ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      {/* Read out at every width: on a narrow screen only the icon is shown, not hidden from a screen reader. */}
      <span role="status" className="sr-only sm:not-sr-only">
        {label}
      </span>
    </button>
  );
}
