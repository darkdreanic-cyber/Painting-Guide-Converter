import test from 'node:test';
import assert from 'node:assert/strict';
import {
  projectMomentum,
  releaseVelocity,
  rubberband,
  SETTLE,
  shouldDismiss,
  springAt,
  springIsResting,
  THROWN,
} from './fluid';

const close = (actual: number, expected: number, tolerance: number, note = '') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${note} expected ~${expected}, got ${actual}`);

test('a flick is projected to where it would coast to', () => {
  close(projectMomentum(1000), 499, 0.5);
  close(projectMomentum(-1000), -499, 0.5);
  assert.equal(projectMomentum(0), 0);
  assert.ok(projectMomentum(1000, 0.99) < projectMomentum(1000), 'a snappier rate coasts less far');
});

test('a short fast flick dismisses, a long slow drag that stops short does not', () => {
  const width = 256;
  assert.equal(shouldDismiss(30, 900, width), true, 'small travel, real speed');
  assert.equal(shouldDismiss(110, 0, width), false, 'nearly halfway, but stopped');
  assert.equal(shouldDismiss(140, 0, width), true, 'past halfway');
  assert.equal(shouldDismiss(200, -900, width), false, 'thrown back the other way');
});

test('rubber-banding follows less and less, and never stops dead', () => {
  const size = 300;
  assert.equal(rubberband(0, size), 0);
  const near = rubberband(20, size);
  const far = rubberband(200, size);
  const further = rubberband(400, size);
  assert.ok(near < 20 && near > 8, `follows about half at first: ${near}`);
  assert.ok(far < 200 * 0.55, 'resists more as it goes');
  assert.ok(further > far, 'but always moves a little more');
  assert.ok(further - far < far - near, 'by less each time');
  close(rubberband(-200, size), -far, 1e-9, 'symmetric');
  assert.equal(rubberband(50, 0), 0);
});

test('release speed comes from the last moments of the drag', () => {
  // 10px every 10ms = 1000px/s
  const steady = Array.from({ length: 30 }, (_, i) => ({ at: i * 10, time: i * 10 }));
  close(releaseVelocity(steady), 1000, 1);
  // Fast, then held still for 200ms before lifting: no throw.
  const paused = [...steady, { at: 290, time: 400 }, { at: 290, time: 500 }];
  assert.equal(releaseVelocity(paused), 0);
  assert.equal(releaseVelocity([]), 0);
  assert.equal(releaseVelocity([{ at: 5, time: 0 }]), 0);
  close(releaseVelocity(steady.map((s) => ({ ...s, at: -s.at }))), -1000, 1);
});

test('a settling spring arrives without overshoot', () => {
  let previous = 100;
  for (let ms = 0; ms <= 1200; ms += 16) {
    const { offset } = springAt(100, 0, ms / 1000, SETTLE);
    assert.ok(offset >= -1e-6, `never crosses the target (t=${ms}ms: ${offset})`);
    assert.ok(offset <= previous + 1e-9, 'always closing in');
    previous = offset;
  }
  assert.equal(springIsResting(springAt(100, 0, 1, SETTLE)), true);
  assert.equal(springIsResting(springAt(100, 0, 0.1, SETTLE)), false);
});

test('a thrown spring overshoots a little, then settles', () => {
  const offsets = Array.from({ length: 80 }, (_, i) => springAt(200, 0, (i * 16) / 1000, THROWN).offset);
  const lowest = Math.min(...offsets);
  assert.ok(lowest < -1 && lowest > -20, `a small overshoot, not a wobble: ${lowest}`);
  assert.equal(springIsResting(springAt(200, 0, 1.2, THROWN)), true);
});

test('a spring starts at the speed it was handed, so drag and animation join without a seam', () => {
  for (const config of [SETTLE, THROWN]) {
    const start = springAt(80, -600, 0, config);
    close(start.offset, 80, 1e-9);
    close(start.velocity, -600, 1e-6);
    // One millisecond in, it has moved about as far as the finger would have.
    close(springAt(80, -600, 0.001, config).offset, 80 - 0.6, 0.05);
  }
});

test("a spring's reported speed matches how its position changes", () => {
  for (const config of [SETTLE, THROWN]) {
    for (const t of [0.02, 0.1, 0.25]) {
      const dt = 1e-5;
      const slope = (springAt(120, 300, t + dt, config).offset - springAt(120, 300, t - dt, config).offset) / (2 * dt);
      close(springAt(120, 300, t, config).velocity, slope, 0.05, `t=${t}`);
    }
  }
});
