// Scoring a guide against a corrected one: the answer key. With a few videos whose guides
// have been put right by hand, any change to a prompt, a model or the reading can be
// measured instead of judged by eye. Shared by `bun run eval` and its tests.
import { catalogPaint, paintKey } from './paintCatalog.ts';
import { parseTimestampToSeconds } from './guideDb.ts';

/** The parts of a guide that are scored. A whole guide has them; so does an answer key with nothing else. */
export interface ScoredGuide {
  title?: string;
  instructor?: string;
  model?: { name?: string };
  faction?: { name?: string };
  paints?: Array<{ name: string; brand?: string }>;
  steps?: Array<{ section?: string; title: string; instruction?: string; paintsUsed?: Array<string>; timestamp?: string }>;
}

export interface GuideScore {
  /** 0 to 100: paints 35, steps 35, the paints within steps 10, names 15, times 5. */
  overall: number;
  paints: { precision: number; recall: number; f1: number; missed: Array<string>; extra: Array<string>; wrongMaker: Array<string> };
  /**
   * `missed`: every expected step that nothing was made for. `merged`: those of them
   * that were not left out but folded into another step (see mergedInto); the rest of
   * `missed` is missing outright.
   */
  steps: { precision: number; recall: number; f1: number; expected: number; made: number; matched: number; missed: Array<string>; merged: Array<string>; repeated: number };
  /** Among matched steps: how far their paints agree, 0 to 1. */
  stepPaints: number;
  /** Among matched steps with a time in both: the share within twenty seconds. Null when none can be compared. */
  times: number | null;
  /** The model, faction and instructor: which were right. */
  names: { model: boolean; faction: boolean; instructor: boolean; score: number };
}

const words = (text: string | undefined) =>
  (text ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1);

/** How much two sets share: twice what is common over the sum of both (F1). 1 when both are empty. */
function overlap<T>(a: Iterable<T>, b: Iterable<T>): number {
  const left = new Set(a);
  const right = new Set(b);
  if (left.size === 0 && right.size === 0) {return 1;}
  let common = 0;
  for (const item of left) {
    if (right.has(item)) {common += 1;}
  }
  return (2 * common) / (left.size + right.size);
}

const f1 = (precision: number, recall: number) => (precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall));

/** A paint as it is compared: the catalogue's paint where it knows the name, else the name tidied. */
const paintId = (name: string, brand?: string) => catalogPaint(name, brand)?.id ?? `?:${paintKey(name)}`;

/** Two names agree when at least half the words of the shorter are in the longer: "Primaris Captain" and "Captain in Gravis Armour". */
function sameName(expected: string | undefined, made: string | undefined): boolean {
  const want = new Set(words(expected));
  const got = new Set(words(made));
  if (want.size === 0) {return true;}
  if (got.size === 0 || /^unknown\b/i.test(made ?? '')) {return false;}
  const [fewer, more] = want.size <= got.size ? [want, got] : [got, want];
  let shared = 0;
  for (const word of fewer) {
    if (more.has(word)) {shared += 1;}
  }
  return shared / fewer.size >= 0.5;
}

type Step = NonNullable<ScoredGuide['steps']>[number];

/** How alike two steps are: what they say, and the paints they use. */
function likeness(a: Step, b: Step): number {
  const said = overlap(words(`${a.title} ${a.instruction ?? ''}`), words(`${b.title} ${b.instruction ?? ''}`));
  const paints = overlap((a.paintsUsed ?? []).map((name) => paintId(name)), (b.paintsUsed ?? []).map((name) => paintId(name)));
  const bothBare = (a.paintsUsed ?? []).length === 0 && (b.paintsUsed ?? []).length === 0;
  return bothBare ? said : said * 0.6 + paints * 0.4;
}

/** Steps less alike than this are different steps. */
const SAME_STEP = 0.34;

/**
 * Pairs each expected step with the step made for it: the best-fitting pairs first, each
 * step used once. Order is not required: a guide that tells the same steps in another
 * order has still found them.
 */
function pairSteps(expected: Array<Step>, made: Array<Step>): Array<[number, number]> {
  const candidates = expected
    .flatMap((want, i) => made.map((got, j) => ({ i, j, like: likeness(want, got) })))
    .filter((pair) => pair.like >= SAME_STEP)
    .sort((a, b) => b.like - a.like);
  const usedExpected = new Set<number>();
  const usedMade = new Set<number>();
  const pairs: Array<[number, number]> = [];
  for (const { i, j } of candidates) {
    if (usedExpected.has(i) || usedMade.has(j)) {continue;}
    usedExpected.add(i);
    usedMade.add(j);
    pairs.push([i, j]);
  }
  return pairs;
}

/**
 * Whether an expected step that nothing was made for was folded into a step made for
 * another: the owner's "merged", as against "missing". Told by the paints, which is what
 * a merge carries over: the made step uses every paint this one does, and more besides,
 * and (where both are timed) is within three minutes of it. A step with no paints
 * cannot be told this way, and counts as missing.
 */
