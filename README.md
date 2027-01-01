# Brushwork Codex

Turn miniature-painting tutorial videos into painting guides you can search and
paint from. Add videos from folders on your computer or from Google Drive, and
Gemini writes a guide from each: the instructor, model, faction, every paint
with a colour swatch, the steps, and stills of the finished model. Each
person's guide library is kept in the browser and synced through Firestore
under their Google account. Guides can be saved to Drive as Markdown, and the
whole library can be backed up to Drive or a JSON file. Terms are defined in
[GLOSSARY.md](GLOSSARY.md).

This page goes in the order you need it: [starting the app](#how-it-runs),
[a first evening](#a-first-evening), then [everything it can do](#what-it-can-do)
and the reference sections after it.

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
4. Only if you want Google Drive: add `localhost` to Firebase's authorized
   domains and `http://localhost:3000` to the OAuth client's *Authorized
   JavaScript origins* (same places as steps 2-3 of the Pages setup).
   Otherwise choose *Continue without signing in* and work with videos on
   this computer; guides then stay in this browser.

Then start it with:

```sh
bun run app
```

This builds the site, starts the server on `http://localhost:3000` (reachable
from this computer only), and opens it in your browser. Stop it with Ctrl+C.

Options (set in `.env`): `PORT` to change the port, `GEMINI_MODEL` to change
the model (a Flash model such as `gemini-flash-latest` answers faster than a
Pro one), `VIDEO_COMPRESSION=off` to upload originals.

### A desktop shortcut (Windows)

Double-click `Make Desktop Shortcut.cmd` once. It puts a "Brushwork Codex"
shortcut on your desktop that runs `Start Brushwork Codex.cmd`, which:

1. fetches the latest version (`git pull`), carrying on with what you have if
   you are offline;
2. installs anything the update added (`bun install`);
3. builds and starts the app, which opens in your browser.

Keep the window it opens while you use the app; closing it stops the app.

## A first evening

1. **Start the app and sign in.** Open the site, or start the local app (the
   desktop shortcut, or `bun run app`). *Sign in with Google* keeps your guides
   in your own account; in the local app *Continue without signing in* keeps
   them in that browser only.
2. **Add a few videos.** On *Add Videos*, choose the folder you keep your
   painting videos in, tick three or four, and press *Make guides*. They join
   the queue at the top of the page.
3. **Watch one be made.** Each video goes through *Get video*, *Compress*,
   *Upload*, *Gemini processing*, *Write guide*, *Second look* and *Photos*.
   The second look reads the video again for steps that were missed or merged.
4. **Check the guide.** *Check guide* on a finished video opens it. A new guide
   says *not checked yet* and lists what to look at first. *Fix in editor* puts
   anything right; *Looks right: mark as checked* makes the guide yours.
5. **Paint from it.** *Start painting* opens the bench. *Whole guide* keeps the
   steps in view with the one you are on lit; *One step* shows only that step.
   *Bench tips*, *Read aloud*, *Timer* and, in the local app, *Voice* are there
   too.
6. **Save an answer key.** Once a guide is checked and right, *More*, *Save as
   answer key* (local app) keeps it to score the app against. Three to five
   from different kinds of video is plenty.
7. **See how accurate the app is.** The *Accuracy* page in the local app
   scores it against your answer keys, and tells you first how many requests
   on your key that will make.

## What it can do

Everything the app does, by where you meet it.

### Adding videos and the queue

- **Batch extraction queue.** Add single videos, several at once or a whole
  local folder (subfolders included), or drop them onto the page. Videos run
  one at a time with overall progress and a time estimate. Cancel or retry any job; rate limits retry on
  their own; an expired Drive session pauses the queue and resumes after you
  reconnect.
- **PDF guides.** Add painting guides saved as PDFs from the Add Videos page.
  Each PDF is scanned for every guide inside it (one PDF can hold several).
  Its photos are the photographs placed on the pages that show the finished
  model, cut out without the text around them; a page with no picture of its
  own (a scan, say) is used whole.
  Choose single PDFs or a whole folder on this device; PDFs in your Google
  Drive painting folder are found by the same scan as your videos.
- **Watch a folder.** Tick *Watch* on a remembered folder and, while the app
  is open, new videos and PDFs put in it are made into guides as they arrive.
  A file still being copied in is left until it stops growing. What was
  already in the folder is left for you to choose.
- **No duplicates.** Drive videos are sorted into *To do* and *Has a guide*.
  Picked videos that already have one are skipped unless you ask for a new guide.
- **Overnight.** *Start at* holds a batch until a time of day, and guides a
  backup model made can be made again by themselves when Gemini's allowance
  returns. Both need the page left open.
- **Drive videos fetched first.** In the local app, when a batch has a start
  time, its Google Drive videos are downloaded at once and made into guides at
  the time you set. A batch that this computer has not the room for, with 2 GB
  kept spare, is refused before it starts. On the site, Google signs the page
  out of Drive after an hour: a longer batch stops then, and carries on when
  you tap *Connect Google Drive*.
- **Two at a time in the local app.** While Gemini reads one video, the next
  is fetched, compressed and uploaded. It drops back to one at a time as soon
  as Gemini rate limits.
- **Quick scan.** An opt-in tick box that has Gemini watch videos at low
  detail and half as many frames, with the least reasoning: faster and lighter
  on rate limits, but small text such as paint pot labels can be missed.
- **Less waiting while the guide is written.** Requests ask Gemini for a low thinking
  level, since turning a tutorial into a guide is mostly transcription. If a
  model rejects the setting, the request is sent again without it.
- **Nothing asked for twice.** If a guide stops part-way, the upload and the
  answer Gemini already gave are kept, and the next try carries on from them.
- **Progress is kept.** When a video fails for a reason that will pass
  (Gemini overloaded, a rate limit, the daily limit, a dropped connection),
  the download from Drive, the compressed copy and the upload to Gemini are
  kept, and the next attempt carries on from them instead of starting over.
  Kept for up to 6 hours (the Gemini upload for 24), while the app stays open.
- **The queue survives a restart.** Videos still waiting when the app is
  closed are offered again next time ("Carry on where you left off?"). Drive
  videos always can be; files from this device can when they were chosen with
  the Choose buttons in Chrome or Edge, which may ask permission for the
  folder again. Dropped files, and files in other browsers, need choosing
  again. In the local app the work in hand on each video (download, compressed
  copy, upload to Gemini) is recorded on disk as it is done, so it survives a
  restart too.

### What goes into a guide

- **Steps you can follow.** One paint on one area is one step; a different
  paint, or a different part of the model, is a new one. Each is written as a
  direction, with amounts where the tutorial gives them. Every tutorial then
  gets a second look for steps that were missed or merged, and what it adds is
  listed for you to read against the video. The second look is a second
  request to Gemini for each video, so a guide costs more and takes longer.
- **More than one way.** When a tutorial shows a part painted two ways (light
  skin, then dark skin), the ways are kept apart: the guide shows the fork,
  the bench follows the way you pick, and each way is its own recipe.
- **Mixes.** A step that mixes paints shows roughly the mixed colour.
- **Consistent guides.** Gemini is told what is already in your library, so
  instructors, factions, models and paints are spelled the way your other
  guides spell them. Paints it names are checked against a built-in catalogue
  of some three thousand paints from eighteen ranges for range, finish and
  swatch (swatches are approximate), duplicates are merged, and every paint a
  step uses appears in the paint list.
- **Paints as painted swatches.** The app knows some three thousand paints from
  eighteen ranges (Citadel, Vallejo, AK, The Army Painter, Pro Acryl, Scale75
  and more). A paint a guide names is filed under its maker and line, and drawn
  as a plate of raised tiles in its measured colour: darker in the grooves, a
  metallic with its shine, a wash pooling. *Similar paints* under a paint lists
  the closest paints of other makers that do the same job. Sources are credited
  in [NOTICE.md](NOTICE.md).
- **Paint library mismatches.** A paint a guide names that the paint library
  does not hold, spells differently, or has from another maker is flagged with
  *Did you mean*: one tap puts it right in the list and in every step.
- **A photo for every step.** A small frame is captured for each step and
  shown beside it, at a moment the model picks out as showing the miniature
  with that step's paint on it (tutorials cut to the palette between steps).
  Without one, the frame is taken part-way through the step. They are stored in
  sheets of four, sharp enough to work from, so they cost a guide only a few
  of the thirty images it may keep in the cloud. Up to 60 steps get one, which
  is every step of the longest guide the cloud keeps.
- **Best photo wins.** Gemini suggests up to six moments and scores every
  candidate frame as a reference photo. The best becomes the cover, one of
  each view comes before any repeat, and up to four are kept.
- **A photo safety net.** Besides the moments the model picks, one frame from
  the opening and a few from the closing stretch are captured and judged, and
  used when the picked moments give fewer than two good photos. Frames a
  short answer left unjudged are asked about again rather than dropped.
- **Cleaner photos.** Each photo of the finished model is cropped to the
  miniature and given a gentle exposure fix that does not shift hues. For
  videos, the app looks a moment either side of each timestamp and keeps the
  sharpest frame with the least glare; the local app also removes interlacing
  lines. *Repair glare with AI* is an opt-in tick box: an image model paints
  over bright reflections, and photos it changes are marked "(AI-edited)".
- **Pick a better frame yourself.** *Pick from Video* on a guide's photos, and
  *Change photo* on any step, open the video so you can scrub to the right
  moment and keep that frame. Videos are not kept, so you choose the file again.

### Checking and correcting a guide

- **Checking a guide.** New guides are marked *Not checked* until you check
  them, since paint names and swatches are where a model is most likely to err.
- **Quicker checking.** Gemini says how it knows each paint's name; ones it
  only heard or judged by eye are flagged. An unchecked guide lists what to
  look at, and marking it reviewed moves straight to the next.
- **Steps that fold and move.** In the guide editor each step is one row
  (its number, title and paint) that opens when tapped, and the arrows on a
  row move the step up or down.
- **Backup-model guides are made again.** A guide made by a backup Gemini model
  or by the model on this computer is tagged `backup-model` or `local-model`.
  Until someone has checked it, adding its video again makes the guide again,
  and replaces it only if a better model made the new one. The library has a
  chip to find these and a button to queue them.

### At the bench

- **The bench.** "Start painting" opens a guide for following at the bench,
  in one of two views. *Whole guide* keeps the steps in view with the one you
  are on lit, and small photos that enlarge when tapped, so you can read
  ahead. *One step* shows only the step you are on: its photo, large text,
  the paints as swatches, and a link to the Drive video at that step. Swipe,
  the arrow keys or the buttons move on; the screen stays on; your place and
  your choice of view are remembered.
- **Bench tips.** A standing reminder for the technique a step uses ("Wipe
  almost all the paint off first, then brush lightly across the raised
  detail"), shown beside the step and marked *Bench tip* so it is never taken
  for the instructor's own tip. They are the app's words; the *Bench tips*
  switch at the bench turns them off. *Add a bench tip* in the guide editor
  puts one into a step's instruction, where it becomes yours to edit.
- **Hands-free at the bench.** *Read aloud* speaks each step as you reach
  it, and *Timer* counts a drying time down and chimes. In the local app, with
  whisper.cpp installed, *Voice* listens for "next", "back", "repeat", "what
  paints", "watch this step", "show the whole guide", "show one step", "timer
  two minutes" and "stop". What you say is
  worked out on your own computer and goes nowhere else.
- **The tutorial itself, step by step.** *Watch this step* plays the original
  video from where the step starts to where the next begins, on repeat, opened
  from the folder the app remembers.
- **Open on a tablet.** In the local app, a guide's *More* menu has *Open on a
  tablet*: it shows a QR code, and a tablet or phone on the same Wi-Fi that
  scans it gets that guide and its bench. Only the guide and the app's
  pages are reachable from the network, not the app itself or your key.

### Finding, comparing and planning

- **Recipe Book.** Every guide's steps regrouped by what is being painted
  (armour, gold, leather, skin, cloth, bases), each recipe with its paints in
  order as swatches, its steps and the photo of its result. It can also be
  arranged by technique: what each is, and every step that uses it.
- **Find a step.** In the Recipe Book: search the steps of every guide by what is being painted, a
  paint or a technique, and open any result at that step.
- **Ask your guides.** A question in plain words, under *Find a step* in the
  Recipe Book, is
  answered from your guides alone, naming the steps it used. In the local app
  the model on your computer answers, at no cost to Gemini's allowance.
- **Two guides side by side.** *Compare with another guide*, in a guide's menu,
  sets it beside another of the same model: the paints both use, a different
  paint each uses for the same job, and each guide's way of painting each part.
- **Paint it with what you own.** Tick your paints in the Paint Index (or have
  them read off a photo of the shelf), and each guide says how much of it you
  have. *Show what to use from* rewrites a guide in your own paints, or in any
  maker's range, with how close each swap is.
- **Shopping list.** In the Paint Index, tick the paints you own, choose the
  guides you plan to paint, and copy a list of what is missing. Owned paints
  are remembered in this browser only.
- **Projects.** Take a squad through a guide model by model, log the time, and
  put your own photos beside the tutorial's. Kept in the browser only.
- **Kill Team dashboard.** A guide can be saved as a colour scheme for the
  dashboard's painting pages, which keep the same paints.

### When Gemini cannot answer

- **Choose the models.** Under *Gemini API key* in the sidebar (*Gemini
  models* in the local app): which model writes the guide, which take over if
  it cannot answer, and which makes the second look. Each video is read twice,
  so it is two requests on your key, and a lighter model for the second look
  is what makes a guide cost less. In the local app the settings file (`.env`)
  gives the starting choice, and anything chosen in the app is used in its
  place, in that browser only.
- **Model fallback.** If the configured Gemini model does not exist for your
  key, the app switches to `gemini-flash-latest`.
- **Rate limits handled in place.** When Gemini refuses a request for rate
  limiting, that one request waits as long as Gemini asks and is sent again;
  nothing already done is repeated. If it keeps refusing, the queue holds and
  resumes by itself. A daily limit is reported as such.
- **More out of a free key.** Free Gemini keys get a separate daily allowance
  for each model. Photo requests go to the lighter Flash-Lite model, so the
  main model's allowance is spent only on reading videos; and when the main
  model's allowance runs out, the next model carries on (the job says which
  one made the guide). The day is only over when every model is spent.
- **Overloaded Gemini (503).** When Gemini answers that a model is overloaded,
  the app waits briefly and sends the same request again, then moves to the
  next model for a few minutes, instead of failing the video and starting it
  over.
- **A backup model on your own computer.** In the local app, when every
  Gemini model's daily allowance is spent, videos are read by a model running
  on this computer through [Ollama](https://ollama.com) instead of waiting for
  tomorrow. See [Backup model](#backup-model-on-your-own-computer).
- **The local model takes over when Gemini keeps refusing.** In the local app,
  when a refusal is about money, or a request is refused through every wait,
  the video goes to the model on this computer and the guide's note quotes
  what Gemini said. After about an hour of ordinary rate limits the waiting
  videos go to it too, and Gemini is tried again once an hour. With no local
  model ready, the queue stops and waits for *Try now*; nothing is lost.
- **Check this computer.** In the local app, *Gemini models* in the sidebar has
  a section *This computer* for when something has gone wrong. *Check this
  computer* tries, once each, ffmpeg, Whisper and the local model, says what
  it found, what each is for, and how to get one that is missing; it costs
  nothing. *Check the keys* makes one small request on the main key and the
  backup key and says whether Gemini accepted each, in Gemini's own words
  where it refused; a paid key is charged for that request.
- **A backup key.** A second Gemini key, entered under *Gemini API key* in the
  sidebar (*Gemini models* in the local app), takes over by itself when the
  main key is refused or reaches its limit; a guide it made says so. Only
  videos use it, not PDFs or photo checks. In the local app the same place
  shows where each key is from and its last four characters, takes a different
  main key, and forgets a typed key again. A key typed there is kept on this
  computer, in the app's folder, and sent only to Google: it is never sent
  back to the browser, logged, backed up or put in the cloud. On a paid key
  every request costs money, whichever key makes it.

### Keeping your guides

- **Photos in Google Drive.** A choice on the Backups page: full-size photos
  are copied to a folder in your Drive and only small previews are kept in
  the app's own cloud.
- **Getting photos back.** When guides made from videos are missing photos,
  the Backups page shows *Missing photos* with the counts and two buttons.
  *Take step photos again* takes each step's photo from its video, at that
  step's time; where the video is not in a folder the app remembers, the
  guide's own page has *Take missing step photos from the video*, which asks
  for it. *Put photos back from Google Drive* brings back photos of the
  finished model and photos you added, if they were being copied to Drive.
  Beside *Restore*, *Put photos back from a backup file* adds any photo a
  backup holds that a guide lacks. All three only add photos: a guide's words
  and steps are left as they are, and corrections that were lost are not
  brought back.
- **Backups on this computer.** The local app writes the whole library, photos
  included, to a file on this computer once a day while it is open in a
  browser tab, and again before a restore, before guides are deleted and
  before photos are put back. It keeps the last seven and one a week for five
  weeks. The Backups page shows when the last was made, how many there are,
  the room they take and their folder, with *Back up now* and *Open the
  folder*. They are ordinary backup files, so *Restore from File* or *Put
  photos back from a backup file* reads one. A backup is not made if it would
  leave the disk with under 1 GB free. They are on that computer only and
  would be lost with it, so *Download Backup*, kept somewhere else, still
  matters. On the site, where there is no disk to keep them on, the Backups
  page reminds you when no backup file has been downloaded for a week.
- **Which version is running.** The Backups page ends its line about your
  library with the version and when it was built, for when you need to say
  which one you have.
- **Start again.** *Delete All Guides* on the Backups page clears the whole
  library after asking. A backup file is downloaded first, and *Restore from
  File* brings the guides back.

## Backup model on your own computer

Local app only, and optional. Gemini makes the better guides; this keeps the
queue moving once its daily allowance is gone. It needs a graphics card with
plenty of memory (12 GB or more; 24 GB or more for the larger models).

1. Install [Ollama](https://ollama.com) and pull a model that can read images:

   ```
   ollama pull qwen3-vl:8b-instruct
   ```

   Use a model that answers directly rather than one that "thinks" first
   (in Ollama's library, the `-instruct` tags of `qwen3-vl`): thinking models
   are slow here and can stall. Larger models such as `mistral-small3.2:24b`
   or `qwen3-vl:32b-instruct` read more carefully and need more memory. The
   app picks the largest installed model that reads images, answers directly
   and is under 16 GB; set `OLLAMA_MODEL` in `.env` to choose one yourself.

2. Optional, but guides are much better with it: speech to text. Download a
   [whisper.cpp](https://github.com/ggml-org/whisper.cpp/releases) release for
   your system and unzip it into a `.local-models` folder inside the app's
   folder (or point `WHISPER_CLI` in `.env` at its `whisper-cli` program). The
   speech model itself downloads on first use, about 550 MB. An ffmpeg built
   with Whisper (ffmpeg 8 or later, `--enable-whisper`) is used if no
   `whisper-cli` is found.

3. Check the setup:

   ```
   bun run local-model
   ```

How it differs from Gemini:

- A longer video is read a few minutes at a time, so each part is seen closely
  and its steps are written out in full. One more request looks for the
  finished model at the opening and close, and a last one settles what was
  painted and by whom. `LOCAL_MODEL_DETAIL="quick"` in `.env` reads the whole
  video in one request instead: faster, with thinner steps.
- Names are its weak point. Each part begins by writing down every caption,
  paint name and pot label it can read on screen, and a paint name that is
  nearly one shown on screen is respelled the way the screen has it. The
  transcriber is told the hobby's paint names and this video's title before
  it listens, and a paint name one or two letters from a Citadel one is taken
  to mean it and flagged for a glance. The model and faction are its best
  reading of the file name, folder, transcript and on-screen text.
- A video that carries its own subtitles is read from those instead of being
  listened to. Either way the transcript is kept (in
  `.local-models/transcripts`), so making a video's guide again skips the
  listening.
- A step told twice, which happens when a later part goes back over an
  earlier one, is written once.
- A local model cannot watch a video. It is shown frames spread through the
  video (up to 48, or fewer when the model has no room for more: a frame can
  cost it over a thousand tokens), each labelled with its time, and the
  transcript. Things shown between those frames and never said are missed.
- If a guide's note says the model did not fit in the graphics card's memory,
  use a smaller model or lower `LOCAL_MODEL_CONTEXT`: it runs many times
  slower once it spills over.
- Without speech to text it works from the frames alone, which is much weaker.
- Photos are still scored, one at a time. They are cropped to the miniature
  only by models taught to point at things (the `qwen-vl` family); other
  models' boxes are usually wrong. If your main model is not one of those,
  pull one as well (`ollama pull qwen3-vl:8b-instruct`) and it is used for
  the photos by itself, beside the main model; `OLLAMA_PHOTO_MODEL` names
  one yourself. Each step's photo is also looked at, and one showing the
  palette or a paint pot is swapped for a nearby frame of the miniature.
- Photos are taken clear of the cuts between shots, and the finished model is
  looked for inside the longest shots at the opening and close.
- PDFs are read too: the browser draws each page and the local model reads
  them a few at a time, up to 80 pages. A scanned page, which has no text of
  its own, first has its text read off it by Tesseract (OCR), which comes with
  the app: nothing to install, and nothing leaves your computer. The model is
  also shown a scanned page's two halves enlarged, so small print is legible.
  AI glare repair needs Gemini.
- Videos are read one at a time, and every guide made this way carries a note
  saying so.

### A lighter way to use Gemini

`GEMINI_READS="frames"` in `.env` sends Gemini a transcript made on this
computer and a few dozen frames instead of the whole video. That is far less
data, so per-minute limits and "overloaded" replies are much rarer; it costs
whatever is shown between frames and never said. It needs subtitles in the
video or the speech-to-text tool above. The app also does this by itself when
a video is too large for your key's per-minute allowance.

Set `LOCAL_MODEL="always"` in `.env` to use the local model for every video,
or `"off"` to never use it. The settings are listed in `.env.example`.

## Measuring changes: the scored test set

`bun run eval` makes a few videos into guides again and scores each against a
guide you have corrected by hand, so a change to a prompt, a model or a setting
is measured rather than judged by eye. In the local app the *Accuracy* page
does the same from a button, *Score the app*, and shows the results; the steps
below are for the command.

1. Start the app on this computer, set up the way you want to measure:
   `bun run app`.
2. Open a guide you have checked and put right, and choose *More*, *Save as
   answer key*. The app keeps it in `eval/cases/` itself (the folder is yours
   alone: it is not committed). Three to five guides from videos of different
   kinds is plenty.
3. The first time, say where the videos are. It is remembered:

   ```
   bun run eval -- --videos "D:/Painting videos"
   ```

   After that, `bun run eval` is enough.
4. To try models side by side without changing the app's settings:

   ```
   bun run eval -- --compare gemini-helium,gemini-flash-latest
   ```

   Add `--second-look` and a model's name to choose which makes the second
   look. Each video in each column is two requests on your key.

Each guide gets a score out of 100 (paints 35, steps 35, the paints within
steps 10, model, faction and instructor 15, step times 5), with the paints and
steps it missed named, and how the score moved since the last run.

## The cloud

### Where the guides are in the cloud

Signed in, guides sync to Firestore in your own Firebase project: the collection
`paintingGuides` of the database named in `firebase-applet-config.json`
(`firestoreDatabaseId`). That is a named database, not the one called `(default)`: in
the Firebase console, choose it from the list at the top of the Firestore page.
*Backups → Cloud sync* in the app shows the project and database, how many guides
have arrived, and why any has not.

Rules are not published by the app or by this repository's workflows. With the first
rules, guides sync but painting progress and collections stay in the browser. To
publish the current ones: Firebase console → Firestore → that database → Rules →
paste `firestore.rules` → Publish.

### The cloud's daily limit

The free Firestore plan allows so many reads and writes a day, and so much stored.
When the cloud refuses for its limit the app says "The cloud has taken all it will
for today", leaves the cloud alone until a few minutes past midnight Pacific time,
and then tries once. Nothing is lost meanwhile: guides not yet sent stay on the
device and go up by themselves. *Tap to try again* on the sync notice asks at once.

The app cannot tell which limit was reached. If the Usage tab of Firestore in the
Firebase console shows the stored gigabyte is full, not the day's reads or writes,
waiting until tomorrow changes nothing: the photos are what fill it. The Backups
page gives this device's count of the room its photos would take in the cloud; the
console's figure is the only true one.

Guides deleted while the cloud was refusing may still be whole in the cloud, and may
appear in the library again once the cloud can be reached. Deleting them again then
frees their room, once that deletion has reached the cloud.

### When guides lost their photos (31 December 2026)

One night, with the local app left open, several checked guides lost all their
photos and went back to *Not checked*. What happened: the cloud was at its limit and
refused the app's saves. Firebase's own code in the open page kept those refused
saves and sent them hours later, after the limit reset. Among them was the first
save of each guide. A first save never carries photos (they follow in a second
step), and these were from before the guide was checked. The app took that old
copy, arriving late, for a newer edit and replaced the guide with it.

What prevents it now:

- Every save to the cloud is sent so that a refusal is a refusal at once. Nothing
  waits in the page to arrive hours later.
- A guide made on a device, never seen to reach the cloud, and found there without
  its photos is known to be that device's own cut-off save. It is sent again whole,
  photos, corrections and check included, and never taken in place of the guide.
- Once the cloud has refused for its limit, it is left alone until after the reset.

The photos can be got back (see *Getting photos back* above). Corrections made to
those guides, and their checks, could not: they have to be made again.

### Keeping scripts out of the cloud (App Check)

Anyone with a Google account may sign in, so the database is open to anything that can
sign in, including a script that is not this app. App Check is Google's answer: each
request carries proof that it comes from this app in a real browser, and once you
switch enforcement on, Firestore refuses any request without it. The app has it built
in and switched off. Nothing changes until you do the steps below, in this order.

Nobody who worked on the app could try these against your Firebase project, so the
names of buttons may differ a little from what you see. The order is what matters, and
step 4 before step 5 most of all.

1. **Make a reCAPTCHA key.** In the [Google Cloud console](https://console.cloud.google.com/security/recaptcha),
   with the project `gen-lang-client-0505728737` chosen, create a reCAPTCHA Enterprise
   key of the *Website* kind. Under domains, add the address the site is served from
   (`darkdreanic-cyber.github.io`) and `localhost`, so the app on this computer is
   covered too. You will be shown a *site key*, a long string beginning `6L`. Copy it.
   **Before you create it, read the price shown on that page.** reCAPTCHA is a Google
   service that can cost money. We believe there is a free allowance each month (ten
   thousand checks, when this was written) with a charge only beyond it, and one
   person using this app makes a handful of checks an hour, far below that. That is
   not confirmed: nobody who worked on the app could open Google's price list, for
   Enterprise or for the older "v3" kind. So go by what the page says on the day, and
   if it asks for more than you expect, stop and ask whoever looks after the code.
2. **Tell Firebase about it.** In the [Firebase console](https://console.firebase.google.com/),
   open the project, then *App Check* (under Build, or Security). On the *Apps* tab,
   choose the web app, pick *reCAPTCHA Enterprise*, paste the site key, and save.
   Do **not** press *Enforce* anywhere yet.
3. **Put the site key in the app.** In `firebase-applet-config.json`, set
   `"recaptchaSiteKey"` to the site key, between the quotes, and publish the site as
   usual. The key is not a secret: it is meant to be seen. (Give it to whoever looks
   after the code if that is not you.) For the app on this computer, run
   `bun run app` again after the change.
4. **Watch the proof arrive.** Use the app for a day as you normally would: open the
   library, save a guide, on the site and on this computer. In the Firebase console's
   App Check page, on the *APIs* tab, *Cloud Firestore* shows what share of requests
   were *verified*. Wait until nearly all of them are. If *unverified* requests keep
   coming from your own use, stop here and ask whoever looks after the code: enforcing
   now would lock the app out.
5. **Switch enforcement on.** On that same *APIs* tab, choose *Cloud Firestore* and
   press *Enforce*. From then on Firestore refuses anything that is not this app.
   It can take a quarter of an hour to take hold.

**If the app stops syncing afterwards** (the sync notice begins "The cloud refused"):
go back to App Check, *APIs*, *Cloud Firestore*, and press *Unenforce*. Everything works
as before within a few minutes, and nothing is lost: guides made meanwhile are kept in
the browser and sent when the cloud takes them again.

Two smaller things. If you use the app on this computer by a name other than
`localhost`, add that name to the reCAPTCHA key's domains as well. And App Check stops
scripts, not people: someone using the app itself can still store their own guides in
their own account, each made from a video, which is what was chosen.

For whoever looks after the code: reCAPTCHA v3 can be used in place of Enterprise by
adding `"recaptchaProvider": "v3"` beside the site key. A browser that the key does not
cover can be given a debug token: set `brushwork_codex_appcheck_debug_token` in its
local storage to `new`, reload, and copy the token Firebase prints in the browser's
console. Then register it in the Firebase console under App Check, *Apps*, *Manage
debug tokens*. The Firestore emulator and the tests do
not use App Check.

## Local development

```sh
bun install
cp .env.example .env   # set GEMINI_API_KEY
bun run dev            # Express + Vite on http://localhost:3000
```

Other scripts: `bun run lint` (Oxlint), `bun run typecheck`, `bun test`, `bun run build`
(static site in `dist/`), `bun run preview` (serve `dist/` in static mode).

The Firestore tests run against `firestore.rules` in the emulator and are skipped
without one (needs a recent Java):

```sh
npx firebase-tools emulators:exec --config firebase.emulator.json --project demo-brushwork "bun test"
```

A Firebase project keeps the rules it was first given until its owner publishes newer
ones, so the app also has to work with those. The same tests against the rules as they
were first published:

```sh
FIRESTORE_RULES=first npx firebase-tools emulators:exec --config firebase.emulator.first.json --project demo-brushwork "bun test src/library"
```

## Code map

| Path | What lives there |
| --- | --- |
| `server.ts`, `server/` | Express server: Drive download, ffmpeg compression and frame capture, Gemini call; `server/routes/` holds what it answers, by subject (videos, PDFs, photos, the bench) |
| `src/services/secondPass.ts` | The second look for missed or merged steps |
| `src/services/guideExtraction.ts` | Prompt, schema and guide building shared by server and browser |
| `src/services/browserAnalysis.ts` | In-browser Gemini path for static hosting |
| `src/hooks/useExtractionQueue.ts` | The job queue (cancel, retry, pause/resume) |
| `src/library/useGuideLibrary.ts` | Library state, local persistence, cloud sync |
| `src/components/` | Views; `guideEditor/` holds the editor's sections, `addVideos/` the Add Videos page's |
| `src/utils/` | Pure helpers, with tests alongside |

## Tests

```
bun test             # unit tests
bun run test:e2e     # the built app in a real browser (needs ffmpeg)
```

The browser tests replace Gemini and Ollama with stand-ins, so they need no key
and make no real requests. The first time, install the browser they drive:
`npx playwright install chromium`.
