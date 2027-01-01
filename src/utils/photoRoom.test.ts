import test from 'node:test';
import assert from 'node:assert/strict';
import { photoRoom } from './photoRoom.ts';

const image = (chars: number) => ({ id: 'p', caption: '', source: 'uploaded' as const, dataUrl: `data:image/jpeg;base64,${'A'.repeat(chars)}` });

test('the room photos take is counted as pictures here and as text in the cloud', () => {
  const room = photoRoom([{ finishedImages: [image(4000), image(8000)] }, { finishedImages: [] }]);
  assert.equal(room.photos, 2);
  // Four characters hold three bytes of picture.
  assert.equal(room.deviceBytes, 3000 + 6000);
  // The cloud keeps the text, address and all.
  assert.equal(room.cloudBytes, 4000 + 8000 + 2 * 'data:image/jpeg;base64,'.length);
});

test('a photo too large for the cloud counts there at the size it is shrunk to, and only thirty a guide go', () => {
  const large = photoRoom([{ finishedImages: [image(900_000)] }]);
  assert.equal(large.cloudBytes, 400_000);
  assert.ok(large.deviceBytes > 600_000);
  const many = photoRoom([{ finishedImages: Array.from({ length: 40 }, () => image(1000)) }]);
  assert.equal(many.photos, 40);
  assert.equal(many.cloudBytes, 30 * (1000 + 'data:image/jpeg;base64,'.length));
});
