// Opening a guide on a tablet or phone on the same Wi-Fi. The app itself listens only to
// this computer. A share is a second, much smaller server, started when one is asked for,
// that the network can reach: it serves the app's pages and the guides that were shared,
// each under a long random name, and nothing else. It has no key and can make no guide.
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import os from 'node:os';
import express from 'express';
import { safeHeaders, serveApp } from './staticApp.ts';

/** A shared guide is forgotten after this long. */
const SHARE_LASTS_MS = 12 * 3_600_000;
const MOST_SHARES = 20;

/** Each guide is kept as the text it is sent as: written out once, however often the tablet asks. */
const shares = new Map<string, { body: string; at: number }>();
let server: http.Server | null = null;
let port = 0;

/** This computer's addresses on its local networks: where a tablet on the same Wi-Fi finds it. */
export function lanAddresses(interfaces = os.networkInterfaces()): Array<string> {
  return Object.values(interfaces)
    .flatMap((list) => list ?? [])
    .filter((each) => each.family === 'IPv4' && !each.internal && !each.address.startsWith('169.254.'))
    .map((each) => each.address);
}

/** The guide shared under a name, if it is still kept. */
export function sharedGuide(token: string, now = Date.now()): object | null {
  const body = sharedBody(token, now);
  return body === null ? null : (JSON.parse(body) as object);
}

function sharedBody(token: string, now = Date.now()): string | null {
  const share = shares.get(token);
  if (!share || now - share.at > SHARE_LASTS_MS) {
    shares.delete(token);
    return null;
  }
  return share.body;
}

function startServer(distDir: string, wanted: number): Promise<number> {
  const app = express();
  app.disable('x-powered-by');
  app.use(safeHeaders);
  app.get('/api/shared/:token', (req, res) => {
    const body = sharedBody(req.params.token);
    // The address is the only key to a shared guide: it is not to be kept by anything in between.
    res.setHeader('Cache-Control', 'no-store');
    if (body !== null) {res.type('json').send(`{"guide":${body}}`);}
    else {res.status(404).json({ error: 'This guide is no longer shared. Share it again from the computer.' });}
  });
  // Nothing else of the app's own is here: no key, no models, no library.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'This address only shows a shared guide.' });
  });
  serveApp(app, distDir);
  return new Promise((resolve, reject) => {
    const listening = http.createServer(app);
    listening.once('error', reject);
    // Port 0 asks for any free one, when the usual one is taken.
    listening.listen(wanted, '0.0.0.0', () => {
      server = listening;
      const address = listening.address();
      resolve(typeof address === 'object' && address ? address.port : wanted);
    });
  });
}

export interface Shared {
  token: string;
  /** Addresses a tablet can open, one for each network this computer is on. Empty when it is on none. */
  urls: Array<string>;
}

/** Shares a guide on the local network and says where it can be opened. */
export async function shareGuide(guide: object, distDir: string, wantedPort: number): Promise<Shared> {
  if (!server) {
    port = await startServer(distDir, wantedPort).catch(() => startServer(distDir, 0));
  }
  // The oldest go when there are too many.
  for (const [token, share] of shares) {
    if (shares.size < MOST_SHARES && Date.now() - share.at <= SHARE_LASTS_MS) {break;}
    shares.delete(token);
  }
  const token = randomBytes(18).toString('base64url');
  shares.set(token, { body: JSON.stringify(guide), at: Date.now() });
  return { token, urls: lanAddresses().map((address) => `http://${address}:${port}/#/shared/${token}`) };
}

/** Stops sharing: for tests, and when the app closes. */
export async function stopSharing(): Promise<void> {
  shares.clear();
  const closing = server;
  server = null;
  if (closing) {
    await new Promise<void>((resolve) => {
      closing.close(() => resolve());
    });
  }
}
