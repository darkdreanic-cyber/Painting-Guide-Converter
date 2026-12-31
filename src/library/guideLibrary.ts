// One person's guide library: the only place that decides which copy of a guide
// wins, what has been deleted, and what still has to reach the cloud.
import type { PaintingGuide } from '../types/paintingGuide';
import { DATABASE_SCHEMA_VERSION, generateId } from '../utils/guideDb';
import { cleanGuide } from './cleanGuide';
import { MAX_PHOTO_CHARS, sameContent, toCloudForm, withLocalExtras } from './cloudForm';
import type { CloudForm } from './cloudForm';
import { nextDailyReset } from '../services/geminiModels';
import { aboutWhen } from '../utils/schedule';
import { CloudError, UNCLAIMED } from './ports';
import type { CloudGuideRef, CloudStore, DeviceStore, GuideRecord, ShrinkPhoto } from './ports';

export interface PartlySyncedGuide {
  id: string;
  title: string;
  /** What only this device has, e.g. ["5 paints"]. */
  missing: Array<string>;
}

export interface LibraryState {
  open: boolean;
  /** Newest edit first. */
  guides: Array<PaintingGuide>;
  /** Guides in this browser that belong to nobody and this person hasn't been asked about. */
  unclaimedCount: number;
  /** False when nobody is signed in, so guides stay on this device. */
  usesCloud: boolean;
  syncing: boolean;
  unsyncedCount: number;
  partlySynced: Array<PartlySyncedGuide>;
  /** Why the last sync didn't finish. */
  syncProblem: string | null;
  /**
   * What the cloud will not take of any guide ("painting progress and collections"), because its
   * rules are older than the app. Those stay in this browser; null when it takes everything.
   */
  cloudLeavesOut: string | null;
  /** False when the browser refuses to store guides, so they vanish on reload. */
  keptOnDevice: boolean;
}

export interface RestoreResult {
  added: number;
  updated: number;
  kept: number;
  /** Entries that weren't usable guides. */
  skipped: number;
}

export interface GuideLibrary {
  /** Opens the library of an account, or the unclaimed one when null. */
  open(accountId: string | null): Promise<void>;
  close(): void;
  getState(): LibraryState;
  subscribe(listener: () => void): () => void;
  /** Saves an edit or a new guide and returns it as stored. Uploading happens afterwards. */
  save(guide: PaintingGuide): PaintingGuide;
  remove(guideId: string): void;
  /** Told that the setting for photos kept in Drive changed: guides with such photos are sent again, in their new form. */
  photoPolicyChanged(): void;
  /** Deletes every guide in the open library, here and (once synced) on every device. Returns how many. */
  removeAll(): number;
  /** The whole library as the text of a library backup. */
  makeBackup(): string;
  /**
   * Adds missing guides and updates older ones; newer guides are left alone. With
   * `lostPhotos`, a newer guide is also given back any photo the backup holds and it lacks:
   * for getting back photos a sync cost. Not the usual way, because it also brings back
   * photos the owner took off since the backup was made.
   */
  restore(backup: unknown, options?: { lostPhotos?: boolean }): RestoreResult;
  /** Moves the unclaimed guides into the open library. */
  claim(): Promise<void>;
  /** Leaves them for someone else, and stops asking this person. */
  declineClaim(): Promise<void>;
  /**
   * Checks the cloud and retries anything unsynced. Resolves when finished. `asked`: the
   * owner asked for it by hand, so it is tried even while the cloud is being left alone
   * after saying it had reached its limit.
   */
  sync(asked?: boolean): Promise<void>;
}

const CLOSED: LibraryState = {
  open: false,
  guides: [],
  unclaimedCount: 0,
  usesCloud: false,
  syncing: false,
  cloudLeavesOut: null,
  unsyncedCount: 0,
  partlySynced: [],
  syncProblem: null,
  keptOnDevice: true,
};

const MAX_PASSES = 5;

