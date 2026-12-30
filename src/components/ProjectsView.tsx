import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Camera, Minus, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { saved as savedChoices } from '../hooks/useChoices';
import { useProjects } from '../hooks/useProjects';
import type { PaintingGuide } from '../types/paintingGuide';
import { compressImageFileToDataUrl } from '../utils/imageUtils';
import {
  MOST_MODELS, newProject, progressOf, secondsSpent, timeLabel, withClock, withModelAt, withModelRenamed, withPhoto, withStepDoneOnAll, withoutPhoto,
} from '../utils/projects';
import type { Project } from '../utils/projects';
import { finishedPhotos } from '../utils/stepPhotos';
import { pathThrough } from '../utils/variations';
import { iconButton, primaryButton, secondaryButton, textInput } from './addVideos/styles';

interface ProjectsViewProps {
  guides: Array<PaintingGuide>;
  /** Opens a guide step by step, at the step given (from 0). */
  onOpenStep: (guide: PaintingGuide, stepIndex: number) => void;
}

function ProjectCard({ project, guide, onChange, onRemove, onOpenStep }: {
  project: Project;
  guide: PaintingGuide | undefined;
  onChange: (project: Project) => void;
  onRemove: () => void;
  onOpenStep: ProjectsViewProps['onOpenStep'];
}) {
  // The steps along the way chosen through the guide's forks, by their place in the guide.
  const path = useMemo(() => (guide ? pathThrough(guide.steps, savedChoices(guide.id)) : []), [guide]);
  const stepCount = Math.max(1, path.length);
  const progress = progressOf(project, stepCount);
  const photoInput = useRef<HTMLInputElement>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  // The clock ticks on screen while it runs.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!project.runningSince) {return undefined;}
    const timer = window.setInterval(() => setTick((n) => n + 1), 15_000);
    return () => window.clearInterval(timer);
  }, [project.runningSince]);
  const theirs = guide ? finishedPhotos(guide)[0] : undefined;
  const next = progress.nextStep === null || !guide ? null : guide.steps[path[progress.nextStep - 1]];

  return (
    <li className="stand rounded-md bg-surface p-5" aria-label={project.name}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">{project.name}</h2>
          <p className="text-[13px] text-slate-600">
            {guide ? guide.title : 'Its guide is no longer in the library.'} · {timeLabel(secondsSpent(project))} so far
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={Boolean(project.runningSince)}
            onClick={() => onChange(withClock(project, !project.runningSince))}
            className={project.runningSince ? primaryButton : secondaryButton}
          >
            {project.runningSince ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
            {project.runningSince ? 'Stop the clock' : 'Start the clock'}
          </button>
          {isRemoving ? (
            <>
              <button type="button" autoFocus onClick={onRemove} className={`${secondaryButton} text-red-700`}>Delete project</button>
              <button type="button" onClick={() => setIsRemoving(false)} className={secondaryButton}>Keep</button>
            </>
          ) : (
            <button type="button" onClick={() => setIsRemoving(true)} aria-label={`Delete ${project.name}`} className={iconButton}>
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div
        role="progressbar"
        aria-label={`${project.name}: steps done across all models`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress.share * 100)}
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200"
      >
        <div className="h-full rounded-full bg-plinth transition-[width] duration-300" style={{ width: `${progress.share * 100}%` }} />
      </div>
      <p className="mt-1.5 text-sm text-slate-700 tabular-nums">
        {Math.round(progress.share * 100)}% · {progress.finished} of {project.models.length} finished
      </p>

      {guide && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {next ? (
            <>
              <button type="button" onClick={() => onChange(withStepDoneOnAll(project, stepCount))} className={primaryButton}>
                Step {progress.nextStep} done on the squad
              </button>
              <button type="button" onClick={() => onOpenStep(guide, path[(progress.nextStep ?? 1) - 1])} className={secondaryButton}>
                Open step {progress.nextStep}: {next.title}
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <p className="text-sm font-medium text-emerald-800">Every model is finished.</p>
          )}
        </div>
      )}

      <ul aria-label="Models" className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        {project.models.map((model) => (
          <li key={model.id} className="flex items-center gap-2 py-0.5">
            <input
              value={model.label}
              onChange={(e) => onChange(withModelRenamed(project, model.id, e.target.value))}
              aria-label="Name of this model"
              className="min-h-11 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm text-slate-900 hover:border-slate-300 focus:border-link focus:outline-none"
            />
            <button type="button" disabled={model.stepsDone === 0} onClick={() => onChange(withModelAt(project, model.id, model.stepsDone - 1, stepCount))} aria-label={`${model.label}: one step back`} className={iconButton}>
              <Minus className="size-4" aria-hidden="true" />
            </button>
            <span className="w-14 text-center text-sm tabular-nums text-slate-900" aria-label={`${model.label}: ${model.stepsDone} of ${stepCount} steps done`}>
              {model.stepsDone} / {stepCount}
            </span>
            <button type="button" disabled={model.stepsDone >= stepCount} onClick={() => onChange(withModelAt(project, model.id, model.stepsDone + 1, stepCount))} aria-label={`${model.label}: one step done`} className={iconButton}>
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-4 border-t border-slate-200 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Yours beside the tutorial’s</h3>
          <input
            ref={photoInput}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label={`Photo of your ${project.name}`}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) {void compressImageFileToDataUrl(file, 1280, 0.85).then((dataUrl) => onChange(withPhoto(project, dataUrl)));}
            }}
          />
          <button type="button" onClick={() => photoInput.current?.click()} className={secondaryButton}>
            <Camera className="size-4" aria-hidden="true" />
            Add a photo of yours
          </button>
        </div>
        {(project.photos.length > 0 || theirs) && (
          <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
            {theirs && (
              <figure className="w-44 shrink-0">
                <img src={theirs.dataUrl} alt={`The tutorial’s finished ${guide?.model.name ?? 'model'}`} className="aspect-4/3 w-full rounded-md object-cover" />
                <figcaption className="mt-1 text-xs text-slate-600">The tutorial’s</figcaption>
              </figure>
            )}
            {project.photos.map((photo) => (
              <figure key={photo.id} className="w-44 shrink-0">
                <img src={photo.dataUrl} alt={`Your ${project.name}, ${new Date(photo.at).toLocaleDateString()}`} className="aspect-4/3 w-full rounded-md object-cover" />
                <figcaption className="mt-1 flex items-center justify-between text-xs text-slate-600">
                  Yours · {new Date(photo.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                  <button type="button" onClick={() => onChange(withoutPhoto(project, photo.id))} className="rounded-sm px-1 text-red-700 hover:underline">
                    Remove
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/** Squads and single models being painted from a guide: how far each has got, the time spent, and your own photos. */
export function ProjectsView({ guides, onOpenStep }: ProjectsViewProps) {
  const { projects, loaded, save, remove } = useProjects();
  const [name, setName] = useState('');
  const [guideId, setGuideId] = useState('');
  const [count, setCount] = useState(5);
  const chosenGuide = guideId || guides[0]?.id || '';

  const create = (e: FormEvent) => {
    e.preventDefault();
    const guide = guides.find((each) => each.id === chosenGuide);
    if (!guide) {return;}
    save(newProject(name || guide.model.name, guide.id, count));
    setName('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="sr-only">Projects</h1>
        <p className="text-sm text-slate-700">
          Take a squad through a guide model by model, log the time, and put your own photos beside the tutorial’s. Projects
          are kept in this browser only.
        </p>
      </div>

      {guides.length === 0 ? (
        <p className="text-sm text-slate-700">A project follows a guide: make a guide first, then start a project from it.</p>
      ) : (
        <form onSubmit={create} aria-label="New project" className="stand grid grid-cols-1 items-end gap-3 rounded-md bg-surface p-5 sm:grid-cols-12">
          <label className="sm:col-span-4">
            <span className="mb-1 block text-xs font-medium text-slate-600">Project name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="First squad of Intercessors" className={textInput} />
          </label>
          <label className="sm:col-span-4">
            <span className="mb-1 block text-xs font-medium text-slate-600">Painted from</span>
            <select value={chosenGuide} onChange={(e) => setGuideId(e.target.value)} className={textInput}>
              {guides.map((guide) => (
                <option key={guide.id} value={guide.id}>{guide.title}</option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-xs font-medium text-slate-600">Models</span>
            <input type="number" min={1} max={MOST_MODELS} value={count} onChange={(e) => setCount(Number(e.target.value))} className={textInput} />
          </label>
          <button type="submit" className={`${primaryButton} sm:col-span-2`}>Start project</button>
        </form>
      )}

      {loaded && projects.length === 0 && guides.length > 0 && <p className="text-sm text-slate-600">No projects yet.</p>}
      <ul aria-label="Projects" className="space-y-4">
        {projects.map((project) => (
          <ProjectCard
            key={project.id}
            project={project}
            guide={guides.find((guide) => guide.id === project.guideId)}
            onChange={save}
            onRemove={() => remove(project.id)}
            onOpenStep={onOpenStep}
          />
        ))}
      </ul>
    </div>
  );
}
