// In-memory adapters for tests. Several devices can share one MemoryCloud.
import type { PaintingGuide } from '../types/paintingGuide';
import {
  CloudError,
  type CloudErrorKind,
  type CloudGuideRef,
  type CloudStore,
  type DeviceStore,
  type GuideRecord,
} from './ports';

const copy = <T>(value: T): T => structuredClone(value);

export class MemoryDevice implements DeviceStore {
  broken = false;
  private accounts = new Map<string, Map<string, GuideRecord>>();
  private declined = new Set<string>();

  private account(id: string) {
    if (this.broken) throw new Error('storage blocked');
    let records = this.accounts.get(id);
    if (!records) this.accounts.set(id, (records = new Map()));
    return records;
  }
  async load(accountId: string) {
    return [...this.account(accountId).values()].map(copy);
  }
  async put(accountId: string, records: GuideRecord[]) {
    for (const r of records) this.account(accountId).set(r.id, copy(r));
  }
  async drop(accountId: string, ids: string[]) {
    for (const id of ids) this.account(accountId).delete(id);
  }
  async hasDeclinedClaim(accountId: string) {
    return this.declined.has(accountId);
  }
  async declineClaim(accountId: string) {
    this.declined.add(accountId);
  }
}

export class MemoryCloud implements CloudStore {
  offline = false;
  /** Guide titles the cloud fails to save, and how. */
  failing = new Map<string, CloudErrorKind>();
  /** Runs before each save takes effect, to interleave other events. */
  beforeSave: (() => void | Promise<void>) | null = null;
  /** Makes every write after the first creation fail. */
  photosFail = false;
  saves = 0;
  lists = 0;
  private docs = new Map<string, { owner: string; guide: PaintingGuide; revision: string }>();
  private lastTime = 0;

  private check() {
    if (this.offline) throw new CloudError('offline');
  }
  private tick() {
    this.lastTime = Math.max(Date.now(), this.lastTime + 1);
    return new Date(this.lastTime).toISOString();
  }
  guidesOf(owner: string): PaintingGuide[] {
    return [...this.docs.values()].filter((d) => d.owner === owner).map((d) => d.guide);
  }
  async list(accountId: string): Promise<CloudGuideRef[]> {
    this.check();
    this.lists += 1;
    return [...this.docs]
      .filter(([, d]) => d.owner === accountId)
      .map(([id, d]) => ({
        id,
        revision: d.revision,
        load: async () => copy({ ...d.guide, id, updatedAt: d.revision }),
      }));
  }
  async create(accountId: string, guide: PaintingGuide) {
    return this.write(accountId, { ...guide, finishedImages: [] }, null);
  }
  async save(accountId: string, guide: PaintingGuide, expected: string) {
    if (this.photosFail) throw new CloudError('other');
    return this.write(accountId, guide, expected);
  }
  private async write(accountId: string, guide: PaintingGuide, expected: string | null) {
    this.check();
    await this.beforeSave?.();
    const failure = this.failing.get(guide.title);
    if (failure) throw new CloudError(failure);
    const existing = this.docs.get(guide.id);
    if (existing && existing.owner !== accountId) throw new CloudError('refused');
    if ((existing?.revision ?? null) !== expected) throw new CloudError('conflict');
    this.saves += 1;
    const revision = this.tick();
    this.docs.set(guide.id, { owner: accountId, guide: copy(guide), revision });
    return revision;
  }
  async remove(accountId: string, guideId: string, expected: string) {
    this.check();
    const existing = this.docs.get(guideId);
    if (existing?.owner !== accountId || existing.revision !== expected) {
      throw new CloudError('conflict');
    }
    this.docs.delete(guideId);
  }
}
