import { useEffect, useMemo, useRef, useState } from 'react';
import { Film, X } from 'lucide-react';
import type { FinishedModelImage, GuideStep, PaintingGuide } from '../types/paintingGuide';
import { clockLabel, finishedPhotoFromFrame, frameOf, stepPhotoPlace, withStepPhoto } from '../utils/framePick';
import { parseTimestampToSeconds } from '../utils/guideDb';
import { rememberedVideo, rememberVideo } from '../services/guideVideo';
import { iconButton, primaryButton, secondaryButton } from './library/styles';

interface FramePickerDialogProps {
  guide: PaintingGuide;
  /** The step whose photo is being picked, or null for a photo of the finished model. */
  step: GuideStep | null;
  /** The guide's images with the picked frame in them, and what to tell the user. */
  onPick: (images: Array<FinishedModelImage>, message: string) => void;
  /** Finds the guide's video among the folders the app remembers. Call it from a click. */
  findVideo?: (guide: PaintingGuide) => Promise<File | null>;
  onClose: () => void;
}

/** How far each button moves the video, in seconds. A frame is taken as a thirtieth. */
const NUDGES: Array<{ label: string; name: string; by: number }> = [
  { label: '−5 s', name: 'Back 5 seconds', by: -5 },
  { label: '−1 s', name: 'Back 1 second', by: -1 },
  { label: '−1 frame', name: 'Back 1 frame', by: -1 / 30 },
  { label: '+1 frame', name: 'Forward 1 frame', by: 1 / 30 },
  { label: '+1 s', name: 'Forward 1 second', by: 1 },
  { label: '+5 s', name: 'Forward 5 seconds', by: 5 },
];

/**
 * Lets the user find the right moment in the video themselves and keep that frame, as a
 * photo of the finished model or as one step's photo. The app does not keep videos, so
 * the video is chosen from this device again.
 */
export function FramePickerDialog({ guide, step, onPick, findVideo, onClose }: FramePickerDialogProps) {
  const [file, setFile] = useState<File | null>(() => rememberedVideo(guide.id));
  const [isReady, setIsReady] = useState(false);
  const [time, setTime] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (url) {URL.revokeObjectURL(url);}
  }, [url]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {onClose();}
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const stepTimestamp = step?.timestamp?.trim() ?? '';
  const place = step ? stepPhotoPlace(guide.finishedImages ?? [], stepTimestamp) : null;
  const made = guide.sourceVideo.fileName;
  const isOtherFile = file !== null && Boolean(made) && file.name !== made;

  const choose = (chosen: File | undefined) => {
    if (!chosen) {return;}
    rememberVideo(guide.id, chosen);
    setIsReady(false);
    setProblem(null);
    setFile(chosen);
  };

  const nudge = (by: number) => {
    const video = videoRef.current;
    if (!video) {return;}
    video.pause();
    video.currentTime = Math.min(Math.max(0, video.currentTime + by), Math.max(0, (video.duration || 0) - 0.05));
  };

  const keep = async () => {
    const video = videoRef.current;
    if (!video || !isReady || video.videoWidth === 0) {return;}
    video.pause();
    setIsSaving(true);
    setProblem(null);
    try {
      if (!step) {
        onPick([...(guide.finishedImages ?? []), finishedPhotoFromFrame(video)], 'Added the frame to the finished model photos.');
      } else {
        // Marked as picked by hand, so that no retake ever replaces it.
        const images = await withStepPhoto(guide.finishedImages ?? [], stepTimestamp, frameOf(video), { seconds: video.currentTime, by: 'hand' });
        if (!images) {
          setProblem('This guide already keeps as many step photos as it can. Change one of the steps that has a photo instead.');
          return;
        }
        onPick(images, `Step ${step.stepNumber} has ${place === 'replace' ? 'a new photo' : 'a photo'}.`);
      }
      onClose();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The frame could not be kept.');
    } finally {
      setIsSaving(false);
    }
  };

  const heading = step ? `Photo for step ${step.stepNumber}: ${step.title}` : 'Photo of the finished model';

  return (
    <div
      className="fade-in-out scrim-blur no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="frame-picker-title"
    >
      <div className="dialog-panel flex max-h-full w-full max-w-3xl flex-col rounded-md bg-surface shadow-lg">
        <div className="flex items-start justify-between gap-4 pl-6 pr-3 pt-4">
          <div className="min-w-0 pt-2">
            <h2 id="frame-picker-title" className="text-base font-semibold text-slate-900">
              Pick a frame from the video
            </h2>
            <p className="mt-1 truncate text-sm text-slate-600">{heading}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={iconButton}>
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto overscroll-contain px-6 pb-2 pt-4">
          <input
            ref={inputRef}
            type="file"
            accept="video/*,.mkv,.mov,.avi,.m4v"
            className="hidden"
            aria-label="Video to pick a frame from"
            onChange={(e) => {
              choose(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {!url ? (
            <div className="rounded-md bg-page/40 px-6 py-10 text-center">
              <Film className="mx-auto size-8 text-slate-500" aria-hidden="true" />
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-600">
                Videos are not kept once a guide is made, so choose the video from this device again
                {made ? (
                  <>
                    : <span className="font-medium text-slate-900">{made}</span>
                  </>
                ) : null}
                .
              </p>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  // In a folder the app remembers it need not be chosen at all.
                  void (findVideo?.(guide) ?? Promise.resolve(null))
                    .catch(() => null)
                    .then((found) => (found ? choose(found) : inputRef.current?.click()));
                }}
                className={`${primaryButton} mt-5`}
              >
                Choose the video
              </button>
            </div>
          ) : (
            <>
              <video
                key={url}
                ref={videoRef}
                src={url}
                controls
                muted
                playsInline
                preload="auto"
                className="max-h-[52vh] w-full rounded-sm bg-plinth"
                onLoadedMetadata={(e) => {
                  const video = e.currentTarget;
                  // Open where the photo is most likely wanted: at the step, or at the reveal near the end.
                  const wanted = step ? (parseTimestampToSeconds(stepTimestamp) ?? 0) : video.duration * 0.95;
                  video.currentTime = Math.min(Math.max(0, wanted), Math.max(0, video.duration - 0.1));
                }}
                onSeeked={(e) => {
                  setIsReady(true);
                  setTime(e.currentTarget.currentTime);
                }}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                onError={() =>
                  setProblem('This browser cannot play this video (often so for .mkv and .avi files), so a frame cannot be picked from it here.')
                }
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {NUDGES.map((move) => (
                  <button
                    key={move.label}
                    type="button"
                    aria-label={move.name}
                    disabled={!isReady}
                    onClick={() => nudge(move.by)}
                    className={`${secondaryButton} px-3 tabular-nums`}
                  >
                    {move.label}
                  </button>
                ))}
                <span className="ml-auto font-mono text-sm tabular-nums text-slate-600" aria-live="off">
                  {clockLabel(time)}
                </span>
              </div>
              {isOtherFile && (
                <p className="mt-3 text-[13px] leading-relaxed text-slate-600">
                  This is not the file the guide was made from ({made}). A frame can be picked from it all the same.
                </p>
              )}
            </>
          )}

          {problem && (
            <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
              {problem}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 px-6 py-4">
          {url && (
            <button type="button" onClick={() => inputRef.current?.click()} className={`${secondaryButton} mr-auto`}>
              Choose another video
            </button>
          )}
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="button" disabled={!isReady || isSaving} onClick={() => void keep()} className={primaryButton}>
            {isSaving ? 'Keeping...' : 'Use this frame'}
          </button>
        </div>
      </div>
    </div>
  );
}
