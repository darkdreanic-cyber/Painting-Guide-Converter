import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GuideStep } from '../types/paintingGuide';
import { downsample, encodeWav, parseCommand, stepSpeech, timerLabel } from './benchVoice';

test('a step is read aloud as what it is, what to do, with what, and the tip', () => {
  const step: GuideStep = {
    stepNumber: 3, section: 'Skin (option: Dark skin)', title: 'Shade the face', instruction: 'Run the wash into the eye sockets.',
    paintsUsed: ['Reikland Fleshshade', 'Lahmian Medium'], thinningRatio: '1:1', instructorTip: 'Wick away any pooling.',
  };
  assert.equal(
    stepSpeech(step, { number: 3, of: 12 }),
    'Step 3 of 12. Shade the face. On: Skin · Dark skin. Run the wash into the eye sockets. Paints: Reikland Fleshshade, Lahmian Medium. Thinning: 1 to 1. Tip: Wick away any pooling.'
  );
  assert.equal(stepSpeech({ stepNumber: 1, section: '', title: 'Prime', instruction: 'Spray black.', paintsUsed: [] }), 'Prime. Spray black.');
});

const kind = (heard: string) => parseCommand(heard)?.kind ?? null;

test('a spoken command is understood, and talk in the room is not', () => {
  assert.deepEqual(['Next.', 'next step', ' Continue! ', 'OK, next'].map(kind), ['next', 'next', 'next', 'next']);
  assert.deepEqual(['Go back', 'previous step'].map(kind), ['back', 'back']);
  assert.deepEqual(['Repeat', 'say that again', 'Read this step'].map(kind), ['repeat', 'repeat', 'repeat']);
  assert.deepEqual(['What paints?', 'which paint', 'show me the paints'].map(kind), ['paints', 'paints', 'paints']);
  assert.deepEqual(['watch this step', 'play the video'].map(kind), ['watch', 'watch']);
  assert.deepEqual(parseCommand('Show the whole guide.'), { kind: 'view', view: 'whole' });
  assert.deepEqual(parseCommand('show one step'), { kind: 'view', view: 'one' });
  assert.deepEqual(['Stop.', 'stop the timer', 'cancel'].map(kind), ['stop', 'stop', 'stop']);
  assert.deepEqual(parseCommand('Set a timer for two minutes'), { kind: 'timer', seconds: 120 });
  assert.deepEqual(parseCommand('timer 90 seconds'), { kind: 'timer', seconds: 90 });
  assert.deepEqual(parseCommand('Timer, five minutes.'), { kind: 'timer', seconds: 300 });
  // A word of a command inside ordinary talk, or a tutorial's patter, does nothing.
  assert.deepEqual(
    ['next we are going to basecoat the armour', 'I will go back over that later on', 'so that is the paints sorted for the whole army', '', 'hmm'].map(kind),
    [null, null, null, null, null]
  );
});

test('sound is made into a 16 kHz WAV for the speech-to-text tool', () => {
  const second = Float32Array.from({ length: 48_000 }, (_, i) => Math.sin(i / 10));
  const slower = downsample(second, 48_000, 16_000);
  assert.equal(slower.length, 16_000);
  assert.equal(downsample(second, 16_000, 48_000), second, 'never made up to a higher rate');

  const wav = encodeWav(new Float32Array([0, 1, -1, 2, 0.5]), 16_000);
  const view = new DataView(wav.buffer);
  assert.equal(new TextDecoder().decode(wav.slice(0, 4)), 'RIFF');
  assert.equal(new TextDecoder().decode(wav.slice(8, 16)), 'WAVEfmt ');
  assert.deepEqual([view.getUint16(22, true), view.getUint32(24, true), view.getUint16(34, true), view.getUint32(40, true)], [1, 16_000, 16, 10]);
  // Full scale, and louder than full scale clipped to it.
  assert.deepEqual([44, 46, 48, 50, 52].map((at) => view.getInt16(at, true)), [0, 32_767, -32_768, 32_767, 16_383]);
  assert.equal(wav.length, 54);

  assert.deepEqual([timerLabel(125), timerLabel(59.2), timerLabel(-3)], ['2:05', '1:00', '0:00']);
});
