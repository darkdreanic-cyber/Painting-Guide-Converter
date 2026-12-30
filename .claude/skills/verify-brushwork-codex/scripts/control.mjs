#!/usr/bin/env node
// Launches and drives an isolated Brushwork Codex instance. Run with --help for usage.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(SKILL_DIR, '../../..');

const HELP = `usage: control.mjs [--run ID] <command> [options]

Lifecycle
  launch [--mode server|static] [--window WxH] [--with-gemini]
  doctor                     read-only health check; exit 1 when not worth driving
  seed                       import fixtures/seed-guides.json through the UI
  stop                       stop what launch started, delete scratch state, keep artifacts

Drive (TARGET = --role R --name N | --label L | --text T, plus [--exact] [--nth I]
       [--within dialog|main|navigation|banner|region:NAME|article:TEXT])
  goto PATH                  e.g. "/?autostart=1"
  reload
  click TARGET
  fill TARGET --value V
  select TARGET --value V    option value, not its visible label
  press KEY
  upload TARGET --file F     click TARGET, answer the file chooser (F relative to the repo root)
  download TARGET            click TARGET, save the file in the artifacts folder

Observe
  expect TARGET [--absent] [--count N] [--timeout MS]
  expect-value TARGET --value V
  db                         print the stored IndexedDB guides (read-only) and save them
  shot NAME                  NAME.png + NAME.aria.txt in the artifacts folder
`;

// ---------- arguments ----------
const BOOLEANS = new Set(['exact', 'absent', 'with-gemini', 'help']);
const opts = {};
const pos = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  if (!argv[i].startsWith('--')) pos.push(argv[i]);
  else if (BOOLEANS.has(argv[i].slice(2))) opts[argv[i].slice(2)] = true;
  else {
    if (argv[i + 1] === undefined) fail(`${argv[i]} needs a value`);
    opts[argv[i].slice(2)] = argv[(i += 1)];
  }
}
const [command, arg] = pos;
const RUN = opts.run || process.env.VERIFY_RUN || 'default';
if (!/^[\w-]+$/.test(RUN)) fail('--run may only contain letters, digits, _ and -');
const STATE_DIR = path.join(os.tmpdir(), `verify-brushwork-codex-${RUN}`);
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const ARTIFACTS = path.join(SKILL_DIR, 'artifacts', RUN);

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exit(1);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readState = () =>
  fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : null;
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
function requireState() {
  return readState() || fail(`run "${RUN}" is not launched`);
}

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright');
  } catch {
    return fail(
      'Playwright not found. It is not a dependency of this repo: install it globally ' +
        '(npm i -g playwright && npx playwright install chromium) and set NODE_PATH="$(npm root -g)".'
    );
  }
}

/** Fingerprint of everything the running app is built from. */
function sourceHash() {
  const hash = createHash('sha256');
  const visit = (p) => {
    const full = path.join(REPO, p);
    if (!fs.existsSync(full)) return;
    if (fs.statSync(full).isDirectory()) {
      for (const name of fs.readdirSync(full).sort()) visit(path.join(p, name));
    } else hash.update(p).update(fs.readFileSync(full));
  };
  ['server.ts', 'index.html', 'vite.config.ts', 'package.json', 'bun.lock',
    'firebase-applet-config.json', 'src'].forEach(visit);
  return hash.digest('hex').slice(0, 12);
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '0.0.0.0', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

function spawnLogged(cmd, args, logName, env) {
  const log = fs.openSync(path.join(ARTIFACTS, logName), 'a');
  // detached => own process group, so stop can end exactly this tree
  const child = spawn(cmd, args, { cwd: REPO, env, detached: true, stdio: ['ignore', log, log] });
  child.on('error', (e) => fail(`${cmd}: ${e.message}`));
  child.unref();
  return child.pid;
}

async function waitFor(what, pid, check, timeout = 60_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return;
    if (!alive(pid)) throw new Error(`${what} exited early`);
    await sleep(200);
  }
  throw new Error(`${what} not ready after ${timeout} ms`);
}