function mergedInto(lost: Step, made: Step): boolean {
  const mine = new Set((lost.paintsUsed ?? []).map((name) => paintId(name)));
  const theirs = new Set((made.paintsUsed ?? []).map((name) => paintId(name)));
  if (mine.size === 0 || theirs.size <= mine.size || ![...mine].every((id) => theirs.has(id))) {return false;}
  const [at, madeAt] = [parseTimestampToSeconds(lost.timestamp), parseTimestampToSeconds(made.timestamp)];
  return at === null || madeAt === null || Math.abs(at - madeAt) <= 180;
}

const share = (part: number, whole: number) => (whole === 0 ? 1 : part / whole);

/** How well a guide that was made agrees with the answer key for its video. */
export function scoreGuide(expected: ScoredGuide, made: ScoredGuide): GuideScore {
  const wantPaints = new Map((expected.paints ?? []).map((paint) => [paintId(paint.name, paint.brand), paint]));
  const gotPaints = new Map((made.paints ?? []).map((paint) => [paintId(paint.name, paint.brand), paint]));
  const found = [...wantPaints.keys()].filter((id) => gotPaints.has(id));
  const paintPrecision = share(found.length, gotPaints.size);
  const paintRecall = share(found.length, wantPaints.size);

  const wantSteps = expected.steps ?? [];
  const gotSteps = made.steps ?? [];
  const pairs = pairSteps(wantSteps, gotSteps);
  const stepPrecision = share(pairs.length, gotSteps.length);
  const stepRecall = share(pairs.length, wantSteps.length);
  const timed = pairs.flatMap(([i, j]) => {
    const want = parseTimestampToSeconds(wantSteps[i].timestamp);
    const got = parseTimestampToSeconds(gotSteps[j].timestamp);
    return want !== null && got !== null ? [Math.abs(want - got) <= 20] : [];
  });
  const stepPaints =
    pairs.length === 0
      ? 0
      : pairs.reduce(
          (sum, [i, j]) =>
            sum + overlap((wantSteps[i].paintsUsed ?? []).map((n) => paintId(n)), (gotSteps[j].paintsUsed ?? []).map((n) => paintId(n))),
          0
        ) / pairs.length;
  const names = {
    model: sameName(expected.model?.name, made.model?.name),
    faction: sameName(expected.faction?.name, made.faction?.name),
    instructor: sameName(expected.instructor, made.instructor),
  };
  const nameScore = (Number(names.model) + Number(names.faction) + Number(names.instructor)) / 3;
  const times = timed.length === 0 ? null : timed.filter(Boolean).length / timed.length;
  const repeated = gotSteps.filter((step, i) => gotSteps.findIndex((other) => likeness(other, step) > 0.9) < i).length;

  const paintsF1 = f1(paintPrecision, paintRecall);
  const stepsF1 = f1(stepPrecision, stepRecall);
  return {
    // With no times to compare, their five points go by the steps.
    overall: Math.round((paintsF1 * 35 + stepsF1 * 35 + stepPaints * 10 + nameScore * 15 + (times ?? stepsF1) * 5) * 10) / 10,
    paints: {
      precision: paintPrecision,
      recall: paintRecall,
      f1: paintsF1,
      missed: [...wantPaints].flatMap(([id, paint]) => (gotPaints.has(id) ? [] : [paint.name])),
      extra: [...gotPaints].flatMap(([id, paint]) => (wantPaints.has(id) ? [] : [paint.name])),
      wrongMaker: found.flatMap((id) => {
        const want = wantPaints.get(id)?.brand?.toLowerCase() ?? '';
        const got = gotPaints.get(id)?.brand?.toLowerCase() ?? '';
        return want && got && want !== got ? [gotPaints.get(id)?.name ?? id] : [];
      }),
    },
    steps: {
      precision: stepPrecision,
      recall: stepRecall,
      f1: stepsF1,
      expected: wantSteps.length,
      made: gotSteps.length,
      matched: pairs.length,
      missed: wantSteps.flatMap((step, i) => (pairs.some(([want]) => want === i) ? [] : [step.title])),
      // Folded into a step that was made for another expected step.
      merged: wantSteps.flatMap((step, i) =>
        !pairs.some(([want]) => want === i) && pairs.some(([, got]) => mergedInto(step, gotSteps[got])) ? [step.title] : []
      ),
      repeated,
    },
    stepPaints,
    times,
    names: { ...names, score: nameScore },
  };
}

/** The answer key for a guide: what is scored, and nothing else (no photos, no ids). */
export function answerKeyOf(guide: ScoredGuide & { sourceVideo?: { fileName?: string } }): { video: string; expected: ScoredGuide } {
  return {
    video: guide.sourceVideo?.fileName ?? '',
    expected: {
      title: guide.title,
      instructor: guide.instructor,
      model: { name: guide.model?.name },
      faction: { name: guide.faction?.name },
      paints: (guide.paints ?? []).map(({ name, brand }) => ({ name, brand })),
      steps: (guide.steps ?? []).map(({ section, title, instruction, paintsUsed, timestamp }) => ({ section, title, instruction, paintsUsed, timestamp })),
    },
  };
}
