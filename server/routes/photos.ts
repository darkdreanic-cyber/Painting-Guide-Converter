// Photos: finding the model in them, repairing glare, and reading a shelf of paints.
import express from 'express';
import { isAbortError } from '../../src/services/guideExtraction.ts';
import { locateModels, repairGlare } from '../../src/services/photoGemini.ts';
import type { PhotoInput } from '../../src/services/photoGemini.ts';
import { photoModels } from '../../src/services/geminiModels.ts';
import { locateModelsLocally } from '../localExtraction.ts';
import { askGeminiJson } from '../../src/services/smallAsk.ts';
import { SHELF_MESSAGE, SHELF_SCHEMA, SHELF_SYSTEM } from '../../src/services/shelfPhoto.ts';
import { askLocalModel } from '../localModel.ts';
import type { LocalModel } from '../localModel.ts';
import { LOCAL_MODEL_MODE, activeGemini, getLocalModelStatus, inLocalTurn, isGeminiOut, photoJudge, hasGeminiKey } from '../appState.ts';
import { asPhotoInput, asyncHandler, failureBody, whenClosed } from '../replies.ts';

import { geminiIsOut, onEachKey } from '../geminiTurn.ts';
import type { Express } from 'express';

export function photoRoutes(app: Express): void {
  // Photo clean-up for the local app: the browser does the image work and asks here
  // for the two things that need the Gemini key.
  const photoJson = express.json({ limit: '40mb' });
  const whereToFixKey = 'Check GEMINI_API_KEY in your .env file and restart the app.';

  app.post('/api/locate-models', photoJson, asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as { photos?: unknown; subject?: unknown; localOnly?: unknown };
    const photos = Array.isArray(body.photos) ? body.photos.map(asPhotoInput) : [];
    if (photos.length === 0 || photos.length > 24 || photos.includes(null)) {
      res.status(400).json({ error: 'Send between one and 24 photos.' });
      return;
    }
    const subject = typeof body.subject === 'string' ? body.subject.slice(0, 300) : 'a painted miniature';
    const gone = whenClosed(res);
    const locally = (model: LocalModel) =>
      inLocalTurn(() =>
        locateModelsLocally({ model, photos: photos as Array<PhotoInput>, subject, signal: gone })
      );
    try {
      const geminiOut = geminiIsOut(photoModels(activeGemini.model));
      // Asked to be done on this computer alone, at no cost to the key: never passed to Gemini.
      const localOnly = body.localOnly === true;
      const local = LOCAL_MODEL_MODE === 'always' || geminiOut || localOnly ? photoJudge(await getLocalModelStatus()) : null;
      if (localOnly && !local) {
        res.status(409).json({ error: 'No local model is ready to look at the photos. Under Gemini models, “Check this computer” says what is missing.' });
        return;
      }
      if (local) {
        res.json({ located: await locally(local) });
        return;
      }
      let located;
      try {
        located = await onEachKey((ai) => locateModels({
          ai,
          model: activeGemini.model,
          whereToFixKey,
          photos: photos as Array<PhotoInput>,
          subject,
          signal: gone,
        }), gone);
      } catch (error) {
        // Out for the day, or refused in a way no short wait clears: the model on this computer looks instead.
        const fallback = isGeminiOut(error) && LOCAL_MODEL_MODE !== 'off' ? photoJudge(await getLocalModelStatus()) : null;
        if (!fallback) {throw error;}
        located = await locally(fallback);
      }
      res.json({ located });
    } catch (error) {
      if (gone.aborted) {return;}
      console.error('Locating models failed:', error);
      res.status(500).json(failureBody(error, 'Could not locate the model.'));
    }
  }));

  app.post('/api/repair-glare', photoJson, asyncHandler(async (req, res) => {
    const photo = asPhotoInput((req.body as { photo?: unknown } | null)?.photo);
    if (!photo) {
      res.status(400).json({ error: 'Send one photo.' });
      return;
    }
    // Closing the page, or moving on from the photo, stops the repair: it is the costliest thing asked of Gemini.
    const gone = whenClosed(res);
    try {
      res.json({ photo: await onEachKey((ai) => repairGlare({ ai, whereToFixKey, photo, signal: gone }), gone) });
    } catch (error) {
      if (gone.aborted || isAbortError(error)) {return;}
      console.error('Glare repair failed:', error);
      res.status(500).json(failureBody(error, 'Could not repair glare.'));
    }
  }));

  // A photo of the paint shelf: the labels are read, by the local model that looks at photos when there is one.
  app.post('/api/read-paint-shelf', photoJson, asyncHandler(async (req, res) => {
    const photo = asPhotoInput((req.body as { photo?: unknown } | null)?.photo);
    if (!photo) {
      res.status(400).json({ error: 'No photo was sent.' });
      return;
    }
    const gone = whenClosed(res);
    const status = LOCAL_MODEL_MODE === 'off' ? null : await getLocalModelStatus();
    const local = status ? photoJudge(status) : null;
    try {
      if (local) {
        try {
          const answer = await inLocalTurn(() =>
            askLocalModel({
              model: local,
              messages: [{ role: 'system', content: SHELF_SYSTEM }, { role: 'user', content: SHELF_MESSAGE, images: [photo.data] }],
              schema: SHELF_SCHEMA,
              contextTokens: 12_288,
              answerTokens: 3000,
              signal: gone,
            })
          );
          res.json({ read: JSON.parse(answer) as unknown, by: local.name });
          return;
        } catch (error) {
          if (gone.aborted || !hasGeminiKey()) {throw error;}
          // The local model could not read it: Gemini is asked instead.
        }
      }
      if (!hasGeminiKey()) {
        res.status(500).json({ error: 'There is no model to read the photo with: add a Gemini key, or install a local model.' });
        return;
      }
      const read = await onEachKey((ai) => askGeminiJson({
        ai,
        model: activeGemini.model,
        whereToFixKey: 'Check GEMINI_API_KEY in your .env file and restart the app.',
        system: SHELF_SYSTEM,
        parts: [{ type: 'image', mime_type: photo.mimeType, data: photo.data }, { type: 'text', text: SHELF_MESSAGE }],
        schema: SHELF_SCHEMA,
        signal: gone,
      }), gone);
      res.json({ read, by: 'Gemini' });
    } catch (error) {
      if (gone.aborted || isAbortError(error)) {return;}
      res.status(500).json(failureBody(error, 'The photo could not be read.'));
    }
  }));
}
