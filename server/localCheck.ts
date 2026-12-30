// bun run local-model: says whether the backup model on this computer is ready, and what is missing.
import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { canPoint, findLocalModel, ollamaUrl, SUGGESTED_MODEL } from './localModel.ts';
import { findTranscriber, LOCAL_MODELS_DIR } from './transcript.ts';

const say = (ok: boolean, text: string) => console.log(`${ok ? '  ready  ' : '  MISSING'}  ${text}`);

console.log('\nBackup model for when Gemini cannot be used today\n');

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
say(hasFfmpeg, hasFfmpeg ? 'ffmpeg' : 'ffmpeg, which reads the video. Install it and make sure it is on your PATH.');

const status = await findLocalModel();
say(
  status.model !== null,
  status.model
    ? `Ollama at ${ollamaUrl()}, using ${status.model.name}${process.env.OLLAMA_MODEL ? '' : ' (set OLLAMA_MODEL in .env to choose another)'}`
    : `${status.problem} Install Ollama from ollama.com, then: ollama pull ${SUGGESTED_MODEL}`
);

if (status.model) {
  console.log(
    status.photoModel
      ? `           Photos are judged and cropped by ${status.photoModel.name}.`
      : canPoint(status.model)
        ? `           ${status.model.name} also judges and crops the photos.`
        : `           ${status.model.name} cannot locate things in a picture, so photos are kept whole. For cropping: ollama pull ${SUGGESTED_MODEL}`
  );
}
if (status.model?.thinks) {
  console.log(`           ${status.model.name} thinks before it answers, which is slow and can stall. Better: ollama pull ${SUGGESTED_MODEL}`);
}

const transcriber = hasFfmpeg ? await findTranscriber() : null;
say(
  transcriber !== null,
  transcriber
    ? `Speech to text, through ${transcriber.kind === 'ffmpeg' ? 'ffmpeg’s built-in Whisper' : transcriber.command}. Its model downloads on first use (about 550 MB).`
    : `Speech to text (optional, but guides are much better with it). Unzip a whisper.cpp release into ${LOCAL_MODELS_DIR}, or set WHISPER_CLI in .env to its whisper-cli program.`
);

console.log(
  status.model
    ? `\nVideos will be read on this computer once Gemini’s daily limit runs out${transcriber ? '' : ', from pictures only'}.\n`
    : '\nNot set up yet: when Gemini’s daily limit runs out, the queue will wait for tomorrow.\n'
);
