---
name: verify-brushwork-codex
description: Launch and drive the Brushwork Codex web app (the miniature-painting guide library in this repo) in an isolated headless browser, and capture proof that a UI change works. Use after changing anything in src/, server.ts or vite.config.ts, when asked to run, screenshot or verify the app, or to reproduce a UI bug.
---

# Verify Brushwork Codex

The surface is a React single-page app in a browser. It runs in two modes, and which one matters depends on the change:

- `server` (default): `server.ts`, Express plus Vite. Local video analysis goes through `/api/analyze-uploaded-video`.
- `static`: a production build with no backend, the way GitHub Pages serves it. Gemini runs in the browser with the visitor's own key. Use this for changes to `browserAnalysis.ts`, `GeminiKeyDialog.tsx`, `vite.config.ts` or anything about the build.

All commands run from the repo root through one helper. Define this in each shell; shell functions do not survive between separate tool calls:

```bash
control() { .claude/skills/verify-brushwork-codex/scripts/control.mjs "$@"; }
```

`control --help` lists every command. Pass `--run NAME` (or set `VERIFY_RUN`) to name the run. Runs have their own port, browser profile and data, so several can be up at once.

## Prerequisites

- `bun install --frozen-lockfile` has been run.
- Playwright and its Chromium are installed globally. The repo does not depend on them. Claude Code cloud sessions have both. Elsewhere: `npm i -g playwright && npx playwright install chromium`, then `export NODE_PATH="$(npm root -g)"`.
- macOS or Linux. `stop` relies on process groups.

## Launch

```bash
control launch
control doctor
control seed
```

- `launch` picks a free port, starts the app and a headless browser, and opens `/?autostart=1`. It prints `ready ...` only once the empty library has rendered. Add `--mode static` for the production build, or `--window 390x844` for the mobile layout. Below 1024 px the sidebar is replaced by a drawer: `control click --role button --name "Open navigation menu"`, then use `--within dialog` where a recipe says `--within navigation`.
- `/?autostart=1` is the app's own route into the local workspace without a Google account. All data then lives in the browser's IndexedDB and localStorage; there are no migrations.
- `seed` imports `fixtures/seed-guides.json` through the real `Import JSON` button: 3 guides, 5 unique paints.

What `launch` isolates:

- The browser resolves only `localhost`. The app contacts the project's real Firestore on every page load, and this keeps test runs away from it, Drive and Gemini.
- `GEMINI_API_KEY` is blanked for the server, even if `.env` has one, so nothing is billed. `--with-gemini` keeps the real key; use it only when the user has agreed to a paid call.

## Doctor

`control doctor` is read-only and exits 1 if the instance is not worth driving. Run it first whenever something looks off. It checks that the app and browser processes are the ones this run started, the port is ours, the page is Brushwork Codex, the backend matches the mode, and the sources are unchanged since launch.

`BAD sources unchanged since launch` means you edited the app: `control stop`, then launch again. A static build is stale after any edit, and so is `server.ts`, which has no reload.

## Drive

Pick the recipe for the feature you changed from [features/README.md](features/README.md). Target elements by accessible role and name:

```bash
control click --role button --name "Paint Index" --within navigation
control fill --label "Paint Colour Used" --value "Nuln Oil"
control select --label "Difficulty" --value "Advanced"
control expect --role article --count 1
```

Matching is by case-insensitive substring unless you add `--exact`. A target matching several elements fails rather than guessing: narrow it with `--within`, `--exact` or `--nth`. Actions and `expect` wait up to 10 s (`--timeout MS`), so do not add sleeps. When you need a name, take `control shot NAME` and read the `.aria.txt`.

## Evidence

Everything goes to `.claude/skills/verify-brushwork-codex/artifacts/<run>/`, which is gitignored and survives `stop`:

| File | Made by | Shows |
| --- | --- | --- |
| `actions.log` | every drive command | each action with PASS or FAIL |
| `NAME.png`, `NAME.aria.txt` | `control shot NAME` | what the user sees |
| `db.json` | `control db` | the stored guides, with image data shortened |
| downloads | `control download` | the exported file itself |
| `server.log`, `browser.log`, `build.log` | `launch` | app output; browser console lines contain `CONSOLE` |

A proof needs:

- The real user path. Do not write to IndexedDB or call React internals to set state up.
- The action and the state it produced: a `shot` before and after, not only the final screen.
- The side effect as well as the screen. After a create, edit, delete or import, check `control db`, then `control reload` and look again. For a download, read the file.
- No mocks of app code. Google sign-in, Drive, Firestore and Gemini are the external boundary. This harness blocks them; report anything behind them as not verified.

Expected noise in the logs: `Could not reach Cloud Firestore backend` and `Please check your Firebase configuration`. Both come from the network block.

## Cleanup

```bash
control stop
```

It ends only the process groups `launch` started and deletes the run's temp folder (browser profile, static build). Artifacts stay. Run it after failed attempts too. If `launch` itself fails, it cleans up on its own. Never kill `node`, `tsx` or Chromium by name: the user may have their own running.
