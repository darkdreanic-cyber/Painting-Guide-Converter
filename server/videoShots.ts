// Where a video cuts from one shot to the next. Photos are taken clear of the cuts,
// where the picture is half one shot and half another, and the search for the finished
// model looks into the shots themselves rather than at fixed points along the video.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/** How different two frames must be to count as a cut, out of 1. */
const CUT_THRESHOLD = 0.3;

/**
 * Roughly where the video cuts to a new shot, in seconds. Only keyframes are looked at,
 * which is what makes this take seconds rather than minutes. Most encoders put a
 * keyframe right on a cut; where one does not, the cut is reported at the next keyframe,
 * so these are for telling shots apart, not for timing to the frame (see cutsNear).
 * Empty when ffmpeg cannot say.
 */
export async function detectCuts(
  videoPath: string,
  options: { ffmpegPath?: string; signal?: AbortSignal } = {}
): Promise<Array<number>> {
  try {
    const { stderr } = await execFileAsync(
      options.ffmpegPath ?? 'ffmpeg',
      [
        '-hide_banner', '-skip_frame', 'nokey', '-i', videoPath, '-an',
        '-vf', `scale=160:-2,select='gt(scene,${CUT_THRESHOLD})',showinfo`,
        '-f', 'null', '-',
      ],
      { timeout: 180_000, maxBuffer: 64 * 1024 * 1024, signal: options.signal }
    );
    const cuts = Array.from(stderr.matchAll(/pts_time:([\d.]+)/g), (match) => Number(match[1]));
    return cuts.filter((t) => Number.isFinite(t) && t > 0).sort((a, b) => a - b);
  } catch (error) {
    if (options.signal?.aborted) {throw error;}
    return [];
  }
}

/**
 * The cuts within `window` seconds either side of one moment, found exactly by looking
 * at every frame of that short stretch. For keeping a single photo clear of a cut.
 */
export async function cutsNear(
  videoPath: string,
  seconds: number,
  options: { ffmpegPath?: string; signal?: AbortSignal; window?: number } = {}
): Promise<Array<number>> {
  const window = options.window ?? 1.6;
  const from = Math.max(0, seconds - window);
  try {
    const { stderr } = await execFileAsync(
      options.ffmpegPath ?? 'ffmpeg',
      [
        '-hide_banner', '-ss', from.toFixed(2), '-t', (seconds + window - from).toFixed(2), '-i', videoPath, '-an',
        '-vf', `scale=160:-2,select='gt(scene,${CUT_THRESHOLD})',showinfo`,
        '-f', 'null', '-',
      ],
      { timeout: 30_000, maxBuffer: 8 * 1024 * 1024, signal: options.signal }
    );
    // Seeking first makes ffmpeg count time from where it started.
    return Array.from(stderr.matchAll(/pts_time:([\d.]+)/g), (match) => from + Number(match[1])).filter(Number.isFinite);
  } catch (error) {
    if (options.signal?.aborted) {throw error;}
    return [];
  }
}

const inHand = new Map<string, Promise<Array<number>>>();

/**
 * The cuts of a video, worked out once however many callers ask. Started early, it is
 * ready by the time photos are taken and costs the job no time.
 */
export function cutsOf(videoPath: string, options: { ffmpegPath?: string } = {}): Promise<Array<number>> {
  let cuts = inHand.get(videoPath);
  if (!cuts) {
    cuts = detectCuts(videoPath, options).catch(() => []);
    inHand.set(videoPath, cuts);
    // Temporary files reuse names rarely, but the record need not outlive the job.
    setTimeout(() => inHand.delete(videoPath), 30 * 60_000).unref();
  }
  return cuts;
}

/**
 * `seconds`, moved if need be so that it is at least `margin` seconds clear of a cut.
 * It moves into the shot it was aiming at: backwards when the cut is just ahead,
 * forwards when it has only just happened.
 */
export function awayFromCuts(seconds: number, cuts: Array<number>, margin = 1.2): number {
  const ahead = cuts.find((cut) => cut >= seconds && cut - seconds < margin);
  if (ahead !== undefined) {return Math.max(0, ahead - margin);}
  const behind = cuts.filter((cut) => cut < seconds && seconds - cut < margin).at(-1);
  return behind === undefined ? seconds : behind + margin;
}

export interface Shot {
  start: number;
  end: number;
}

/** The shots between `start` and `end`, given where the cuts are. */
export function shotsWithin(cuts: Array<number>, start: number, end: number): Array<Shot> {
  const edges = [start, ...cuts.filter((cut) => cut > start && cut < end), end];
  return edges.slice(0, -1).map((edge, i) => ({ start: edge, end: edges[i + 1] }));
}

/**
 * Up to `count` moments from the middles of the longest shots in a stretch of video, in
 * the order they come. A long, settled shot is where a tutorial shows off the model.
 * Null when the stretch has too few shots to tell anything by.
 */
export function settledMoments(cuts: Array<number>, start: number, end: number, count: number): Array<number> | null {
  const shots = shotsWithin(cuts, start, end).filter((shot) => shot.end - shot.start >= 2);
  if (shots.length < 3) {return null;}
  return shots
    .sort((a, b) => b.end - b.start - (a.end - a.start))
    .slice(0, count)
    .map((shot) => Math.round(((shot.start + shot.end) / 2) * 10) / 10)
    .sort((a, b) => a - b);
}
