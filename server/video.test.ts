import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { isAlternateImage } from '../src/services/guideExtraction.ts';
import type { FinishedModelImage } from '../src/types/paintingGuide.ts';
import { compressVideoForUpload } from './videoCompression.ts';
import {
  bestMomentNear,
  extractFinishedModelFrames,
  getVideoDurationSeconds,
  isInterlaced,
} from './videoFrames.ts';

const primaries = (images: Array<FinishedModelImage>) => images.filter((img) => !isAlternateImage(img));

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork-test-'));
const clip = path.join(dir, 'clip.mp4');

if (hasFfmpeg) {
  // 8 seconds of 720p test pattern with a tone: big enough that compression must win.
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=duration=8:size=1280x720:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '6M', '-c:a', 'aac', clip,
  ]);
}

test('compression shrinks a video and keeps its length', { skip: !hasFfmpeg }, async () => {
  const inputSize = fs.statSync(clip).size;
  const out = await compressVideoForUpload(clip, inputSize, { enabled: true });
  assert.ok(out, 'expected a compressed file');
  try {
    assert.ok(out.size < inputSize / 2, `expected at least 2x smaller, got ${inputSize} -> ${out.size}`);
    const duration = await getVideoDurationSeconds(out.path);
    assert.ok(duration !== null && Math.abs(duration - 8) < 1, `duration was ${duration}`);
  } finally {
    fs.unlinkSync(out.path);
  }
});

test('compression falls back to the original instead of failing', { skip: !hasFfmpeg }, async () => {
  const size = fs.statSync(clip).size;
  // ffmpeg missing
  assert.equal(
    await compressVideoForUpload(clip, size, { enabled: true, ffmpegPath: 'ffmpeg-does-not-exist' }),
    null
  );
  // result not smaller than the input
  assert.equal(await compressVideoForUpload(clip, 1, { enabled: true }), null);
  // not a video
  const junk = path.join(dir, 'junk.mp4');
  fs.writeFileSync(junk, 'not a video');
  assert.equal(await compressVideoForUpload(junk, 11, { enabled: true }), null);
  // switched off
  assert.equal(await compressVideoForUpload(clip, size, { enabled: false }), null);
});

test('compression stops when cancelled', { skip: !hasFfmpeg }, async () => {
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(
    compressVideoForUpload(clip, fs.statSync(clip).size, { enabled: true, signal: abort.signal })
  );
});

test('finished-model frames are captured at the reported timestamps', { skip: !hasFfmpeg }, async () => {
  const result = await extractFinishedModelFrames(clip, [
    { timestamp: '0:02', angle: 'Front', caption: 'Front view' },
    { timestamp: '0:05-0:07', angle: 'Back', caption: 'Back view' },
  ]);
  assert.equal(result.problem, undefined);
  const photos = primaries(result.images);
  assert.equal(photos.length, 2);
  assert.match(photos[0].dataUrl, /^data:image\/jpeg;base64,/);
  assert.equal(photos[1].angle, 'Back');

  // Each photo is followed by stand-ins from a few seconds either side (0:02 in an
  // 8-second clip has room for one after and none before 0:00 at -3s; 0:05 has more).
  assert.equal(isAlternateImage(result.images[0]), false);
  assert.equal(isAlternateImage(result.images[1]), true, 'stand-ins follow their photo');
  const standIns = result.images.filter(isAlternateImage);
  assert.ok(standIns.length >= 2 && standIns.length <= 6, `stand-ins: ${standIns.length}`);
  assert.notEqual(result.images[1].dataUrl, result.images[0].dataUrl, 'taken at a different moment');
});

test('frame capture falls back to a closing shot when timestamps are unusable', { skip: !hasFfmpeg }, async () => {
  for (const showcase of [[], [{ timestamp: 'near the end', angle: 'Front', caption: 'x' }], undefined]) {
    const result = await extractFinishedModelFrames(clip, showcase);
    assert.equal(primaries(result.images).length, 1, JSON.stringify(showcase));
    assert.equal(result.problem, undefined);
  }
});

test('frame capture works without ffprobe', { skip: !hasFfmpeg }, async () => {
  assert.ok(
    Math.abs((await getVideoDurationSeconds(clip, 'ffmpeg', 'ffprobe-does-not-exist'))! - 8) < 1
  );
  const result = await extractFinishedModelFrames(clip, [], { ffprobePath: 'ffprobe-does-not-exist' });
  assert.equal(primaries(result.images).length, 1);
});

test('frame capture explains itself when ffmpeg is missing or the file is unreadable', async () => {
  const missing = await extractFinishedModelFrames(
    clip,
    [{ timestamp: '0:02', angle: 'Front', caption: 'x' }],
    { ffmpegPath: 'ffmpeg-does-not-exist', ffprobePath: 'ffprobe-does-not-exist' }
  );
  assert.equal(missing.images.length, 0);
  assert.match(missing.problem ?? '', /ffmpeg was not found/);

  if (hasFfmpeg) {
    const junk = path.join(dir, 'junk2.mp4');
    fs.writeFileSync(junk, 'not a video');
    const unreadable = await extractFinishedModelFrames(junk, [
      { timestamp: '0:02', angle: 'Front', caption: 'x' },
    ]);
    assert.equal(unreadable.images.length, 0);
    assert.match(unreadable.problem ?? '', /No finished-model photos/);
  }
});

test('interlaced footage is recognised and progressive footage is left alone', { skip: !hasFfmpeg }, async () => {
  const interlaced = path.join(dir, 'interlaced.mp4');
  // Weave pairs of fast-moving frames into combed ones, stored without an interlaced flag.
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=duration=4:size=640x480:rate=50',
    '-vf', 'tinterlace=mode=interleave_top', '-r', '25',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', interlaced,
  ]);
  assert.equal(await isInterlaced(interlaced, 1), true);
  assert.equal(await isInterlaced(clip, 1), false);
  assert.equal(await isInterlaced(path.join(dir, 'missing.mp4'), 1), false);
  assert.equal(await isInterlaced(clip, 1, 'ffmpeg-does-not-exist'), false);

  const result = await extractFinishedModelFrames(interlaced, [{ timestamp: '0:02', angle: 'Front', caption: 'x' }]);
  assert.equal(primaries(result.images).length, 1, 'still captured, through the deinterlacer');
});

test('the cleanest frame near the named moment is chosen', { skip: !hasFfmpeg }, async () => {
  // Sharp test pattern, except for a blown-out white flash from 2.0s to 3.0s.
  const flash = path.join(dir, 'flash.mp4');
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=duration=6:size=640x360:rate=30',
    '-vf', "drawbox=enable='between(t,2,3)':x=0:y=0:w=iw:h=ih:color=white:t=fill",
    '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '15', flash,
  ]);
  const options = { deinterlace: false, duration: 6 };
  const moved = await bestMomentNear(flash, 2.5, options);
  assert.ok(moved < 2 || moved > 3, `expected to leave the flash, got ${moved}`);
  const stayed = await bestMomentNear(flash, 4.5, options);
  assert.ok(Math.abs(stayed - 4.5) < 0.2, `nothing wrong at 4.5s, got ${stayed}`);
  assert.equal(await bestMomentNear(flash, 5.9, options) <= 5.5, true, 'never past the end');
  assert.equal(await bestMomentNear(flash, 2.5, { ...options, ffmpegPath: 'ffmpeg-does-not-exist' }), 2.5);
});
