// How a paint lies on the plate of nine raised tiles Stahly (Tale of Painters) paints his swatches on: numbers measured on his charts.
// They are kept apart from the paints, so a paint's line and its id do not move when they are measured again.
// The numbers are a third of all the paint data and change nothing but how a swatch is
// textured, so they are fetched after the app has started: until they arrive every paint
// is drawn as a paint of its kind usually lies, in its own colour.

export interface PaintSurface {
  /** The light the grooves keep, as a share of the raised faces' (0 to 0.99, in linear light). Darken the paint's own `hex` by it. */
  groove: number;
  /** Paints with `tones`: where the raised face lies between the light tone (0) and the dark one (0.99). Low for a wash, high for an ink. */
  cover?: number;
  /** How much the lightness varies inside one raised face (0 to 30): about 2 for a plain paint, 9.5 for a metallic. It says nothing about shine. With `cover` it also holds the pooling: draw no grain there. */
  grain: number;
  /** Paints marked metallic, and only they: how the paint shines, apart from its grain. As measured, without the least values a drawing wants. */
  sheen?: {
    /** The slow change of lightness across one face (0 to 20): about 4, against 0.8 for a plain paint. */
    sweep: number;
    /** How much lighter the glint on the raised edges is than the face (0 to 255): about 75, against 10. */
    edge: number;
    /** The colour of the brightest points, moved onto the paint's own colour: lighter than its `hex`, never white. */
    bright: string;
  };
}

const LINE = /^([a-z0-9-]+:[a-z0-9-]+) (0(?:\.\d\d?)?) (-|0(?:\.\d\d?)?) (\d\d?(?:\.\d)?)(?: (\d\d?(?:\.\d)?) (\d{1,3}) (#[0-9a-f]{6}))?$/;

/** The lines of surface-numbers.ts by paint id. A line it cannot read, or a paint that comes twice, is an error. */
export function readSurfaces(text: string): Map<string, PaintSurface> {
  const out = new Map<string, PaintSurface>();
  for (const line of text.trim().split('\n')) {
    const [, id, groove, cover, grain, sweep, edge, bright] = line.match(LINE) ?? [];
    if (!id) {throw new Error(`Can't read the surface "${line}"`);}
    if (out.has(id)) {throw new Error(`The surface of ${id} is there twice`);}
    out.set(id, { groove: +groove, ...(cover !== '-' && { cover: +cover }), grain: +grain, ...(bright && { sheen: { sweep: +sweep, edge: +edge, bright } }) });
  }
  return out;
}

let surfaces: Map<string, PaintSurface> | undefined;
let loading: Promise<void> | undefined;
let version = 0;
const listeners = new Set<() => void>();

/** Fetches the measured numbers, once. Swatches drawn before they arrive are drawn again when they do. */
export function loadSurfaces(): Promise<void> {
  loading ??= import('./surface-numbers.ts').then(
    ({ SURFACE_NUMBERS }) => {
      surfaces = readSurfaces(SURFACE_NUMBERS);
      version += 1;
      for (const listener of listeners) {listener();}
    },
    () => {
      // Not fetched (offline, say): swatches stay as they are, and the next call tries again.
      loading = undefined;
    }
  );
  return loading;
}

/** Told when the numbers arrive. Returns how to stop being told. */
export function onSurfaces(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Goes up when the numbers arrive: anything worked out from them before is stale. */
export const surfacesVersion = () => version;

/** How a paint lies on the plate; nothing for a paint that is not on Stahly's charts, an id that is no paint, or before the numbers have arrived. */
export function surfaceOf(paintId: string): PaintSurface | undefined {
  return surfaces?.get(paintId);
}
