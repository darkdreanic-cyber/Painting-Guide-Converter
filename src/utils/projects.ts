// Projects: a squad taken through a guide model by model, with the time it took and your
// own photos of the result. Kept on this device only; nothing here is part of a guide.

export interface ProjectModel {
  id: string;
  /** "Sergeant", "Model 3". */
  label: string;
  /** How many of the guide's steps are done on this model. */
  stepsDone: number;
}

export interface ProjectPhoto {
  id: string;
  dataUrl: string;
  /** When it was added, ISO. */
  at: string;
}

export interface Project {
  id: string;
  name: string;
  guideId: string;
  models: Array<ProjectModel>;
  /** Time logged, in seconds. */
  seconds: number;
  /** Set while the clock is running: when it was started, epoch ms. */
  runningSince?: number;
  photos: Array<ProjectPhoto>;
  createdAt: string;
  updatedAt: string;
}

const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

/** The most models a project tracks: a horde is painted in batches anyway. */
export const MOST_MODELS = 40;

export function newProject(name: string, guideId: string, modelCount: number, now = new Date()): Project {
  const count = Math.min(MOST_MODELS, Math.max(1, Math.round(modelCount) || 1));
  const at = now.toISOString();
  return {
    id: newId('project'),
    name: name.trim() || 'New project',
    guideId,
    models: Array.from({ length: count }, (_, i) => ({ id: newId('model'), label: count === 1 ? 'The model' : `Model ${i + 1}`, stepsDone: 0 })),
    seconds: 0,
    photos: [],
    createdAt: at,
    updatedAt: at,
  };
}

const touched = (project: Project): Project => ({ ...project, updatedAt: new Date().toISOString() });
const within = (value: number, most: number) => Math.min(most, Math.max(0, Math.round(value)));

/** One model moved on, or back, to having `stepsDone` steps done. */
export function withModelAt(project: Project, modelId: string, stepsDone: number, stepCount: number): Project {
  return touched({ ...project, models: project.models.map((model) => (model.id === modelId ? { ...model, stepsDone: within(stepsDone, stepCount) } : model)) });
}

/**
 * Batch painting: the next step done on every model that is at the stage the squad is
 * on. Models further along are left where they are; those behind catch up one step.
 */
export function withStepDoneOnAll(project: Project, stepCount: number): Project {
  const behind = Math.min(...project.models.map((model) => model.stepsDone));
  if (behind >= stepCount) {return project;}
  return touched({ ...project, models: project.models.map((model) => (model.stepsDone === behind ? { ...model, stepsDone: behind + 1 } : model)) });
}

export function withModelRenamed(project: Project, modelId: string, label: string): Project {
  return touched({ ...project, models: project.models.map((model) => (model.id === modelId ? { ...model, label: label.slice(0, 40) } : model)) });
}

/** The clock started, or stopped with the time since it started added on. */
export function withClock(project: Project, running: boolean, now = Date.now()): Project {
  if (running) {return project.runningSince ? project : touched({ ...project, runningSince: now });}
  if (!project.runningSince) {return project;}
  const { runningSince, ...rest } = project;
  // A clock left running overnight is not twelve hours of painting.
  const session = Math.min(6 * 3600, Math.max(0, Math.round((now - runningSince) / 1000)));
  return touched({ ...rest, seconds: project.seconds + session });
}

/** Time logged so far, the running clock included. */
export function secondsSpent(project: Project, now = Date.now()): number {
  return project.seconds + (project.runningSince ? Math.max(0, Math.round((now - project.runningSince) / 1000)) : 0);
}

export function withPhoto(project: Project, dataUrl: string): Project {
  return touched({ ...project, photos: [...project.photos, { id: newId('photo'), dataUrl, at: new Date().toISOString() }].slice(-12) });
}

export function withoutPhoto(project: Project, photoId: string): Project {
  return touched({ ...project, photos: project.photos.filter((photo) => photo.id !== photoId) });
}

export interface ProjectProgress {
  /** 0 to 1 across every model. */
  share: number;
  /** Models with every step done. */
  finished: number;
  /** The step the squad is on: one more than the fewest steps done on any model. Null when all are finished. */
  nextStep: number | null;
}

export function progressOf(project: Project, stepCount: number): ProjectProgress {
  const steps = Math.max(1, stepCount);
  const done = project.models.reduce((sum, model) => sum + Math.min(steps, model.stepsDone), 0);
  const behind = Math.min(...project.models.map((model) => model.stepsDone));
  return {
    share: done / (steps * project.models.length),
    finished: project.models.filter((model) => model.stepsDone >= steps).length,
    nextStep: behind >= steps ? null : behind + 1,
  };
}

/** "3 h 20 min", "45 min", "under a minute". */
export function timeLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) {return 'under a minute';}
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}