// ---------- lifecycle ----------
async function launch() {
  const mode = opts.mode || 'server';
  if (!['server', 'static'].includes(mode)) fail('--mode must be server or static');
  const size = /^(\d+)x(\d+)$/.exec(opts.window || '1440x1000') || fail('--window must be WxH');
  if (readState()) fail(`run "${RUN}" already exists; stop it or pass another --run`);
  const bin = (name) => path.join(REPO, 'node_modules/.bin', name);
  if (!fs.existsSync(bin('tsx'))) fail('dependencies missing; run: bun install --frozen-lockfile');
  const { chromium } = loadPlaywright();

  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  const port = await freePort();
  const state = { mode, port, url: `http://localhost:${port}`, sourceHash: sourceHash(), pids: [],
    viewport: { width: Number(size[1]), height: Number(size[2]) } };
  const save = () => fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  save();

  try {
    const env = { ...process.env, PORT: String(port) };
    // An empty value also stops dotenv from loading the key in .env, so nothing is billed.
    if (!opts['with-gemini']) env.GEMINI_API_KEY = '';
    if (mode === 'server') {
      state.pids.push(spawnLogged(bin('tsx'), ['server.ts'], 'server.log', env));
    } else {
      const dist = path.join(STATE_DIR, 'dist');
      const built = spawnSync(bin('vite'), ['build', '--outDir', dist], { cwd: REPO, encoding: 'utf8' });
      fs.writeFileSync(path.join(ARTIFACTS, 'build.log'), `${built.stdout}${built.stderr}`);
      if (built.status !== 0) throw new Error('vite build failed; see build.log');
      // vite.config.ts copies these to ./dist only, so mirror them for our private outDir
      fs.cpSync(path.join(REPO, 'src/assets'), path.join(dist, 'src/assets'), { recursive: true });
      state.pids.push(
        spawnLogged(bin('vite'), ['preview', '--outDir', dist, '--port', String(port), '--strictPort', '--host', 'localhost'], 'server.log', env)
      );
    }
    save();
    await waitFor('app server', state.pids[0], async () => (await fetch(state.url)).ok);

    const profile = path.join(STATE_DIR, 'profile');
    const args = [
      '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
      `--window-size=${size[1]},${size[2]}`, '--no-first-run', '--no-default-browser-check',
      // Loopback only: the page must never reach the real Firebase, Drive or Gemini.
      '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
      '--enable-logging=stderr',
    ];
    if (process.getuid?.() === 0) args.push('--no-sandbox');
    state.pids.push(spawnLogged(chromium.executablePath(), [...args, 'about:blank'], 'browser.log', process.env));
    save();
    const portFile = path.join(profile, 'DevToolsActivePort');
    await waitFor('browser', state.pids[1], async () => fs.readFileSync(portFile, 'utf8').includes('\n'));
    state.cdp = `http://127.0.0.1:${fs.readFileSync(portFile, 'utf8').split('\n')[0]}`;
    save();

    await withPage(async (page) => {
      await page.goto(`${state.url}/?autostart=1`);
      await page.getByRole('heading', { name: 'No painting guides in your library yet' }).waitFor({ timeout: 60_000 });
    });
  } catch (error) {
    console.error(`launch failed, tearing down; logs in ${ARTIFACTS}`);
    await stop();
    fail(error.message);
  }
  console.log(`ready run=${RUN} mode=${mode} url=${state.url}\nartifacts ${ARTIFACTS}`);
}

