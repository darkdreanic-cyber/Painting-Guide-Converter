import { useState } from 'react';
import type {
  DriveFileItem,
  ExtractionJob,
  PaintingGuide,
} from '../types/paintingGuide';
import { generateId } from '../utils/guideDb';
import { DriveAuthError } from '../services/driveApi';
import { getVideoAnalyzer } from '../services/videoAnalyzer';

type JobResult = { guide: PaintingGuide } | { error: unknown };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Failed to analyze video.';
}

function describeGuide(guide: PaintingGuide): string {
  const photos = guide.finishedImages.length;
  return `Extracted ${guide.paints.length} paints, ${guide.steps.length} steps, and ${photos} model ${
    photos === 1 ? 'photo' : 'photos'
  } for ${guide.model.name} (${guide.faction.name}).`;
}

/** Runs video extractions and tracks their progress for the queue display. */
export function useExtractionJobs(onGuideExtracted: (guide: PaintingGuide) => void) {
  const [jobs, setJobs] = useState<Array<ExtractionJob>>([]);

  const updateJobs = (ids: Array<string>, patch: Partial<ExtractionJob>) =>
    setJobs((prev) =>
      prev.map((job) => (ids.includes(job.id) ? { ...job, ...patch } : job))
    );

  const failJobs = (ids: Array<string>, message: string) =>
    updateJobs(ids, { status: 'error', error: message, message });

  const addJobs = (files: Array<{ fileName: string; fileId?: string }>): Array<string> => {
    const added = files.map(
      (file): ExtractionJob => ({
        ...file,
        id: generateId('job'),
        status: 'queued',
        message: 'Queued for extraction...',
      })
    );
    setJobs((prev) => [...added, ...prev]);
    return added.map((job) => job.id);
  };

  /** Never throws, and always leaves the job completed or failed. */
  const runJob = async (
    jobId: string,
    startMessage: string,
    analyze: (onProgress: (message: string) => void) => Promise<PaintingGuide>
  ): Promise<JobResult> => {
    updateJobs([jobId], { status: 'analyzing', message: startMessage });
    try {
      const guide = await analyze((message) => updateJobs([jobId], { message }));
      onGuideExtracted(guide);
      updateJobs([jobId], {
        status: 'completed',
        guideId: guide.id,
        message: describeGuide(guide),
      });
      return { guide };
    } catch (error) {
      failJobs([jobId], errorMessage(error));
      return { error };
    }
  };

  /** Extracts videos one at a time, stopping early if the Drive session expires. */
  const extractDriveVideos = async (params: {
    accessToken: string;
    videos: Array<DriveFileItem>;
    folderPath: string;
    instructorHint: string;
    onError: (error: unknown) => void;
  }): Promise<void> => {
    const jobIds = addJobs(
      params.videos.map((v) => ({ fileId: v.id, fileName: v.name }))
    );
    for (const [i, video] of params.videos.entries()) {
      const result = await runJob(
        jobIds[i],
        'Downloading from Google Drive & extracting steps, paints, model, and faction...',
        async (onProgress) =>
          (await getVideoAnalyzer()).analyzeDriveVideo({
            accessToken: params.accessToken,
            video,
            folderPath: video.folderPath || params.folderPath,
            instructorHint: params.instructorHint || undefined,
            onProgress,
          })
      );
      if ('guide' in result) {continue;}
      params.onError(result.error);
      if (result.error instanceof DriveAuthError) {
        failJobs(
          jobIds.slice(i + 1),
          'Not started because your Google Drive session expired. Reconnect Google Drive and extract this video again.'
        );
        return;
      }
    }
  };

  const extractLocalVideo = async (
    file: File,
    instructorHint: string
  ): Promise<JobResult> => {
    const [jobId] = addJobs([{ fileName: file.name }]);
    return runJob(
      jobId,
      'Uploading video & extracting instructor steps, paint colours, model, and faction...',
      async (onProgress) =>
        (await getVideoAnalyzer()).analyzeLocalVideo({
          file,
          instructorHint: instructorHint || undefined,
          onProgress,
        })
    );
  };

  return { jobs, extractDriveVideos, extractLocalVideo };
}
