// bun run eval: makes each answer key's video into a guide again with the running app,
// scores it against the key, and says how the scores moved since the last run.
//
//   1. Start the app (bun run app), set up as it is to be measured: LOCAL_MODEL, GEMINI_READS and so on.
//   2. Put answer keys in eval/cases ("Save as answer key" on a reviewed guide makes one).
//   3. Say where the videos are: EVAL_VIDEOS="D:/Painting videos" (several, separated as PATH is).
//   4. bun run eval
import fs from 'node:fs';
import path from 'node:path';
import { findVideo, readCases, report, runCase } from '../server/evalRun.ts';
import type { CaseResult } from '../server/evalRun.ts';

const arg = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? undefined : process.argv[at + 1];
};

const casesDir = path.resolve(arg('cases') ?? 'eval/cases');
const resultsDir = path.resolve(arg('results') ?? 'eval/results');
const appUrl = (arg('app') ?? `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/$/, '');
const only = arg('only');
const folders = (process.env.EVAL_VIDEOS ?? '').split(path.delimiter).filter(Boolean);

const cases = readCases(casesDir).filter((each) => !only || each.name.includes(only));
if (cases.length === 0) {
  console.log(`No answer keys in ${casesDir}. Open a guide you have checked, choose "Save as answer key", and put the file there.`);
  process.exit(1);
}
if (!(await fetch(`${appUrl}/api/health`).then((res) => res.ok, () => false))) {
  console.log(`The app is not running at ${appUrl}. Start it with: bun run app`);
  process.exit(1);
}

const results: Array<CaseResult> = [];
for (const each of cases) {
  const video = findVideo(each.video, folders);
  if (!video) {
    results.push({ name: each.name, problem: `the video "${each.video}" was not found. Set EVAL_VIDEOS to the folder it is in.` });
    continue;
  }
  process.stdout.write(`${each.name}: `);
  const result = await runCase(appUrl, video, each, () => process.stdout.write('.'));
  console.log(result.score ? ` ${result.score.overall.toFixed(1)}` : ` ${result.problem ?? ''}`);
  results.push(result);
}

fs.mkdirSync(resultsDir, { recursive: true });
const last = fs.readdirSync(resultsDir).filter((file) => file.endsWith('.json')).sort().at(-1);
const before = last ? (JSON.parse(fs.readFileSync(path.join(resultsDir, last), 'utf8')) as Array<CaseResult>) : [];
fs.writeFileSync(path.join(resultsDir, `${new Date().toISOString().replaceAll(/[:.]/g, '-')}.json`), JSON.stringify(results, null, 2));
console.log(`\n${report(results, before)}`);