const isNewer = (a: string, b: string) => Date.parse(a) > Date.parse(b);

/** How many guides are fetched at the same time when a device has many to catch up on. */
const DOWNLOADS_AT_ONCE = 4;

/**
 * Whether two stored values are the same, as they would be written to the device: a
 * field left undefined is the same as one left out. Stops at the first difference and
 * copies nothing, where writing both out as text to compare them copied every photo.
 */
export function sameStored(a: unknown, b: unknown): boolean {
  if (a === b) {return true;}
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {return false;}
  if (Array.isArray(a) !== Array.isArray(b)) {return false;}
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => sameStored(item ?? null, b[i] ?? null));
  }
  const [left, right] = [new Map(Object.entries(a)), new Map(Object.entries(b))];
  for (const key of new Set([...left.keys(), ...right.keys()])) {
    if (!sameStored(left.get(key), right.get(key))) {return false;}
  }
  return true;
}

/**
 * The order guides are dealt with in a pass: those to send before those to delete. After
 * "Delete all guides" there can be hundreds to clear from the cloud, and a guide made
 * since should not wait behind them.
 */
const uploadsFirst = (a: GuideRecord, b: GuideRecord) => Number(a.guide === null) - Number(b.guide === null);

/**
 * What to tell the owner when the cloud failed. `title`: the guide being sent or fetched
 * when it went wrong, if it was one.
 */
export function describe(err: unknown, title?: string): string {
  const kind = err instanceof CloudError ? err.kind : 'other';
  const guide = title ? `“${title.slice(0, 60)}”` : 'a guide';
  if (kind === 'offline') {return 'You appear to be offline.';}
  if (kind === 'quota') {return quotaNote(null, Date.now(), title);}
  if (kind === 'refused') {
    // The cloud says "refused" the same way whether its rules or App Check turned the app
    // away. Where its own words name App Check, that is said, with the way back; where
    // they do not, both are named, so the owner is not sent to the rules for nothing.
    return /app.?check/i.test(err instanceof Error ? err.message : '')
      ? `The cloud refused ${guide}: App Check is turning the app away. The README says how to switch its enforcement off again.`
      : `The cloud refused ${guide}. Its security rules may be older than this app, or App Check may be turning the app away: see Backups.`;
  }
  if (kind === 'slow') {return `The cloud stopped answering${title ? ` while ${guide} was being sent` : ''}. It is tried again by itself.`;}
  return 'The cloud could not be reached.';
}

/**
 * What is said when the cloud will take no more today. `again`: when it is next tried
 * without being asked (epoch ms), or null when that is not known.
 */
export function quotaNote(again: number | null, now = Date.now(), title?: string): string {
  const when = again === null ? 'about midnight Pacific time' : aboutWhen(again, now);
  return title
    ? `The cloud has taken all it will for today, so “${title.slice(0, 60)}” has not been sent. Nothing is lost: it stays on this device and goes up by itself when the cloud takes guides again, ${when}.`
    : `The cloud has taken all it will for today. Nothing is lost: guides not yet sent stay on this device, and go up by themselves when it takes them again, ${when}.`;
}

/** Google's day begins at midnight, Pacific time. A few minutes are left for it to notice. */
const AFTER_RESET_MS = 5 * 60_000;

interface Dependencies {
  device: DeviceStore;
  cloud: CloudStore;
  /** Without it, photos too large for the cloud stay on this device. */
  shrinkPhoto?: ShrinkPhoto;
  /**
   * True when photos that are also kept in Google Drive go to the cloud as a small
   * preview only. Asked each time, so the setting can change while the app is open.
   */
  previewsForDrivePhotos?: () => boolean;
}

/** The size of the preview kept in the cloud for a photo whose full size is in Google Drive. */
export const DRIVE_PREVIEW_CHARS = 60_000;