async function doctor() {
  const s = requireState();
  let ok = true;
  const check = (label, pass, detail = '') => {
    ok &&= Boolean(pass);
    console.log(`${pass ? 'ok  ' : 'BAD '} ${label}${detail ? ` (${detail})` : ''}`);
  };
  check('app process we started is alive', s.pids[0] && alive(s.pids[0]), `pid ${s.pids[0]}`);
  check('browser we started is alive', s.pids[1] && alive(s.pids[1]), `pid ${s.pids[1]}`);
  const log = fs.readFileSync(path.join(ARTIFACTS, 'server.log'), 'utf8');
  check('port is ours', log.includes(`localhost:${s.port}`) && !log.includes('EADDRINUSE'), s.url);
  const html = await fetch(s.url).then((r) => r.text()).catch(() => '');
  check('serves Brushwork Codex', html.includes('<title>Brushwork Codex'));
  const health = await fetch(`${s.url}/api/health`).then((r) => r.json()).catch(() => null);
  check(`backend matches ${s.mode} mode`, Boolean(health?.ok) === (s.mode === 'server'));
  check('sources unchanged since launch', sourceHash() === s.sourceHash, 'otherwise stop and relaunch');
  if (s.cdp && alive(s.pids[1])) {
    await withPage(async (page) => {
      check('page is on this instance', page.url().startsWith(s.url), page.url());
      const signedOut = await page.getByRole('button', { name: 'Sign in with Google' }).count();
      console.log(`info  session: ${signedOut ? 'signed out landing' : 'local workspace, no Google account'}`);
    }).catch((e) => check('browser answers', false, e.message));
  }
  if (!ok) process.exitCode = 1;
}

