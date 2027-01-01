/// <reference types="bun" />
// The test that would have caught the lost photos. A guide is saved, edited, given a
// photo, deleted and fetched by a second device, and each of those is run again and
// again with one more of its requests to the cloud failing: refused outright, done by the
// cloud with the answer lost, or given up on and done by the cloud later. After every such failure, and after the cloud is well
// again, two things must hold: no device has lost a photo it held, and the cloud does not
// name fewer photos of a guide than a device holds.
import { expect, test } from 'bun:test';
import type { PaintingGuide } from '../types/paintingGuide';
import { cleanGuide } from './cleanGuide';
import { createGuideLibrary } from './guideLibrary';
import type { GuideLibrary } from './guideLibrary';
import { MemoryDevice } from './memoryStores';
import { SteppedCloud, SteppedServer } from './steppedCloud';
import type { FaultKind } from './steppedCloud';

const photo = (id: string) => ({ id, dataUrl: `data:image/jpeg;base64,${id}`, caption: id, source: 'uploaded' });
function guide(id: string, extra: object = {}): PaintingGuide {
  const made = cleanGuide({ id, title: id, updatedAt: '2026-01-01T00:00:00Z', ...extra });
  if (!made) {throw new Error('not a guide');}
  return made;
}
const later = (ms = 3) => new Promise((resolve) => { setTimeout(resolve, ms); });

interface World {
  server: SteppedServer;
  /** The device the thing is done on, and its connection, which is the one that fails. */
  here: GuideLibrary;
  cloud: SteppedCloud;
  /** Another device of the same person's. */
  there: GuideLibrary;
}

async function world(): Promise<World> {
  const server = new SteppedServer();
  const cloud = new SteppedCloud(server);
  const here = createGuideLibrary({ device: new MemoryDevice(), cloud });
  const there = createGuideLibrary({ device: new MemoryDevice(), cloud: new SteppedCloud(server) });
  await here.open('ann');
  await there.open('ann');
  // The first look at the cloud, which opening starts, is over before anything is counted.
  await here.sync();
  await there.sync();
  return { server, here, cloud, there };
}

const ids = (library: GuideLibrary, guideId = 'g') => library.getState().guides.find((each) => each.id === guideId)?.finishedImages.map((image) => image.id) ?? null;

interface Scenario {
  name: string;
  /** Brings both devices to where the thing starts, with nothing failing. */
  before: (w: World) => Promise<void>;
  /** The thing itself, on `here`, ending with a sync. */
  act: (w: World) => Promise<void>;
  /** Photos `here` must still hold afterwards. Null: the guide may rightly be gone. */
  mustKeep: Array<string> | null;
}

const synced = async (w: World) => {
  w.here.save(guide('g', { finishedImages: [photo('one'), photo('two'), photo('three')] }));
  await w.here.sync();
  await w.there.sync();
  await later();
};

const SCENARIOS: Array<Scenario> = [
  {
    name: 'a new guide with photos is saved',
    before: async () => {},
    act: async (w) => {
      w.here.save(guide('g', { finishedImages: [photo('one'), photo('two'), photo('three')] }));
      await w.here.sync();
    },
    mustKeep: ['one', 'two', 'three'],
  },
  {
    name: 'a new guide is saved, and checked before the cloud has it',
    before: async () => {},
    act: async (w) => {
      w.here.save(guide('g', { finishedImages: [photo('one'), photo('two'), photo('three')] }));
      await w.here.sync();
      await later();
      const [made] = w.here.getState().guides;
      w.here.save({ ...made, title: 'checked' });
      await w.here.sync();
    },
    mustKeep: ['one', 'two', 'three'],
  },
  {
    name: 'a guide both devices hold has its words changed',
    before: synced,
    act: async (w) => {
      const [held] = w.here.getState().guides;
      w.here.save({ ...held, title: 'checked' });
      await w.here.sync();
    },
    mustKeep: ['one', 'two', 'three'],
  },
  {
    name: 'a photo is added',
    before: synced,
    act: async (w) => {
      const [held] = w.here.getState().guides;
      w.here.save({ ...held, finishedImages: [...held.finishedImages, { ...photo('four'), source: 'uploaded' as const }] });
      await w.here.sync();
    },
    mustKeep: ['one', 'two', 'three', 'four'],
  },
  {
    name: 'a photo is taken off by the owner',
    before: synced,
    act: async (w) => {
      const [held] = w.here.getState().guides;
      w.here.save({ ...held, finishedImages: held.finishedImages.filter((image) => image.id !== 'two') });
      await w.here.sync();
    },
    mustKeep: ['one', 'three'],
  },
  {
    name: 'the other device changes the words while this one does too',
    before: synced,
    act: async (w) => {
      const [theirs] = w.there.getState().guides;
      w.there.save({ ...theirs, title: 'from the other device' });
      await w.there.sync();
      await later();
      const [held] = w.here.getState().guides;
      w.here.save({ ...held, title: 'from this device' });
      await w.here.sync();
    },
    mustKeep: ['one', 'two', 'three'],
  },
  {
    name: 'this device looks at the cloud after the other changed the words',
    before: async (w) => {
      await synced(w);
      const [theirs] = w.there.getState().guides;
      w.there.save({ ...theirs, title: 'from the other device' });
      await w.there.sync();
    },
    act: async (w) => {
      await w.here.sync();
    },
    mustKeep: ['one', 'two', 'three'],
  },
  {
    name: 'the guide is deleted',
    before: synced,
    act: async (w) => {
      w.here.remove('g');
      await w.here.sync();
    },
    mustKeep: null,
  },
];

