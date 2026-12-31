// Videos made into guides: from Google Drive, and sent from this computer.
import express from 'express';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { isAbortError } from '../../src/services/guideExtraction.ts';
import { isResumableFailure } from '../../src/services/heldWork.ts';
import { describeDriveVideoRefusal, parseGoogleApiError } from '../../src/services/googleApiError.ts';
import { maxVideoBytes, saveStream, tempFile } from '../tempFiles.ts';
import { LIBRARY_CONTEXT_LIMIT } from '../appState.ts';
import { asyncHandler, createReporter, failureBody, failureStatus, headerText, refusedForSize } from '../replies.ts';
import { analyzeVideoFile, heldDownloads } from '../videoAnalysis.ts';

import type { Express } from 'express';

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

export function videoRoutes(app: Express): void {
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
    // A download kept from an attempt that failed for a passing reason.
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
        const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
        const driveRes = await fetch(driveUrl, {
          headers: { Authorization: authHeader },
          signal: report.signal,
        });

        if (driveRes.status === 401) {
          report.fail(401, {
            error: 'Google Drive has signed you out. Sign in to Google again.',
          });
          return;
        }

        if (driveRes.status === 403) {
          const detail = await parseGoogleApiError(driveRes);
          report.fail(403, {
            code: 'DRIVE_PERMISSION_REQUIRED',
            reason: detail.reason,
            error: describeDriveVideoRefusal(detail),
          });
          return;
        }

        if (!driveRes.ok || !driveRes.body) {
          const errText = await driveRes.text().catch(() => '');
          report.fail(driveRes.status >= 400 ? driveRes.status : 502, {
            error: `Could not download video from Google Drive (${driveRes.status}). ${errText.slice(0, 180)}`,
          });
          return;
        }

        await saveStream(Readable.from(driveRes.body), tmpFilePath, maxVideoBytes(), report.signal);
        downloadedType = driveRes.headers.get('content-type');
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
