import { useEffect, useRef, useState } from 'react';
import { downsample, encodeWav } from '../utils/benchVoice';

/** Louder than this, on a scale of 0 to 1, and someone is speaking; quieter than the second, and they have stopped. */
const SPEAKING = 0.03;
const QUIET = 0.015;
/** A phrase ends after this much quiet, and is never longer than the second. Milliseconds. */
const PAUSE_MS = 650;
const LONGEST_MS = 5000;
const SHORTEST_MS = 250;

export interface VoiceCommands {
  /** Why the microphone is not listening, in words for the user. */
  problem: string | null;
  /** A phrase is being worked out. */
  isHearing: boolean;
}

/**
 * Listens for short spoken phrases while `enabled`, and passes on what each was heard as.
 * A phrase is sent to the app on this computer, where Whisper reads it: nothing leaves
 * the machine. While the app itself is talking, it does not listen to itself.
 */
export function useVoiceCommands(enabled: boolean, onHeard: (text: string) => void): VoiceCommands {
  const [problem, setProblem] = useState<string | null>(null);
  const [isHearing, setIsHearing] = useState(false);
  const onHeardRef = useRef(onHeard);
  useEffect(() => {
    onHeardRef.current = onHeard;
  }, [onHeard]);

  useEffect(() => {
    if (!enabled) {return undefined;}
    let stopped = false;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;

    const send = async (samples: Float32Array, rate: number) => {
      setIsHearing(true);
      try {
        const wav = encodeWav(downsample(samples, rate, 16_000), Math.min(rate, 16_000));
        const res = await fetch('/api/hear-command', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: new Blob([wav.slice().buffer], { type: 'audio/wav' }) });
        const data = (await res.json().catch(() => ({}))) as { heard?: string; error?: string };
        if (!res.ok) {
          setProblem(data.error ?? 'What was said could not be worked out.');
          return;
        }
        if (!stopped && data.heard) {onHeardRef.current(data.heard);}
      } catch {
        // The app was closed, or the request was lost: the next phrase is tried afresh.
      } finally {
        setIsHearing(false);
      }
    };

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch {
        setProblem('The microphone could not be used. Allow it for this page, then switch listening on again.');
        return;
      }
      if (stopped) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      setProblem(null);
      context = new AudioContext();
      const source = context.createMediaStreamSource(stream);
      // The older way of reading raw sound: it needs no separate file, and every browser has it.
      const reader = context.createScriptProcessor(4096, 1, 1);
      const rate = context.sampleRate;
      let phrase: Array<Float32Array> = [];
      let before: Float32Array | null = null;
      let spokenMs = 0;
      let quietMs = 0;
      reader.onaudioprocess = (event) => {
        const chunk = new Float32Array(event.inputBuffer.getChannelData(0));
        const loudness = Math.sqrt(chunk.reduce((sum, value) => sum + value * value, 0) / chunk.length);
        const chunkMs = (chunk.length / rate) * 1000;
        // Its own voice reading a step aloud is not a command.
        const talking = window.speechSynthesis?.speaking === true;
        if (phrase.length === 0) {
          if (loudness >= SPEAKING && !talking) {
            // With the moment before it, so the first sound is not clipped.
            phrase = before ? [before, chunk] : [chunk];
            spokenMs = chunkMs;
            quietMs = 0;
          }
          before = chunk;
          return;
        }
        phrase.push(chunk);
        spokenMs += chunkMs;
        quietMs = loudness < QUIET ? quietMs + chunkMs : 0;
        if (quietMs < PAUSE_MS && spokenMs < LONGEST_MS) {return;}
        const said = phrase;
        const voicedMs = spokenMs - quietMs;
        phrase = [];
        before = null;
        if (talking || voicedMs < SHORTEST_MS) {return;}
        const samples = new Float32Array(said.reduce((sum, part) => sum + part.length, 0));
        let at = 0;
        for (const part of said) {
          samples.set(part, at);
          at += part.length;
        }
        void send(samples, rate);
      };
      source.connect(reader);
      // It has to lead somewhere to run; a silent gain keeps the microphone out of the speakers.
      const silent = context.createGain();
      silent.gain.value = 0;
      reader.connect(silent);
      silent.connect(context.destination);
    })();

    return () => {
      stopped = true;
      stream?.getTracks().forEach((track) => track.stop());
      void context?.close().catch(() => {});
    };
  }, [enabled]);

  return { problem: enabled ? problem : null, isHearing: enabled && isHearing };
}
