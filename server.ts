import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { IS_LOCAL_APP, PORT } from './server/appState.ts';
import { lastResort } from './server/replies.ts';
import { localAppGuard } from './server/requestGuard.ts';
import { accuracyRoutes } from './server/routes/accuracy.ts';
import { backupRoutes } from './server/routes/backups.ts';
import { computerRoutes } from './server/routes/computer.ts';
import { pdfRoutes } from './server/routes/pdfs.ts';
import { photoRoutes } from './server/routes/photos.ts';
import { retakeRoutes } from './server/routes/retake.ts';
import { videoRoutes } from './server/routes/videos.ts';
import { workbenchRoutes } from './server/routes/workbench.ts';
import { safeHeaders, serveApp, serveAppPages } from './server/staticApp.ts';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  // The server holds the Gemini key, however it is started: nothing below answers another
  // site, or a name that is not this computer's.
  app.use(localAppGuard(), safeHeaders);

  // Each kind of work has its routes in a file of its own, under server/routes.
  workbenchRoutes(app);
  videoRoutes(app);
  retakeRoutes(app);
  photoRoutes(app);
  pdfRoutes(app);
  accuracyRoutes(app);
  backupRoutes(app);
  computerRoutes(app);

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production' && !IS_LOCAL_APP) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, ws: { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    serveApp(app, distDir);
    serveAppPages(app, distDir);
  }

  app.use(lastResort);

  // The server holds your Gemini key, so it only listens on this machine: the local app
  // and `bun run dev` alike. (It once listened on every address, for a way of hosting
  // the app that is no longer used.) A tablet reaches a guide through server/share.ts.
  httpServer.listen(PORT, '127.0.0.1', () => {
    const url = `http://localhost:${PORT}`;
    console.log(`Brushwork Codex server listening on ${url}`);
    if (IS_LOCAL_APP) {
      execFile('ffmpeg', ['-version'], (err) => {
        if (err) {
          console.warn(
            'ffmpeg was not found on your PATH. Videos will upload uncompressed and finished-model photos will be skipped. Install ffmpeg to fix this.'
          );
        }
      });
      if (!process.env.GEMINI_API_KEY) {
        console.warn('GEMINI_API_KEY is not set. Add it to a .env file in this folder.');
      }
      if (!process.argv.includes('--no-open')) {
        const opener =
          process.platform === 'win32'
            ? { cmd: 'cmd', args: ['/c', 'start', '', url] }
            : process.platform === 'darwin'
              ? { cmd: 'open', args: [url] }
              : { cmd: 'xdg-open', args: [url] };
        execFile(opener.cmd, opener.args, () => {});
      }
    }
  });
}

startServer().catch((error: unknown) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});