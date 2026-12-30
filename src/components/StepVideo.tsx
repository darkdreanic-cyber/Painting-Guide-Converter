import { useEffect, useMemo, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import type { PaintingGuide } from '../types/paintingGuide';
import { rememberVideo, stepStretch } from '../services/guideVideo';
import { primaryButton } from './addVideos/styles';

interface StepVideoProps {
  guide: PaintingGuide;
  /** The step on show, counting from 0. */
  index: number;
  /** The guide's video, or null when it has to be chosen. */
  file: File | null;
  onFile: (file: File) => void;
}

/**
 * The tutorial itself, for the step on show: it plays from where the step starts to where
 * the next begins, and round again, so a brushstroke can be watched until it makes sense.
 */
export function StepVideo({ guide, index, file, onFile }: StepVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (url) {URL.revokeObjectURL(url);}
  }, [url]);

  const stretch = useMemo(() => stepStretch(guide.steps, index), [guide.steps, index]);

  // A new step: its stretch, from the start.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stretch || video.readyState === 0) {return;}
    video.currentTime = stretch.start;
    void video.play().catch(() => {});
  }, [stretch, url]);

  const picker = (
    <input
      ref={inputRef}
      type="file"
      accept="video/*,.mkv,.mov,.avi,.m4v"
      className="hidden"
      aria-label="Video of this guide"
      onChange={(e) => {
        const picked = e.target.files?.[0];
        e.target.value = '';
        if (!picked) {return;}
        rememberVideo(guide.id, picked);
        setProblem(null);
        onFile(picked);
      }}
    />
  );

  if (!url) {
    return (
      <div className="mx-auto mb-5 w-full max-w-xl rounded-lg border border-dashed border-slate-300 px-6 py-8 text-center">
        {picker}
        <Film className="mx-auto size-8 text-slate-400" aria-hidden="true" />
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-600">
          Videos are not kept once a guide is made, and this one is not in a folder the app remembers. Choose it from this
          device: <span className="font-medium text-slate-900">{guide.sourceVideo.fileName}</span>
        </p>
        <button type="button" onClick={() => inputRef.current?.click()} className={`${primaryButton} mt-4`}>
          Choose the video
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto mb-5 w-full max-w-xl">
      {picker}
      <video
        key={url}
        ref={videoRef}
        src={url}
        controls
        playsInline
        preload="auto"
        aria-label={`The tutorial, at step ${index + 1}`}
        className="w-full rounded-lg bg-slate-950"
        onLoadedMetadata={(e) => {
          if (!stretch) {return;}
          e.currentTarget.currentTime = Math.min(stretch.start, Math.max(0, e.currentTarget.duration - 0.2));
          void e.currentTarget.play().catch(() => {});
        }}
        onTimeUpdate={(e) => {
          // At the end of the step's stretch, round again.
          if (stretch?.end !== undefined && e.currentTarget.currentTime >= stretch.end) {
            e.currentTarget.currentTime = stretch.start;
          }
        }}
        onError={() => setProblem('This browser cannot play this video (often so for .mkv and .avi files).')}
      />
      {problem ? (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {problem}{' '}
          <button type="button" onClick={() => inputRef.current?.click()} className="font-medium underline">
            Choose another file
          </button>
        </p>
      ) : (
        <p className="mt-1.5 text-xs text-slate-600">
          {stretch ? 'This step of the tutorial, on repeat.' : 'This step has no time in the video, so it plays from where it is.'}
        </p>
      )}
    </div>
  );
}
