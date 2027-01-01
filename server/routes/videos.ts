// Videos made into guides: from Google Drive, and sent from this computer.
import express from 'express';
import fs from 'node:fs';
import { isAbortError } from '../../src/services/guideExtraction.ts';
import { isResumableFailure } from '../../src/services/heldWork.ts';
import { fetchDriveToFile, fetchUnderWay, freeRoom, noRoomFor, whileFetching } from '../driveFetch.ts';
import { maxVideoBytes, saveStream, tempFile } from '../tempFiles.ts';
import { LIBRARY_CONTEXT_LIMIT, askedModels } from '../appState.ts';
import { asyncHandler, createReporter, failureBody, failureStatus, headerText, refusedForSize, whenClosed } from '../replies.ts';
import { analyzeVideoFile, heldDownloads } from '../videoAnalysis.ts';

import type { Express, Request } from 'express';

/** Untrusted request body; each field is checked before use. */
interface DriveVideoRequest {
  fileId?: unknown;
  fileName?: unknown;
  mimeType?: unknown;
  folderPath?: unknown;
  webViewLink?: unknown;
  durationLabel?: unknown;
  instructorHint?: unknown;
  libraryContext?: unknown;
  lowDetail?: unknown;
}

/** Which models the browser asked for with this video, in its headers. Nothing, when it left the choice to .env. */
const modelsAsked = (req: Request) =>
  askedModels({
    writer: req.headers['x-gemini-model'],
    standIns: req.headers['x-gemini-stand-ins'],
    secondLook: req.headers['x-second-look-model'],
  });

