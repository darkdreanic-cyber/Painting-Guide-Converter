import { describe, expect, test } from 'bun:test';
import type { DriveFileItem, ExtractionJob, PaintingGuide } from '../types/paintingGuide';
import { cleanGuide } from '../library/cleanGuide';
import { REVIEW_TAG } from './guideDb';
import {
  buildLibrary,
  groupByFolder,
  guideFor,
  inTab,
  matchesSearch,
  statusOf,
  tally,
} from './videoLibrary';

const drive = (id: string, name: string, size: number, folderPath = 'Tutorials'): DriveFileItem => ({
  id,
  name,
  mimeType: 'video/mp4',
  size: String(size),
  folderPath,
});
const device = (name: string, size: number, ...dirs: Array<string>) => ({
  path: [...dirs, name],
  size,
  type: 'video/mp4',
});
const guide = (over: object): PaintingGuide =>
  cleanGuide({ id: 'g', title: 'Guide', steps: [{ title: 'Step', instruction: 'Paint.' }], ...over })!;
const job = (over: Partial<ExtractionJob>): ExtractionJob => ({
  id: 'j',
  fileName: 'a.mp4',
  status: 'queued',
  message: '',
  ...over,
});

describe('buildLibrary', () => {
  test('lists a video that is both on this device and in Drive once, as the device copy', () => {
    const items = buildLibrary(
      [drive('d1', 'Eyes.mp4', 100), drive('d2', 'Cloaks.mp4', 200)],
      'Tutorials',
      [{ id: 'f1', name: 'Videos', entries: [device('eyes.mp4', 100, 'Faces')] }]
    );
    expect(items.map((i) => [i.source, i.name, i.folder])).toEqual([
      ['device', 'eyes.mp4', 'Videos / Faces'],
      ['drive', 'Cloaks.mp4', 'Tutorials'],
    ]);
  });

  test('a same-named video of another size is a different video', () => {
    const items = buildLibrary([drive('d1', 'Eyes.mp4', 101)], 'Tutorials', [
      { id: 'f1', name: 'Videos', entries: [device('Eyes.mp4', 100)] },
    ]);
    expect(items).toHaveLength(2);
  });

  test('names Drive folders from inside the chosen folder', () => {
    const [item] = buildLibrary([drive('d1', 'Eyes.mp4', 1, 'Tutorials / Faces')], 'Tutorials', []);
    expect(item?.folder).toBe('Faces');
  });
});

describe('status', () => {
  const [onDevice] = buildLibrary([], undefined, [
    { id: 'f1', name: 'Videos', entries: [device('Eyes.mp4', 100)] },
  ]);
  const [inDrive] = buildLibrary([drive('d1', 'Eyes.mp4', 100)], 'Tutorials', []);

  test('a guide made from either copy counts for both', () => {
    const fromDrive = guide({ sourceVideo: { driveFileId: 'other', fileName: 'Eyes.mp4', sizeBytes: 100 } });
    const fromDevice = guide({ sourceVideo: { fileName: 'eyes.mp4', sizeBytes: 100 } });
    expect(guideFor([fromDrive], onDevice)).toBe(fromDrive);
    expect(guideFor([fromDevice], inDrive)).toBe(fromDevice);
    expect(guideFor([guide({ sourceVideo: { fileName: 'Eyes.mp4', sizeBytes: 9 } })], onDevice)).toBeUndefined();
  });

  test('tells the states apart', () => {
    const made = guide({ sourceVideo: { fileName: 'Eyes.mp4', sizeBytes: 100 } });
    const unchecked = guide({ sourceVideo: { fileName: 'Eyes.mp4', sizeBytes: 100 }, tags: [REVIEW_TAG] });
    const mine = { fileName: 'Eyes.mp4', sizeBytes: 100 };
    expect(statusOf(onDevice, [], []).state).toBe('todo');
    expect(statusOf(onDevice, [], [job(mine)]).state).toBe('waiting');
    expect(statusOf(onDevice, [], [job({ ...mine, status: 'analyzing' })]).state).toBe('making');
    expect(statusOf(onDevice, [], [job({ ...mine, status: 'error' })]).state).toBe('failed');
    expect(statusOf(onDevice, [made], [job({ ...mine, status: 'error' })]).state).toBe('done');
    expect(statusOf(onDevice, [unchecked], []).state).toBe('unchecked');
    // Being made again: the queue comes before the guide it already has.
    expect(statusOf(onDevice, [made], [job(mine)]).state).toBe('waiting');
    // Someone else's job with the same name is not this video's.
    expect(statusOf(onDevice, [], [job({ fileName: 'Eyes.mp4', sizeBytes: 5 })]).state).toBe('todo');
    expect(statusOf(inDrive, [], [job({ fileId: 'd1', status: 'analyzing' })]).state).toBe('making');
  });
});

test('tally counts what is done, left and in the queue', () => {
  expect(tally(['todo', 'failed', 'backup', 'done', 'unchecked', 'waiting', 'making'])).toEqual({
    total: 7,
    done: 2,
    left: 3,
    inQueue: 2,
    failed: 1,
  });
});

test('tabs: to do holds everything without a finished guide', () => {
  expect(inTab('waiting', 'todo')).toBe(true);
  expect(inTab('backup', 'todo')).toBe(true);
  expect(inTab('unchecked', 'todo')).toBe(false);
  expect(inTab('unchecked', 'done')).toBe(true);
  expect(inTab('failed', 'failed')).toBe(true);
  expect(inTab('todo', 'failed')).toBe(false);
});

test('search matches folder names as well as file names', () => {
  const [item] = buildLibrary([], undefined, [
    { id: 'f1', name: 'Videos', entries: [device('Eyes.mp4', 100, 'Faces')] },
  ]);
  expect(matchesSearch(item, 'faces eyes')).toBe(true);
  expect(matchesSearch(item, 'cloaks')).toBe(false);
});

test('groups by folder, this device first, then A to Z', () => {
  const items = buildLibrary([drive('d1', 'A.mp4', 1, 'Tutorials / Alpha')], 'Tutorials', [
    { id: 'f1', name: 'Videos', entries: [device('Z.mp4', 2, 'Zeta'), device('B.mp4', 3, 'Beta')] },
  ]);
  expect(groupByFolder(items.map((item) => ({ item }))).map((g) => g.label)).toEqual([
    'Videos / Beta',
    'Videos / Zeta',
    'Alpha',
  ]);
});
