// bun run eval: makes each answer key's video into a guide again with the running app,
// scores it against the key, and says how the scores moved since the last run.
//
//   1. Start the app (bun run app), set up as it is to be measured: LOCAL_MODEL, GEMINI_READS and so on.
//   2. Open a guide you have checked and choose "Save as answer key": in the app on this
//      computer it goes straight into eval/cases.
//   3. The first time, say where the videos are: bun run eval -- --videos "D:/Painting videos"
//      (several folders, separated as PATH is). It is remembered; after that:
//   4. bun run eval
//
// To measure a model, or several side by side, without changing the app's settings:
//   bun run eval -- --model gemini-helium
//   bun run eval -- --compare gemini-helium,gemini-flash-latest
//   bun run eval -- --compare gemini-helium,gemini-flash-latest --second-look gemini-flash-lite-latest
// --model and --compare name the model that writes the guide, with nothing standing in
// for it, so a score is that model's own. --second-look names the model that makes the
// second look for missed or merged steps; left out, the writer makes it. Model ids are
// listed at /api/gemini-models while the app is running.
import fs from 'node:fs';
import path from 'node:path';
import { casesDir as defaultCasesDir, compareReport, findVideo, readCases, report, runCase } from '../server/evalRun.ts';
import type { CaseResult } from '../server/evalRun.ts';

const arg = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? undefined : process.argv[at + 1];
};

const casesDir = arg('cases') ? path.resolve(arg('cases') ?? '') : defaultCasesDir();
const resultsDir = path.resolve(arg('results') ?? 'eval/results');
const appUrl = (arg('app') ?? `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/$/, '');
const only = arg('only');
// Where the videos are: said once with --videos (or EVAL_VIDEOS), and remembered beside
// the answer keys for every run after.
const videosFile = path.join(path.dirname(casesDir), 'videos.txt');
const said = arg('videos') || process.env.EVAL_VIDEOS || '';
if (said) {
  fs.mkdirSync(path.dirname(videosFile), { recursive: true });
  fs.writeFileSync(videosFile, said);
}
const folders = (said || (fs.existsSync(videosFile) ? fs.readFileSync(videosFile, 'utf8').trim() : '')).split(path.delimiter).filter(Boolean);

const cases = readCases(casesDir).filter((each) => !only || each.name.includes(only));
if (cases.length === 0) {
  console.log(`No answer keys in ${casesDir}. In the app on this computer, open a guide you have checked and choose "Save as answer key".`);
  process.exit(1);
}
if (!(await fetch(`${appUrl}/api/health`).then((res) => res.ok, () => false))) {
  console.log(`The app is not running at ${appUrl}. Start it with: bun run app`);
  process.exit(1);
}

const secondLook = arg('second-look');
const writers: Array<string | undefined> = (arg('compare') ?? arg('model') ?? '').split(',').map((each) => each.trim()).filter(Boolean);
// With no model named, one run with the app as it is set up.
if (writers.length === 0) {writers.push(undefined);}

const runs: Array<{ label: string; results: Array<CaseResult> }> = [];
for (const writer of writers) {
  const label = writer ?? 'as set up';
  if (writers.length > 1) {console.log(`\n${label}${secondLook ? `, second look by ${secondLook}` : ''}`);}
  const made: Array<CaseResult> = [];
  for (const each of cases) {
    const video = findVideo(each.video, folders);
    if (!video) {
      made.push({ name: each.name, problem: `the video "${each.video}" was not found. Say where the videos are: bun run eval -- --videos "the folder they are in".` });
      continue;
    }
    process.stdout.write(`${each.name}: `);
    const result = await runCase(appUrl, video, each, () => process.stdout.write('.'), { writer, secondLook });
    console.log(result.score ? ` ${result.score.overall.toFixed(1)}` : ` ${result.problem ?? ''}`);
    made.push(result);
  }
  runs.push({ label, results: made });
}

if (runs.length > 1) {
  // Each model's own report first, for what it missed; then all of them side by side.
  for (const run of runs) {console.log(`\n${run.label}\n${report(run.results)}`);}
  console.log(`\n${compareReport(runs)}`);
  fs.mkdirSync(resultsDir, { recursive: true });
  fs.writeFileSync(path.join(resultsDir, `compare-${new Date().toISOString().replaceAll(/[:.]/g, '-')}.txt`), compareReport(runs));
  process.exit(0);
}
const [{ results }] = runs;

fs.mkdirSync(resultsDir, { recursive: true });
const last = fs.readdirSync(resultsDir).filter((file) => file.endsWith('.json')).sort().at(-1);
const before = last ? (JSON.parse(fs.readFileSync(path.join(resultsDir, last), 'utf8')) as Array<CaseResult>) : [];
fs.writeFileSync(path.join(resultsDir, `${new Date().toISOString().replaceAll(/[:.]/g, '-')}.json`), JSON.stringify(results, null, 2));
console.log(`\n${report(results, before)}`);
