import { RefreshCw } from 'lucide-react';
import type { LibraryState } from '../library/guideLibrary';

interface CloudSyncPanelProps {
  library: LibraryState;
  /** The Firebase project and Firestore database the guides go to. */
  project: string;
  database: string;
  onSync: () => void;
}

const guides = (n: number) => `${n} ${n === 1 ? 'guide' : 'guides'}`;

/**
 * Where the library is kept in the cloud and how the sync stands, in words: enough to
 * find the guides in the Firebase console and to see why one has not arrived.
 */
export function CloudSyncPanel({ library, project, database, onSync }: CloudSyncPanelProps) {
  const { usesCloud, syncing, unsyncedCount, syncProblem, cloudLeavesOut, partlySynced } = library;
  const inCloud = library.guides.length - unsyncedCount;
  return (
    <section aria-labelledby="cloud-sync-title" className="stand space-y-3 rounded-md bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id="cloud-sync-title" className="text-lg font-bold text-slate-900">
          Cloud sync
        </h2>
        {usesCloud && (
          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            className="press inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 bg-surface px-3.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`size-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {syncing ? 'Syncing…' : 'Sync now'}
          </button>
        )}
      </div>

      {!usesCloud ? (
        <p className="max-w-2xl text-sm leading-relaxed text-slate-700">
          Nobody is signed in, so guides are kept in this browser only and nothing is sent to the cloud. Sign in with
          Google, in the sidebar, to keep them in your account.
        </p>
      ) : (
        <>
          <p role="status" className="text-sm text-slate-900">
            {unsyncedCount === 0
              ? `All ${guides(library.guides.length)} are in the cloud.`
              : `${guides(Math.max(0, inCloud))} in the cloud, ${unsyncedCount} still to go${syncing ? ': sending now, one at a time with its photos' : ''}.`}
          </p>
          {syncProblem && (
            <p role="alert" className="max-w-2xl text-sm text-amber-900">
              {syncProblem}
            </p>
          )}
          {partlySynced.length > 0 && (
            <p className="max-w-2xl text-sm text-slate-700">
              {guides(partlySynced.length)} {partlySynced.length === 1 ? 'has' : 'have'} more than the cloud holds (very long text, or photos past its
              limits): the rest is kept in this browser.
            </p>
          )}
          <dl className="grid max-w-2xl grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-slate-600">Project</dt>
            <dd className="break-all font-mono text-xs leading-5 text-slate-900">{project}</dd>
            <dt className="text-slate-600">Database</dt>
            <dd className="break-all font-mono text-xs leading-5 text-slate-900">{database}</dd>
            <dt className="text-slate-600">Collection</dt>
            <dd className="font-mono text-xs leading-5 text-slate-900">paintingGuides</dd>
          </dl>
          <p className="max-w-2xl text-[13px] leading-relaxed text-slate-600">
            In the Firebase console, open Firestore and choose this database from the list at the top of the page. It is
            not the one called “(default)”, which stays empty.
          </p>
          {(cloudLeavesOut || /security rules/.test(syncProblem ?? '')) && (
            <div className="max-w-2xl rounded-md border border-amber-300 bg-amber-50 p-3 text-[13px] leading-relaxed text-amber-950">
              <p className="font-semibold">The cloud’s security rules are older than this app.</p>
              <p className="mt-1">
                {cloudLeavesOut
                  ? `Guides still sync, but ${cloudLeavesOut} stay in this browser. `
                  : ''}
                To put it right: in the Firebase console open Firestore, choose the database above, open Rules, replace
                what is there with the file <span className="font-mono text-xs">firestore.rules</span> from the app’s
                folder, and press Publish. Then press Sync now.
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