/** Both devices look at the cloud until nothing is left to do. */
async function settle(w: World) {
  for (let round = 0; round < 4; round += 1) {
    // Asked for by hand, as "Tap to try again" does: a device that was refused for the
    // cloud's limit otherwise leaves it alone until the next day.
    await w.here.sync(true);
    await w.there.sync(true);
  }
}

/** Runs a scenario with its `failAt`th request failing, and says what was wrong afterwards, if anything. */
async function run(scenario: Scenario, failAt: number | null, fault: FaultKind, onwards = false): Promise<{ requests: number; wrong: Array<string> }> {
  const w = await world();
  await scenario.before(w);
  const heldBefore = ids(w.there) ?? [];
  const start = w.cloud.requests;
  w.cloud.fault = fault;
  w.cloud.failOnwards = onwards;
  w.cloud.failAt = failAt === null ? null : start + failAt;
  await scenario.act(w);
  const requests = w.cloud.requests - start;
  const wrong: Array<string> = [];
  // Straight after the failure, before anything is mended: nothing held may be gone.
  const check = (when: string) => {
    const here = ids(w.here);
    const there = ids(w.there);
    if (scenario.mustKeep) {
      for (const id of scenario.mustKeep) {
        if (!here?.includes(id)) {wrong.push(`${when}: this device lost photo "${id}" (holds ${JSON.stringify(here)})`);}
      }
    }
    // The other device never loses what it held, unless the guide itself was deleted.
    if (there !== null || scenario.mustKeep !== null) {
      for (const id of heldBefore) {
        if (!there?.includes(id)) {wrong.push(`${when}: the other device lost photo "${id}" (holds ${JSON.stringify(there)})`);}
      }
    }
    return { here, there };
  };
  check('after the failure');
  // The cloud is well again, and first does whatever it had been keeping back.
  w.cloud.failAt = null;
  await later();
  w.cloud.deliverLate();
  await settle(w);
  const { here, there } = check('once the cloud is well');
  const inCloud = w.server.guides.has('g') ? w.server.photoIds('g') : null;
  if (scenario.mustKeep === null) {
    // Deleted: gone everywhere, or whole everywhere. Never a guide left without its photos.
    if (inCloud !== null && here !== null) {
      for (const id of heldBefore) {
        if (!inCloud.includes(id)) {wrong.push(`the cloud kept the guide but not photo "${id}"`);}
      }
    }
  } else {
    if (inCloud === null) {wrong.push('the guide is not in the cloud');}
    for (const id of new Set([...(here ?? []), ...(there ?? [])])) {
      if (!inCloud?.includes(id)) {wrong.push(`the cloud names fewer photos than a device holds: "${id}" is missing (cloud has ${JSON.stringify(inCloud)})`);}
    }
  }
  const state = w.here.getState();
  if (state.unsyncedCount !== 0 || state.syncProblem) {wrong.push(`this device did not settle: ${state.unsyncedCount} unsynced, ${state.syncProblem ?? 'no problem said'}`);}
  w.here.close();
  w.there.close();
  return { requests, wrong };
}

const quiet = async <T>(work: () => Promise<T>): Promise<T> => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return await work();
  } finally {
    console.warn = warn;
  }
};

for (const scenario of SCENARIOS) {
  test(`no photo is lost when ${scenario.name}, whichever request to the cloud fails`, async () => {
    const clean = await quiet(() => run(scenario, null, 'refused'));
    expect(clean.wrong).toEqual([]);
    expect(clean.requests).toBeGreaterThan(0);
    const failures: Array<string> = [];
    for (const fault of ['refused', 'answer-lost', 'lands-late'] as const) {
      // That request alone, and then that request and all after it: the cloud staying at its limit.
      for (const onwards of [false, true]) {
        for (let failAt = 1; failAt <= clean.requests; failAt += 1) {
          const { wrong } = await quiet(() => run(scenario, failAt, fault, onwards));
          failures.push(...wrong.map((each) => `request ${failAt} of ${clean.requests} ${fault}${onwards ? ' and all after' : ''}: ${each}`));
        }
      }
    }
    expect(failures).toEqual([]);
  }, 30_000);
}
