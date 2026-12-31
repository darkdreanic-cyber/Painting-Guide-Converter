// How the routes answer the browser: progress as it happens, failures it can recognise,
// and the checks made on what it sends.
import { isWorthRetrying } from '../src/services/guideExtraction.ts';
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import type { ExtractionReader, ExtractionStage, PaintingGuide } from '../src/types/paintingGuide.ts';
import type { PhotoInput } from '../src/services/photoGemini.ts';
import { GeminiRateLimitError } from '../src/services/geminiRetry.ts';
import type { RateLimitInfo } from '../src/services/geminiRetry.ts';
import { TooLargeError } from './tempFiles.ts';

/**
 * Sends the result as plain JSON, or - when the client asks with
 * "X-Progress: stream" - as newline-delimited JSON so progress messages can
 * arrive before the final guide. Also aborts the work if the client disconnects.
 */
export function createReporter(req: Request, res: Response) {
  const streaming = req.headers['x-progress'] === 'stream';
  const abort = new AbortController();
  const warnings: Array<string> = [];
  res.on('close', () => {
    if (!res.writableEnded) {abort.abort();}
  });
  if (streaming) {
    res.status(200).setHeader('Content-Type', 'application/x-ndjson');
    res.setHeader('Cache-Control', 'no-cache');
    res.flushHeaders();
  }
  return {
    signal: abort.signal,
    progress: (message: string, stage?: ExtractionStage, reader?: ExtractionReader) => {
      if (streaming && !res.writableEnded) {
        res.write(`${JSON.stringify({ progress: message, stage, reader })}\n`);
      }
    },
    warn: (message: string) => {
      warnings.push(message);
    },
    done: (guide: PaintingGuide) => {
      if (res.writableEnded || abort.signal.aborted) {return;}
      const body = warnings.length > 0 ? { guide, warning: warnings.join(' ') } : { guide };
      if (streaming) {res.end(`${JSON.stringify(body)}\n`);}
      else {res.json(body);}
    },
    /** Ends the reply with a body other than a single guide. */
    send: (body: object) => {
      if (res.writableEnded || abort.signal.aborted) {return;}
      if (streaming) {res.end(`${JSON.stringify(body)}\n`);}
      else {res.json(body);}
    },
    fail: (status: number, body: FailureBody) => {
      if (res.writableEnded || abort.signal.aborted) {return;}
      if (streaming) {res.end(`${JSON.stringify({ ...body, status })}\n`);}
      else {res.status(status).json(body);}
    },
  };
}

export interface FailureBody {
  error: string;
  code?: string;
  reason?: string;
  /** Sent with code RATE_LIMIT, so the browser can pause its queue instead of retrying blind. */
  rateLimit?: RateLimitInfo;
  /** Sent when the failure is likely to pass, so the browser knows without reading its words. */
  retryable?: true;
}

/** What to tell the browser about a failure, keeping a rate limit recognisable as one, and one that will pass as such. */
export function failureBody(error: unknown, fallback: string): FailureBody {
  const message = error instanceof Error ? error.message : fallback;
  if (error instanceof GeminiRateLimitError) {return { error: message, code: 'RATE_LIMIT', rateLimit: error.info };}
  return isWorthRetrying(error) ? { error: message, retryable: true } : { error: message };
}

/** The status and body for a failure: too large a file is the sender's to put right, the rest are ours. */
export const failureStatus = (error: unknown) => (error instanceof TooLargeError ? 413 : 500);

/** A header the browser percent-encoded, cut to length. Left as sent if it was not encoded properly. */
export function headerText(req: Request, name: string, max: number): string | undefined {
  const value = req.headers[name];
  if (!value) {return undefined;}
  const sent = String(value);
  try {
    return decodeURIComponent(sent).slice(0, max);
  } catch {
    return sent.slice(0, max);
  }
}

/** Refuses a body the browser already says is too large, before any of it is read. True when refused. */
export function refusedForSize(req: Request, res: Response, limitBytes: number): boolean {
  if (!(Number(req.headers['content-length']) > limitBytes)) {return false;}
  res.status(413).json({ error: new TooLargeError(limitBytes).message });
  return true;
}

/** An image sent by the browser for photo clean-up, or null if it is not one. */
export function asPhotoInput(value: unknown): PhotoInput | null {
  const photo = value as Partial<PhotoInput> | null;
  return typeof photo?.data === 'string' && typeof photo.mimeType === 'string' && /^image\//.test(photo.mimeType)
    ? { mimeType: photo.mimeType, data: photo.data }
    : null;
}

/** Express 4 ignores returned promises, so forward rejections to its error handler. */
export function asyncHandler(
  handler: (req: Request, res: Response) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    handler(req, res).catch(next);
  };
}

// Anything that went wrong outside a route's own handling. Express would otherwise
// answer with a page of HTML, and outside production with the server's own file paths.
export const lastResort: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const claimed = Number((error as { status?: unknown } | null)?.status);
  const status = claimed >= 400 && claimed < 600 ? claimed : 500;
  if (status >= 500) {console.error('Request failed:', error);}
  res.status(status).json({
    error:
      status === 413
        ? 'That is too large to send to the app.'
        : status < 500
          ? 'The app could not read that request.'
          : 'Something went wrong in the app. Details are in the app’s terminal window.',
  });
};

/** A signal that fires if the browser goes away before it has been answered, so the work can stop. */
export function whenClosed(res: Response): AbortSignal {
  const abort = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {abort.abort();}
  });
  return abort.signal;
}
