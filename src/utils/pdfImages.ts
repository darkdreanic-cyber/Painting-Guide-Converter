// Finding the pictures on a page of a PDF. A PDF says where each of its images is drawn,
// so a guide's photos can be those pictures themselves rather than the whole page with
// its text and margins. Geometry only: nothing here touches the PDF library or a canvas.

/** A 2D transform as PDFs write it: [a, b, c, d, e, f]. */
export type Matrix = [number, number, number, number, number, number];

export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The codes of the drawing instructions that matter here, as the PDF library numbers them. */
export interface DrawingCodes {
  save: number;
  restore: number;
  transform: number;
  paintFormXObjectBegin: number;
  paintFormXObjectEnd: number;
  paintImageXObject: number;
  paintInlineImageXObject: number;
}

/** `first` applied after `second`: how a PDF builds up its current transform. */
export function combine(first: Matrix, second: ArrayLike<number>): Matrix {
  return [
    first[0] * second[0] + first[2] * second[1],
    first[1] * second[0] + first[3] * second[1],
    first[0] * second[2] + first[2] * second[3],
    first[1] * second[2] + first[3] * second[3],
    first[0] * second[4] + first[2] * second[5] + first[4],
    first[1] * second[4] + first[3] * second[5] + first[5],
  ];
}

const isMatrix = (value: unknown): value is ArrayLike<number> =>
  typeof value === 'object' && value !== null && (value as ArrayLike<number>).length === 6;

/**
 * Where each image on a page is drawn, in the pixels of the page as rendered. An image
 * fills the unit square of whatever transform is current when it is painted, so the
 * transform is followed through the page's drawing instructions.
 */
export function imagePlacements(
  codes: ArrayLike<number>,
  args: ArrayLike<unknown>,
  ops: DrawingCodes,
  /** Page units to rendered pixels. */
  viewport: Matrix
): Array<Region> {
  const placed: Array<Region> = [];
  const saved: Array<Matrix> = [];
  let current = viewport;
  for (let i = 0; i < codes.length; i += 1) {
    const code = codes[i];
    const given = args[i] as ArrayLike<unknown> | null;
    if (code === ops.save) {
      saved.push(current);
    } else if (code === ops.restore || code === ops.paintFormXObjectEnd) {
      current = saved.pop() ?? current;
    } else if (code === ops.transform) {
      if (isMatrix(given)) {current = combine(current, given);}
    } else if (code === ops.paintFormXObjectBegin) {
      // A group of drawing with a transform of its own, undone when the group ends.
      saved.push(current);
      const own = given?.[0];
      if (isMatrix(own)) {current = combine(current, own);}
    } else if (code === ops.paintImageXObject || code === ops.paintInlineImageXObject) {
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [
        current[0] * x + current[2] * y + current[4],
        current[1] * x + current[3] * y + current[5],
      ]);
      const xs = corners.map(([x]) => x);
      const ys = corners.map(([, y]) => y);
      placed.push({
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      });
    }
  }
  return placed;
}

const right = (r: Region) => r.x + r.width;
const bottom = (r: Region) => r.y + r.height;

/** True when two regions are slices of one picture: the same span one way, and touching the other. */
function areSlices(a: Region, b: Region, slack: number): boolean {
  const sameColumn = Math.abs(a.x - b.x) <= slack && Math.abs(right(a) - right(b)) <= slack;
  const sameRow = Math.abs(a.y - b.y) <= slack && Math.abs(bottom(a) - bottom(b)) <= slack;
  const touchDown = Math.min(Math.abs(bottom(a) - b.y), Math.abs(bottom(b) - a.y)) <= slack;
  const touchAcross = Math.min(Math.abs(right(a) - b.x), Math.abs(right(b) - a.x)) <= slack;
  return (sameColumn && touchDown) || (sameRow && touchAcross);
}

const around = (a: Region, b: Region): Region => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(right(a), right(b)) - x, height: Math.max(bottom(a), bottom(b)) - y };
};

/** The most pictures taken from one page. */
export const MOST_PICTURES_PER_PAGE = 3;

/**
 * The pictures on a page worth keeping as photos, largest first: big enough to be a
 * photograph rather than a swatch or a logo, and not the page itself (a background, or a
 * scan, which is the whole page whichever way it is taken). Some PDFs store one picture
 * as a stack of strips; those are put back together.
 */
export function photoRegions(placed: Array<Region>, pageWidth: number, pageHeight: number): Array<Region> {
  const slack = Math.max(pageWidth, pageHeight) * 0.004;
  // Only what is on the page counts.
  let regions = placed.flatMap((r): Array<Region> => {
    const x = Math.max(0, r.x);
    const y = Math.max(0, r.y);
    const width = Math.min(pageWidth, right(r)) - x;
    const height = Math.min(pageHeight, bottom(r)) - y;
    return width > 1 && height > 1 ? [{ x, y, width, height }] : [];
  });
  for (let merged = true; merged; ) {
    merged = false;
    outer: for (let i = 0; i < regions.length; i += 1) {
      for (let j = i + 1; j < regions.length; j += 1) {
        if (areSlices(regions[i], regions[j], slack)) {
          const joined = around(regions[i], regions[j]);
          regions = [...regions.filter((_, k) => k !== i && k !== j), joined];
          merged = true;
          break outer;
        }
      }
    }
  }
  const page = pageWidth * pageHeight;
  return regions
    .filter(
      (r) =>
        r.width >= pageWidth * 0.18 &&
        r.height >= pageHeight * 0.12 &&
        r.width * r.height >= page * 0.05 &&
        r.width * r.height < page * 0.8
    )
    // The same picture drawn twice (once for a shadow or a mask) is one picture.
    .filter((r, i, all) => all.findIndex((o) => Math.abs(o.x - r.x) <= slack && Math.abs(o.y - r.y) <= slack && Math.abs(o.width - r.width) <= slack && Math.abs(o.height - r.height) <= slack) === i)
    .sort((a, b) => b.width * b.height - a.width * a.height)
    .slice(0, MOST_PICTURES_PER_PAGE);
}

/** The two halves of a page, overlapping a little so no line is cut in two: top and bottom, or left and right if it is wider than tall. */
export function pageHalves(width: number, height: number): [Region, Region] {
  const share = 0.54;
  return height >= width
    ? [{ x: 0, y: 0, width, height: height * share }, { x: 0, y: height * (1 - share), width, height: height * share }]
    : [{ x: 0, y: 0, width: width * share, height }, { x: width * (1 - share), y: 0, width: width * share, height }];
}
