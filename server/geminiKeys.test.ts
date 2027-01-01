import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { forgetTypedKeys, geminiKey, heldKeys, KEYS_FILE_NAME, keyShown, looksLikeKey, setTypedKey } from './geminiKeys.ts';

test('the file that holds typed keys is named as a secret and is never committed', () => {
  assert.match(KEYS_FILE_NAME, /secret/);
  const ignored = fs.readFileSync(path.resolve(import.meta.dirname, '..', '.gitignore'), 'utf8').split(/\r?\n/);
  assert.ok(ignored.includes(KEYS_FILE_NAME), '.gitignore names it');
});

test('a typed key is used in place of the settings file\'s, shown only by its end, and forgotten on request', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork-keys-')), 'keys.json');
  const before = { file: process.env.GEMINI_KEYS_FILE, main: process.env.GEMINI_API_KEY, backup: process.env.GEMINI_BACKUP_API_KEY };
  Object.assign(process.env, { GEMINI_KEYS_FILE: file, GEMINI_API_KEY: 'from-the-settings-file-1234', GEMINI_BACKUP_API_KEY: '' });
  forgetTypedKeys();
  try {
    assert.deepEqual(heldKeys(), ['main']);
    assert.deepEqual(keyShown('main'), { from: 'settings file', ends: '1234', inSettingsFile: true });
    assert.deepEqual(keyShown('backup'), { from: 'none', ends: '', inSettingsFile: false });

    const typed = 'AIzaTypedIntoTheApp_abcdefghij9876';
    assert.ok(looksLikeKey(typed));
    // The newer form, with a full stop in it, which a check of letters and digits alone turned away.
    assert.ok(looksLikeKey('AQ.Ab8RN6-abcdefghijklmnopqrstuvwxyz_0123456789'));
    assert.ok(!looksLikeKey('AQ.Ab8RN6 abcdefghijklmnopqrstuvwxyz') && !looksLikeKey('AQ.Ab8RN6\nabcdefghijklmnopqrstuvwxyz'));
    assert.ok(!looksLikeKey('short') && !looksLikeKey('has spaces in it, so it is not a key') && !looksLikeKey(null));
    setTypedKey('main', typed);
    setTypedKey('backup', `${typed}5`);
    assert.equal(geminiKey('main'), typed);
    assert.deepEqual(heldKeys(), ['main', 'backup']);
    // What may be shown never holds the key.
    assert.ok(!JSON.stringify([keyShown('main'), keyShown('backup')]).includes(typed.slice(0, 20)));
    assert.equal(keyShown('main').ends, '9876');
    // Kept across a restart, in a file only this user may read (where the system has such a thing).
    forgetTypedKeys();
    assert.equal(geminiKey('main'), typed);
    if (process.platform !== 'win32') {assert.equal(fs.statSync(file).mode & 0o777, 0o600);}

    // Forgotten: the settings file's is used again, and with none left the file is gone.
    setTypedKey('main', null);
    assert.equal(geminiKey('main'), 'from-the-settings-file-1234');
    setTypedKey('backup', null);
    assert.equal(fs.existsSync(file), false);
    assert.deepEqual(heldKeys(), ['main']);
  } finally {
    Object.assign(process.env, { GEMINI_KEYS_FILE: before.file ?? '', GEMINI_API_KEY: before.main ?? '', GEMINI_BACKUP_API_KEY: before.backup ?? '' });
    forgetTypedKeys();
  }
});
