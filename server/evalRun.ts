// The scored test set: each answer key's video is made into a guide again by the running
// app, and the guide scored against the key. See `bun run eval` and src/utils/guideScore.
import fs from 'node:fs';
import path from 'node:path';
import { scoreGuide } from '../src/utils/guideScore.ts';
import type { GuideScore, ScoredGuide } from '../src/utils/guideScore.ts';

export interface EvalCase {
  /** What the case is called in the report: its file's name. */
  name: string;
  /** The video's file name, or its full path. */
  video: string;
  expected: ScoredGuide;
}

export interface CaseResult {
  name: string;
  score?: GuideScore;
  /** How the guide was made, from its tags: "local model", "backup model" or "main model". */
  madeBy?: string;
  seconds?: number;
  /** Why there is no score. */
  problem?: string;
}

const VIDEO_TYPES: { [extension: string]: string | undefined } = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
};

/** The cases in a folder: every .json file with a video and an expected guide. */
export function readCases(dir: string): Array<EvalCase> {
  if (!fs.existsSync(dir)) {return [];}
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .flatMap((file): Array<EvalCase> => {
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Partial<EvalCase> | null;
        return parsed && typeof parsed.video === 'string' && parsed.expected && typeof parsed.expected === 'object'
          ? [{ name: file.replace(/(\.case)?\.json$/, ''), video: parsed.video, expected: parsed.expected }]
          : [];
      } catch {
        return [];
      }
    });
}

/** Where a case's video is: the path it gives, or a file of that name somewhere under one of `folders`. */
export function findVideo(video: string, folders: Array<string>, depth = 5): string | null {
  if (path.isAbsolute(video) && fs.existsSync(video)) {return video;}
  const name = path.basename(video);
  const look = (dir: string, left: number): string | null => {
    let entries: Array<fs.Dirent>;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return null;
    }
    if (entries.some((entry) => entry.isFile() && entry.name === name)) {return path.join(dir, name);}
    if (left === 0) {return null;}
    for (const entry of entries) {
      const found = entry.isDirectory() && !entry.name.startsWith('.') ? look(path.join(dir, entry.name), left - 1) : null;
      if (found) {return found;}
    }
    return null;
  };
  for (const folder of folders) {
    const found = look(folder, depth);
    if (found) {return found;}
  }
  return null;
}

const MAKERS: { [tag: string]: string | undefined } = { 'local-model': 'local model', 'backup-model': 'backup model' };

/** Sends one video to the app, as the Add Videos page does, and scores the guide that comes back. */
export async function runCase(
  appUrl: string,
  videoPath: string,
  evalCase: EvalCase,
  onProgress?: (message: string) => void
): Promise<CaseResult> {
  const started = Date.now();
  try {
    const res = await fetch(`${appUrl}/api/analyze-uploaded-video`, {
      method: 'POST',
      headers: {
        'Content-Type': VIDEO_TYPES[path.extname(videoPath).toLowerCase()] ?? 'video/mp4',
        'X-Progress': 'stream',
        'X-File-Name': encodeURIComponent(path.basename(videoPath)),
      },
      // A file on disk as a body: read as it is sent, so a long video does not have to fit in memory.
      body: await fs.openAsBlob(videoPath),
    });
    const lines = (await res.text()).split('\n').filter(Boolean);
    let last: { guide?: ScoredGuide & { tags?: Array<string> }; error?: string; progress?: string } = {};
    for (const line of lines) {
      last = JSON.parse(line) as typeof last;
      if (last.progress) {onProgress?.(last.progress);}
    }
    if (!last.guide) {return { name: evalCase.name, problem: last.error ?? `The app answered ${res.status} with no guide.` };}
    return {
      name: evalCase.name,
      score: scoreGuide(evalCase.expected, last.guide),
      madeBy: (last.guide.tags ?? []).flatMap((tag) => MAKERS[tag] ?? [])[0] ?? 'main model',
      seconds: Math.round((Date.now() - started) / 1000),
    };
  } catch (error) {
    return { name: evalCase.name, problem: error instanceof Error ? error.message : String(error) };
  }
}

const percent = (value: number) => `${Math.round(value * 100)}%`.padStart(4);
const signed = (value: number) => (value > 0 ? `+${value.toFixed(1)}` : value.toFixed(1));

/**
 * The report: a line a case, and the average. With the run before, each line also says
 * how its score moved.
 */
export function report(results: Array<CaseResult>, before: Array<CaseResult> = []): string {
  const earlier = new Map(before.flatMap((result) => (result.score ? [[result.name, result.score.overall] as const] : [])));
  const width = Math.max(4, ...results.map((result) => result.name.length));
  const lines = [`${'case'.padEnd(width)}  score  change  paints  steps  step paints  names  times   time  made by`];
  for (const result of results) {
    if (!result.score) {
      lines.push(`${result.name.padEnd(width)}  no guide: ${result.problem ?? 'unknown'}`);
      continue;
    }
    const { score } = result;
    const was = earlier.get(result.name);
    lines.push(
      [
        result.name.padEnd(width),
        score.overall.toFixed(1).padStart(5),
        (was === undefined ? 'new' : signed(score.overall - was)).padStart(6),
        percent(score.paints.f1).padStart(6),
        percent(score.steps.f1).padStart(5),
        percent(score.stepPaints).padStart(11),
        percent(score.names.score).padStart(5),
        (score.times === null ? '-' : percent(score.times)).padStart(5),
        `${result.seconds ?? 0}s`.padStart(5),
        result.madeBy ?? '',
      ].join('  ')
    );
    const wrong = (['model', 'faction', 'instructor'] as const).filter((name) => !score.names[name]);
    const notes = [
      score.paints.missed.length > 0 ? `paints missed: ${score.paints.missed.join(', ')}` : '',
      score.paints.extra.length > 0 ? `paints that are not there: ${score.paints.extra.join(', ')}` : '',
      score.steps.missed.length > 0 ? `steps missed: ${score.steps.missed.join('; ')}` : '',
      score.steps.repeated > 0 ? `${score.steps.repeated} steps told twice` : '',
      wrong.length > 0 ? `wrong: ${wrong.join(', ')}` : '',
    ].filter(Boolean);
    for (const note of notes) {lines.push(`${' '.repeat(width)}    ${note}`);}
  }
  const scored = results.flatMap((result) => (result.score ? [result.score.overall] : []));
  if (scored.length > 0) {
    const mean = scored.reduce((sum, value) => sum + value, 0) / scored.length;
    const both = results.flatMap((result) => (result.score && earlier.has(result.name) ? [result.score.overall - (earlier.get(result.name) ?? 0)] : []));
    const moved = both.length > 0 ? `, ${signed(both.reduce((sum, value) => sum + value, 0) / both.length)} on the ${both.length} also in the last run` : '';
    lines.push('', `Average ${mean.toFixed(1)} over ${scored.length} ${scored.length === 1 ? 'guide' : 'guides'}${moved}.`);
  }
  return lines.join('\n');
}
