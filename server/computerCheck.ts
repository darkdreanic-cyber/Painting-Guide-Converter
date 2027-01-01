// "Check this computer": whether the tools the app leans on are here and working, each
// tried once. On the night the owner's key was refused, a local model was ready and was
// not being asked; this is where that can be seen.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { askLocalModel, defaultContextFor, findLocalModel } from './localModel.ts';
import { findTranscriber, resetTranscriber } from './transcript.ts';
import { LOCAL_MODEL_MODE, inLocalTurn, localTurnBusy } from './appState.ts';

const execFileAsync = promisify(execFile);

export interface ComputerCheck {
  /** What was checked, as the owner knows it. */
  name: string;
  /** What it is for, in a line. */
  forWhat: string;
  ok: boolean;
  /** What was found, or what went wrong. */
  found: string;
  /** How to get it, when it is missing. */
  toGet?: string;
}

/** ffmpeg: is it here, and does it make a picture when asked. */
async function checkFfmpeg(): Promise<ComputerCheck> {
  const base = { name: 'ffmpeg', forWhat: 'Shrinks videos before they go to Gemini, and takes the photos for a guide out of its video.' };
  const toGet = 'Install it with “winget install Gyan.FFmpeg” (Windows), “brew install ffmpeg” (Mac) or “apt install ffmpeg” (Linux), then start the app again.';
  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-hide_banner', '-version'], { timeout: 15_000 });
    const version = /ffmpeg version (\S+)/.exec(stdout)?.[1] ?? 'found';
    // One real job: a single small picture, made from nothing and sent straight back.
    const made = await execFileAsync(
      'ffmpeg',
      ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=0.2', '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-'],
      { timeout: 20_000, encoding: 'buffer', maxBuffer: 4 * 1024 * 1024 }
    );
    return made.stdout.length > 100
      ? { ...base, ok: true, found: `Version ${version}. It made a test picture.` }
      : { ...base, ok: false, found: `Version ${version} is installed, but it did not make a test picture.`, toGet };
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException | null)?.code === 'ENOENT';
    return { ...base, ok: false, found: missing ? 'Not found on this computer.' : 'It is installed, but failed when asked to make a test picture.', toGet };
  }
}

/** Speech-to-text: found or not. Not run on speech here: its model is a large download the first time. */
async function checkWhisper(): Promise<ComputerCheck> {
  const base = { name: 'Whisper (speech-to-text)', forWhat: 'Writes down what is said in a video, for the local model and for Gemini when a video is too large, and hears spoken commands at the bench.' };
  resetTranscriber();
  const found = await findTranscriber().catch(() => null);
  if (!found) {
    return { ...base, ok: false, found: 'Not found on this computer. The local model then works from pictures alone.', toGet: 'Download a whisper.cpp release for this system and unzip it into a folder named “.local-models” inside the app’s folder. The README has the link.' };
  }
  return { ...base, ok: true, found: found.kind === 'ffmpeg' ? 'Found: ffmpeg on this computer is built with Whisper. Not tried on speech here.' : 'Found: whisper-cli. Not tried on speech here.' };
}

/** The local model: is one ready, and does it answer a question. */
async function checkLocalModel(signal?: AbortSignal): Promise<ComputerCheck> {
  const base = { name: 'Local model (Ollama)', forWhat: 'Writes guides on this computer when Gemini cannot be used, at no cost, and answers questions about the library.' };
  const toGet = 'If Ollama is installed, start it and check again. If it is not, install it from ollama.com, then run “ollama pull qwen3-vl:8b-instruct”.';
  if (LOCAL_MODEL_MODE === 'off') {
    return { ...base, ok: false, found: 'Switched off in the settings file (LOCAL_MODEL=off), so it is never asked.', toGet: 'Remove LOCAL_MODEL=off from the .env file and start the app again.' };
  }
  const status = await findLocalModel().catch(() => ({ model: null, problem: 'Ollama could not be reached.' }));
  if (!status.model) {return { ...base, ok: false, found: status.problem ?? 'No model that can read pictures is installed.', toGet };}
  const { model } = status;
  if (localTurnBusy()) {return { ...base, ok: true, found: `${model.name} is ready, and busy with a video now, so it was not asked a test question.` };}
  try {
    const started = Date.now();
    const answer = await inLocalTurn(() =>
      askLocalModel({
        model,
        messages: [{ role: 'user', content: 'Reply with ready set to true.' }],
        schema: { type: 'object', properties: { ready: { type: 'boolean' } }, required: ['ready'] },
        contextTokens: Math.min(4096, defaultContextFor(model)),
        answerTokens: 60,
        signal: signal ?? AbortSignal.timeout(120_000),
      })
    );
    const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
    return /true/.test(answer)
      ? { ...base, ok: true, found: `${model.name} answered a test question in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.${LOCAL_MODEL_MODE === 'always' ? ' It writes every guide (LOCAL_MODEL=always).' : ' It takes over when Gemini is refused.'}` }
      : { ...base, ok: false, found: `${model.name} is installed, but did not answer a test question as asked.` };
  } catch (error) {
    return { ...base, ok: false, found: `${model.name} is installed, but failed a test question: ${error instanceof Error ? error.message.slice(0, 200) : 'no answer'}` };
  }
}

/** Every check, in the order they are shown. None of them costs anything. */
export async function checkComputer(signal?: AbortSignal): Promise<Array<ComputerCheck>> {
  return Promise.all([checkFfmpeg(), checkWhisper(), checkLocalModel(signal)]);
}
