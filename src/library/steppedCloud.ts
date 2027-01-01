// KEEP IN STEP: this mirrors firestoreCloud.ts, request for request. When that file changes
// what it reads, writes or deletes, or the order, change this one in the same commit: a
// difference between the two is a hole in what the every-refusal test proves.
// A cloud for tests that works in the same small steps as the real one over Firestore:
// a guide's document and each photo's document read, written and deleted one request at
// a time, in the same order. Any one of those requests can be made to fail, either
// refused outright or done by the cloud with the answer never reaching the device. It
// exists to show that no such failure, wherever it falls, costs a device a photo.
import type { PaintingGuide } from '../types/paintingGuide';
import { CloudError } from './ports';
import type { CloudGuideRef, CloudStore, SaveResult } from './ports';

type Photo = PaintingGuide['finishedImages'][number];
const copy = <T>(value: T): T => structuredClone(value);

/** What every device's cloud talks to. */
export class SteppedServer {
  guides = new Map<string, { owner: string; words: PaintingGuide; revision: string }>();
  photos = new Map<string, Map<string, { photo: Photo; order: number }>>();
  private lastTime = 0;
  tick(): string {
    this.lastTime = Math.max(Date.now(), this.lastTime + 1);
    return new Date(this.lastTime).toISOString();
  }
  /** The photo ids the cloud holds for a guide, in order. */
  photoIds(guideId: string): Array<string> {
    return [...(this.photos.get(guideId) ?? new Map<string, { order: number }>())].sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
  }
}

/**
 * How a request fails. `refused`: nothing is done. `answer-lost`: the cloud does it and
 * the device is never told. `lands-late`: the device gives up, and the cloud does it
 * afterwards, when `deliverLate` is called: what Firestore's own client did with a write
 * refused for the cloud's limit, which is how a morning's save went through at midnight.
 */
export type FaultKind = 'refused' | 'answer-lost' | 'lands-late';

/**
 * One device's connection to the server. `failAt` is which of its requests fails,
 * counting from 1; `requests` says how many it has made, so a test can first count a
 * scenario's requests and then fail each in turn.
 */
export class SteppedCloud implements CloudStore {
  requests = 0;
  failAt: number | null = null;
  /** True: that request and every one after it fails, as when the cloud stays at its limit. False: that one only. */
  failOnwards = false;
  fault: FaultKind = 'refused';
  /** As the real one: the photos each guide was last known to have in the cloud, and at which revision. */
  private known = new Map<string, { revision: string; mark: string }>();

  constructor(private readonly server: SteppedServer) {}

  /** One request. A refused one does nothing; one whose answer is lost is done all the same. */
  private request<T>(work: () => T): T {
    this.requests += 1;
    const fails = this.failAt !== null && (this.failOnwards ? this.requests >= this.failAt : this.requests === this.failAt);
    if (!fails) {return work();}
    if (this.fault === 'refused') {throw new CloudError('quota');}
    if (this.fault === 'lands-late') {
      this.late.push(() => {
        work();
      });
      throw new CloudError('slow');
    }
    work();
    throw new CloudError('slow');
  }

  private late: Array<() => void> = [];
  /** The cloud now does what it was asked earlier and never did. A request it would refuse by then is dropped. */
  deliverLate(): void {
    for (const work of this.late.splice(0)) {
      try {
        work();
      } catch {
        // Refused now: as the real cloud would.
      }
    }
  }

  private mark = (guide: PaintingGuide) => JSON.stringify(guide.finishedImages.map((image) => [image.id, image.caption, image.dataUrl.length]));

  private revisionOf(id: string): string {
    return this.request(() => this.server.guides.get(id)?.revision ?? '');
  }

  private photosOf(guideId: string): Map<string, { photo: Photo; order: number }> {
    return this.request(() => new Map(this.server.photos.get(guideId)));
  }

