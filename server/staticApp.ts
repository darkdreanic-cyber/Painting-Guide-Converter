// Serving the built app (the dist folder), to this computer and to a tablet on the Wi-Fi.
import path from 'node:path';
import express from 'express';
import type { Express, RequestHandler } from 'express';

/**
 * Headers for every answer: files are what they say they are, and the app is not shown
 * inside another site's page, where a click could be steered.
 */
export const safeHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
};

/** What a browser is told about keeping a file of the built app. */
export function cacheControlFor(file: string): string {
  // Vite names everything in assets/ after its contents, so a file there never changes:
  // the browser keeps it and a second visit asks for almost nothing.
  return /[\\/]assets[\\/][^\\/]+-[\w-]{8,}\.\w+$/.test(file)
    ? 'public, max-age=31536000, immutable'
    // The page itself, and anything not named after its contents: always asked about, so a new build is seen at once.
    : 'no-cache';
}

/** Serves the built app's files from `distDir`. */
export function serveApp(app: Express, distDir: string): void {
  app.use(
    express.static(distDir, {
      setHeaders: (res, file) => {
        res.setHeader('Cache-Control', cacheControlFor(file));
      },
    })
  );
}

/** Any other address is a page of the app: the browser gets the app and finds the page itself. */
export function serveAppPages(app: Express, distDir: string): void {
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  });
}
