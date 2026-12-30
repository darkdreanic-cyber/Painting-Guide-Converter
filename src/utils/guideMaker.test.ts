import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_MODEL_TAG,
  isBetterMaker,
  isRedoCandidate,
  LOCAL_MODEL_TAG,
  madeBy,
  withMaker,
} from './guideMaker';
import { buildGuideFromModelJson } from '../services/guideExtraction';
import type { PaintingGuide } from '../types/paintingGuide';
import { filterGuides, withReviewFlag } from './guideDb';
import { countRedoable } from './videoPicks';

const blank = (): PaintingGuide =>
  buildGuideFromModelJson('{"title":"A guide"}', { fileName: 'a.mp4', mimeType: 'video/mp4', fileSize: 1 }, []);
const guide = (tags: Array<string>): PaintingGuide => ({ ...blank(), tags });
const made = (driveFileId: string | undefined, fileName: string, sizeBytes: number, tags: Array<string>): PaintingGuide => ({
  ...blank(),
  tags,
  sourceVideo: { driveFileId, fileName, mimeType: 'video/mp4', sizeBytes },
});
const drive = (id: string, name: string, mimeType = 'video/mp4') => ({ id, name, mimeType });
const file = (name: string, size: number) => ({ name, size }) as File;

test('the model that made a guide is recorded as a tag, and read back', () => {
  assert.equal(madeBy(guide([])), 'main');
  assert.equal(madeBy(guide(['space-marines', BACKUP_MODEL_TAG])), 'backup');
  assert.equal(madeBy(guide([LOCAL_MODEL_TAG])), 'local');

  const local = withMaker(guide(['space-marines']), 'local');
  assert.deepEqual(local.tags, ['space-marines', LOCAL_MODEL_TAG]);
  // Made again by a better model: the old mark goes, other tags stay.
  assert.deepEqual(withMaker(local, 'backup').tags, ['space-marines', BACKUP_MODEL_TAG]);
  assert.deepEqual(withMaker(local, 'main').tags, ['space-marines']);
});

test('a new guide replaces an old one only when a better model made it', () => {
  assert.ok(isBetterMaker('main', 'backup'));
  assert.ok(isBetterMaker('main', 'local'));
  assert.ok(isBetterMaker('backup', 'local'));
  assert.ok(!isBetterMaker('backup', 'backup'));
  assert.ok(!isBetterMaker('local', 'backup'));
  assert.ok(!isBetterMaker('main', 'main'));
});

test('only unchecked stand-in guides are made again: a reviewed guide is the person’s own', () => {
  const unchecked = withReviewFlag(withMaker(guide([]), 'backup'), true);
  const reviewed = withReviewFlag(unchecked, false);
  const mainUnchecked = withReviewFlag(guide([]), true);
  assert.ok(isRedoCandidate(unchecked));
  assert.ok(!isRedoCandidate(reviewed));
  assert.ok(!isRedoCandidate(mainUnchecked));
  assert.equal(madeBy(reviewed), 'backup', 'reviewing keeps the record of what made it');

  assert.deepEqual(filterGuides([unchecked, reviewed, mainUnchecked], { backupModel: true }), [unchecked]);
});

test('picked videos with a stand-in guide are counted for redoing; PDFs are not', () => {
  const guides = [
    made('d1', 'a.mp4', 1, [BACKUP_MODEL_TAG, 'needs-review']),
    made('d2', 'b.mp4', 1, ['needs-review']),
    made('d3', 'scheme.pdf', 1, [BACKUP_MODEL_TAG, 'needs-review']),
    made(undefined, 'local.mp4', 42, [LOCAL_MODEL_TAG, 'needs-review']),
    made(undefined, 'checked.mp4', 43, [LOCAL_MODEL_TAG]),
  ];
  assert.equal(
    countRedoable(
      [drive('d1', 'a.mp4'), drive('d2', 'b.mp4'), drive('d3', 'scheme.pdf', 'application/pdf'), drive('new', 'c.mp4')],
      [file('local.mp4', 42), file('checked.mp4', 43), file('local.mp4', 99)],
      guides
    ),
    2
  );
});
