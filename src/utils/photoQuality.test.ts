import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pickGuidePhotos,
  sharpen,
  bestFrameIndex,
  blownFraction,
  cropRectFromBox,
  frameScore,
  gentleLevels,
  toGray,
} from './photoQuality';

const W = 40;
const H = 30;
const frame = (fill: (x: number, y: number) => number) =>
  Uint8Array.from({ length: W * H }, (_, i) => fill(i % W, Math.floor(i / W)));

const checker = frame((x, y) => ((x >> 1) + (y >> 1)) % 2 === 0 ? 60 : 180);
const blurry = frame((x) => 60 + x * 3);
const black = frame(() => 2);
/** The sharp frame with a bright reflection over a quarter of it. */
const glared = frame((x, y) => (x < W / 2 && y < H / 2 ? 255 : checker[y * W + x]));

test('sharp frames beat blurry ones, and glare or a fade to black costs', () => {
  assert.ok(frameScore(checker, W, H) > frameScore(blurry, W, H) * 3);
  assert.ok(frameScore(checker, W, H) > frameScore(glared, W, H), 'same detail, but glare marks it down');
  assert.equal(frameScore(black, W, H), 0);
  assert.equal(frameScore(checker, 2, 2), 0, 'too small to judge');
});

test('the best frame is chosen, but only moved off the named moment for a clear win', () => {
  assert.equal(bestFrameIndex([1, 5, 2], 0), 1);
  assert.equal(bestFrameIndex([10, 10.5, 10.2], 0), 0, 'a 5% edge is not worth moving for');
  assert.equal(bestFrameIndex([10, 10, 10], 2), 2);
  assert.equal(bestFrameIndex([3, 9], 7), 1, 'a preferred index past the end is clamped');
});

test('blown-out share is measured', () => {
  assert.equal(blownFraction(glared), 0.25);
  assert.equal(blownFraction(checker), 0);
  assert.equal(blownFraction(new Uint8Array(0)), 0);
});

test("Gemini's box becomes a padded pixel rectangle inside the picture", () => {
  // [ymin, xmin, ymax, xmax] on a 0-1000 scale; a 1000x500 picture.
  assert.deepEqual(cropRectFromBox([200, 400, 800, 600], 1000, 500), {
    x: 384, y: 76, width: 232, height: 348,
  });
  // Near the edge, the breathing room stops at the picture's border.
  const edge = cropRectFromBox([0, 0, 500, 500], 1000, 500);
  assert.deepEqual([edge?.x, edge?.y], [0, 0]);
  assert.ok(edge && edge.x + edge.width <= 1000 && edge.y + edge.height <= 500);
});

test('boxes not worth cropping to are ignored', () => {
  assert.equal(cropRectFromBox([0, 0, 1000, 1000], 800, 600), null, 'already fills the picture');
  assert.equal(cropRectFromBox([20, 20, 990, 990], 800, 600), null, 'almost fills it');
  assert.equal(cropRectFromBox([500, 500, 520, 520], 800, 600), null, 'a speck is probably a mistake');
  assert.equal(cropRectFromBox([600, 100, 300, 900], 800, 600), null, 'upside down');
  assert.equal(cropRectFromBox([1, 2, 3], 800, 600), null);
  assert.equal(cropRectFromBox(null, 800, 600), null);
  assert.equal(cropRectFromBox(['a', 0, 500, 500], 800, 600), null);
});

test('a flat, dim photo is stretched; a good one is left alone', () => {
  const dim = frame((x) => 40 + x * 2);                    // 40..118
  const levels = gentleLevels(dim);
  assert.ok(levels);
  assert.equal(levels.low, 40);
  assert.equal(levels.gain, 1.35, 'capped, so a moody photo is nudged rather than rewritten');

  const fullRange = frame((x) => Math.round((x / (W - 1)) * 255));
  assert.equal(gentleLevels(fullRange), null);
  assert.equal(gentleLevels(frame(() => 128)), null, 'a single flat colour has nothing to stretch');
  assert.equal(gentleLevels(new Uint8Array(0)), null);
});

test('a few specks do not set the levels', () => {
  // Mid-grey ramp 60..138 plus one pure black and one pure white pixel.
  const speckled = frame((x) => 60 + x * 2);
  speckled[0] = 0;
  speckled[1] = 255;
  const levels = gentleLevels(speckled);
  assert.ok(levels && levels.low === 40 && levels.gain > 1.2, JSON.stringify(levels));
});

test('colour pixels become brightness', () => {
  assert.deepEqual(
    Array.from(toGray(Uint8Array.from([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]))),
    [255, 0, 76]
  );
});

test('the best photo comes first, then one of each view before any repeats', () => {
  const photos = [
    { item: 'front-ok', score: 6, angle: 'Front' },
    { item: 'back', score: 7, angle: 'Back' },
    { item: 'front-best', score: 9, angle: 'front ' },
    { item: 'close-up', score: 5, angle: 'Close-up' },
    { item: 'side', score: 8, angle: 'Left side' },
    { item: 'unlabelled', score: 4 },
  ];
  assert.deepEqual(pickGuidePhotos(photos), ['front-best', 'side', 'back', 'close-up']);
  assert.deepEqual(pickGuidePhotos(photos, 6), ['front-best', 'side', 'back', 'close-up', 'unlabelled', 'front-ok']);
  assert.deepEqual(pickGuidePhotos(photos.slice(0, 1)), ['front-ok']);
  assert.deepEqual(pickGuidePhotos([]), []);
  // With no views given, it is simply best first.
  assert.deepEqual(pickGuidePhotos([{ item: 'a', score: 1 }, { item: 'b', score: 3 }]), ['b', 'a']);
});

test('sharpening strengthens an edge and leaves flat colour and transparency alone', () => {
  const width = 6;
  const height = 3;
  // Left half dark, right half light, on every row.
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const value = i % width < 3 ? 100 : 160;
    pixels.set([value, value, value, 200], i * 4);
  }
  sharpen(pixels, width, height, 0.25);
  const row = (x: number) => pixels[(1 * width + x) * 4];
  assert.equal(row(1), 100, 'flat area untouched');
  assert.ok(row(2) < 100, 'dark side of the edge gets darker');
  assert.ok(row(3) > 160, 'light side gets lighter');
  assert.equal(row(4), 160);
  assert.equal(pixels[(1 * width + 2) * 4 + 3], 200, 'alpha untouched');

  const before = pixels.slice();
  sharpen(pixels, width, height, 0);
  assert.deepEqual(pixels, before, 'an amount of 0 does nothing');
});
