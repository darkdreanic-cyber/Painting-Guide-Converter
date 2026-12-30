# Brushwork Codex

Turn miniature-painting tutorial videos into structured, searchable painting
guides. Pick a video from Google Drive (or upload one), and Gemini extracts the
instructor, model, faction, every paint with a colour swatch, the step-by-step
method, and stills of the finished model. Guides are stored in Firestore under
your Google account, cached locally, and can be exported to Drive as Markdown
or JSON.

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

## Running as a local app (fastest)

Runs the whole app on your own computer. Videos are shrunk with `ffmpeg`
(480p, 2 fps, mono audio) before going to Gemini, which typically cuts upload
size by 10x or more. Gemini samples video at about one frame per second, so
extraction quality is not expected to suffer. Finished-model photos are still
taken from the original full-quality video.

One-time setup:

1. Install [Bun](https://bun.sh) and [ffmpeg](https://ffmpeg.org/download.html)
   (`winget install Gyan.FFmpeg`, `brew install ffmpeg`, or `apt install ffmpeg`).
2. `bun install`
3. Create a `.env` file in this folder containing `GEMINI_API_KEY=your-key`.
4. For the Drive picker, add `http://localhost:3000` to the OAuth client's
   *Authorized JavaScript origins* (same place as step 3 of the Pages setup).

Then start it with:

```sh
bun run app
```

This builds the site, starts the server on `http://localhost:3000` (reachable
from this computer only), and opens it in your browser. Stop it with Ctrl+C.

Options (set in `.env`): `PORT` to change the port, `GEMINI_MODEL` to change
the model, `VIDEO_COMPRESSION=off` to upload originals.

## Local development

```sh
bun install
cp .env.example .env   # set GEMINI_API_KEY
bun run dev            # Express + Vite on http://localhost:3000
```

Other scripts: `bun run lint` (typecheck), `bun test`, `bun run build`
(static site in `dist/`), `bun run preview` (serve `dist/` in static mode).
