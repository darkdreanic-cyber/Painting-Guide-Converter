// Who the local app answers. It holds the Gemini key and listens only on this computer,
// but a browser on this computer will carry a request to it from any page that asks:
// another website can post a video here to spend the key's allowance, and one whose
// name is pointed at 127.0.0.1 ("DNS rebinding") can read the answers too. So a request
// must name this computer as its host, and anything that changes or costs something
// must come from the app's own pages.
import type { RequestHandler } from 'express';

/** The name in a Host header or an origin, without its port. Null when there is none to read. */
export function hostName(host: string | undefined): string | null {
  const value = (host ?? '').trim().toLowerCase();
  if (!value) {return null;}
  // An IPv6 address is written in brackets, with its own colons inside them.
  const bracketed = /^\[([0-9a-f:.]+)\](?::\d+)?$/.exec(value);
  if (bracketed) {return bracketed[1];}
  const plain = /^([a-z0-9._-]+)(?::\d+)?$/.exec(value);
  return plain ? plain[1].replace(/\.$/, '') : null;
}

const THIS_COMPUTER = ['localhost', '127.0.0.1', '::1'];

/** The names this computer is asked for by, with any more from ALLOWED_HOSTS (comma-separated). */
export function allowedHosts(extra = process.env.ALLOWED_HOSTS): Set<string> {
  const more = (extra ?? '').split(',').flatMap((name) => hostName(name) ?? []);
  return new Set([...THIS_COMPUTER, ...more]);
}

export interface AskedBy {
  method: string;
  host?: string;
  origin?: string;
  /** The browser's own word on where a request came from (Sec-Fetch-Site). */
  fetchSite?: string;
}

const READS_ONLY = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Why a request is turned away, or null when it may go on. */
export function refusal(asked: AskedBy, allowed: Set<string>): string | null {
  const host = hostName(asked.host);
  if (!host || !allowed.has(host)) {return 'This app only answers requests made to this computer.';}
  if (READS_ONLY.has(asked.method.toUpperCase())) {return null;}
  const elsewhere = 'This app only takes requests from its own pages.';
  if (asked.origin !== undefined) {
    let from: URL;
    try {
      from = new URL(asked.origin);
    } catch {
      // "null" (a sandboxed frame, a file opened from disk) and anything unreadable.
      return elsewhere;
    }
    // Same name and same port: another program's page on this computer is still elsewhere.
    return from.host.toLowerCase() === (asked.host ?? '').trim().toLowerCase() ? null : elsewhere;
  }
  // No Origin: a script or tool on this computer, not a browser carrying another site's request.
  const site = asked.fetchSite;
  return site === undefined || site === 'same-origin' || site === 'none' ? null : elsewhere;
}

/** Turns away requests the local app should not answer, before they reach anything that costs. */
export function localAppGuard(allowed = allowedHosts()): RequestHandler {
  return (req, res, next) => {
    const header = (name: string) => {
      const value = req.headers[name];
      return typeof value === 'string' ? value : undefined;
    };
    const why = refusal(
      { method: req.method, host: header('host'), origin: header('origin'), fetchSite: header('sec-fetch-site') },
      allowed
    );
    if (!why) {
      next();
      return;
    }
    res.status(403).json({ error: why });
  };
}
