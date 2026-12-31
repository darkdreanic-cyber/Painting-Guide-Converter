import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Mic, MicOff, Timer, Volume2, VolumeX } from 'lucide-react';
import { useVoiceCommands } from '../hooks/useVoiceCommands';
import { getServerInfo } from '../services/analysisMode';
import type { GuideStep } from '../types/paintingGuide';
import { parseCommand, stepSpeech, timerLabel } from '../utils/benchVoice';

const READ_KEY = 'brushwork_codex_read_aloud';
const TIMERS = [1, 2, 5, 10, 20];

const toggle = 'press inline-flex min-h-11 items-center gap-2 rounded-md border px-3.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link';
const on = 'border-accent bg-accent text-on-accent';
const off = 'border-slate-300 bg-surface text-slate-900 hover:bg-slate-50';

function speak(text: string) {
  if (!('speechSynthesis' in window)) {return;}
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

/** Three short notes: a timer that is heard across a room without being an alarm. */
function chime() {
  try {
    const context = new AudioContext();
    [0, 0.28, 0.56].forEach((at) => {
      const tone = context.createOscillator();
      const loud = context.createGain();
      tone.frequency.value = 880;
      loud.gain.setValueAtTime(0.0001, context.currentTime + at);
      loud.gain.exponentialRampToValueAtTime(0.3, context.currentTime + at + 0.02);
      loud.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + at + 0.22);
      tone.connect(loud).connect(context.destination);
      tone.start(context.currentTime + at);
      tone.stop(context.currentTime + at + 0.24);
    });
    window.setTimeout(() => void context.close().catch(() => {}), 1200);
  } catch {
    // No sound on this device: the words on screen say the same.
  }
}

interface BenchToolsProps {
  step: GuideStep;
  /** Where the step is on the path being followed, for reading aloud. */
  place: { number: number; of: number };
  onNext: () => void;
  onBack: () => void;
  onShowPaints: () => void;
  onWatch?: () => void;
  /** Asked for by voice: the whole guide, or one step at a time. */
  onView?: (view: 'whole' | 'one') => void;
  /** Set at the end of the row: the switch between the two views. */
  children?: ReactNode;
}

/**
 * For painting with both hands busy: the step read aloud, a timer for drying, and, where
 * the app on this computer can hear, a few spoken commands ("next", "repeat", "timer two
 * minutes").
 */
export function BenchTools({ step, place, onNext, onBack, onShowPaints, onWatch, onView, children }: BenchToolsProps) {
  const [readsAloud, setReadsAloud] = useState(() => {
    try {
      return window.localStorage.getItem(READ_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const [isUp, setIsUp] = useState(false);
  const [timersOpen, setTimersOpen] = useState(false);
  const [canHear, setCanHear] = useState(false);
  const [listens, setListens] = useState(false);
  const [heard, setHeard] = useState('');
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    void getServerInfo().then((info) => setCanHear(info.hearsCommands && 'mediaDevices' in navigator));
  }, []);

  const words = stepSpeech(step, place);
  // Each step is read as it arrives.
  useEffect(() => {
    if (readsAloud) {speak(words);}
  }, [readsAloud, words]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const startTimer = useCallback((seconds: number) => {
    setIsUp(false);
    setLeft(seconds);
    setEndsAt(Date.now() + seconds * 1000);
    setTimersOpen(false);
  }, []);
  const readsAloudRef = useRef(readsAloud);
  useEffect(() => {
    readsAloudRef.current = readsAloud;
  }, [readsAloud]);
  useEffect(() => {
    if (endsAt === null) {return undefined;}
    const tick = window.setInterval(() => {
      const remaining = (endsAt - Date.now()) / 1000;
      setLeft(remaining);
      if (remaining <= 0) {
        setEndsAt(null);
        setIsUp(true);
        chime();
        if (readsAloudRef.current) {speak('Time is up.');}
      }
    }, 250);
    return () => window.clearInterval(tick);
  }, [endsAt]);

  const obey = useCallback(
    (text: string) => {
      const command = parseCommand(text);
      setHeard(command ? `Heard: ${text.trim()}` : '');
      if (!command) {return;}
      if (command.kind === 'next') {onNext();}
      if (command.kind === 'back') {onBack();}
      if (command.kind === 'repeat') {speak(words);}
      if (command.kind === 'paints') {onShowPaints();}
      if (command.kind === 'watch') {onWatch?.();}
      if (command.kind === 'view') {onView?.(command.view);}
      if (command.kind === 'timer') {startTimer(command.seconds);}
      if (command.kind === 'stop') {
        window.speechSynthesis?.cancel();
        setEndsAt(null);
        setIsUp(false);
      }
    },
    [onBack, onNext, onShowPaints, onView, onWatch, startTimer, words]
  );
  const voice = useVoiceCommands(listens && canHear, obey);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-2 px-3 pt-3 sm:px-6 lg:px-8">
      {canSpeak && (
        <button
          type="button"
          aria-pressed={readsAloud}
          onClick={() => {
            const next = !readsAloud;
            setReadsAloud(next);
            if (!next) {window.speechSynthesis.cancel();}
            try {
              window.localStorage.setItem(READ_KEY, next ? '1' : '0');
            } catch {
              // Private browsing: it lasts for this visit.
            }
          }}
          className={`${toggle} ${readsAloud ? on : off}`}
        >
          {readsAloud ? <Volume2 className="size-4" aria-hidden="true" /> : <VolumeX className="size-4" aria-hidden="true" />}
          Read aloud
        </button>
      )}

      <div className="relative">
        {endsAt === null ? (
          <button type="button" aria-expanded={timersOpen} onClick={() => setTimersOpen((was) => !was)} className={`${toggle} ${isUp ? 'border-amber-400 bg-amber-100 text-amber-950' : off}`}>
            <Timer className="size-4" aria-hidden="true" />
            {isUp ? 'Time is up' : 'Timer'}
          </button>
        ) : (
          <button type="button" onClick={() => setEndsAt(null)} aria-label={`Timer: ${timerLabel(left)} left. Stop it`} className={`${toggle} ${on} tabular-nums`}>
            <Timer className="size-4" aria-hidden="true" />
            {timerLabel(left)}
          </button>
        )}
        {timersOpen && endsAt === null && (
          <div role="group" aria-label="Set a timer" className="absolute left-0 top-full z-10 mt-1 flex gap-1 rounded-md bg-raised p-1 shadow-lg">
            {TIMERS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                onClick={() => startTimer(minutes * 60)}
                aria-label={`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`}
                className="press min-h-11 min-w-11 rounded-sm px-2 text-sm tabular-nums text-slate-900 hover:bg-slate-200"
              >
                {minutes}m
              </button>
            ))}
          </div>
        )}
      </div>

      {canHear && (
        <button type="button" aria-pressed={listens} onClick={() => setListens((was) => !was)} className={`${toggle} ${listens ? on : off}`}>
          {listens ? <Mic className="size-4" aria-hidden="true" /> : <MicOff className="size-4" aria-hidden="true" />}
          {listens ? 'Listening' : 'Voice'}
        </button>
      )}
      <p aria-live="polite" className="min-w-0 flex-1 truncate text-[13px] text-slate-600">
        {voice.problem ?? (listens && canHear ? heard || 'Say “next”, “back”, “repeat”, “what paints”, “timer two minutes”.' : '')}
      </p>
      {children}
    </div>
  );
}
