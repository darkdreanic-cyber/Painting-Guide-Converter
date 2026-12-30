import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { findVideo, readCases, report, runCase } from './evalRun.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork-eval-'));
const EXPECTED = {
  instructor: 'Duncan',
  model: { name: 'Captain' },
  faction: { name: 'Ultramarines' },
  paints: [{ name: 'Macragge Blue', brand: 'Citadel' }, { name: 'Nuln Oil', brand: 'Citadel' }],
  steps: [
    { title: 'Basecoat the armour', instruction: 'Two thin coats of blue.', paintsUsed: ['Macragge Blue'], timestamp: '0:30' },
    { title: 'Shade the recesses', instruction: 'Wash into the recesses.', paintsUsed: ['Nuln Oil'], timestamp: '2:00' },
  ],
};

test('answer keys are read from a folder, and their videos found by name', () => {
  const cases = path.join(dir, 'cases');
  fs.mkdirSync(path.join(dir, 'videos', 'Citadel', 'Marines'), { recursive: true });
  fs.mkdirSync(cases);
  fs.writeFileSync(path.join(cases, 'captain.case.json'), JSON.stringify({ video: 'captain.mp4', expected: EXPECTED }));
  fs.writeFileSync(path.join(cases, 'broken.json'), '{ not json');
  fs.writeFileSync(path.join(cases, 'no-video.json'), JSON.stringify({ expected: EXPECTED }));
  fs.writeFileSync(path.join(cases, 'notes.txt'), 'not a case');
  assert.deepEqual(readCases(cases).map((each) => [each.name, each.video]), [['captain', 'captain.mp4']]);
  assert.deepEqual(readCases(path.join(dir, 'nowhere')), []);

  const video = path.join(dir, 'videos', 'Citadel', 'Marines', 'captain.mp4');
  fs.writeFileSync(video, 'video');
  assert.equal(findVideo('captain.mp4', [path.join(dir, 'nowhere'), path.join(dir, 'videos')]), video);
  assert.equal(findVideo(video, []), video, 'a full path is taken as it is');
  assert.equal(findVideo('other.mp4', [path.join(dir, 'videos')]), null);
  assert.equal(findVideo('captain.mp4', [path.join(dir, 'videos')], 1), null, 'no deeper than asked');
});

test('a case is sent to the app as a video, and the guide it returns is scored', async () => {
  const video = path.join(dir, 'run.webm');
  fs.writeFileSync(video, 'the bytes of a video');
  const seen: Array<{ url?: string; type?: string; name?: string; body: string }> = [];
  let answer: object = { guide: { ...EXPECTED, steps: [EXPECTED.steps[0]], tags: ['local-model'] } };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString();
    });
    req.on('end', () => {
      seen.push({ url: req.url, type: req.headers['content-type'], name: String(req.headers['x-file-name']), body });
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      res.write(`${JSON.stringify({ progress: 'Listening...' })}\n`);
      res.end(`${JSON.stringify(answer)}\n`);
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const app = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const progress: Array<string> = [];
    const result = await runCase(app, video, { name: 'captain', video: 'run.webm', expected: EXPECTED }, (message) => progress.push(message));
    assert.deepEqual(seen, [{ url: '/api/analyze-uploaded-video', type: 'video/webm', name: 'run.webm', body: 'the bytes of a video' }]);
    assert.deepEqual(progress, ['Listening...']);
    assert.equal(result.madeBy, 'local model');
    assert.deepEqual([result.score?.steps.matched, result.score?.steps.expected, result.score?.paints.f1], [1, 2, 1]);
    assert.ok((result.score?.overall ?? 0) > 60 && (result.score?.overall ?? 100) < 95);

    answer = { error: 'Gemini is out for the day.', status: 500 };
    assert.deepEqual(await runCase(app, video, { name: 'captain', video: 'run.webm', expected: EXPECTED }), { name: 'captain', problem: 'Gemini is out for the day.' });
  } finally {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  }
  const down = await runCase('http://127.0.0.1:9', video, { name: 'captain', video: 'run.webm', expected: EXPECTED });
  assert.ok(down.problem && !down.score);
});

const score = (overall: number, missed: Array<string> = []) => ({
  overall,
  paints: { precision: 1, recall: 0.5, f1: 0.67, missed, extra: [], wrongMaker: [] },
  steps: { precision: 1, recall: 1, f1: 1, expected: 4, made: 4, matched: 4, missed: [], repeated: 1 },
  stepPaints: 0.9,
  times: null,
  names: { model: true, faction: false, instructor: true, score: 2 / 3 },
});

test('the report says what was missed and how each score moved since the last run', () => {
  const text = report(
    [
      { name: 'captain', score: score(71.5, ['Nuln Oil']), seconds: 212, madeBy: 'local model' },
      { name: 'liberator', score: score(80), seconds: 95, madeBy: 'main model' },
      { name: 'gone', problem: 'the video "gone.mp4" was not found.' },
    ],
    [{ name: 'captain', score: score(60) }]
  );
  assert.match(text, /captain +71\.5 +\+11\.5 +67% +100% +90% +67% +- +212s +local model/);
  assert.match(text, /paints missed: Nuln Oil/);
  assert.match(text, /1 steps told twice/);
  assert.match(text, /wrong: faction/);
  assert.match(text, /liberator +80\.0 +new/);
  assert.match(text, /gone +no guide: the video "gone\.mp4" was not found\./);
  assert.match(text, /Average 75\.8 over 2 guides, \+11\.5 on the 1 also in the last run\./);
});
