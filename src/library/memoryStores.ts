// In-memory adapters for tests. Several devices can share one MemoryCloud.
import type { PaintingGuide } from '../types/paintingGuide';
import { CloudError } from './ports';
import type { CloudErrorKind, CloudGuideRef, CloudStore, DeviceStore, GuideRecord } from './ports';

const copy = <T>(value: T): T => structuredClone(value);

export class MemoryDevice implements DeviceStore {
  broken = false;
  private accounts = new Map<string, Map<string, GuideRecord>>();
  private declined = new Set<string>();

  private account(id: string) {
    if (this.broken) {throw new Error('storage blocked');}
    let records = this.accounts.get(id);
    if (!records) {this.accounts.set(id, (records = new Map<string, GuideRecord>()));}
    return records;
  }
  async load(accountId: string) {
    return [...this.account(accountId).values()].map(copy);
  }
  async put(accountId: string, records: Array<GuideRecord>) {
    for (const r of records) {this.account(accountId).set(r.id, copy(r));}
  }
  async drop(accountId: string, ids: Array<string>) {
    for (const id of ids) {this.account(accountId).delete(id);}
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
    if (this.offline) {throw new CloudError('offline');}
  }
  private tick() {
    this.lastTime = Math.max(Date.now(), this.lastTime + 1);
    return new Date(this.lastTime).toISOString();
  }
  guidesOf(owner: string): Array<PaintingGuide> {
    return [...this.docs.values()].flatMap((d) => (d.owner === owner ? [d.guide] : []));
  }
  async list(accountId: string): Promise<Array<CloudGuideRef>> {
    this.check();
    this.lists += 1;
    return [...this.docs].flatMap(([id, d]) =>
      d.owner === accountId
        ? [
            {
              id,
              revision: d.revision,
              load: async () => copy({ ...d.guide, id, updatedAt: d.revision }),
            },
          ]
        : []
    );
  }
  async create(accountId: string, guide: PaintingGuide) {
    return this.write(accountId, { ...guide, finishedImages: [] }, null);
  }
  async save(accountId: string, guide: PaintingGuide, expected: string, removedPhotos: Array<string> = []) {
    if (this.photosFail) {throw new CloudError('other');}
    // As the real cloud: photos it has and this copy lacks stay, unless the owner took them off.
    const sent = new Set(guide.finishedImages.map((image) => image.id));
    const others = (this.docs.get(guide.id)?.guide.finishedImages ?? []).filter(
      (image) => !sent.has(image.id) && !removedPhotos.includes(image.id)
    );
    const revision = await this.write(accountId, { ...guide, finishedImages: [...guide.finishedImages, ...others] }, expected);
    return { revision, morePhotos: others.length > 0 };
  }
  private async write(accountId: string, guide: PaintingGuide, expected: string | null) {
    this.check();
    await this.beforeSave?.();
    const failure = this.failing.get(guide.title);
    if (failure) {throw new CloudError(failure);}
    const existing = this.docs.get(guide.id);
    if (existing && existing.owner !== accountId) {throw new CloudError('refused');}
    if ((existing?.revision ?? null) !== expected) {throw new CloudError('conflict');}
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
