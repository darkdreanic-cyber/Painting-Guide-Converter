// Scoring the app against the owner's answer keys, from a page in the app and with no
// terminal: what `bun run eval` does, run here, its results sent as they arrive and
// kept on disk so the last run is still there after a restart.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import { IS_LOCAL_APP, PORT, askedModels } from '../appState.ts';
import { casesDir, findVideo, readCases, runCase } from '../evalRun.ts';
import type { CaseResult } from '../evalRun.ts';
import { asyncHandler, whenClosed } from '../replies.ts';

/** One model's results over the answer keys. */
export interface AccuracyRun {
  /** The model that wrote the guides, or "as set up" when none was named. */
  label: string;
  results: Array<CaseResult>;
}

/** A scoring: when it was made, with what, and what came of it. */
export interface AccuracyRecord {
  at: string;
  secondLook?: string;
  runs: Array<AccuracyRun>;
}

const evalDir = () => path.dirname(casesDir());
const videosFile = () => path.join(evalDir(), 'videos.txt');
const recordFile = () => path.join(evalDir(), 'results', 'accuracy.json');

/** The folders the videos are looked for in, as last said (here or to `bun run eval`). */
export function videoFolders(): Array<string> {
  try {
    return fs.readFileSync(videosFile(), 'utf8').trim().split(path.delimiter).filter(Boolean);
  } catch {
    return [];
  }
}

/** The last scoring and the one before it, as kept on disk. */
export function readRecords(file = recordFile()): { latest: AccuracyRecord | null; previous: AccuracyRecord | null } {
  try {
    const kept = JSON.parse(fs.readFileSync(file, 'utf8')) as { latest?: AccuracyRecord; previous?: AccuracyRecord } | null;
    return { latest: kept?.latest ?? null, previous: kept?.previous ?? null };
  } catch {
    return { latest: null, previous: null };
  }
}

/** Keeps a scoring as the latest, the one it replaces becoming the one before. */
export function keepRecord(record: AccuracyRecord, file = recordFile()): void {
  const { latest } = readRecords(file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ latest: record, previous: latest }, null, 2));
}

/**
 * How many requests a scoring makes on the key, near enough: each video is read twice
 * (the guide, then the second look) by each model scored.
 */
export const requestsFor = (videos: number, models: number) => videos * Math.max(1, models) * 2;

/** One at a time: two scorings at once would only get in each other's way. */
let scoring = false;

export function accuracyRoutes(app: Express): void {
  // What there is to score against, where the videos are, and what the last scoring found.
  app.get('/api/accuracy', (_req, res) => {
    const folders = videoFolders();
    res.json({
      keys: readCases(casesDir()).map((each) => ({
        name: each.name,
        // As the owner knows it: the guide's own title.
        title: (typeof each.expected.title === 'string' && each.expected.title.trim()) || each.name,
        video: each.video,
        found: findVideo(each.video, folders) !== null,
      })),
      videosFolder: folders.join(path.delimiter),
      scoring,
      ...readRecords(),
    });
  });

  // Where the videos are, said once.
  app.post('/api/accuracy/videos-folder', express.json({ limit: '100kb' }), (req, res) => {
    const said = (req.body as { folder?: unknown } | null)?.folder;
    const folders = typeof said === 'string' ? said.split(path.delimiter).map((each) => each.trim()).filter(Boolean) : [];
    const missing = folders.find((folder) => !fs.existsSync(folder) || !fs.statSync(folder).isDirectory());
    if (!IS_LOCAL_APP || folders.length === 0 || missing !== undefined) {
      res.status(400).json({ error: missing === undefined ? 'Say which folder the videos are in.' : `There is no folder at ${missing} on this computer.` });
      return;
    }
    fs.mkdirSync(evalDir(), { recursive: true });
    fs.writeFileSync(videosFile(), folders.join(path.delimiter));
    res.json({ videosFolder: folders.join(path.delimiter) });
  });

  // Scores the app against every answer key, with each model asked for, a line at a time.
  app.post('/api/accuracy/run', express.json({ limit: '100kb' }), asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as { models?: unknown; secondLook?: unknown };
    if (!IS_LOCAL_APP || scoring) {
      res.status(scoring ? 409 : 400).json({ error: scoring ? 'A scoring is already under way.' : 'Scoring is done by the app running on this computer.' });
      return;
    }
    // Only names that could be models; none named means the app as it is set up.
    const named = (Array.isArray(body.models) ? body.models : []).flatMap((each) => askedModels({ writer: each }).writer ?? []).slice(0, 2);
    const writers: Array<string | undefined> = named.length > 0 ? named : [undefined];
    const { secondLook } = askedModels({ secondLook: body.secondLook });
    const cases = readCases(casesDir());
    const folders = videoFolders();

    const gone = whenClosed(res);
    res.status(200).setHeader('Content-Type', 'application/x-ndjson');
    res.setHeader('Cache-Control', 'no-cache');
    res.flushHeaders();
    const say = (line: object) => {
      if (!res.writableEnded) {res.write(`${JSON.stringify(line)}\n`);}
    };
    scoring = true;
    try {
      const runs: Array<AccuracyRun> = [];
      for (const writer of writers) {
        const run: AccuracyRun = { label: writer ?? 'as set up', results: [] };
        runs.push(run);
        for (const each of cases) {
          if (gone.aborted) {return;}
          say({ model: run.label, name: each.name, working: true });
          const video = findVideo(each.video, folders);
          const result: CaseResult = video
            ? await runCase(`http://127.0.0.1:${PORT}`, video, each, (message) => say({ model: run.label, name: each.name, progress: message }), { writer, secondLook }, gone)
            : { name: each.name, problem: `The video “${each.video}” was not found in the videos folder.` };
          if (gone.aborted) {return;}
          run.results.push(result);
          say({ model: run.label, result });
        }
      }
      const record: AccuracyRecord = { at: new Date().toISOString(), secondLook, runs };
      // Kept only when it ran to the end: half a scoring is not one to compare the next with.
      keepRecord(record);
      say({ done: true, ...readRecords() });
    } finally {
      scoring = false;
      res.end();
    }
  }));
}