export function createGuideLibrary(deps: Dependencies): GuideLibrary {
  const listeners = new Set<() => void>();
  let state = CLOSED;
  let session: Session | null = null;
  /** Reopening an account must wait for what the previous session was still storing. */
  let lastWrites: Promise<void> = Promise.resolve();

  const publish = (next: LibraryState) => {
    state = next;
    for (const listener of listeners) {listener();}
  };

  const current = (): Session => {
    if (!session) {throw new Error('Sign in before changing your guide library.');}
    return session;
  };

  return {
    async open(accountId) {
      const key = accountId ?? UNCLAIMED;
      if (session?.accountId === key) {return session.ready;}
      const pendingWrites = session?.end() ?? lastWrites;
      const next: Session = new Session(key, deps, (s) => {
        if (session === next) {publish(s);}
      });
      session = next;
      return next.start(pendingWrites);
    },
    close() {
      lastWrites = session?.end() ?? lastWrites;
      session = null;
      publish(CLOSED);
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    save: (guide) => current().save(guide),
    remove: (guideId) => current().remove(guideId),
    removeAll: () => current().removeAll(),
    photoPolicyChanged: () => current().photoPolicyChanged(),
    makeBackup: () => current().makeBackup(),
    restore: (backup, options) => current().restore(backup, options?.lostPhotos === true),
    claim: async () => current().claim(),
    declineClaim: async () => current().declineClaim(),
    sync: async (asked) => session?.sync(asked === true),
  };
}

/** The library while one account has it open. Records are replaced, never mutated. */
class Session {
  ready: Promise<void> = Promise.resolve();
  private records = new Map<string, GuideRecord>();
  private unclaimedCount = 0;
  private active = true;
  private loaded = false;
  private keptOnDevice = true;
  private syncProblem: string | null = null;
  private writes: Promise<void> = Promise.resolve();
  /** Counts local changes, to notice one that happens while reading the device. */
  private changes = 0;
  private wantPass = false;
  private wantFullPass = false;
  private everListed = false;
  private running: Promise<void> | null = null;
  private syncing = false;
  private shrunkPhotos = new Map<string, string>();
  /** The size each photo was last fitted to, so it is fitted once for each size asked of it. */
  private triedPhotos = new Map<string, number>();
  private cloudForms = new WeakMap<PaintingGuide, CloudForm>();
  /**
   * Until when the cloud is left alone (epoch ms), after it said it had reached its limit.
   * Every request made meanwhile would be refused, and there can be hundreds of guides
   * waiting: none is made, on a save, on coming back to the tab, or by a pass under way.
   */
  private restingUntil = 0;
  private restTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    readonly accountId: string,
    private readonly deps: Dependencies,
    private readonly publish: (state: LibraryState) => void
  ) {}

  private get usesCloud() {
    return this.accountId !== UNCLAIMED;
  }

  start(after: Promise<void>): Promise<void> {
    this.notify();
    this.ready = after.then(() => this.load());
    return this.ready;
  }

  /** Stops this session and returns when its last device writes are done. */
  end(): Promise<void> {
    this.active = false;
    clearTimeout(this.restTimer);
    return this.writes;
  }

  private async load() {
    const { device } = this.deps;
    try {
      const stored = await device.load(this.accountId);
      for (const record of stored) {
        const early = this.records.get(record.id);
        // Something saved before loading finished is newer, but still needs its history.
        this.records.set(record.id, early ? { ...early, revision: record.revision } : record);
        if (record.guide) {await this.shrinkPhotos(record.guide);}
      }
      if (this.usesCloud && !(await device.hasDeclinedClaim(this.accountId))) {
        this.unclaimedCount = (await device.load(UNCLAIMED)).filter((r) => r.guide).length;
      }
    } catch (error) {
      console.error('Could not read guides stored on this device:', error);
      this.keptOnDevice = false;
    }
    this.loaded = true;
    this.notify();
    void this.sync();
  }

  // --- Cloud form --------------------------------------------------------

  private cloudFormOf(guide: PaintingGuide): CloudForm {
    let form = this.cloudForms.get(guide);
    if (!form) {
      form = toCloudForm(guide, this.shrunkPhotos);
      this.cloudForms.set(guide, form);
    }
    return form;
  }

  /** Makes cloud-sized versions of any photos that are too large. The originals stay as they are. */
  private async shrinkPhotos(guide: PaintingGuide) {
    const { shrinkPhoto, previewsForDrivePhotos } = this.deps;
    if (!this.usesCloud || !shrinkPhoto) {return;}
    const previews = previewsForDrivePhotos?.() === true;
    for (const { id, dataUrl, driveFileId } of guide.finishedImages) {
      // A photo whose full size is in Drive needs only a preview here; any other has to fit.
      const most = previews && driveFileId ? DRIVE_PREVIEW_CHARS : MAX_PHOTO_CHARS;
      if (this.triedPhotos.get(id) === most) {continue;}
      this.triedPhotos.set(id, most);
      if (dataUrl.length <= most) {
        // No longer needed smaller: the setting was switched off, or the photo changed.
        if (this.shrunkPhotos.delete(id)) {this.cloudForms = new WeakMap();}
        continue;
      }
      const smaller = await shrinkPhoto(dataUrl, most).catch(() => null);
      if (smaller) {
        this.shrunkPhotos.set(id, smaller);
        this.cloudForms = new WeakMap();
      }
    }
  }

  /** The page closed after this guide was created in the cloud but before its photos followed. */
  private isUnfinishedUpload(here: GuideRecord, there: PaintingGuide): boolean {
    if (!here.guide || here.revision !== null || there.finishedImages.length > 0) {return false;}
    const form = this.cloudFormOf(here.guide).guide;
    // A guide made here, never seen to reach the cloud, and there without its photos, is
    // this device's own first save and nothing else: ids are made at random, so no other
    // device wrote it. Its words may differ, and its revision be later than the last edit
    // here: Firestore's client keeps a refused write waiting, and one made in the morning
    // can go through at midnight, after the guide was checked. It is never "newer".
    if (form.finishedImages.length > 0) {return true;}
    return sameContent({ ...form, finishedImages: [] }, there);
  }

  // --- Changes made here -------------------------------------------------

  save(guide: PaintingGuide): PaintingGuide {
    const before = this.records.get(guide.id);
    const now = new Date().toISOString();
    const cleaned = cleanGuide({
      ...guide,
      createdAt: before?.guide?.createdAt || guide.createdAt || now,
      updatedAt: now,
    });
    if (!cleaned) {throw new Error('A guide needs a title before it can be saved.');}
    // Photos the guide had and no longer has were taken off here, by the owner: only
    // those are ever deleted from the cloud.
    const still = new Set(cleaned.finishedImages.map((image) => image.id));
    const removedPhotos = [
      ...(before?.removedPhotos ?? []),
      ...(before?.guide?.finishedImages ?? []).map((image) => image.id),
    ].filter((id, i, all) => !still.has(id) && all.indexOf(id) === i);
    this.change([
      {
        id: cleaned.id,
        guide: cleaned,
        unsynced: true,
        revision: before?.revision ?? null,
        ...(removedPhotos.length > 0 ? { removedPhotos } : null),
      },
    ]);
    void this.requestPass(false);
    return cleaned;
  }

  photoPolicyChanged() {
    const affected = [...this.records.values()].filter((record) => record.guide?.finishedImages.some((image) => image.driveFileId));
    if (affected.length === 0) {return;}
    this.change(affected.map((record) => ({ ...record, unsynced: true })));
    void this.requestPass(false);
  }

  removeAll(): number {
    const held = [...this.records.values()].filter((record) => record.guide);
    if (held.length === 0) {return 0;}
    if (!this.usesCloud) {
      this.changes += 1;
      for (const record of held) {this.records.delete(record.id);}
      this.write(() => this.deps.device.drop(this.accountId, held.map((record) => record.id)));
    } else {
      // Each is remembered as deleted until the cloud has been told, as a single delete is.
      const deletedAt = new Date().toISOString();
      this.change(held.map((record) => ({ id: record.id, guide: null, deletedAt, unsynced: true, revision: record.revision })));
      void this.requestPass(false);
    }
    this.notify();
    return held.length;
  }

  remove(guideId: string) {
    const before = this.records.get(guideId);
    if (!before) {return;}
    if (!this.usesCloud) {
      this.forget(guideId);
    } else {
      this.change([
        {
          id: guideId,
          guide: null,
          deletedAt: new Date().toISOString(),
          unsynced: true,
          revision: before.revision,
        },
      ]);
      void this.requestPass(false);
    }
    this.notify();
  }

  makeBackup(): string {
    return JSON.stringify(
      {
        schemaVersion: DATABASE_SCHEMA_VERSION,
        updatedAt: new Date().toISOString(),
        guides: this.guides(),
      },
      null,
      2
    );
  }

  restore(backup: unknown, lostPhotos = false): RestoreResult {
    const entries = (backup as { guides?: unknown } | null)?.guides;
    if (!Array.isArray(entries)) {
      throw new Error('This file is not a library backup. Choose one saved with Download Backup.');
    }
    const result: RestoreResult = { added: 0, updated: 0, kept: 0, skipped: 0 };
    const changed = new Map<string, GuideRecord>();
    for (const entry of entries) {
      const guide = cleanGuide(entry);
      if (!guide) {
        result.skipped += 1;
        continue;
      }
      const existing = changed.get(guide.id) ?? this.records.get(guide.id);
      const next = { id: guide.id, guide, unsynced: true, revision: existing?.revision ?? null };
      if (!existing?.guide) {
        changed.set(guide.id, next);
        result.added += 1;
      } else if (
        isNewer(guide.updatedAt, existing.guide.updatedAt) &&
        !sameContent(guide, existing.guide)
      ) {
        changed.set(guide.id, next);
        result.updated += 1;
      } else {
        // A newer guide here is left as it is. When asked, any photo the backup holds and
        // the guide lacks is put back: a sync could once cost a guide its photos, and the
        // backup may be the only place they still are.
        const here = new Set(existing.guide.finishedImages.map((image) => image.id));
        const lost = lostPhotos ? guide.finishedImages.filter((image) => !here.has(image.id)) : [];
        if (lost.length > 0) {
          changed.set(guide.id, {
            ...existing,
            guide: { ...existing.guide, finishedImages: [...existing.guide.finishedImages, ...lost] },
            unsynced: true,
          });
          result.updated += 1;
        } else {
          result.kept += 1;
        }
      }
    }
    this.change([...changed.values()]);
    void this.requestPass(true);
    return result;
  }

  async claim() {
    const { device } = this.deps;
    await this.ready;
    const unclaimed = await device.load(UNCLAIMED);
    if (!this.active) {return;}

    const changed: Array<GuideRecord> = [];
    for (const { id, guide } of unclaimed) {
      if (!guide) {continue;}
      await this.shrinkPhotos(guide);
      const existing = this.records.get(id);
      if (!existing) {
        changed.push({ id, guide, unsynced: true, revision: null });
      } else if (existing.guide && sameContent(this.cloudFormOf(guide).guide, existing.guide)) {
        // The library already has it, perhaps cut down by the cloud: keep the fuller copy.
        changed.push({ ...existing, guide });
      } else if (
        isNewer(guide.updatedAt, existing.guide?.updatedAt ?? existing.deletedAt ?? guide.updatedAt)
      ) {
        changed.push({ id, guide, unsynced: true, revision: existing.revision });
      }
    }
    this.unclaimedCount = 0;
    this.change(changed);
    await this.writes;
    // Only let go of the unclaimed copies once this library has really stored them.
    if (this.keptOnDevice) {await device.drop(UNCLAIMED, unclaimed.map((r) => r.id));}
    void this.requestPass(true);
  }

  async declineClaim() {
    this.unclaimedCount = 0;
    this.notify();
    await this.deps.device.declineClaim(this.accountId);
  }

  // --- Syncing -----------------------------------------------------------

  async sync(asked = false): Promise<void> {
    // Asked for by hand: tried now, whatever the cloud last said.
    if (asked) {this.restingUntil = 0;}
    await this.requestPass(true);
    await this.writes;
  }

  private get resting() {
    return Date.now() < this.restingUntil;
  }

  /** Leaves the cloud alone until its day begins afresh, then looks again. */
  private rest(title?: string) {
    const now = Date.now();
    this.restingUntil = nextDailyReset(now) + AFTER_RESET_MS;
    this.syncProblem = quotaNote(this.restingUntil, now, title);
    clearTimeout(this.restTimer);
    this.restTimer = setTimeout(() => {
      this.restingUntil = 0;
      void this.requestPass(true);
    }, this.restingUntil - now);
    // Not kept waiting on by Node, where tests run.
    (this.restTimer as { unref?: () => void }).unref?.();
  }

  private requestPass(full: boolean): Promise<void> {
    if (!this.usesCloud || !this.active) {return Promise.resolve();}
    this.wantPass = true;
    if (full) {this.wantFullPass = true;}
    // Remembered as wanted, and made when the cloud is tried again.
    if (this.resting) {return Promise.resolve();}
    // Until the device has been read, load() will start the first pass itself.
    if (!this.loaded) {return this.ready;}
    this.syncing = true;
    // Starting a tick later means a change made meanwhile joins this run instead of starting another.
    this.running ??= Promise.resolve()
      .then(() => this.run())
      .finally(() => {
        this.running = null;
        this.syncing = false;
        this.notify();
      });
    this.notify();
    return this.running;
  }

  private async run() {
    for (let i = 0; i < MAX_PASSES && this.wantPass && this.active && !this.resting; i += 1) {
      const full = this.wantFullPass || !this.everListed;
      this.wantPass = false;
      this.wantFullPass = false;
      this.syncProblem = null;
      this.notify();
      try {
        await (full ? this.fullPass() : this.pushPass());
      } catch (error) {
        this.fail(error);
      }
    }
  }

  private fail(err: unknown, title?: string) {
    if (err instanceof CloudError && err.kind === 'conflict') {
      // Another device got there first; look again before deciding.
      this.wantPass = true;
      this.wantFullPass = true;
      return;
    }
    console.warn('Guide library sync:', title ?? '', err);
    if (err instanceof CloudError && err.kind === 'quota') {
      // What was wanted is still wanted, once the cloud takes it.
      this.wantPass = true;
      this.wantFullPass = true;
      this.rest(title);
      return;
    }
    this.syncProblem = describe(err, title);
  }

  /** Runs one step per guide, so one failure doesn't hold up the others. */
  private async forEach<T>(items: Array<T>, step: (item: T) => Promise<void>, idOf: (item: T) => string, atOnce = 1) {
    let next = 0;
    const worker = async () => {
      // Once the cloud has said it will take no more, the rest are not sent to be refused.
      while (this.active && !this.resting && next < items.length) {
        const item = items[next];
        next += 1;
        try {
          await step(item);
        } catch (error) {
          this.fail(error, this.records.get(idOf(item))?.guide?.title);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(atOnce, items.length)) }, worker));
  }

  /** Sends local changes without listing the whole cloud library again. */
  private async pushPass() {
    const waiting = [...this.records.values()].filter((r) => r.unsynced).sort(uploadsFirst);
    await this.forEach(waiting, async (record) => {
      if (record.guide) {return this.upload(record, record.revision);}
      // Whether a guide that was never confirmed is in the cloud takes a full look.
      if (record.revision === null) {throw new CloudError('conflict');}
      return this.removeFromCloud(record, record.revision);
    }, (record) => record.id);
  }

  private async fullPass() {
    await this.rereadDevice();
    const refs = await this.deps.cloud.list(this.accountId);
    if (!this.active) {return;}
    this.everListed = true;
    const inCloud = new Map(refs.map((ref) => [ref.id, ref]));
    // New work first: clearing out what was deleted can take a while, and nothing should wait behind it.
    const held = [...this.records.values()].sort(uploadsFirst).map((record) => record.id);
    await this.forEach(held, (id) => this.reconcile(this.records.get(id), inCloud.get(id)), (id) => id);
    // Guides this device has never had: only fetched, so several at a time. A device new
    // to a large library waited on them one after another.
    const known = new Set(held);
    const fresh = [...inCloud.keys()].filter((id) => !known.has(id));
    await this.forEach(fresh, (id) => this.reconcile(this.records.get(id), inCloud.get(id)), (id) => id, DOWNLOADS_AT_ONCE);
  }

  /** The rule for one guide. */
  private async reconcile(here: GuideRecord | undefined, there: CloudGuideRef | undefined) {
    if (!there) {
      if (!here) {return;}
      if (here.guide && here.unsynced) {return this.upload(here, null);}
      // Deleted on another device, or a deletion that is already done.
      this.forget(here.id);
      return;
    }
    if (!here) {return this.download(there, undefined);}

    const changedThere = there.revision !== here.revision;
    if (!here.unsynced) {
      if (changedThere) {await this.download(there, here);}
      return;
    }
    const editedAt = here.guide?.updatedAt ?? here.deletedAt ?? '';
    if (changedThere && !isNewer(editedAt, there.revision)) {return this.download(there, here);}
    return here.guide
      ? this.upload(here, there.revision)
      : this.removeFromCloud(here, there.revision);
  }

  private async download(ref: CloudGuideRef, replacing: GuideRecord | undefined) {
    const guide = await ref.load();
    if (replacing?.guide) {await this.shrinkPhotos(replacing.guide);}
    if (!this.active) {return;}
    if (this.records.get(ref.id) !== replacing) {throw new CloudError('conflict');}
    if (replacing?.guide && this.isUnfinishedUpload(replacing, guide)) {
      return this.upload(replacing, ref.revision);
    }
    // The cloud may hold a cut-down copy of what is already here; keep the fuller one.
    const local = replacing?.guide;
    const localForm = local && this.cloudFormOf(local).guide;
    const same = localForm && sameContent(localForm, guide);
    const taken = same || !local ? (local ?? guide) : withLocalExtras(guide, local);
    // Photos held here that the cloud's copy lacks are never dropped for that. They go
    // back up, so that every device has them again.
    await this.shrinkPhotos(taken);
    if (!this.active) {return;}
    if (this.records.get(ref.id) !== replacing) {throw new CloudError('conflict');}
    const inCloud = new Set(guide.finishedImages.map((image) => image.id));
    const toSend = !same && this.cloudFormOf(taken).guide.finishedImages.some((image) => !inCloud.has(image.id));
    this.change([
      {
        id: ref.id,
        guide: taken,
        unsynced: toSend,
        revision: ref.revision,
      },
    ]);
    if (toSend) {this.wantPass = true;}
  }

  private async upload(record: GuideRecord, expected: string | null) {
    const { cloud } = this.deps;
    if (!record.guide) {return;}
    await this.shrinkPhotos(record.guide);
    const form = this.cloudFormOf(record.guide).guide;
    if (expected !== null) {
      const { revision, morePhotos } = await cloud.save(this.accountId, form, expected, record.removedPhotos);
      // The cloud holds photos this copy never had: counted as behind it, so the next look fetches them.
      const sent = this.uploaded(record, morePhotos ? expected : revision, true);
      if (morePhotos && sent) {
        this.wantPass = true;
        this.wantFullPass = true;
      }
      return;
    }

    let id = record.id;
    let revision: string;
    try {
      revision = await cloud.create(this.accountId, form);
    } catch (error) {
      if (!(error instanceof CloudError && error.kind === 'refused')) {throw error;}
      // The id may belong to a guide in someone else's account (a shared backup or browser).
      id = generateId('guide');
      revision = await cloud.create(this.accountId, { ...form, id });
    }
    const hasPhotos = form.finishedImages.length > 0;
    const created = this.uploaded(record, revision, !hasPhotos, id);
    // If it was edited meanwhile, the next pass uploads the new version, photos included.
    if (hasPhotos && created) {await this.upload(created, revision);}
  }

  /**
   * Records what the cloud now holds. Returns the updated record, or null if the
   * guide was edited or deleted during the upload, which stays unsynced.
   */
  private uploaded(
    record: GuideRecord,
    revision: string,
    complete: boolean,
    id = record.id
  ): GuideRecord | null {
    const now = this.records.get(record.id);
    if (!this.active || !now) {return null;}
    const untouched = now === record;
    const next: GuideRecord = {
      ...now,
      id,
      guide: now.guide && id !== now.id ? { ...now.guide, id } : now.guide,
      unsynced: !(untouched && complete),
      revision,
      // Taken out of the cloud with this save, when it was the whole of one.
      removedPhotos: untouched && complete ? undefined : now.removedPhotos,
    };
    if (id !== record.id) {this.forget(record.id);}
    this.change([next]);
    if (!untouched) {this.wantPass = true;}
    return untouched ? next : null;
  }

  private async removeFromCloud(record: GuideRecord, expected: string) {
    await this.deps.cloud.remove(this.accountId, record.id, expected);
    if (this.active && this.records.get(record.id) === record) {this.forget(record.id);}
  }

  /** Picks up what another tab has saved for this account. */
  private async rereadDevice() {
    await this.writes;
    if (!this.keptOnDevice) {return;}
    const before = this.changes;
    const stored = await this.deps.device.load(this.accountId);
    if (!this.active || this.changes !== before) {return;}
    // Keep the objects we already hold when nothing changed.
    this.records = new Map(
      stored.map((r) => {
        const held = this.records.get(r.id);
        return [r.id, held && sameStored(held, r) ? held : r];
      })
    );
    this.notify();
  }

  // --- Records -----------------------------------------------------------

  private change(records: Array<GuideRecord>) {
    if (records.length > 0) {
      this.changes += 1;
      for (const record of records) {this.records.set(record.id, record);}
      this.write(() => this.deps.device.put(this.accountId, records));
    }
    this.notify();
  }

  private forget(id: string) {
    this.changes += 1;
    this.records.delete(id);
    this.write(() => this.deps.device.drop(this.accountId, [id]));
    this.notify();
  }

  private write(op: () => Promise<void>) {
    this.writes = this.writes.then(op).catch((error: unknown) => {
      console.error('Could not store guides on this device:', error);
      this.keptOnDevice = false;
      this.notify();
    });
  }

  private guides(): Array<PaintingGuide> {
    return [...this.records.values()]
      .flatMap((r) => (r.guide ? [r.guide] : []))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }

  private notify() {
    if (!this.active) {return;}
    const guides = this.guides();
    this.publish({
      open: this.loaded,
      guides,
      unclaimedCount: this.unclaimedCount,
      usesCloud: this.usesCloud,
      syncing: this.syncing,
      unsyncedCount: this.usesCloud
        ? [...this.records.values()].filter((r) => r.unsynced).length
        : 0,
      partlySynced: this.usesCloud
        ? guides.flatMap((g) => {
            const { missing } = this.cloudFormOf(g);
            return missing.length > 0 ? [{ id: g.id, title: g.title, missing }] : [];
          })
        : [],
      syncProblem: this.syncProblem,
      cloudLeavesOut: this.usesCloud ? (this.deps.cloud.leftOut?.() ?? null) : null,
      keptOnDevice: this.keptOnDevice,
    });
  }
}