export function videoRoutes(app: Express): void {
  // How much room there is for videos fetched ahead of the work.
  app.get('/api/disk-room', asyncHandler(async (req, res) => {
    const freeBytes = await freeRoom();
    const wanted = Number(req.query.bytes);
    // With a size, why it will not fit, in words: said here so they are written in one place.
    const about = { count: Number(req.query.count) || 1, unsized: req.query.unsized === '1' };
    res.json({ freeBytes, refusal: wanted > 0 ? noRoomFor(wanted, freeBytes, about) : null });
  }));

  // A video taken out of the queue after it was fetched: its copy is cleared away at once,
  // not left for the day and a half a kept download may last.
  app.post('/api/discard-drive-video', express.json({ limit: '1mb' }), asyncHandler(async (req, res) => {
    const { fileId } = (req.body ?? {}) as { fileId?: unknown };
    if (typeof fileId !== 'string' || !/^[a-zA-Z0-9_-]{5,128}$/.test(fileId)) {
      res.status(400).json({ error: 'Invalid Google Drive file identifier.' });
      return;
    }
    // If it is still coming, wait: there is nothing to clear until it has arrived.
    await fetchUnderWay(fileId);
    const copy = heldDownloads.take(`drive:${fileId}`);
    if (copy) {await fs.promises.unlink(copy).catch(() => {});}
    res.json({ discarded: copy !== undefined });
  }));

  // Fetches a Drive video onto this computer now, to be made into a guide later: Drive's
  // pass lasts about an hour, and a batch can take all night.
  app.post('/api/fetch-drive-video', express.json({ limit: '1mb' }), asyncHandler(async (req, res) => {
    const authHeader = req.headers.authorization;
    const { fileId, sizeBytes } = (req.body ?? {}) as { fileId?: unknown; sizeBytes?: unknown };
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Google Drive authorisation token. Please sign in again.' });
      return;
    }
    if (typeof fileId !== 'string' || !/^[a-zA-Z0-9_-]{5,128}$/.test(fileId)) {
      res.status(400).json({ error: 'Invalid Google Drive file identifier.' });
      return;
    }
    const resumeKey = `drive:${fileId}`;
    await fetchUnderWay(fileId);
    const have = heldDownloads.get(resumeKey);
    if (have !== undefined && fs.existsSync(have)) {
      heldDownloads.put(resumeKey, have);
      res.json({ fetched: true });
      return;
    }
    const refusal = noRoomFor(Number(sizeBytes) > 0 ? Number(sizeBytes) : 0, await freeRoom());
    if (refusal) {
      res.status(507).json({ error: refusal, code: 'NO_ROOM' });
      return;
    }
    const gone = whenClosed(res);
    const target = tempFile('drive', '.bin');
    try {
      const fetched = await whileFetching(fileId, () => fetchDriveToFile(fileId, authHeader, target, gone));
      if (!fetched.ok) {
        await fs.promises.unlink(target).catch(() => {});
        res.status(fetched.status).json(fetched.body);
        return;
      }
      heldDownloads.put(resumeKey, target);
      res.json({ fetched: true });
    } catch (error) {
      await fs.promises.unlink(target).catch(() => {});
      if (gone.aborted || isAbortError(error)) {return;}
      console.error('Fetching a Drive video ahead failed:', error);
      res.status(failureStatus(error)).json(failureBody(error, 'Could not fetch this video from Google Drive.'));
    }
  }));

  app.post('/api/analyze-drive-video', express.json({ limit: '2mb' }), asyncHandler(async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Google Drive is not connected. Sign in to Google again.',
      });
      return;
    }

    const {
      fileId,
      fileName,
      mimeType,
      folderPath,
      webViewLink,
      durationLabel,
      instructorHint,
      libraryContext,
      lowDetail,
    } = (req.body ?? {}) as DriveVideoRequest;

    if (
      typeof fileId !== 'string' ||
      !/^[a-zA-Z0-9_-]{5,128}$/.test(fileId)
    ) {
      res.status(400).json({ error: 'That is not a file in Google Drive. Choose the video again.' });
      return;
    }

    const safeFileName =
      typeof fileName === 'string' && fileName.trim()
        ? fileName.trim().slice(0, 200)
        : `drive-video-${fileId}.mp4`;

    const resumeKey = `drive:${fileId}`;
    // Being fetched ahead at this moment: wait for that, and use it, not fetch it twice.
    await fetchUnderWay(fileId);
    // A download fetched ahead, or kept from an attempt that failed for a passing reason.
    const earlierDownload = heldDownloads.get(resumeKey);
    const reuseDownload = earlierDownload !== undefined && fs.existsSync(earlierDownload);
    const tmpFilePath = reuseDownload
      ? earlierDownload
      : tempFile('drive', '.bin');
    let finishedWithDownload = true;

    const report = createReporter(req, res);
    try {
      let downloadedType: string | null = null;
      if (reuseDownload) {
        // Kept afresh: in use again, it must not be the oldest and the first cleared away
        // when another video's download arrives.
        heldDownloads.put(resumeKey, tmpFilePath);
        report.progress('Carrying on from the earlier download...', 'fetch');
      } else {
        report.progress('Downloading video from Google Drive...', 'fetch');
        const fetched = await whileFetching(fileId, () => fetchDriveToFile(fileId, authHeader, tmpFilePath, report.signal));
        if (!fetched.ok) {
          report.fail(fetched.status, fetched.body);
          return;
        }
        downloadedType = fetched.contentType;
        // On record from now, so an attempt cut short need not download it again.
        heldDownloads.put(resumeKey, tmpFilePath);
      }

      const stat = await fs.promises.stat(tmpFilePath);
      if (stat.size === 0) {
        report.fail(400, { error: 'That video in Google Drive is empty. Check that it opens in Drive.' });
        return;
      }

      const guide = await analyzeVideoFile({
        filePath: tmpFilePath,
        fileSize: stat.size,
        mimeType:
          typeof mimeType === 'string' && mimeType
            ? mimeType
            : downloadedType || 'video/mp4',
        fileName: safeFileName,
        folderPath: typeof folderPath === 'string' ? folderPath : undefined,
        libraryContext:
          typeof libraryContext === 'string' ? libraryContext.slice(0, LIBRARY_CONTEXT_LIMIT) : undefined,
        instructorHint:
          typeof instructorHint === 'string' ? instructorHint : undefined,
        driveFileId: fileId,
        webViewLink: typeof webViewLink === 'string' ? webViewLink : undefined,
        durationLabel:
          typeof durationLabel === 'string' ? durationLabel : undefined,
        signal: report.signal,
        onProgress: report.progress,
        onWarning: report.warn,
        lowDetail: lowDetail === true,
        resumeKey,
        models: modelsAsked(req),
        geminiGivenUp: req.headers['x-gemini-given-up'] === '1',
      });

      report.done(guide);
    } catch (error) {
      // Stopped partway (the browser may only have been closed): the download stays.
      finishedWithDownload = false;
      if (report.signal.aborted || isAbortError(error)) {return;}
      console.error('Drive video analysis failed:', error);
      finishedWithDownload = !isResumableFailure(error);
      report.fail(failureStatus(error), failureBody(error, 'Failed to analyse painting video.'));
    } finally {
      // Kept only while it is on record; an early refusal from Drive leaves nothing to keep.
      if (finishedWithDownload || heldDownloads.get(resumeKey) !== tmpFilePath) {
        if (heldDownloads.get(resumeKey) === tmpFilePath) {heldDownloads.take(resumeKey);}
        await fs.promises.unlink(tmpFilePath).catch(() => {});
      }
    }
  }));

  app.post(
    '/api/analyze-uploaded-video',
    asyncHandler(async (req, res) => {
      if (refusedForSize(req, res, maxVideoBytes())) {return;}
      const fileName = headerText(req, 'x-file-name', 200) ?? 'uploaded-video.mp4';
      const instructorHint = headerText(req, 'x-instructor-hint', 120);
      const folderPath = headerText(req, 'x-folder-path', 300);
      const libraryContext = headerText(req, 'x-library-context', LIBRARY_CONTEXT_LIMIT);
      const mimeType = req.headers['content-type'] || 'video/mp4';

      const tmpFilePath = tempFile('upload', '.bin');

      const report = createReporter(req, res);
      try {
        // Stream straight to disk so large videos never sit in memory.
        const size = await saveStream(req, tmpFilePath, maxVideoBytes());
        if (size === 0) {
          report.fail(400, { error: 'No video reached the app. Try again.' });
          return;
        }
        const guide = await analyzeVideoFile({
          filePath: tmpFilePath,
          fileSize: size,
          mimeType,
          fileName,
          folderPath,
          instructorHint,
          libraryContext,
          signal: report.signal,
          onProgress: report.progress,
          onWarning: report.warn,
          lowDetail: req.headers['x-detail'] === 'low',
          resumeKey: `local:${fileName}:${size}`,
          models: modelsAsked(req),
          geminiGivenUp: req.headers['x-gemini-given-up'] === '1',
        });
        report.done(guide);
      } catch (error) {
        if (report.signal.aborted || isAbortError(error)) {return;}
        console.error('Uploaded video analysis failed:', error);
        report.fail(failureStatus(error), failureBody(error, 'Failed to analyse uploaded video.'));
      } finally {
        await fs.promises.unlink(tmpFilePath).catch(() => {});
      }
    })
  );
}