async function stop() {
  const s = readState();
  if (!s) return console.log(`run "${RUN}" is not launched; nothing to stop`);
  const signal = (pid, sig) => {
    try {
      process.kill(-pid, sig);
    } catch {
      /* group already gone */
    }
  };
  const groupAlive = (pid) => alive(-pid);
  s.pids.forEach((pid) => signal(pid, 'SIGTERM'));
  for (let i = 0; i < 25 && s.pids.some(groupAlive); i += 1) await sleep(200);
  s.pids.filter(groupAlive).forEach((pid) => signal(pid, 'SIGKILL'));
  fs.rmSync(STATE_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  console.log(`stopped run "${RUN}"; artifacts kept in ${ARTIFACTS}`);
}

// ---------- driving ----------
async function withPage(fn) {
  const { chromium } = loadPlaywright();
  const browser = await chromium.connectOverCDP(requireState().cdp);
  try {
    const page = browser.contexts()[0].pages()[0];
    // The window itself cannot go below 500px wide, and this override ends on disconnect.
    await page.setViewportSize(requireState().viewport);
    page.setDefaultTimeout(Number(opts.timeout) || 10_000);
    return await fn(page);
  } finally {
    await browser.close(); // disconnects only; the browser keeps running
  }
}

function scope(page) {
  if (!opts.within) return page;
  const [role, ...rest] = opts.within.split(':');
  const name = rest.join(':');
  if (role === 'article') return page.getByRole('article').filter({ hasText: name });
  return page.getByRole(role, name ? { name } : {});
}

function target(page) {
  const exact = Boolean(opts.exact);
  const root = scope(page);
  let loc;
  if (opts.role) loc = root.getByRole(opts.role, opts.name ? { name: opts.name, exact } : {});
  else if (opts.label) loc = root.getByLabel(opts.label, { exact });
  else if (opts.text) loc = root.getByText(opts.text, { exact });
  else fail('need --role/--name, --label or --text');
  return opts.nth === undefined ? loc : loc.nth(Number(opts.nth));
}

const need = (value, what) => (value === undefined ? fail(`${command} needs ${what}`) : value);

const actions = {
  goto: async (page) => {
    await page.goto(new URL(need(arg, 'a PATH'), requireState().url).href);
  },
  reload: (page) => page.reload(),
  click: (page) => target(page).click(),
  fill: (page) => target(page).fill(need(opts.value, '--value')),
  select: (page) => target(page).selectOption(need(opts.value, '--value')),
  press: (page) => page.keyboard.press(need(arg, 'a KEY')),
  upload: async (page) => {
    const file = path.resolve(REPO, need(opts.file, '--file'));
    if (!fs.existsSync(file)) fail(`no such file: ${file}`);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), target(page).click()]);
    await chooser.setFiles(file);
  },
  download: async (page) => {
    const [dl] = await Promise.all([page.waitForEvent('download'), target(page).click()]);
    const out = path.join(ARTIFACTS, dl.suggestedFilename());
    await dl.saveAs(out);
    return out;
  },
  expect: async (page) => {
    const loc = target(page);
    if (opts.absent) return loc.first().waitFor({ state: 'hidden' });
    if (opts.count === undefined) return loc.first().waitFor({ state: 'visible' });
    const end = Date.now() + (Number(opts.timeout) || 10_000);
    let n;
    do {
      n = await loc.count();
      if (n === Number(opts.count)) return `count ${n}`;
      await sleep(100);
    } while (Date.now() < end);
    throw new Error(`expected ${opts.count} matches, found ${n}`);
  },
  'expect-value': async (page) => {
    const actual = await target(page).inputValue();
    if (actual !== need(opts.value, '--value')) throw new Error(`value is ${JSON.stringify(actual)}`);
  },
  db: async (page) => {
    const db = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('brushwork_codex_store_v1');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const get = open.result.transaction('kv').objectStore('kv').get('painting_guides_db');
            get.onerror = () => reject(get.error);
            get.onsuccess = () => {
              open.result.close();
              resolve(get.result ?? null);
            };
          };
        })
    );
    const text = JSON.stringify(
      db,
      (key, v) => (key === 'dataUrl' ? `${v.slice(0, 30)}... (${v.length} chars)` : v),
      2
    );
    fs.writeFileSync(path.join(ARTIFACTS, 'db.json'), text);
    return text;
  },
  shot: async (page) => {
    if (!/^[\w-]+$/.test(need(arg, 'a NAME'))) fail('NAME may only contain letters, digits, _ and -');
    const base = path.join(ARTIFACTS, arg);
    await page.screenshot({ path: `${base}.png` });
    fs.writeFileSync(`${base}.aria.txt`, `${page.url()}\n${await page.locator('body').ariaSnapshot()}\n`);
    return `${base}.png\n${base}.aria.txt`;
  },
  seed: async (page) => {
    await page.setViewportSize({ width: 1440, height: 1000 }); // the sidebar is hidden on mobile
    await page.goto(`${requireState().url}/?autostart=1`);
    await page.getByRole('navigation').getByRole('button', { name: 'Database Schema' }).click();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Import JSON', exact: true }).click(),
    ]);
    await chooser.setFiles(path.join(SKILL_DIR, 'fixtures/seed-guides.json'));
    await page.getByText('Imported 3 painting guides.').waitFor();
    await page.getByRole('navigation').getByRole('button', { name: 'Guide Library' }).click();
    await page.getByTestId('guide-library-list').waitFor();
  },
};

async function drive() {
  requireState();
  const shown = argv.map((a, i) =>
    argv[i - 1] === '--value' && /api key/i.test(opts.label || '') ? '[redacted]' : a
  );
  const record = (result) =>
    fs.appendFileSync(
      path.join(ARTIFACTS, 'actions.log'),
      `${new Date().toISOString()} ${result} ${shown.map((a) => (/[^\w./=-]/.test(a) ? JSON.stringify(a) : a)).join(' ')}\n`
    );
  try {
    const out = await withPage(actions[command]);
    record('PASS');
    console.log(typeof out === 'string' ? out : `ok ${command}`);
  } catch (error) {
    record('FAIL');
    fail(`${command}: ${error.message}`);
  }
}

if (opts.help || !command) console.log(HELP);
else if (command === 'launch') await launch();
else if (command === 'doctor') await doctor();
else if (command === 'stop') await stop();
else if (Object.hasOwn(actions, command)) await drive();
else fail(`unknown command "${command}"; see --help`);
