// Taking photos of the finished model again from a guide's video, for a guide that has
// lost them and with them the moments its author picked out. The close of the video is
// where the finished model is shown; the model on this computer finds it in the frames
// and the usual clean-up crops to it. Nothing is asked of Gemini.
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import { finishedPhotos, isStepSheet } from '../utils/stepPhotos';
import type { AnalysisCallbacks } from './geminiExtraction';

export interface FinishedRetaken {
  /** The guide's images with the new photos in, before its sheets of step photos. */
  images: Array<FinishedModelImage>;
  added: number;
}

/**
 * Photos of the finished model from the close of `video`, added to the guide's own. Only
 * adds. Throws in words for the owner when the browser cannot play the video, when there
 * is no local model to look at the frames, or when it found the model in none of them.
 */
export async function retakeFinishedPhotos(guide: PaintingGuide, video: Blob, callbacks: AnalysisCallbacks = {}): Promise<FinishedRetaken> {
  const [{ captureClosingFrames }, { polishGuidePhotos }] = await Promise.all([import('./browserAnalysis'), import('./photoPolish')]);
  callbacks.onProgress?.('Taking frames from the close of the video...', 'photos');
  const frames = await captureClosingFrames(video);
  if (frames.length === 0) {throw new Error('This browser could not play that video, so no photos were taken from it.');}
  const polished = await polishGuidePhotos({ ...guide, finishedImages: frames }, { repairGlare: false, localOnly: true }, callbacks);
  if (polished.problem) {throw new Error(polished.problem);}
  const found = finishedPhotos(polished.guide);
  if (found.length === 0) {throw new Error('The finished model was not found in the close of that video. Use Pick from Video to choose a frame by hand.');}
  const photos = guide.finishedImages.filter((image) => !isStepSheet(image));
  const sheets = guide.finishedImages.filter((image) => isStepSheet(image));
  return { images: [...photos, ...found, ...sheets], added: found.length };
}
