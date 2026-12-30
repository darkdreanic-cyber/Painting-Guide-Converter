# Extract a guide from a video

A user can pick a painting video from their computer and have Gemini turn it into a guide. The queue shows progress, then either a link to the guide or the reason it failed. On the static site, the user first saves their own Gemini API key.

## Sub-features

- `extract-local` turns a local video into a guide.
- `extract-error` shows a failed job and its reason in the queue.
- `gemini-key-prompt` asks for a key before a static-mode extraction can start.
- `gemini-key-save` stores the key in this browser.

## How to get to it (user POV)

- `Drive Videos` tab, then `Analyze Local Video`.
- `Browse Drive Videos` in the empty library opens the same tab.
- Static mode only: `Gemini API key` in the sidebar.

## Driving it with control

Preconditions:

- The seeded baseline from [README.md](./README.md). The first two recipes need `server` mode, the last three `static` mode.
- A test clip exists: `ffmpeg -y -loglevel error -f lavfi -i testsrc=duration=2:size=320x240:rate=10 /tmp/verify-clip.mp4`.

- **Failed extraction (server).** Run `control click --role button --name "Drive Videos" --within navigation` and `control upload --role button --name "Analyze Local Video" --file /tmp/verify-clip.mp4`. Then `control expect --text "GEMINI_API_KEY is not configured" --within "region:Video extraction queue"` passes. Run `control shot extract-error`. The library count in the sidebar is still 3.
- **Successful extraction (server).** Needs `control launch --with-gemini`, a real key and the user's agreement to a paid call. After the same upload, `control expect --role button --name "Open Extracted Guide" --timeout 180000` passes. Choosing it opens the new guide, and `control db` holds it.
- **Key prompt (static).** Run `control click --role button --name "Drive Videos" --within navigation` and `control upload --role button --name "Analyze Local Video" --file /tmp/verify-clip.mp4`. Then `control expect --role dialog --name "Gemini API key"` passes and no queue appears: `control expect --role region --name "Video extraction queue" --absent`.
- **Save key (static).** Run `control fill --label "API key" --exact --within dialog --value "not-a-real-key"` and `control click --role button --name "Save" --exact --within dialog`. Then `control expect --role dialog --absent` passes.
- **Key persists (static).** Run `control reload`, `control click --role button --name "Gemini API key"` and `control expect-value --label "API key" --exact --within dialog --value "not-a-real-key"`. Run `control shot extract-key`.

## Gotchas

- The successful path has not been run by this harness. Without a real key, report `extract-local` as not verified; the error path does not stand in for it.
- `control launch --with-gemini` covers server mode only. In static mode the browser itself calls Gemini, and the harness blocks that.
- Never type a real key into the dialog: screenshots mask it, but the browser profile stores it until `control stop`.
- The `Gemini API key` sidebar button missing in server mode is correct.
- Finished-model stills in server mode need `ffmpeg` and `ffprobe` on the PATH.
- `control stop` does not remove `/tmp/verify-clip.mp4`. Delete it when done.
