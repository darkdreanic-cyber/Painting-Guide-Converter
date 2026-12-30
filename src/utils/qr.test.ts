import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qrPath } from './qr';

test('an address becomes a QR code a camera can find: three corner squares, a quiet margin', () => {
  const code = qrPath('http://192.168.1.20:3001/#/shared/AbCdEfGhIjKlMnOpQrStUvWx');
  // Version 4 or so for an address this long, plus four quiet cells on every side.
  assert.ok(code.size >= 33 + 8 && code.size <= 45 + 8, `size ${code.size}`);
  const dark = new Set(Array.from(code.path.matchAll(/M(\d+) (\d+)h1v1h-1z/g), (cell) => `${cell[1]},${cell[2]}`));
  assert.ok(dark.size > 300);
  const cells = code.size - 8;
  // The finder squares: a dark 7 by 7 ring at three corners, with a dark middle.
  for (const [x, y] of [[4, 4], [4 + cells - 7, 4], [4, 4 + cells - 7]]) {
    for (let i = 0; i < 7; i += 1) {
      assert.ok(dark.has(`${x + i},${y}`) && dark.has(`${x + i},${y + 6}`) && dark.has(`${x},${y + i}`) && dark.has(`${x + 6},${y + i}`), `ring at ${x},${y}`);
    }
    assert.ok(dark.has(`${x + 3},${y + 3}`) && !dark.has(`${x + 1},${y + 1}`));
  }
  // Nothing in the margin.
  assert.ok([...dark].every((cell) => cell.split(',').every((n) => Number(n) >= 4 && Number(n) < code.size - 4)));
  assert.notEqual(qrPath('one').path, qrPath('two').path);
});
