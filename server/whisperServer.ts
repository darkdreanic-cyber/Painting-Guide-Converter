// Keeping Whisper's speech model in memory between spoken commands. whisper.cpp comes
// with two programs: whisper-cli, which loads the model, hears one file and exits, and
// whisper-server, which loads it once and then answers each clip in a fraction of the
// time. At the workbench a command is a second of speech; loading half a gigabyte for
// each one is most of the wait. The server is started on the first command, kept while
// commands keep coming, and stopped after a quiet spell so the memory goes back.
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

/** Stopped after this long without a command. */
const QUIET_MS = 10 * 60 * 1000;
/** A model of half a gigabyte off a slow disk takes a while the first time. */
const STARTS_WITHIN_MS = 90_000;

interface Running {
  child: ChildProcess;
  port: number;
  /** What it was started for: another model, language or prompt needs another server. */
  key: string;
  ready: Promise<void>;
  quiet?: ReturnType<typeof setTimeout>;
}

let running: Running | null = null;

/** whisper-server, if it is there: named in WHISPER_SERVER, or beside whisper-cli, where the download puts it. */
export function findWhisperServer(cliCommand: string): string | null {
  const named = process.env.WHISPER_SERVER;
  if (named) {return named === 'off' ? null : named;}
  // "whisper-cli" found on the PATH has no folder to look in.
  if (!path.isAbsolute(cliCommand) && !cliCommand.includes(path.sep)) {return null;}
  const beside = path.join(path.dirname(cliCommand), process.platform === 'win32' ? 'whisper-server.exe' : 'whisper-server');
  return fs.existsSync(beside) ? beside : null;
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close(() => (address && typeof address === 'object' ? resolve(address.port) : reject(new Error('No free port.'))));
    });
  });

const wait = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Stops the server, if one is running. */
export function stopWhisperServer(): void {
  if (!running) {return;}
  clearTimeout(running.quiet);
  running.child.kill();
  running = null;
}
// The server must not outlive the app.
process.once('exit', stopWhisperServer);

async function start(command: string, model: string, language: string, prompt: string): Promise<Running> {
  const key = [command, model, language, prompt].join('\n');
  if (running?.key === key && running.child.exitCode === null) {return running;}
  stopWhisperServer();
  const port = await freePort();
  const child = spawn(command, ['-m', model, '--host', '127.0.0.1', '--port', String(port), '-l', language, '-nt', '--prompt', prompt], {
    stdio: 'ignore',
    windowsHide: true,
  });
  const went: { wrong?: Error } = {};
  child.once('error', (error) => {
    went.wrong = error;
  });
  const mine: Running = {
    child,
    port,
    key,
    // Ready when it answers: the model is loaded before it listens.
    ready: (async () => {
      const until = Date.now() + STARTS_WITHIN_MS;
      while (Date.now() < until) {
        if (went.wrong) {throw went.wrong;}
        if (child.exitCode !== null) {throw new Error(`whisper-server stopped as it started (exit ${child.exitCode}).`);}
        const up = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) }).then(() => true, () => false);
        if (up) {return;}
        await wait(150);
      }
      throw new Error('whisper-server did not start in time.');
    })(),
  };
  running = mine;
  child.once('exit', () => {
    if (running === mine) {running = null;}
  });
  mine.ready.catch(() => {
    if (running === mine) {stopWhisperServer();}
  });
  return mine;
}

/**
 * The words in a clip of speech, heard by a whisper-server that is kept running. Throws
 * if the server cannot be started or does not answer; the caller then uses whisper-cli.
 */
export async function hearWithServer(
  command: string,
  model: string,
  wav: Buffer,
  options: { language: string; prompt: string; signal?: AbortSignal }
): Promise<string> {
  const server = await start(command, model, options.language, options.prompt);
  await server.ready;
  clearTimeout(server.quiet);
  try {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'clip.wav');
    form.append('response_format', 'json');
    form.append('temperature', '0.0');
    const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000);
    const res = await fetch(`http://127.0.0.1:${server.port}/inference`, { method: 'POST', body: form, signal });
    if (!res.ok) {throw new Error(`whisper-server answered ${res.status}.`);}
    const heard = (await res.json()) as { text?: unknown; error?: unknown };
    if (typeof heard.text !== 'string') {throw new Error(`whisper-server did not hear the clip: ${String(heard.error ?? 'no text')}`);}
    return heard.text;
  } finally {
    if (running === server) {
      server.quiet = setTimeout(stopWhisperServer, QUIET_MS);
      // Waiting to stop it is no reason to keep the app running.
      server.quiet.unref();
    }
  }
}

/** For the status page and tests: whether a server is being kept running now. */
export const whisperServerRunning = () => running !== null && running.child.exitCode === null;
