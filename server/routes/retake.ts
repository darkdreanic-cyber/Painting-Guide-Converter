// Taking a guide's step photos again from its video: the browser sends the video, and
// the frames come back, chosen by the model on this computer.
import fs from 'node:fs';
import type { Express, Request } from 'express';
import { isAbortError } from '../../src/services/guideExtraction.ts';
import { IS_LOCAL_APP, LOCAL_MODEL_MODE, getLocalModelStatus, inLocalTurn, photoJudge } from '../appState.ts';
import { asyncHandler, createReporter, failureBody, failureStatus, refusedForSize } from '../replies.ts';
import { retakeStepFrames } from '../stepRetake.ts';
import { maxVideoBytes, saveStream, tempFile } from '../tempFiles.ts';

/** A list sent in a header, as JSON made safe for one. Empty for anything else. */
function headerList(req: Request, name: string): Array<unknown> {
  try {
    const sent: unknown = JSON.parse(decodeURIComponent(String(req.headers[name] ?? '')));
    return Array.isArray(sent) ? (sent as Array<unknown>) : [];
  } catch {
    return [];
  }
}

export function retakeRoutes(app: Express): void {
  app.post('/api/retake-step-frames', asyncHandler(async (req, res) => {
    if (!IS_LOCAL_APP) {
      res.status(404).json({ error: 'Step photos are taken again by the app on your own computer.' });
      return;
    }
    if (refusedForSize(req, res, maxVideoBytes())) {return;}
    // The steps as the guide has them (their times, and the photo time where one is written), and which want a photo.
    const steps = headerList(req, 'x-steps').slice(0, 200);
    const wanted = headerList(req, 'x-wanted').flatMap((each) => (typeof each === 'string' && each.length <= 20 ? [each] : [])).slice(0, 80);
    const status = LOCAL_MODEL_MODE === 'off' ? { model: null } : await getLocalModelStatus();
    const judge = photoJudge(status);
    // Without a model to look at the frames, only when asked for that way: a frame nobody looked at may be the palette.
    if (!judge && req.headers['x-unjudged'] !== '1') {
      res.status(409).json({ error: 'No local model is ready to choose the frames.', needsLocalModel: true });
      return;
    }
    const tmpFilePath = tempFile('retake', '.bin');
    const report = createReporter(req, res);
    try {
      const size = await saveStream(req, tmpFilePath, maxVideoBytes());
      if (size === 0 || wanted.length === 0) {
        report.fail(400, { error: size === 0 ? 'No video reached the app. Try again.' : 'No steps were named.' });
        return;
      }
      const work = () =>
        retakeStepFrames(tmpFilePath, steps, wanted, {
          judge,
          signal: report.signal,
          onStep: (done, of) => report.progress(`Step photo ${done} of ${of}`),
        });
      // The local model does one thing at a time: a video being read waits its turn, or this does.
      const frames = await (judge ? inLocalTurn(work) : work());
      report.send({ frames, judgedBy: judge?.name ?? null });
    } catch (error) {
      if (report.signal.aborted || isAbortError(error)) {return;}
      console.error('Taking step photos again failed:', error);
      report.fail(failureStatus(error), failureBody(error, 'The step photos could not be taken from that video.'));
    } finally {
      await fs.promises.unlink(tmpFilePath).catch(() => {});
    }
  }));
}
