import type { PaintingGuide } from '../types/paintingGuide';

/** What this device knows about one guide, including one deleted but not yet removed from the cloud. */
export interface GuideRecord {
  id: string;
  /** null once the guide has been deleted here. */
  guide: PaintingGuide | null;
  deletedAt?: string;
  /** True while the latest edit or deletion exists only on this device. */
  unsynced: boolean;
  /** The cloud copy's upload time when this device last matched it; null if it never has. */
  revision: string | null;
  /**
   * Photos the owner took off this guide on this device, not yet taken out of the cloud.
   * Only these are ever deleted there: a photo the cloud has and this copy lacks is
   * otherwise one this device never fetched, not one to delete.
   */
  removedPhotos?: Array<string>;
}

export interface CloudGuideRef {
  id: string;
  /** ISO time at which the cloud received this version. */
  revision: string;
  load(): Promise<PaintingGuide>;
}

/**
 * Seam: the copy that syncs between a person's devices. Guides passed in must
 * already be cut down with toCloudForm().
 */
export interface CloudStore {
  /** Every guide in the account. Must fail rather than return a partial or cached list. */
  list(accountId: string): Promise<Array<CloudGuideRef>>;
  /**
   * Adds a guide without its photos and returns its revision. Photos follow with
   * save(), so an interrupted upload is never mistaken for a finished one. Fails
   * with a 'conflict' if this account already has the guide, or 'refused' if the
   * id can't be used.
   */
  create(accountId: string, guide: PaintingGuide): Promise<string>;
  /**
   * Replaces a guide's words, adds the photos the cloud lacks, and returns the new
   * revision. No photo is deleted from the cloud but those named in `removedPhotos`:
   * the ones the owner took off the guide. Fails with a 'conflict' when the cloud copy
   * is not at `expected`.
   */
  save(accountId: string, guide: PaintingGuide, expected: string, removedPhotos?: Array<string>): Promise<SaveResult>;
  /** Fails with a 'conflict' when the cloud copy is not at `expected`. */
  remove(accountId: string, guideId: string, expected: string): Promise<void>;
  /**
   * What the cloud would not take of the guides sent to it, in words ("painting progress and
   * collections"), when its rules are older than the app. Those stay on the device.
   */
  leftOut?(): string | null;
}

/** What a save left in the cloud. */
export interface SaveResult {
  revision: string;
  /** True when the cloud holds photos of this guide that the copy sent did not have. */
  morePhotos: boolean;
}

/** `slow`: the cloud did not answer in time. */
export type CloudErrorKind = 'conflict' | 'refused' | 'quota' | 'offline' | 'slow' | 'other';

export class CloudError extends Error {
  constructor(
    readonly kind: CloudErrorKind,
    message: string = kind
  ) {
    super(message);
    this.name = 'CloudError';
  }
}

/** The account key for guides in this browser that belong to nobody yet. */
export const UNCLAIMED = '';

/** Seam: storage on this device, kept separately for each account. */
export interface DeviceStore {
  load(accountId: string): Promise<Array<GuideRecord>>;
  put(accountId: string, records: Array<GuideRecord>): Promise<void>;
  drop(accountId: string, ids: Array<string>): Promise<void>;
  /** Whether this account has already declined the unclaimed guides. */
  hasDeclinedClaim(accountId: string): Promise<boolean>;
  declineClaim(accountId: string): Promise<void>;
}

/** Seam: re-encodes a photo to at most `maxChars` characters, or returns null if it can't. */
export type ShrinkPhoto = (dataUrl: string, maxChars: number) => Promise<string | null>;
