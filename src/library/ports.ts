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
}

export interface CloudGuideRef {
  id: string;
  /** ISO time at which the cloud received this version. */
  revision: string;
  load(): Promise<PaintingGuide>;
}

/** Seam: the copy that syncs between a person's devices. */
export interface CloudStore {
  /** Every guide in the account. Must fail rather than return a partial or cached list. */
  list(accountId: string): Promise<CloudGuideRef[]>;
  /**
   * Writes a guide and returns its new revision. Fails with a 'conflict' when the
   * cloud copy is not at `expected` (null: the guide should not exist yet).
   */
  save(accountId: string, guide: PaintingGuide, expected: string | null): Promise<string>;
  /** Fails with a 'conflict' when the cloud copy is not at `expected`. */
  remove(accountId: string, guideId: string, expected: string): Promise<void>;
}

export type CloudErrorKind = 'conflict' | 'refused' | 'quota' | 'offline' | 'other';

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
  load(accountId: string): Promise<GuideRecord[]>;
  put(accountId: string, records: GuideRecord[]): Promise<void>;
  drop(accountId: string, ids: string[]): Promise<void>;
  /** Whether this account has already declined the unclaimed guides. */
  hasDeclinedClaim(accountId: string): Promise<boolean>;
  declineClaim(accountId: string): Promise<void>;
}
