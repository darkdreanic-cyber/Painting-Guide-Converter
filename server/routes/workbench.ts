// What the app asks while it is being used: what this computer can do, questions about
// the library, a guide opened on a tablet, and commands spoken at the workbench.
import { casesDir, readCases, saveCase } from '../evalRun.ts';
import express from 'express';
import path from 'node:path';
import { describeGeminiError, isAbortError } from '../../src/services/guideExtraction.ts';
import { listUsableModels } from '../../src/services/geminiModelList.ts';
import { extractionModels } from '../../src/services/geminiModels.ts';
import { shareGuide } from '../share.ts';
import { ASK_SCHEMA, ASK_SYSTEM } from '../../src/services/askLibrary.ts';
import { askGeminiJson } from '../../src/services/smallAsk.ts';
import { askLocalModel } from '../localModel.ts';
import { canHearCommands, findTranscriber, hearClip } from '../transcript.ts';
import { keyShown, looksLikeKey, setTypedKey } from '../geminiKeys.ts';
import { resetKeyRests } from '../../src/services/geminiKeys.ts';
import { modelsFor, IS_LOCAL_APP, LOCAL_MODEL_MODE, PORT, activeGemini, createGeminiClient, getLocalModelStatus, inLocalTurn, shortText, hasGeminiKey } from '../appState.ts';
import { asyncHandler, failureBody, whenClosed } from '../replies.ts';

import { onEachKey } from '../geminiTurn.ts';
import type { Express } from 'express';

