import { expect, test } from 'bun:test';
import { formatRoute, HOME, parseRoute, TABS } from './route';

test('every place has an address that leads back to it', () => {
  for (const tab of TABS) {
    expect(parseRoute(formatRoute({ tab, guideId: null, painting: false }))).toEqual({
      tab,
      guideId: null,
      painting: false,
    });
  }
  const guide = { tab: 'library' as const, guideId: 'guide_1 a/b', painting: false };
  expect(formatRoute(guide)).toBe('#/guide/guide_1%20a%2Fb');
  expect(parseRoute(formatRoute(guide))).toEqual(guide);
  const painting = { ...guide, painting: true };
  expect(formatRoute(painting)).toBe('#/guide/guide_1%20a%2Fb/paint');
  expect(parseRoute(formatRoute(painting))).toEqual(painting);
});

test('an open guide only belongs to the library', () => {
  expect(formatRoute({ tab: 'paints', guideId: 'g1', painting: true })).toBe('#/paints');
});

test('anything unknown is the library', () => {
  expect(parseRoute('')).toEqual(HOME);
  expect(parseRoute('#/nowhere')).toEqual(HOME);
  expect(parseRoute('#/guide/')).toEqual(HOME);
  expect(parseRoute('#/guide/%E0%A4%A')).toEqual(HOME);
});
