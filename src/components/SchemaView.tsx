import { useRef, useState, useMemo } from 'react';
import { CloudSyncPanel } from './CloudSyncPanel';
import type { LibraryState } from '../library/guideLibrary';
import { finishedPhotos } from '../utils/stepPhotos';
import type { PhotoDamage } from '../utils/missingPhotos';
import { CLOUD_ROOM_BYTES, photoRoom } from '../utils/photoRoom';
import { REMIND_AFTER_MS, roomTaken } from '../services/localBackups';
import type { BackupsStanding } from '../services/localBackups';
import {
  Check,
  ChevronDown,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  Upload,
  Trash2,
} from 'lucide-react';
import type { PaintingGuide } from '../types/paintingGuide';
import {
  DATABASE_SCHEMA_VERSION,
  DRIVE_DATABASE_FILENAME,
  generateSqlSchemaDdl,
  getDatabaseSchemaSpec,
} from '../utils/guideDb';

/** What Google's free plan allows Firestore to read in a day. From Google's published limits as last known to the app's authors: not checked by the app. */
const FREE_READS_A_DAY = 50_000;

interface SchemaViewProps {
  guides: Array<PaintingGuide>;
  /** How the cloud sync stands, and where the guides are kept. */
  cloud: { library: LibraryState; project: string; database: string; onSync: () => void };
  canUseDrive: boolean;
  isUsingDrive: boolean;
  onRestoreFromDrive: () => void;
  onSaveToDrive: () => void;
  onDownloadBackup: () => void;
  /** `lostPhotos`: also give a newer guide here any photo the backup has and it lacks. */
  onRestoreFromFile: (file: File, lostPhotos?: boolean) => void;
  /** Asks, then deletes every guide. */
  onDeleteAll: () => void;
  /** Photos kept at full size in Google Drive, with only previews in the app's own cloud. */
  drivePhotos: {
    on: boolean;
    /** Photos not in Drive yet. */
    toCopy: number;
    /** While copying: how many are done, of how many. */
    progress: { done: number; of: number } | null;
    problem: string | null;
    onToggle: (on: boolean) => void;
    onCopy: () => void;
    onStop: () => void;
    /** Connects Google Drive, from where the setting is. */
    onConnect: () => void;
  };
  /** Backups the app on this computer keeps by itself. Null on the site, where there is no disk to keep them on. */
  localBackups: {
    standing: BackupsStanding | null;
    working: boolean;
    onBackUp: () => void;
    onOpen: () => void;
  } | null;
  /** When a backup file was last downloaded in this browser, epoch ms; null when never. */
  downloadedAt: number | null;
  /** Putting back photos that guides have lost. */
  mend: {
    damaged: Array<PhotoDamage>;
    /** What is being done now, while something is. */
    working: string | null;
    /** What the last mending did. */
    done: string | null;
    problem: string | null;
    onRetake: () => void;
    /** Step photos an earlier retake took, which a better one may replace. 0 where there is no local model to choose with. */
    better: number;
    onRetakeBetter: () => void;
    /** Looks for the finished model at the close of each video that has no photo of it. Null where there is no local model to look. */
    onRetakeFinished: (() => void) | null;
    /** No folder of videos is remembered, so none could be opened. */
    needsFolder: boolean;
    onChooseFolder: () => void;
    onFromDrive: () => void;
    onStop: () => void;
  };
}

