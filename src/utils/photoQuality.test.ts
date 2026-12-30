import test from 'node:test';
import assert from 'node:assert/strict';
import {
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
