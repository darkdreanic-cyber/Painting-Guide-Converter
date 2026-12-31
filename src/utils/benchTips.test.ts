import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_BENCH_TIPS, BENCH_TIPS, benchTipFor, techniqueNamed, withTipInserted } from './benchTips.ts';
import { TECHNIQUES } from './techniques.ts';

test('every technique has a bench tip, short enough for three lines on a phone', () => {
  assert.deepEqual(Object.keys(BENCH_TIPS).sort(), TECHNIQUES.map((technique) => technique.id).sort());
  assert.equal(ALL_BENCH_TIPS.length, 19);
  for (const { technique, line } of ALL_BENCH_TIPS) {
    assert.ok(line.length <= 140, `${technique.id} is ${line.length} characters`);
    assert.match(line, /\.$/, technique.id);
  }
});

const idOf = (name: string | undefined) => techniqueNamed(name)?.id ?? null;

test('a step\'s technique is read loosely, the particular before the general', () => {
  assert.equal(idOf('Edge Highlighting'), 'edge');
  assert.equal(idOf('edge highlight'), 'edge');
  assert.equal(idOf('  Edge highlights '), 'edge');
  assert.equal(idOf('Highlight'), 'highlight');
  assert.equal(idOf('Glazing'), 'glaze');
  assert.equal(idOf('Wet blending'), 'blend');
  assert.equal(idOf('Dry brushing'), 'drybrush');
  assert.equal(idOf('Recess shade'), 'shade');
  assert.equal(idOf('Non-metallic metal'), 'nmm');
  assert.equal(idOf('Basecoat'), 'basecoat');
  // Named exactly as the list names it, even where its own words would not find it.
  assert.equal(idOf('One-coat paints'), 'contrast');
  assert.equal(idOf('Texture & basing'), 'texture');
  assert.equal(idOf('Freehand'), null);
  assert.equal(idOf(''), null);
  assert.equal(idOf(undefined), null);
});

test('a step gets the tip for its technique, and none without one', () => {
  assert.equal(benchTipFor({ technique: 'Edge Highlighting' })?.line, 'Use the side of the brush, not the tip, and keep the line thin.');
  assert.equal(benchTipFor({ technique: 'Edge Highlighting' })?.technique.name, 'Edge highlight');
  assert.equal(benchTipFor({ technique: 'Freehand' }), null);
  assert.equal(benchTipFor({}), null);
});

test('a tip is put into an instruction at the cursor, set off by a space', () => {
  const tip = 'Keep a separate water pot for metallics.';
  assert.equal(withTipInserted('', tip), tip);
  assert.equal(withTipInserted('Paint the trim gold.', tip), `Paint the trim gold. ${tip}`);
  assert.equal(withTipInserted('Paint the trim gold. ', tip), `Paint the trim gold. ${tip}`);
  assert.equal(withTipInserted('Paint the trim. Then shade it.', tip, 15), `Paint the trim. ${tip} Then shade it.`);
  assert.equal(withTipInserted('Then shade it.', tip, 0), `${tip} Then shade it.`);
  // A cursor that makes no sense means the end.
  assert.equal(withTipInserted('Paint.', tip, 99), `Paint. ${tip}`);
  assert.equal(withTipInserted('Paint.', tip, null), `Paint. ${tip}`);
});
