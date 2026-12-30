import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combine, imagePlacements, pageHalves, photoRegions } from './pdfImages.ts';
import type { Matrix, Region } from './pdfImages.ts';

const OPS = { save: 1, restore: 2, transform: 3, paintFormXObjectBegin: 4, paintFormXObjectEnd: 5, paintImageXObject: 6, paintInlineImageXObject: 7 };
// A page 600 by 800 points drawn at two pixels a point: PDF's y runs up, the screen's down.
const VIEWPORT: Matrix = [2, 0, 0, -2, 0, 1600];
const rounded = (regions: Array<Region>) => regions.map((r) => [r.x, r.y, r.width, r.height].map(Math.round));

test('an image is found where the page\'s drawing instructions put it', () => {
  const placed = imagePlacements(
    [
      OPS.save, OPS.transform, OPS.paintImageXObject, OPS.restore,
      // Inside a group with its own shift, and a second image after the group has ended.
      OPS.paintFormXObjectBegin, OPS.save, OPS.transform, OPS.paintImageXObject, OPS.restore, OPS.paintFormXObjectEnd,
      OPS.save, OPS.transform, OPS.paintInlineImageXObject, OPS.restore,
      99, // Anything else is passed over.
    ],
    [
      null, [300, 0, 0, 200, 50, 500], ['img_1', 900, 600], null,
      [[1, 0, 0, 1, 100, 0], [0, 0, 1, 1]], null, [200, 0, 0, 100, 0, 100], ['img_2', 10, 10], null, null,
      null, new Float32Array([100, 0, 0, 100, 400, 0]), [{}], null,
      ['text'],
    ],
    OPS,
    VIEWPORT
  );
  assert.deepEqual(rounded(placed), [
    [100, 200, 600, 400], // 300 by 200 points at (50, 500): its top edge is 100 points down the page.
    [200, 1200, 400, 200], // Shifted 100 points right by its group.
    [800, 1400, 200, 200], // Back outside the group: no shift.
  ]);
  assert.deepEqual(combine([2, 0, 0, 2, 10, 10], [1, 0, 0, 1, 5, 5]), [2, 0, 0, 2, 20, 20]);
});

test('the pictures worth keeping are photographs, not swatches, backgrounds or scans', () => {
  const page = { w: 1200, h: 1600 };
  const photo = { x: 100, y: 200, width: 700, height: 500 };
  const smaller = { x: 100, y: 900, width: 400, height: 300 };
  const regions = photoRegions(
    [
      { x: 0, y: 0, width: 1200, height: 1600 }, // The page's background.
      smaller,
      photo,
      { x: 900, y: 300, width: 60, height: 60 }, // A paint swatch.
      { x: 50, y: 1500, width: 500, height: 40 }, // A banner.
      { ...photo }, // The same photograph drawn again, as a PDF does for a mask.
    ],
    page.w,
    page.h
  );
  assert.deepEqual(regions, [photo, smaller], 'largest first');
  assert.deepEqual(photoRegions([{ x: 0, y: 0, width: 1200, height: 1600 }], page.w, page.h), [], 'a scanned page has no picture of its own');
  assert.equal(photoRegions(Array.from({ length: 6 }, (_, i) => ({ x: 50 + (i % 2) * 560, y: 40 + Math.floor(i / 2) * 520, width: 500, height: 480 - i })), page.w, page.h).length, 3, 'no more than three from a page');
});

test('a picture stored as strips is put back together, and one hanging off the page is trimmed', () => {
  // Four strips, top to bottom, with hair-wide gaps between them as PDFs leave.
  const strips = Array.from({ length: 4 }, (_, i) => ({ x: 200, y: 300 + i * 100.4, width: 800, height: 100 }));
  assert.deepEqual(rounded(photoRegions(strips, 1200, 1600)), [[200, 300, 800, 401]]);
  // Two side by side that are separate pictures stay separate.
  const pair = [{ x: 50, y: 100, width: 500, height: 400 }, { x: 650, y: 100, width: 500, height: 400 }];
  assert.equal(photoRegions(pair, 1200, 1600).length, 2);
  // A picture bleeding off the edge is kept as the part that is on the page.
  assert.deepEqual(rounded(photoRegions([{ x: -50, y: 1300, width: 700, height: 400 }], 1200, 1600)), [[0, 1300, 650, 300]]);
});

test('a page is halved along its longer side, with an overlap', () => {
  const [top, bottom] = pageHalves(1000, 2000);
  assert.deepEqual([top, bottom].map((r) => [r.x, Math.round(r.y), r.width, Math.round(r.height)]), [[0, 0, 1000, 1080], [0, 920, 1000, 1080]]);
  const [left, rightHalf] = pageHalves(2000, 1000);
  assert.deepEqual([left, rightHalf].map((r) => [Math.round(r.x), r.y, Math.round(r.width), r.height]), [[0, 0, 1080, 1000], [920, 0, 1080, 1000]]);
});
