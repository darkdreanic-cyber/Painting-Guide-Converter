// The Gemini side of video analysis, shared between the Express server (server.ts) and
// the in-browser analyzer (browserAnalysis.ts). Must stay free of Node-only and DOM-only APIs.
import type {
  FinishedModelImage,
  PaintingGuide,
} from '../types/paintingGuide.ts';
import {
  buildContextPrompt,
  buildGuideFromModelJson,
  GUIDE_EXTRACTION_SCHEMA,
  SYSTEM_INSTRUCTION,
} from './guideExtraction.ts';
import type { GeneratedGuideJson, GuideSourceParams } from './guideExtraction.ts';

const PROCESSING_TIMEOUT_MS = 300_000;

interface GeminiFile {
  name?: string;
  uri?: string;
  mimeType?: string;
  state?: string;
}

type VideoInput = { type: 'video'; mime_type: string } & (
  | { data: string }
  | { uri: string }
);

interface ExtractionRequest {
  model: string;
  system_instruction: string;
  input: Array<VideoInput | { type: 'text'; text: string }>;
  response_format: {
    type: 'text';
    mime_type: 'application/json';
    schema: typeof GUIDE_EXTRACTION_SCHEMA;
  };
  store: false;
}

/** The parts of the GoogleGenAI client that extraction uses. */
export interface GeminiClient {
  files: {
    upload: (params: {
      file: string | Blob;
      config: { mimeType: string; displayName: string };
    }) => Promise<GeminiFile>;
    get: (params: { name: string }) => Promise<GeminiFile>;
    delete: (params: { name: string }) => Promise<object>;
  };
  interactions: {
    create: (request: ExtractionRequest) => PromiseLike<{ output_text?: string }>;
  };
}

export interface GeminiExtractionOptions {
  ai: GeminiClient;
  model: string;
  source: GuideSourceParams;
  /** Small videos can be sent as base64 `data`; otherwise `file` is uploaded first. */
  video: { data: string } | { file: string | Blob };
  /** Grabs stills of the finished model at the moments Gemini picked out. */
  captureStills: (showcaseList: unknown) => Promise<Array<FinishedModelImage>>;
  onProgress?: (message: string) => void;
  pollIntervalMs?: number;
}

/** The video type to tell Gemini, falling back to MP4 when it is missing or not a video. */
export function videoMimeType(hint: string | null | undefined): string {
  return hint?.startsWith('video/') ? hint : 'video/mp4';
}

async function waitUntilProcessed(
  ai: GeminiClient,
  uploaded: GeminiFile,
  pollIntervalMs: number
) {
  let file = uploaded;
  const started = Date.now();
  while (file.state === 'PROCESSING' && file.name) {
    if (Date.now() - started > PROCESSING_TIMEOUT_MS) {
      throw new Error('Timed out waiting for Gemini to process the uploaded video.');
    }
    await new Promise((resolve) => {
      setTimeout(resolve, pollIntervalMs);
    });
    file = await ai.files.get({ name: file.name });
  }
  if (file.state === 'FAILED') {
    throw new Error(
      'Gemini could not process this video file format. Try an MP4 or WebM video.'
    );
  }
  if (!file.uri) {throw new Error('Uploaded video did not return a playable URI.');}
  return { uri: file.uri, mimeType: file.mimeType };
}

/** Sends a video to Gemini and turns the answer into a painting guide. */
export async function extractGuideWithGemini({
  ai,
  model,
  source,
  video,
  captureStills,
  onProgress,
  pollIntervalMs = 2500,
}: GeminiExtractionOptions): Promise<PaintingGuide> {
  let uploadedName: string | undefined;

  const prepareVideo = async () => {
    if ('data' in video) {
      return { mime_type: source.mimeType, data: video.data };
    }
    onProgress?.('Uploading video to Gemini...');
    const uploaded = await ai.files.upload({
      file: video.file,
      config: {
        mimeType: source.mimeType,
        displayName: source.fileName.slice(0, 120),
      },
    });
    uploadedName = uploaded.name;
    onProgress?.('Gemini is processing the video...');
    const { uri, mimeType } = await waitUntilProcessed(ai, uploaded, pollIntervalMs);
    return { mime_type: mimeType || source.mimeType, uri };
  };

  try {
    const videoInput = await prepareVideo();
    onProgress?.('Extracting steps, paints, model, and faction...');
    const interaction = await ai.interactions.create({
      model,
      system_instruction: SYSTEM_INSTRUCTION,
      input: [
        { type: 'video', ...videoInput },
        { type: 'text', text: buildContextPrompt(source) },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: GUIDE_EXTRACTION_SCHEMA,
      },
      store: false,
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {throw new Error('Gemini returned an empty response for this video.');}

    onProgress?.('Capturing finished model photos...');
    const { finishedModelShowcase } = JSON.parse(rawJson) as GeneratedGuideJson;
    return buildGuideFromModelJson(
      rawJson,
      source,
      await captureStills(finishedModelShowcase)
    );
  } finally {
    if (uploadedName) {
      // The upload is temporary and Gemini expires it anyway, so a failed cleanup is harmless.
      ai.files.delete({ name: uploadedName }).catch(() => {});
    }
  }
}
