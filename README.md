# Brushwork Codex

Turn miniature-painting tutorial videos into structured, searchable painting
guides. Pick a video from Google Drive (or upload one), and Gemini extracts the
instructor, model, faction, every paint with a colour swatch, the step-by-step
method, and stills of the finished model. Each person's guide library
is kept in the browser and synced through Firestore under their Google account.
Guides can be saved to Drive as Markdown, and the whole library can be backed up
to Drive or a JSON file. Terms are defined in [GLOSSARY.md](GLOSSARY.md).

## How it runs

The app works in two modes and picks one automatically:

| Mode | When | Gemini key lives |
| --- | --- | --- |
| **Static** (GitHub Pages) | no `/api/health` endpoint is reachable | in the visitor's browser (sidebar → *Gemini API key*) |
| **Server** (`server.ts`) | the Express server is serving the app | in the server's `GEMINI_API_KEY` env var |

In static mode the browser downloads the Drive video, uploads it to the Gemini
Files API, and grabs finished-model frames with a `<video>` + canvas. In server
mode the Express server does the same with `ffmpeg`.

## Hosting on GitHub Pages

`.github/workflows/deploy-pages.yml` builds and deploys on every push to `main`.
One-time setup:

1. **Repo → Settings → Pages → Source: "GitHub Actions".** (Pages on a private
   repo needs a paid GitHub plan; otherwise make the repo public.)
2. **Firebase console → Authentication → Settings → Authorized domains:** add
   `<your-user>.github.io`. Without this, Google sign-in fails with
   `auth/unauthorized-domain`.
3. **Google Cloud console → APIs & Services → Credentials:** on the OAuth client
   in `firebase-applet-config.json`, add `https://<your-user>.github.io` to
   *Authorized JavaScript origins* (needed by the Drive Picker). If the browser
   API key has HTTP-referrer restrictions, allow the same origin there.
4. Open the site, sign in, and paste a Gemini API key
   (<https://aistudio.google.com/apikey>) under *Gemini API key* in the sidebar.

## Local development

```sh
bun install
cp .env.example .env   # set GEMINI_API_KEY
bun run dev            # Express + Vite on http://localhost:3000
```

Other scripts: `bun run lint` (typecheck), `bun test`, `bun run build`
(static site in `dist/`), `bun run preview` (serve `dist/` in static mode).

The Firestore tests run against `firestore.rules` in the emulator and are skipped
without one (needs a recent Java):

```sh
npx firebase-tools emulators:exec --config firebase.emulator.json --project demo-brushwork "bun test"
```

Server mode needs `ffmpeg`/`ffprobe` on the PATH for finished-model frames.
`GEMINI_MODEL` overrides the default model on the server; in static mode the
model is editable in the *Gemini API key* dialog.
