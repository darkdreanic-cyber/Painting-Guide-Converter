/// <reference types="bun" />
import { expect, test } from 'bun:test';
import { cleanGuide } from './cleanGuide';

test('damaged guides are repaired and unsafe values dropped', () => {
  const guide = cleanGuide({
    id: 7,
    title: 'nested',
    updatedAt: 'yesterday',
    model: null,
    faction: [],
    metadata: { difficulty: 'Impossible', estimatedTimeMinutes: '60', techniques: 'Glazing' },
    paints: [null, {}, { name: 'Red', finish: 'Other', hexColor: 12 }],
    steps: ['bad', { title: null, paintsUsed: [1, null] }],
    finishedImages: [{ dataUrl: 5 }, { caption: 'none' }],
    sourceVideo: { webViewLink: 'javascript:alert(1)' },
    tags: [null, 'ok', {}],
  });
  expect(guide?.id).toBe('7');
  expect(guide?.metadata.difficulty).toBe('Intermediate');
  expect(guide?.paints.map((p) => [p.name, p.finish])).toEqual([
    ['Unspecified Paint', 'Matte'],
    ['Red', 'Matte'],
  ]);
  expect(guide?.steps).toHaveLength(1);
  expect(guide?.sourceVideo.webViewLink).toBeUndefined();
  expect(guide?.tags).toEqual(['ok']);
});

test('a guide without a title is kept only if it has something in it', () => {
  expect(cleanGuide({ steps: [{ title: 'one' }] })?.title).toBe('Untitled Painting Guide');
  for (const junk of [null, 'x', {}, [], { title: ' ' }]) {
    expect(cleanGuide(junk)).toBeNull();
  }
});

const kept = (dataUrl: string) => cleanGuide({ title: 'g', finishedImages: [{ id: 'a', dataUrl }] })?.finishedImages.map((photo) => photo.dataUrl);

test('a photo is kept as its own data, and never as an address to fetch', () => {
  expect(kept('data:image/jpeg;base64,/9j/4AAQ')).toEqual(['data:image/jpeg;base64,/9j/4AAQ']);
  for (const address of ['https://elsewhere.example/pixel.gif', '//elsewhere.example/p.gif', String.raw`\\elsewhere.example\p.gif`, 'javascript:alert(1)', 'blob:https://x/1', ' HTTPS://elsewhere.example', 'x-custom://elsewhere.example']) {
    // A photo with nothing left to show is left out of the guide.
    expect(kept(address)).toEqual([]);
  }
});
