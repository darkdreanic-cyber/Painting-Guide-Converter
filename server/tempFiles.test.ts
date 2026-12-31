import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { isOwnTempFile, saveStream, tempFile, TooLargeError } from './tempFiles.ts';

test('working files get names of their own that cannot be guessed', () => {
  const first = tempFile('upload', '.bin');
  assert.notEqual(first, tempFile('upload', '.bin'));
  assert.match(path.basename(first), /^brushwork_upload_[0-9a-f]{24}\.bin$/);
  assert.ok(isOwnTempFile(first));
});

test('only the app\'s own working files count as its own', () => {
  // Names written by earlier versions are still the app's.
  assert.ok(isOwnTempFile(path.join(os.tmpdir(), 'brushwork_1798677297143_k3j2x9.bin')));
  assert.ok(isOwnTempFile(path.join(os.tmpdir(), 'brushwork_small_1798677297143_k3j2x9.mp4')));
  assert.equal(isOwnTempFile(path.join(os.homedir(), 'Documents', 'brushwork_notes.txt')), false);
  assert.equal(isOwnTempFile(path.join(os.tmpdir(), 'somebody-elses.mp4')), false);
  assert.equal(isOwnTempFile(path.join(os.tmpdir(), 'brushwork_x', '..', '..', 'etc', 'passwd')), false);
  assert.equal(isOwnTempFile(undefined), false);
  assert.equal(isOwnTempFile({ path: 'x' }), false);
});

test('a stream is written to a file, and stopped once it is too large', async () => {
  const file = tempFile('test', '.bin');
  try {
    assert.equal(await saveStream(Readable.from([Buffer.alloc(600), Buffer.alloc(400)]), file, 1000), 1000);
    assert.equal(fs.statSync(file).size, 1000);
    await assert.rejects(
      saveStream(Readable.from([Buffer.alloc(600), Buffer.alloc(401)]), file, 1000),
      (error: unknown) => error instanceof TooLargeError && error.status === 413
    );
  } finally {
    fs.rmSync(file, { force: true });
  }
});
