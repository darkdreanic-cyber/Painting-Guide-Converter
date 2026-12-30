import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

export const FIXTURES = path.resolve('e2e/.fixtures');
/** Thirty seconds of test pattern, small enough to be sent to Gemini in one request. */
export const SMALL_VIDEO = path.join(FIXTURES, 'Painting a Captain.webm');
/** Large enough that the local app compresses it first. */
export const LARGE_VIDEO = path.join(FIXTURES, 'Painting a Dreadnought.mp4');

const ffmpeg = (...args: Array<string>) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);

/** Makes the test videos once. They are generated rather than committed: ffmpeg is needed anyway. */
export default function globalSetup(): void {
  if (!fs.existsSync(path.resolve('dist/index.html'))) {
    throw new Error('Build the app first: bun run build (or use bun run test:e2e, which does).');
  }
  if (spawnSync('ffmpeg', ['-version']).status !== 0) {
    throw new Error('These tests need ffmpeg, to make their videos and for the local app to read them.');
  }
  fs.mkdirSync(FIXTURES, { recursive: true });
  if (!fs.existsSync(SMALL_VIDEO)) {
    ffmpeg('-f', 'lavfi', '-i', 'testsrc2=duration=30:size=640x360:rate=10', '-c:v', 'libvpx', '-b:v', '300k', SMALL_VIDEO);
  }
  if (!fs.existsSync(LARGE_VIDEO)) {
    ffmpeg(
      '-f', 'lavfi', '-i', 'testsrc2=duration=14:size=1280x720:rate=30',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '11M', '-minrate', '11M', '-maxrate', '11M', '-bufsize', '2M',
      LARGE_VIDEO
    );
  }
}
