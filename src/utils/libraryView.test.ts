import { describe, expect, test } from 'bun:test';
import type { PaintingGuide } from '../types/paintingGuide';
import { sanitizeGuide } from './guideDb';
import {
  describeProgress,
  groupGuides,
  guidesInProgress,
  listCollections,
  nextStepNumber,
} from './libraryView';

function guide(over: Partial<PaintingGuide> & { id: string }): PaintingGuide {
  return {
    title: over.id,
    instructor: 'Ana',
    sourceVideo: { fileName: 'a.mp4' },
    model: { name: 'Intercessor', unitType: 'Infantry', scale: '28mm', gameSystem: '40k' },
    faction: { name: 'Ultramarines', colorSchemeSummary: '' },
    metadata: { difficulty: 'Beginner', primer: 'Black', brushesAndTools: [], techniques: [] },
    paints: [],
    steps: [1, 2, 3].map((n) => ({
      stepNumber: n,
      section: 'General',
      title: `Step ${n}`,
      instruction: 'Paint',
      paintsUsed: [],
    })),
    finishedImages: [],
    tags: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

describe('groupGuides', () => {
  test('one unnamed group when not grouping', () => {
    const all = [guide({ id: 'a' }), guide({ id: 'b' })];
    expect(groupGuides(all, 'none')).toEqual([{ key: '', label: '', guides: all }]);
  });

  test('groups by faction, A to Z, whatever the capitals', () => {
    const groups = groupGuides(
      [
        guide({ id: 'a', faction: { name: 'Orks', colorSchemeSummary: '' } }),
        guide({ id: 'b', faction: { name: 'Necrons', colorSchemeSummary: '' } }),
        guide({ id: 'c', faction: { name: 'orks', colorSchemeSummary: '' } }),
      ],
      'faction'
    );
    expect(groups.map((g) => [g.label, g.guides.map((x) => x.id)])).toEqual([
      ['Necrons', ['b']],
      ['Orks', ['a', 'c']],
    ]);
  });

  test('a guide appears in each of its collections, and loose guides come last', () => {
    const groups = groupGuides(
      [
        guide({ id: 'a', collections: ['Crusade army', 'Display'] }),
        guide({ id: 'b' }),
        guide({ id: 'c', collections: ['Display'] }),
      ],
      'collection'
    );
    expect(groups.map((g) => [g.label, g.guides.map((x) => x.id)])).toEqual([
      ['Crusade army', ['a']],
      ['Display', ['a', 'c']],
      ['Not in a collection', ['b']],
    ]);
  });
});

test('listCollections gives each name once, A to Z', () => {
  expect(
    listCollections([
      guide({ id: 'a', collections: ['Display', 'Army'] }),
      guide({ id: 'b', collections: ['display'] }),
    ])
  ).toEqual(['Army', 'Display']);
});

describe('progress', () => {
  test('the guide touched last leads', () => {
    const list = guidesInProgress([
      guide({ id: 'old', progress: { stepNumber: 1, at: '2026-02-01T00:00:00.000Z' } }),
      guide({ id: 'none' }),
      guide({ id: 'new', progress: { stepNumber: 0, at: '2026-03-01T00:00:00.000Z' } }),
    ]);
    expect(list.map((g) => g.id)).toEqual(['new', 'old']);
  });

  test('a guide with every step done never leads', () => {
    const list = guidesInProgress([
      guide({ id: 'done', progress: { stepNumber: 3, at: '2026-03-01T00:00:00.000Z' } }),
      guide({ id: 'going', progress: { stepNumber: 1, at: '2026-02-01T00:00:00.000Z' } }),
    ]);
    expect(list.map((g) => g.id)).toEqual(['going', 'done']);
  });

  test('says where a guide has got to', () => {
    const at = '2026-02-01T00:00:00.000Z';
    expect(describeProgress(guide({ id: 'a', progress: { stepNumber: 0, at } }))).toBe(
      'Not started · 3 steps'
    );
    expect(describeProgress(guide({ id: 'a', progress: { stepNumber: 1, at } }))).toBe('Step 2 of 3');
    const done = guide({ id: 'a', progress: { stepNumber: 3, at } });
    expect(describeProgress(done)).toBe('All 3 steps done');
    expect(nextStepNumber(done)).toBeNull();
  });

  test('sanitising keeps progress within the steps and drops empty collections', () => {
    const cleaned = sanitizeGuide(
      guide({ id: 'a', progress: { stepNumber: 9, at: '2026-02-01T00:00:00.000Z' }, collections: [' ', 'Army', 'Army'] })
    );
    expect(cleaned.progress?.stepNumber).toBe(3);
    expect(cleaned.collections).toEqual(['Army']);
    expect('collections' in sanitizeGuide(guide({ id: 'b', collections: [] }))).toBe(false);
    expect('progress' in sanitizeGuide(guide({ id: 'b' }))).toBe(false);
  });
});
