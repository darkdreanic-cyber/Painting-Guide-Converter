// The Gemini API keys the app on this computer holds: the main one and, if there is one,
// a backup that takes over when the main one is refused. Each comes from the settings
// file (.env) unless another was typed into the app, which is kept in a file of its own
// beside it. A key is never logged, never sent back to the browser, and goes nowhere
// but to Google.
import fs from 'node:fs';
import path from 'node:path';
import type { KeyName } from '../src/services/geminiKeys.ts';

/** The file keys typed into the app are kept in, in the app's folder. Named for what it is, and listed in .gitignore. */
export const KEYS_FILE_NAME = '.gemini-keys.secret.json';

/** Where keys typed into the app are kept. */
const keysFile = () => path.resolve(process.cwd(), process.env.GEMINI_KEYS_FILE || KEYS_FILE_NAME);

const ENV: Record<KeyName, string> = { main: 'GEMINI_API_KEY', backup: 'GEMINI_BACKUP_API_KEY' };

/**
 * Whether a value could be a key at all: printable, with no spaces, and long enough to be
 * one. It says nothing of the key's form: Google has changed that before (keys beginning
 * "AIza", then ones beginning "AQ." with a full stop in them) and will again. Whether a
 * key is a good one is for Google to say when it is used.
 */
export const looksLikeKey = (value: unknown): value is string => typeof value === 'string' && /^[\x21-\x7E]{20,500}$/.test(value);

let typed: Partial<Record<KeyName, string>> | null = null;

function typedKeys(): Partial<Record<KeyName, string>> {
  if (typed) {return typed;}
  typed = {};
  try {
    const kept = JSON.parse(fs.readFileSync(keysFile(), 'utf8')) as { main?: string; backup?: string } | null;
    for (const name of ['main', 'backup'] as const) {
      const value = kept?.[name];
      if (looksLikeKey(value)) {typed[name] = value;}
    }
  } catch {
    // No such file, or not one of ours: only the settings file's keys are used.
  }
  return typed;
}

/** The key to use: the one typed into the app if there is one, or else the settings file's. Empty when there is neither. */
export function geminiKey(name: KeyName): string {
  return typedKeys()[name] ?? process.env[ENV[name]] ?? '';
}

/** The keys there are, in the order they are tried. */
export function heldKeys(): Array<KeyName> {
  return (['main', 'backup'] as const).filter((name) => geminiKey(name) !== '');
}

/**
 * Keeps a key typed into the app, or with null forgets it, so that the settings file's is
 * used again. Written for this user alone to read.
 */
export function setTypedKey(name: KeyName, value: string | null): void {
  const keys = { ...typedKeys() };
  if (value === null) {delete keys[name];}
  else {keys[name] = value;}
  typed = keys;
  if (Object.keys(keys).length === 0) {
    fs.rmSync(keysFile(), { force: true });
    return;
  }
  fs.writeFileSync(keysFile(), `${JSON.stringify(keys, null, 2)}\n`, { mode: 0o600 });
  // The mode above only counts when the file is made: set again, for one that was already there.
  try {
    fs.chmodSync(keysFile(), 0o600);
  } catch {
    // A system without such permissions: the file is in the app's own folder, as .env is.
  }
}

export interface KeyShown {
  /** Where the key in use comes from. */
  from: 'typed' | 'settings file' | 'none';
  /** Its last four characters, which is all that is ever shown of it. */
  ends: string;
  /** Whether the settings file has one to go back to. */
  inSettingsFile: boolean;
}

/** What may be said of a key on screen: never the key. */
export function keyShown(name: KeyName): KeyShown {
  const inSettingsFile = Boolean(process.env[ENV[name]]);
  const isTyped = typedKeys()[name] !== undefined;
  const key = geminiKey(name);
  return { from: isTyped ? 'typed' : inSettingsFile ? 'settings file' : 'none', ends: key.slice(-4), inSettingsFile };
}

/** For tests: read the file again. */
export function forgetTypedKeys(): void {
  typed = null;
}