  async list(accountId: string): Promise<Array<CloudGuideRef>> {
    const found = this.request(() => [...this.server.guides].flatMap(([id, doc]) => (doc.owner === accountId ? [{ id, doc: copy(doc) }] : [])));
    return found.map(({ id, doc }) => ({
      id,
      revision: doc.revision,
      load: async () => {
        const photos = [...this.photosOf(id)].sort((a, b) => a[1].order - b[1].order).map(([photoId, held]) => ({ ...copy(held.photo), id: photoId }));
        const guide = { ...doc.words, id, finishedImages: photos, updatedAt: doc.revision };
        this.known.set(id, { revision: doc.revision, mark: this.mark(guide) });
        return guide;
      },
    }));
  }

  async create(accountId: string, guide: PaintingGuide): Promise<string> {
    try {
      this.request(() => {
        if (this.server.guides.has(guide.id)) {throw new CloudError('refused');}
        this.server.guides.set(guide.id, { owner: accountId, words: copy({ ...guide, finishedImages: [] }), revision: this.server.tick() });
      });
    } catch (error) {
      if (!(error instanceof CloudError) || error.kind !== 'refused') {throw error;}
      // Readable means it is already in this account.
      this.request(() => this.server.guides.get(guide.id));
      throw new CloudError('conflict');
    }
    return this.revisionOf(guide.id);
  }

  async save(accountId: string, guide: PaintingGuide, expected: string, removedPhotos: Array<string> = []): Promise<SaveResult> {
    let morePhotos = false;
    const known = this.known.get(guide.id);
    if (removedPhotos.length > 0 || !(known && known.revision === expected && known.mark === this.mark(guide))) {
      if (this.revisionOf(guide.id) !== expected) {throw new CloudError('conflict');}
      this.known.delete(guide.id);
      const existing = this.photosOf(guide.id);
      for (const [order, photo] of guide.finishedImages.entries()) {
        const old = existing.get(photo.id);
        if (old) {
          if (old.order !== order || old.photo.caption !== photo.caption) {
            this.request(() => this.server.photos.get(guide.id)?.set(photo.id, { photo: { ...old.photo, caption: photo.caption }, order }));
          }
          continue;
        }
        this.request(() => {
          // The rules refuse a photo whose guide is not there.
          if (this.server.guides.get(guide.id)?.owner !== accountId) {throw new CloudError('refused');}
          const held = this.server.photos.get(guide.id) ?? new Map<string, { photo: Photo; order: number }>();
          held.set(photo.id, { photo: copy(photo), order });
          this.server.photos.set(guide.id, held);
        });
      }
      const kept = new Set(guide.finishedImages.map((photo) => photo.id));
      const others = [...existing.keys()].filter((id) => !kept.has(id));
      for (const id of others.filter((each) => removedPhotos.includes(each))) {
        this.request(() => this.server.photos.get(guide.id)?.delete(id));
      }
      morePhotos = others.some((id) => !removedPhotos.includes(id));
    }
    // The transaction: refused as a whole, or done as a whole.
    this.request(() => {
      const doc = this.server.guides.get(guide.id);
      if (!doc || doc.revision !== expected) {throw new CloudError('conflict');}
      this.server.guides.set(guide.id, { owner: doc.owner, words: copy({ ...guide, finishedImages: [] }), revision: this.server.tick() });
    });
    const revision = this.revisionOf(guide.id);
    if (!morePhotos) {this.known.set(guide.id, { revision, mark: this.mark(guide) });}
    return { revision, morePhotos };
  }

  async remove(accountId: string, guideId: string, expected: string): Promise<void> {
    if (this.revisionOf(guideId) !== expected) {throw new CloudError('conflict');}
    this.known.delete(guideId);
    const photoIds = [...this.photosOf(guideId).keys()];
    const targets: Array<string | null> = [...photoIds, null];
    // A few documents to a request, the photos before the guide.
    for (let start = 0; start < targets.length; start += 8) {
      this.request(() => {
        for (const target of targets.slice(start, start + 8)) {
          if (target === null) {
            if (this.server.guides.get(guideId)?.owner === accountId) {this.server.guides.delete(guideId);}
            this.server.photos.delete(guideId);
          } else {
            this.server.photos.get(guideId)?.delete(target);
          }
        }
      });
    }
  }
}