export function workbenchRoutes(app: Express): void {
  // Answer keys: guides the owner has checked, kept beside the app for `bun run eval`.
  // Saved straight from the guide's page, so there is no file to download and move.
  app.get('/api/answer-keys', (_req, res) => {
    res.json({ keys: readCases(casesDir()).map((each) => ({ name: each.name, video: each.video })) });
  });
  app.post('/api/answer-keys', express.json({ limit: '4mb' }), (req, res) => {
    const { title, key } = (req.body ?? {}) as { title?: unknown; key?: unknown };
    if (!IS_LOCAL_APP) {
      res.status(400).json({ error: 'An answer key can only be saved from the app running on this computer.' });
      return;
    }
    try {
      res.json(saveCase(typeof title === 'string' ? title : '', key));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'The answer key could not be saved.' });
    }
  });

  // The models the key in .env may call, and which the app is set to use. Asked for
  // where the model is chosen; the list costs nothing.
  app.get('/api/gemini-models', asyncHandler(async (_req, res) => {
    const plan = modelsFor();
    const using = { writer: plan.writer, standIns: extractionModels(plan.writer, plan.standIns).slice(1), secondLook: plan.secondLook ?? null };
    if (!hasGeminiKey()) {
      res.json({ models: [], using, problem: 'No Gemini key is set up on this computer.' });
      return;
    }
    try {
      res.json({ models: await listUsableModels(createGeminiClient()), using });
    } catch (error) {
      const told = describeGeminiError(error, plan.writer, 'Check GEMINI_API_KEY in your .env file and restart the app.');
      res.json({ models: [], using, problem: told.message });
    }
  }));

  // Which Gemini keys the app holds: where each comes from and its last four characters.
  // Never the key itself, which the browser has no need of.
  app.get('/api/gemini-keys', (_req, res) => {
    res.json({ main: keyShown('main'), backup: keyShown('backup') });
  });

  // A key typed into the app, to use in place of the settings file's or as the backup; or
  // null, to forget it. Only in the app on this computer, which answers this computer alone.
  app.post('/api/gemini-keys', express.json({ limit: '10kb' }), (req, res) => {
    const body = (req.body ?? {}) as { main?: unknown; backup?: unknown };
    if (!IS_LOCAL_APP) {
      res.status(403).json({ error: 'Keys are set in the app on your own computer.' });
      return;
    }
    for (const name of ['main', 'backup'] as const) {
      const value = body[name];
      if (value === undefined) {continue;}
      if (value !== null && !looksLikeKey(typeof value === 'string' ? value.trim() : value)) {
        res.status(400).json({ error: 'That does not look like a Gemini API key. Copy it again from Google AI Studio.' });
        return;
      }
    }
    for (const name of ['main', 'backup'] as const) {
      const value = body[name];
      if (value !== undefined) {setTypedKey(name, typeof value === 'string' ? value.trim() : null);}
    }
    // A key just put in is tried at once, whatever the one before it was refused for.
    resetKeyRests();
    res.json({ main: keyShown('main'), backup: keyShown('backup') });
  });

  app.get('/api/health', asyncHandler(async (_req, res) => {
    // The model on this computer that stands in when Gemini cannot be used today, if any.
    const { model } = await getLocalModelStatus();
    res.json({
      ok: true,
      local: IS_LOCAL_APP,
      localModel: model
        ? { name: model.name, hearsSpeech: (await findTranscriber()) !== null }
        : null,
      // Spoken commands at the workbench, heard by Whisper on this computer.
      hearsCommands: await canHearCommands(),
    });
  }));

  // A question about the library, answered from the steps the browser found for it. The
  // model on this computer answers when there is one: it costs none of Gemini's allowance.
  app.post(
    '/api/ask-library',
    express.json({ limit: '2mb' }),
    asyncHandler(async (req, res) => {
      const message = shortText((req.body as { message?: unknown } | null)?.message, 80_000);
      if (!message) {
        res.status(400).json({ error: 'No question was sent.' });
        return;
      }
      const gone = whenClosed(res);
      const local = LOCAL_MODEL_MODE === 'off' ? null : (await getLocalModelStatus()).model;
      try {
        if (local) {
          try {
            const answer = await inLocalTurn(() =>
              askLocalModel({
                model: local,
                messages: [{ role: 'system', content: ASK_SYSTEM }, { role: 'user', content: message }],
                schema: ASK_SCHEMA,
                contextTokens: 16_384,
                answerTokens: 1500,
                signal: gone,
              })
            );
            res.json({ reply: JSON.parse(answer) as unknown, by: local.name });
            return;
          } catch (error) {
            if (gone.aborted || !hasGeminiKey()) {throw error;}
            // The local model could not answer: Gemini is asked instead.
          }
        }
        if (!hasGeminiKey()) {
          res.status(500).json({ error: 'There is no model to answer with: add a Gemini key, or install a local model.' });
          return;
        }
        const reply = await onEachKey((ai) => askGeminiJson({
          ai,
          model: activeGemini.model,
          whereToFixKey: 'Check GEMINI_API_KEY in your .env file and restart the app.',
          system: ASK_SYSTEM,
          parts: [{ type: 'text', text: message }],
          schema: ASK_SCHEMA,
          signal: gone,
        }), gone);
        res.json({ reply, by: 'Gemini' });
      } catch (error) {
        if (gone.aborted || isAbortError(error)) {return;}
        res.status(500).json(failureBody(error, 'The question could not be answered.'));
      }
    })
  );

  // Opens a guide on a tablet on the same Wi-Fi: the guide is handed to a second, small
  // server the network can reach. Only this computer can ask for that.
  app.post(
    '/api/share-guide',
    express.json({ limit: '80mb' }),
    asyncHandler(async (req, res) => {
      const guide = (req.body as { guide?: unknown } | null)?.guide;
      if (!IS_LOCAL_APP || !guide || typeof guide !== 'object') {
        res.status(400).json({ error: 'A guide can only be shared from the app running on this computer.' });
        return;
      }
      const shared = await shareGuide(guide, path.resolve(process.cwd(), 'dist'), PORT + 1);
      if (shared.urls.length === 0) {
        res.status(500).json({ error: 'This computer is not on a network a tablet could reach it over.' });
        return;
      }
      res.json(shared);
    })
  );

  // A few words spoken at the workbench, as a short WAV: what was said.
  app.post(
    '/api/hear-command',
    express.raw({ type: ['audio/wav', 'audio/x-wav'], limit: '4mb' }),
    asyncHandler(async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length < 100) {
        res.status(400).json({ error: 'No sound was sent.' });
        return;
      }
      const gone = whenClosed(res);
      let heard: string | null;
      try {
        heard = await hearClip(req.body, { signal: gone });
      } catch (error) {
        // Nobody is listening for the answer any more.
        if (gone.aborted) {return;}
        throw error;
      }
      if (heard === null) {
        res.status(501).json({ error: 'No speech-to-text program is installed on this computer.' });
        return;
      }
      res.json({ heard });
    })
  );
}
