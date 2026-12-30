import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDatabase, parseDatabaseJson, parseGuide } from './parseDatabase';
import {
  buildFacetSummary,
  createEmptyDatabase,
  exportGuideToMarkdown,
  extractPaintCatalog,
  filterGuides,
  upsertGuideInDb,
} from './guideDb';
import { mergeDatabases } from '../services/storageService';

test('damaged guides are repaired so every view can use them', () => {
  const parsed = parseDatabase({
    guides: [
      { id: 'x', title: 't' },
      { id: 7, title: 42, model: null, faction: [], metadata: 'no', tags: [null, 'ok', {}] },
      {
        title: 'nested',
        updatedAt: 'yesterday',
        metadata: { difficulty: 'Impossible', estimatedTimeMinutes: '60', techniques: 'Glazing' },
        paints: [null, {}, { name: 'Red', finish: 'Other', hexColor: 12 }],
        steps: ['bad', { title: null, paintsUsed: [1, null] }],
        finishedImages: [{ dataUrl: 5 }, { caption: 'none' }],
        sourceVideo: { webViewLink: 'javascript:alert(1)' },
      },
    ],
  });
  assert.ok(parsed);
  assert.equal(parsed.skipped, 0);
  const { guides } = parsed.db;
  filterGuides(guides, { searchText: 'a', modelQuery: 'b', paintQuery: 'c' });
  buildFacetSummary(guides);
  extractPaintCatalog(guides);
  guides.forEach(exportGuideToMarkdown);

  const nested = guides[2];
  assert.equal(nested.metadata.difficulty, 'Intermediate');
  assert.deepEqual(nested.paints.map((p) => [p.name, p.finish]), [
    ['Unnamed Paint', 'Matte'],
    ['Red', 'Matte'],
  ]);
  assert.equal(nested.steps.length, 1);
  assert.equal(nested.sourceVideo.webViewLink, undefined);
  assert.ok(nested.id);
  assert.deepEqual(guides[1].tags, ['ok']);
});

test('entries with nothing to keep are skipped and counted', () => {
  const parsed = parseDatabase({ guides: [null, 'x', {}, [], { title: 'good' }] });
  assert.equal(parsed?.skipped, 4);
  assert.equal(parsed?.db.guides.length, 1);
});

test('unusable files are refused with a readable reason', () => {
  assert.throws(() => parseDatabaseJson('{oops'), /not valid JSON/);
  for (const json of ['null', '[]', '{"guides":{}}']) {
    assert.throws(() => parseDatabaseJson(json), /not a Brushwork Codex/);
  }
  assert.throws(() => parseDatabaseJson('{"guides":[null]}'), /None of the guides/);
  assert.equal(parseDatabaseJson('{"guides":[]}').db.guides.length, 0);
});

test('an undated import does not replace an existing guide', () => {
  const mine = upsertGuideInDb(createEmptyDatabase(), parseGuide({ id: 'a', title: 'mine' })!);
  const file = parseDatabaseJson('{"guides":[{"id":"a","title":"undated"}]}');
  assert.equal(mergeDatabases(mine, file.db).guides[0].title, 'mine');
});

test('a healthy library passes through unchanged, sync state included', () => {
  const db = upsertGuideInDb(
    createEmptyDatabase(),
    parseGuide({
      id: 'a',
      title: 'A',
      paints: [{ id: 'p', name: 'Red', brand: 'Citadel', finish: 'Gloss', hexColor: '#FF0000' }],
      steps: [{ title: 's', instruction: 'i', paintsUsed: ['Red'] }],
      finishedImages: [{ id: 'i', dataUrl: 'data:x', caption: 'c', source: 'drive' }],
    })!
  );
  db.driveSyncFileId = 'drive-file';
  db.cloudSync = {
    records: { a: { localUpdatedAt: 'l', remoteUpdatedAt: 'r' } },
    deletions: { b: 'done' },
  };
  const saved = JSON.parse(JSON.stringify(db));
  assert.deepEqual(JSON.parse(JSON.stringify(parseDatabase(saved)!.db)), saved);
});