export function SchemaView({
  guides,
  canUseDrive,
  isUsingDrive,
  onRestoreFromDrive,
  onSaveToDrive,
  onDownloadBackup,
  onRestoreFromFile,
  onDeleteAll,
  drivePhotos,
  mend,
  localBackups,
  downloadedAt,
  cloud,
}: SchemaViewProps) {
  /** When this page was opened: the time "now" is reckoned from. */
  const [openedAt] = useState(() => Date.now());
  /** Photos the setting is meant to keep in Drive and that are not there, while nothing is copying them. */
  const notInDrive = drivePhotos.on && !drivePhotos.progress ? drivePhotos.toCopy : 0;
  const kept = localBackups?.standing ?? null;
  // On the site a backup is only ever a file downloaded by hand: said when that was long ago, or never.
  const downloadIsOld = !localBackups && guides.length > 0 && (downloadedAt === null || openedAt - downloadedAt > REMIND_AFTER_MS);
  const stepsLost = mend.damaged.reduce((sum, each) => sum + each.steps, 0);
  const withoutFinished = mend.damaged.filter((each) => each.noFinishedPhoto).length;
  const [schemaFormat, setSchemaFormat] = useState<'tables' | 'sql' | 'json'>(
    'tables'
  );
  const [copied, setCopied] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const photosInputRef = useRef<HTMLInputElement | null>(null);

  const entities = getDatabaseSchemaSpec();
  const sqlDdl = generateSqlSchemaDdl();
  const jsonSchemaPreview = JSON.stringify(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'PaintingGuideDatabase',
      version: DATABASE_SCHEMA_VERSION,
      storageFile: DRIVE_DATABASE_FILENAME,
      entities: entities.map((e) => ({
        tableName: e.tableName,
        primaryKey: e.primaryKey,
        foreignKey: e.foreignKey,
        fields: e.fields,
      })),
    },
    null,
    2
  );

  const handleCopyCode = async () => {
    const content = schemaFormat === 'sql' ? sqlDdl : jsonSchemaPreview;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  const totalPaints = guides.reduce((sum, g) => sum + g.paints.length, 0);
  const room = useMemo(() => photoRoom(guides), [guides]);
  const totalSteps = guides.reduce((sum, g) => sum + g.steps.length, 0);
  const totalImages = guides.reduce(
    (sum, g) => sum + finishedPhotos(g).length,
    0
  );

  return (
    <div className="space-y-6">
      <CloudSyncPanel {...cloud} />
      <section className="bg-surface rounded-md stand p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Guide Library Backups
            </h2>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl leading-relaxed">
              Your guide library syncs to your Google account by itself. A backup
              is a separate copy that is only read when you restore it: missing
              guides are added, and newer ones are left alone. In Google Drive it
              is saved as{' '}
              <span className="font-mono text-xs text-slate-800">
                {DRIVE_DATABASE_FILENAME}
              </span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canUseDrive && (
              <>
                <button
                  type="button"
                  onClick={onRestoreFromDrive}
                  disabled={isUsingDrive}
                  className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap press focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link disabled:opacity-50"
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  Restore from Drive
                </button>
                <button
                  type="button"
                  onClick={onSaveToDrive}
                  disabled={isUsingDrive}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-on-accent bg-accent hover:bg-accent-strong rounded-md whitespace-nowrap disabled:opacity-50"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  Back Up to Drive
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onDownloadBackup}
              className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap press focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
            >
              <Download className="w-3.5 h-3.5" />
              Download Backup
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {onRestoreFromFile(file);}
                e.target.value = '';
              }}
              className="hidden"
              aria-label="Restore a library backup file"
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap press focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
            >
              <Upload className="w-3.5 h-3.5" />
              Restore from File
            </button>
          </div>
        </div>

        {downloadIsOld && (
          <p role="status" className="border-t border-slate-200 pt-4 text-sm text-amber-900" data-backup-reminder>
            {downloadedAt === null
              ? 'No backup file has been downloaded in this browser. Download one now and keep it somewhere safe: it is the only copy that does not depend on this browser or the cloud.'
              : `The last backup file was downloaded ${Math.floor((openedAt - downloadedAt) / (24 * 60 * 60 * 1000))} days ago. Download a new one, so there is a copy that depends on neither this browser nor the cloud.`}
          </p>
        )}

        {localBackups && (
          <div role="group" aria-labelledby="local-backups-title" className="border-t border-slate-200 pt-4" data-local-backups>
            <h3 id="local-backups-title" className="text-sm font-semibold text-slate-900">Backups on this computer</h3>
            <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-slate-600">
              The whole library, photos included, is written to a file on this computer once a day while the app is open in a browser tab,
              and again before a restore, before guides are deleted and before photos are put back. The last seven are kept, and one a week
              for five weeks. They are ordinary backup files: Restore from File, or Put photos back from a backup file, reads one. They are
              on this computer only, so they would be lost with it: now and then use Download Backup and keep that file somewhere else.
            </p>
            <p className="mt-2 text-sm text-slate-800 tabular-nums" data-local-backups-standing>
              {kept === null
                ? 'Looking for backups...'
                : kept.lastAt === null
                  ? 'No backup has been made yet.'
                  : `Last backup: ${new Date(kept.lastAt).toLocaleString()}. ${kept.count} ${kept.count === 1 ? 'backup' : 'backups'}, ${roomTaken(kept.bytes)}.`}
            </p>
            {kept && <p className="mt-0.5 break-all font-mono text-[13px] text-slate-600">{kept.folder}</p>}
            {kept?.error && <p role="alert" className="mt-1 text-sm text-red-700">{kept.error}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button type="button" disabled={localBackups.working || guides.length === 0} onClick={localBackups.onBackUp} className="inline-flex min-h-11 items-center rounded-md bg-accent px-3.5 text-sm font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-60">
                {localBackups.working ? 'Backing up...' : 'Back up now'}
              </button>
              <button type="button" onClick={localBackups.onOpen} className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-3.5 text-sm font-medium text-slate-800 hover:bg-slate-50">
                Open the folder
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between" data-restore-photos>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
            Choose a backup file saved before the photos were lost. Any photo it holds that a guide here lacks is added; the guides’ words and steps are left as they are. A photo you took off on purpose since that backup comes back too.
          </p>
          <input
            ref={photosInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {onRestoreFromFile(file, true);}
              e.target.value = '';
            }}
            className="hidden"
            aria-label="Put photos back from a library backup file"
          />
          <button
            type="button"
            onClick={() => photosInputRef.current?.click()}
            className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap press focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
          >
            <Upload className="w-3.5 h-3.5" />
            Put photos back from a backup file
          </button>
        </div>

        <p className="pt-4 border-t border-slate-200 text-sm text-slate-700 tabular-nums">
          Your library holds {guides.length} {guides.length === 1 ? 'guide' : 'guides'}, {totalSteps}{' '}
          steps, {totalPaints} paint entries and {totalImages} photos.
        </p>
        {notInDrive > 0 && (
          <p role="alert" className="text-sm text-red-700 tabular-nums" data-drive-not-copied-top>
            “Keep full-size photos in Google Drive” is on, and {notInDrive.toLocaleString()} {notInDrive === 1 ? 'photo is' : 'photos are'} not in Drive.
            See Photos in Google Drive, below.
          </p>
        )}
        {room.photos > 0 && (
          <p className="text-sm text-slate-700 tabular-nums" data-photo-room>
            Your library’s photos take {roomTaken(room.deviceBytes)} on this device.
            {cloud.library.usesCloud
              ? ` In the app’s cloud they take about ${roomTaken(room.cloudBytes)}, which is ${Math.max(1, Math.round((room.cloudBytes / CLOUD_ROOM_BYTES) * 100))}% of the 1 GB its free plan allows. That is this device’s count of what it would send, and the cloud may hold more: guides deleted while it was refusing can still be whole there. The Usage page of Firestore in the Firebase console is the only true figure.${room.cloudBytes / CLOUD_ROOM_BYTES > 0.8 ? ' By this device’s count the cloud may be nearly full. As far as we know, a full cloud goes on refusing new photos day after day, so waiting would not help. The ways out are Firebase’s paid plan, or deleting guides you no longer need: their room is freed once the deletion has reached the cloud, which the sync line shows.' : ''}`
              : ''}
          </p>
        )}
        {cloud.library.usesCloud && guides.length > 0 && (
          <p className="text-sm text-slate-700 tabular-nums" data-look-cost>
            Each look at the cloud reads every guide once: {guides.length.toLocaleString()} {guides.length === 1 ? 'read' : 'reads'}. The app looks
            when it opens, when you tap to sync, and when you come back to it after a quarter of an hour away. Fetching a guide’s photos on a
            device that lacks them costs one more read for each photo. Google’s free plan allowed about{' '}
            {FREE_READS_A_DAY.toLocaleString()} reads a day when this was written, a figure nobody working on the app could confirm; at that
            figure, about {Math.floor(FREE_READS_A_DAY / guides.length).toLocaleString()} looks a day.
          </p>
        )}
        <p className="text-[13px] text-slate-600 tabular-nums" data-build-mark>Version {__BUILD_MARK__}.</p>

        <div role="group" aria-labelledby="drive-photos-title" className="border-t border-slate-200 pt-4">
          <h3 id="drive-photos-title" className="text-sm font-semibold text-slate-900">Photos in Google Drive</h3>
          <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-slate-600">
            Keeps each guide’s photos at full size in a folder in your Drive, “Brushwork Codex photos”, and only a small
            preview of each in the app’s own cloud, so a large library takes little room there. This device keeps its photos
            whole either way; another device shows the preview and fetches the full photo from Drive when Drive is connected.
          </p>
          <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-slate-900">
            <input type="checkbox" checked={drivePhotos.on} onChange={(e) => drivePhotos.onToggle(e.target.checked)} className="size-[18px] shrink-0 accent-link" />
            Keep full-size photos in Google Drive
          </label>
          {/* The setting being on is not the photos being there. Said for as long as it is so. */}
          {notInDrive > 0 && (
            <p role="alert" className="mt-1 max-w-2xl text-sm text-red-700" data-drive-not-copied>
              {notInDrive.toLocaleString()} {notInDrive === 1 ? 'photo is' : 'photos are'} not in Google Drive. This setting keeps a photo there only once
              it has been copied, and nothing is copied by itself.{' '}
              {canUseDrive ? 'Tap Copy to send them.' : 'Google Drive is not connected on this device, so none can be copied until it is.'}
            </p>
          )}
          {drivePhotos.on && (
            <div className="mt-1 flex flex-wrap items-center gap-3">
              {drivePhotos.progress ? (
                <>
                  <p role="status" className="text-sm text-slate-800 tabular-nums">
                    Copying photos to Drive: {drivePhotos.progress.done} of {drivePhotos.progress.of}
                  </p>
                  <button type="button" onClick={drivePhotos.onStop} className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-3.5 text-sm text-slate-800 hover:bg-slate-50">
                    Stop
                  </button>
                </>
              ) : !canUseDrive ? (
                <button type="button" onClick={drivePhotos.onConnect} className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-accent px-3.5 text-sm font-semibold text-on-accent hover:bg-accent-strong">
                  Connect Google Drive
                </button>
              ) : drivePhotos.toCopy > 0 ? (
                <button type="button" onClick={drivePhotos.onCopy} className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-accent px-3.5 text-sm font-semibold text-on-accent hover:bg-accent-strong">
                  <CloudUpload className="size-4" aria-hidden="true" />
                  Copy {drivePhotos.toCopy} {drivePhotos.toCopy === 1 ? 'photo' : 'photos'} to Drive
                </button>
              ) : (
                <p className="text-sm text-emerald-800">Every photo is in Drive.</p>
              )}
              {drivePhotos.problem && <p role="alert" className="basis-full text-sm text-red-700">{drivePhotos.problem}</p>}
            </div>
          )}
        </div>

        {(mend.damaged.length > 0 || mend.better > 0 || mend.done || mend.problem) && (
          <div role="group" aria-labelledby="mend-photos-title" className="border-t border-slate-200 pt-4" data-mend-photos>
            <h3 id="mend-photos-title" className="text-sm font-semibold text-slate-900">Missing photos</h3>
            {mend.damaged.length > 0 && (
              <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-slate-600 tabular-nums">
                {mend.damaged.length} {mend.damaged.length === 1 ? 'guide is' : 'guides are'} missing photos: {stepsLost} step{' '}
                {stepsLost === 1 ? 'photo' : 'photos'}, and {withoutFinished} {withoutFinished === 1 ? 'guide has' : 'guides have'} no photo of
                the finished model. Two things get them back, and both only add photos: nothing in a guide is changed or taken away, so
                either can be run more than once. Take step photos again takes each step’s photo from its video, at that step’s time.
                Put photos back from Google Drive brings back photos of the finished model, and photos you added yourself, if they were
                being copied to Drive.
              </p>
            )}
            {mend.damaged.length > 0 && (
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">
                These guides went back to how they were first written. Corrections you made to them may be gone as well as the
                photos, and a guide you had checked shows as not checked again. Neither button brings those back. A backup
                made before the loss still holds them, but Restore leaves a newer guide alone, so they have to be put right by hand.
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {mend.working ? (
                <>
                  <p role="status" className="text-sm text-slate-800">{mend.working}</p>
                  <button type="button" onClick={mend.onStop} className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-3.5 text-sm text-slate-800 hover:bg-slate-50">
                    Stop
                  </button>
                </>
              ) : (
                <>
                  {stepsLost > 0 && (
                    <button type="button" onClick={mend.onRetake} className="inline-flex min-h-11 items-center rounded-md bg-accent px-3.5 text-sm font-semibold text-on-accent hover:bg-accent-strong">
                      Take step photos again
                    </button>
                  )}
                  {mend.better > 0 && (
                    <button type="button" onClick={mend.onRetakeBetter} className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-3.5 text-sm font-medium text-slate-800 hover:bg-slate-50">
                      Take better step photos ({mend.better})
                    </button>
                  )}
                  {mend.onRetakeFinished && withoutFinished > 0 && (
                    <button type="button" onClick={mend.onRetakeFinished} className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-3.5 text-sm font-medium text-slate-800 hover:bg-slate-50">
                      Find the finished model in {withoutFinished === 1 ? 'its video' : 'the videos'}
                    </button>
                  )}
                  {mend.needsFolder && (
                    <button type="button" onClick={mend.onChooseFolder} className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-3.5 text-sm font-medium text-slate-800 hover:bg-slate-50">
                      Choose the videos’ folder
                    </button>
                  )}
                  {mend.damaged.length > 0 && (
                    canUseDrive ? (
                      <button type="button" onClick={mend.onFromDrive} className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-3.5 text-sm font-medium text-slate-800 hover:bg-slate-50">
                        Put photos back from Google Drive
                      </button>
                    ) : (
                      <p className="text-sm text-slate-700">Google Drive is not connected. Connect it in Add Videos, then come back here to put photos back from it.</p>
                    )
                  )}
                </>
              )}
              {mend.done && !mend.working && <p role="status" className="basis-full text-sm text-emerald-800">{mend.done}</p>}
              {mend.problem && <p role="alert" className="basis-full text-sm text-red-700">{mend.problem}</p>}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Start again</h3>
            <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-slate-600">
              Deletes every guide, to make them afresh. A backup file is downloaded first, so they can be brought back with
              Restore from File. Your videos and PDFs are not touched.
            </p>
          </div>
          <button
            type="button"
            onClick={onDeleteAll}
            disabled={guides.length === 0}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 self-start rounded-md border border-red-300 bg-surface px-3.5 text-sm font-medium text-red-700 whitespace-nowrap hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Delete All Guides
          </button>
        </div>
      </section>

      {/* How the data is laid out: for the curious, not for painting. */}
      <details className="group">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-md text-sm font-medium text-slate-800 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link [&::-webkit-details-marker]:hidden">
          <ChevronDown
            className="size-4 -rotate-90 transition-transform duration-200 ease-out group-open:rotate-0"
            aria-hidden="true"
          />
          Advanced: how the data is stored (version {DATABASE_SCHEMA_VERSION})
        </summary>
        <div className="pt-3">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Relational & Document Schema Reference
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Indexed on model name, game system, faction, subfaction, paint
              name, paint brand, colour family, and instructor.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-1 bg-page border border-slate-200 rounded-md gap-0.5">
              <button
                type="button"
                aria-pressed={schemaFormat === 'tables'}
                onClick={() => setSchemaFormat('tables')}
                className={`min-h-11 px-3 text-sm font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link ${
                  schemaFormat === 'tables'
                    ? 'bg-raised text-slate-900 font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Entity Tables
              </button>
              <button
                type="button"
                aria-pressed={schemaFormat === 'sql'}
                onClick={() => setSchemaFormat('sql')}
                className={`min-h-11 px-3 text-sm font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link ${
                  schemaFormat === 'sql'
                    ? 'bg-raised text-slate-900 font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                SQL DDL
              </button>
              <button
                type="button"
                aria-pressed={schemaFormat === 'json'}
                onClick={() => setSchemaFormat('json')}
                className={`min-h-11 px-3 text-sm font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link ${
                  schemaFormat === 'json'
                    ? 'bg-raised text-slate-900 font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                JSON Schema
              </button>
            </div>

            {schemaFormat !== 'tables' && (
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {schemaFormat === 'tables' ? (
          <div className="space-y-5">
            {entities.map((entity) => (
              <div
                key={entity.tableName}
                className="bg-surface rounded-md stand overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {entity.displayName}{' '}
                      <span className="font-mono text-xs font-normal text-slate-500 ml-1">
                        {entity.tableName}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {entity.description}
                    </p>
                  </div>
                  <div className="text-xs font-mono text-slate-500">
                    PK: {entity.primaryKey}
                    {entity.foreignKey ? ` · FK: ${entity.foreignKey}` : ''}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                        <th className="py-2 pl-5 pr-3">Field</th>
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3">Constraints</th>
                        <th className="py-2 pl-3 pr-5">Purpose</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {entity.fields.map((field) => (
                        <tr key={field.name} className="hover:bg-slate-50/60">
                          <td className="py-2.5 pl-5 pr-3 font-mono font-medium text-slate-900">
                            {field.name}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600">
                            {field.type}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {[
                              field.required ? 'Required' : 'Optional',
                              field.indexed ? 'Indexed' : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </td>
                          <td className="py-2.5 pl-3 pr-5 text-slate-600">
                            {field.description}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-surface text-slate-800 rounded-lg border border-slate-200 p-5 overflow-x-auto">
            <pre className="text-xs font-mono leading-relaxed">
              <code>
                {schemaFormat === 'sql' ? sqlDdl : jsonSchemaPreview}
              </code>
            </pre>
          </div>
        )}
      </section>
        </div>
      </details>
    </div>
  );
}
