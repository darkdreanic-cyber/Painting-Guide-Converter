// Hands-free at the workbench: what a step sounds like read aloud, what a spoken command
// means, and sound in the form a speech-to-text tool takes. Nothing here touches the
// microphone or the speaker; that is in the hooks that use it.
import type { GuideStep } from '../types/paintingGuide.ts';
import { sectionLabel } from './variations.ts';

/** A step as it is read aloud: what it is, what to do, with what, and the instructor's tip. */
export function stepSpeech(step: GuideStep, place?: { number: number; of: number }): string {
  return [
    place ? `Step ${place.number} of ${place.of}.` : '',
    `${step.title}.`,
    sectionLabel(step.section) ? `On: ${sectionLabel(step.section)}.` : '',
    step.instruction,
    step.paintsUsed.length > 0 ? `Paints: ${step.paintsUsed.join(', ')}.` : '',
    step.thinningRatio ? `Thinning: ${step.thinningRatio.replaceAll(':', ' to ')}.` : '',
    step.instructorTip ? `Tip: ${step.instructorTip}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export type BenchCommand =
  | { kind: 'next' }
  | { kind: 'back' }
  | { kind: 'repeat' }
  | { kind: 'paints' }
  | { kind: 'watch' }
  | { kind: 'view'; view: 'whole' | 'one' }
  | { kind: 'timer'; seconds: number }
  | { kind: 'stop' };

const NUMBERS: { [word: string]: number | undefined } = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, half: 0.5,
};

/**
 * What a few spoken words ask of the workbench, or null when they ask nothing: talk in
 * the room, or a tutorial playing, must not turn the page. Only short phrases count, and
 * only ones that are a command and nothing more.
 */
export function parseCommand(heard: string): BenchCommand | null {
  const text = heard.toLowerCase().replaceAll(/[^a-z0-9 ]+/g, ' ').replaceAll(/\s+/g, ' ').trim();
  const words = text.split(' ');
  if (text === '' || words.length > 8) {return null;}
  const timer = /\b(?:timer|time|remind)\b.*?\b(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|half)\b(?: an?d? a half)? ?(seconds?|minutes?|mins?)?/.exec(text);
  if (timer) {
    const count = NUMBERS[timer[1]] ?? Number(timer[1]);
    const unit = /^sec/.test(timer[2] ?? 'minutes') ? 1 : 60;
    if (Number.isFinite(count) && count > 0) {return { kind: 'timer', seconds: Math.round(count * unit) };}
  }
  if (/^(stop|cancel|quiet|silence|stop (the )?(timer|reading|talking))$/.test(text)) {return { kind: 'stop' };}
  if (/^(next|next step|next one|continue|go on|forward|go forward|done|ok next|okay next)$/.test(text)) {return { kind: 'next' };}
  if (/^(back|go back|previous|previous step|last step|back one)$/.test(text)) {return { kind: 'back' };}
  if (/^(repeat|again|say (that|it) again|read (that|it|this)( step)?( again)?|repeat (that|the step)|what was that)$/.test(text)) {return { kind: 'repeat' };}
  if (/^(paints?|what paints?|which paints?|what (paint|paints|colou?rs?) do i need|show (me )?(the )?paints)$/.test(text)) {return { kind: 'paints' };}
  if (/^(show (me )?(the )?(whole|full|entire) guide|(the )?whole guide|all (the )?steps|show (me )?all (the )?steps)$/.test(text)) {return { kind: 'view', view: 'whole' };}
  if (/^(show (me )?(just )?one step|one step|one step at a time|(just )?this step)$/.test(text)) {return { kind: 'view', view: 'one' };}
  if (/^(watch|show me|play|play (the )?(video|step)|watch (this|the) step)$/.test(text)) {return { kind: 'watch' };}
  return null;
}

/** Sound at one rate as sound at a lower one, by averaging: enough for speech. */
export function downsample(samples: Float32Array, from: number, to: number): Float32Array {
  if (to >= from) {return samples;}
  const ratio = from / to;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j += 1) {sum += samples[j];}
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

/** Mono sound as a WAV file: 16-bit, which is what speech-to-text tools read. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {view.setUint8(at + i, value.charCodeAt(i));}
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i += 1) {
    const clipped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, clipped < 0 ? clipped * 32_768 : clipped * 32_767, true);
  }
  return bytes;
}

/** "2:05" left on a timer. */
export function timerLabel(seconds: number): string {
  const left = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}
