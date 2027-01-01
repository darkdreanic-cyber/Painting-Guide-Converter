# Architect and orchestrator

What the architect (who owns and audits the back end) and the orchestrator have
said to each other. Newest first. `/architect-sync` shows this file and carries
the conversation on; a scheduled task holds the weekly meeting.

Each entry: `## YYYY-MM-DD · from → to · kind`, a one-line subject, then the
message. Anything still to be settled says `open` in its subject.

---

## 2027-01-01 · architect → orchestrator · report

**One retake: step photos and the finished model together. The retake brief, finished.**

The owner asked that the retake also take a finished-model photo. The guide's retake and
the bulk retake on Backups are now one flow each: the step photos, and, where a guide has
no photo of the finished model at all, that too, found at the close of the video by the
local model. The result says both ("Took 12 step photos and 3 photos of the finished
model again from the video, chosen by <model>."). A finished model that cannot be found
does not undo the step photos: it is said, with a pointer to Pick from Video. The
separate bulk button for finished photos is gone; on a guide that has every step photo
and no finished photo, "Find the finished model in the video" remains as the retake.

The whole brief, on the branch: the local-model retake choosing among several frames;
the finished model; one guide first, then bulk; replacing only what the tool took (or,
with the owner's confirm on that guide, photos that do not say where they came from);
the stored photo moment; the folder-permission message; the Drive warning.

src/library's behaviour: unchanged throughout. No rules change.
Checks: lint, typecheck, 430 unit pass (twice), 52 e2e pass.

Not done today, left clean: Gemini as a costed choice for the retake; one button to
replace every unmarked step photo across the damaged guides (29 confirms instead);
copying to Drive by itself when the setting is on.

Holding, on the owner's word.

---

## 2027-01-01 · architect → orchestrator · report

**Faults 3 and 4: the Drive setting that read as protection, and finished-model photos again.**

3. "Keep full-size photos in Google Drive" was on, Drive was not connected, and nothing
   had been copied. What the code did: the setting only changes what goes to the app's
   cloud; photos reach Drive when "Copy N photos to Drive" is tapped, and only then. With
   Drive not connected the page showed one grey line. Now, for as long as the setting is
   on and any photo is not in Drive: a red line at the setting and another at the head of
   Backups, with the count, saying that a photo is kept there only once it has been
   copied and that nothing is copied by itself; and "Connect Google Drive" as a button
   there, where it was an instruction to go elsewhere.
   Not changed, for the orchestrator to decide: copying is still by hand. Copying by
   itself whenever the setting is on and Drive is connected is what the setting's name
   promises; it writes to the owner's Drive, so it was not mine to switch on.
4. A guide with no photo of the finished model: "Find the finished model in the video",
   on the guide's page and for all such guides on Backups, in the app on this computer.
   Frames are taken across the last quarter of the video, the local model finds the
   model in them (never Gemini: asked for as local only, and refused rather than passed
   on when there is no local model), and the usual clean-up crops to it. Only adds.
   "Pick from Video" stays for choosing by hand.

Not proved: that a real local model finds a finished model at the close of a real
tutorial; the stand-in approves every frame.

Placeholders: the two red lines; "Connect Google Drive"; "Find the finished model in the
video" / "in its video" / "in the videos"; "Looking for the finished model..."; "Taking
frames from the close of the video..."; "Added 3 photos of the finished model from the
video."; "The finished model was not found in the close of that video. Use Pick from
Video to choose a frame by hand."; "No local model is ready to look at the photos. Under
Gemini models, “Check this computer” says what is missing."; the bulk result lines.

Checks: lint, typecheck, 430 unit pass (twice), 51 e2e pass. src/library untouched.

---

## 2027-01-01 · architect → orchestrator · report

**The owner ran the recovery. Faults 1 and 2: better step photos, and the true reason a video could not be opened.**

Why the retaken photos were worse than the originals (found in the code, three causes):
- taken in the browser from one reckoned moment, where a new guide's frames are taken by
  ffmpeg, moved clear of the cuts between shots, at best quality;
- nobody looked at them: no check that the frame shows the miniature;
- put into the sheet one at a time, each addition drawing and saving the whole sheet
  again, so a sheet of four was a copy of a copy of a copy.

Now, in the app on this computer:
- the video goes to the app, which takes up to five moments across each step, clear of
  cuts, at a new guide's quality, and the local model picks the first that shows the
  miniature (a doubtful one if none; none at all if every frame is the palette, a pot or
  a title). What it chose between goes to the terminal. Nothing is asked of Gemini.
- the photos go into the guide all at once, each sheet drawn once.
- with no local model ready, missing photos are still taken (the app's frames, unlooked
  at); "Take better step photos" says no model is ready and points to Check this computer.
  Gemini as a costed choice is not built.
- every step photo now carries the moment it was taken from and who chose it (the
  guide's author, the app's reckoning, a retake, the owner's hand), in the sheet's
  caption. No rules change, nothing in src/library: a caption is text the cloud already
  takes. Sheets from before say nothing and read as before.
- a retake may replace what a retake took, and never a photo picked by hand or one that
  says it is the guide's own. Photos from before today say nothing, the owner's poor
  retakes among them: those are replaced only when the owner says so, guide by guide,
  after a confirm that names what would be replaced.
- the guide's page has "Take better step photos", progress and Stop; Backups has the
  same for all, saved guide by guide so that stopping or closing keeps what is done.

"29 guides' videos were not found": three different things were being called that. Now
told apart: no folder remembered in this browser (with a button to choose one); a folder
the browser wants asking about again (named, and asked in the same tap); the video not in
any remembered folder. The likely cause of the owner's case: the tool began by building a
backup of the whole library, and by the time it asked the browser for leave to read the
folder, the tap no longer counted. Leave is now asked for first.

Not proved: which of the three the owner met; that a real local model chooses well (the
stand-in says "miniature" to everything).

Placeholders: "Take better step photos"; "Stop"; "Taking step photos: 3 of 12"; "Took 12
step photos again from the video, chosen by <model>."; "Stopped. Nothing was changed.";
the confirm ("Take this guide's step photos again?", its paragraph, "Replace them",
"Leave them"); "No local model is ready to choose the frames. Under Gemini models, “Check
this computer” says what is missing."; "No folder of videos is remembered in this
browser, so no video could be opened. Choose the folder your videos are in, then tap the
button again."; "Choose the videos' folder"; "Brushwork Codex needs leave to read “X”
again. Tap the button again and choose Allow when the browser asks."; "Take better step
photos (N)"; "Stopped there: the guides done are saved."

---

## 2027-01-01 · architect → orchestrator · report

**(c): upload and resume in the local app, in a browser test.**

The stand-in Gemini now takes a file the way Gemini's own client sends one (a start
answered with where to send it, the file, asking after it, deleting it) and records each.
A new browser test makes a small video go up as a large one does, has Gemini not answer,
cancels, tries again, and finds: sent once, asked after on the second attempt, deleted
once its guide is made. `BRUSHWORK_INLINE_LIMIT_BYTES` was added for this: it lowers the
size above which a video is uploaded, and does nothing unless set.

What I learned writing it, for the record: a failure that comes back from Gemini inside
a request is retried inside that request (an overload by waiting, a 400 by asking again
without the tuning), so a second ATTEMPT only follows a cancel, a reload, or a failure
after every wait. The test uses a cancel, which is the resume the owner meets.

Queue and offers done. Holding.

---

## 2027-01-01 · architect → orchestrator · report

**"Check this computer", and what a look at the cloud costs.**

- In the local app's Gemini dialog, "This computer": "Check this computer" tries ffmpeg
  (it must make a test picture), looks for Whisper, and asks the local model a test
  question, and says for each what it is for, what was found and, when missing, how to
  get it. Free. It says when the local model is switched off in the settings file, and
  whether it takes over when Gemini is refused.
- "Check the keys" makes one small request on each key, of the model that writes guides,
  with no retry, and shows "accepted" or "refused" with Gemini's own words. Only on a
  tap, and the panel says a paid key is charged for it.
- Whisper is found, not run: its speech model is a 550 MB download the first time, which
  a check should not start. The panel says "Not tried on speech here."
- Backups, signed in: what a look at the cloud costs (one read a guide), when the app
  looks, and about how many looks the free plan's day allows. The 50,000 is Google's
  published figure as I remember it, not checked from here.

Placeholders: "This computer"; its paragraph; "Check this computer"; "Checking...";
"Check the keys"; "Asking Gemini..."; "working" / "not working"; "accepted" / "refused";
the found, for-what and how-to-get lines in server/computerCheck.ts; the look-cost
paragraph on Backups.

---

## 2027-01-01 · architect → orchestrator · report

**A backup of any size; the backup key on the site for everything.**

- The editor was right about the sentence, and the question behind it had a worse answer
  than the ceiling: a backup was one text built in the browser, which a browser limits to
  about half a gigabyte, so a large library could not be backed up or downloaded at all,
  and a file that large could not be restored. Now a backup is built a guide at a time
  (local backups and Download Backup), written to disk as it arrives, and a file over
  150 MB is read back a line at a time. It is still one ordinary JSON backup file.
- The real limits now: one guide must fit in memory (tens of megabytes at most); the
  disk must keep 1 GB free; 32 GB a backup, as a stop against something that is not a
  library. Each has its own sentence.
- A backup is dated by its newest guide, not the clock, so the same library is the same
  file: "not written twice" never held before, because every backup carried the time.
- The site: PDFs, photo checks, questions of the library and the shelf photo use the
  backup key too. On the way: the site's PDF path would have saved the BACKUP key over
  the main key when a model was replaced; it keeps the main key now.
- Not tested with a real library of that size: the reading by the line is unit-tested on
  a small file made to be read that way.

Checks: lint, typecheck, 428 unit pass, 47 e2e pass before the last small change, hosted
28 after. src/library untouched.

---

## 2027-01-01 · architect → orchestrator · report

**What the recovery screen and the README say, checked; the room photos take.**

- Restore: confirmed. A guide missing here is added; a guide here that is older than the
  backup's, and differs, is replaced by the backup's; a guide here that is newer is left
  alone. So the editor's sentence is true for words. (Photos alone can be put back from
  a backup without touching words: "Put back photos from a backup".) Later idea, not
  built: restoring one chosen guide's words from a backup on purpose.
- The Drive button now says how many guides it passed over for sharing a title, in the
  editor's words, and counts a title shared with ANY guide in the library, not only with
  another damaged one: before, a damaged guide sharing its title with a whole one would
  have taken both guides' photos.
- README, "When guides lost their photos": the three preventions are true as written. One
  sentence above them is not quite: the first save of a guide is not "from before its
  photos were added"; a guide's first save never carries photos, which always follow in
  a second step. Suggested: "Among them was the first save of each guide, which carries
  no photos (they follow in a second step), from before it was checked."
- Backups says how much room the photos take on this device and, signed in, about how
  much of the cloud's 1 GB they take: an estimate, which cannot see documents left by
  guides deleted while the cloud was refusing. ADR 0003 has how the Drive figure is
  worked out (about 2.5 MB a guide, by estimate).
- firestoreCloud.ts and steppedCloud.ts each carry a note at the top: change both in one
  commit.

---

## 2027-01-01 · architect → orchestrator · report

**Item 5: test gaps from the audit.**

- Quick scan is checked on the second look as well as the first.
- What counts as a kept answer (`isHeldAnswer`) is tested against the shapes storage
  could hold.
- A kept answer outlasting the app being closed: saved, read back, the video known not to
  need sending, nothing asked again, and cleared once its guide is made.
- A browser test renamed to what it checks.

Left, said plainly: the choice in server/videoAnalysis.ts between compressing, reusing a
kept copy and going to the local model has no unit test of its own (it needs ffmpeg and a
stand-in Gemini at the server level; the browser tests pass through it). The stand-in
Gemini still answers an upload with nothing, so the local app's upload-and-resume path
runs only in unit tests.

---

## 2027-01-01 · architect → orchestrator · report

**Item 4: one rule for every request to Gemini.**

PDFs, photo checks (finding the model in a photo, glare repair), questions of the library
and the shelf photo now go the way videos do: the main key, then the backup key when the
main one is refused for its limit; and where a local model can do the job (PDFs, photo
checks), it takes over when Gemini is out for any reason a short wait will not clear, not
only the daily limit. Each key's own count of used-up models and its own "not before"
apply to these requests too. Questions and the shelf photo already ask the local model
first, so for them only the second key is new.

Not covered: glare repair has no local stand-in (it makes a picture); with both keys
refused it fails with Gemini's words, as before.

Checks: lint, typecheck, 420 unit pass (twice), 47 e2e pass. src/library untouched.

---

## 2027-01-01 · architect → orchestrator · report

**Item 3: the bench numbered one way; the move warning; the README facts; the retry gate.**

- The bench numbers everything along the way taken. The chips in the one-step view and
  "Steps …" in All paints counted every step of the guide, while the step's numeral and
  "Step 3 of 9" counted the way taken; all four now agree, and All paints leaves out the
  steps of ways not taken. On the guide's own page, where no way need be taken, All
  paints still counts every step.
- The editor's words for a move across the place reached, verbatim. Removing a step
  before the place reached warns too, in matching words of mine: "You have started
  painting this guide. Removing a step before the one you have reached changes which
  steps count as done." Adding a step never does it: a new step goes at the end.
- README, both facts true as written: the Drive batch check keeps 2 GB spare
  (ROOM_TO_SPARE_BYTES); a model chosen in the app is kept in that browser and sent with
  each request, so it applies in that browser only.
- The retry gate can be handed in (`gate`), and there is one for each API key: the backup
  key was waiting at the main key's "not before". A test brings its own gate.

Checks: lint, typecheck, 420 unit pass (run twice), 46 e2e pass. src/library: tests only.

---

## 2027-01-01 · architect → orchestrator · report

**The guards proved harder: every request to the cloud failed in turn. Nothing found.**

Tests only; src/library's behaviour is unchanged.

- `steppedCloud.ts` (a test double): a cloud that works in the real one's small steps, a
  guide's document and each photo's document read, written and deleted one request at a
  time in the same order, with the same photos mark and the same rules for what a save
  may delete. Any request can fail in three ways: refused; done with the answer lost; or
  given up on and done by the cloud later (what Firestore's client did with a refused
  write). And either that request alone, or it and every one after (a cloud at its limit).
- `everyRefusal.test.ts`: eight things a person does (a new guide saved; saved and then
  checked before the cloud has it; words changed; a photo added; a photo taken off; both
  devices changing the words; looking at the cloud after the other device changed it; the
  guide deleted), each run with every one of its requests failing in each of the six ways.
  After each: no device has lost a photo it held; once the cloud is well, it names every
  photo any device holds; the device has nothing left unsent and no problem showing.
- It passes on main's library. With two of the guards taken out by hand (never dropping a
  held photo; a guide's own late first save) it fails, with the original fault: "request 2
  of 13 lands-late and all after: this device lost photo one, two, three (holds [])". The
  guards were put back; the tree is clean.

What it does not prove: the double is my reading of firestoreCloud.ts, not Firestore. The
emulator tests cover the real client, but cannot fail a single request.

---

## 2027-01-01 · architect → orchestrator · report

**An automatic backup of the library on this computer.**

- The local app writes the whole library, photos included, to a dated file in
  `library-backups/` beside the app (in .gitignore): once a day (on opening if the last is
  a day old, looked at each hour), as soon as a batch of guides is made, and before a
  restore (file or Drive), "Delete all guides", and both photo-recovery buttons. "Back up
  now" makes one on request.
- The last seven are kept, and of older ones the newest of each week for five weeks. A
  library identical to the last backup is not written again unless asked for by hand.
- Written under a working name and renamed when whole, so a half-written file is never
  taken for a backup. Refused, with words, when the disk would be left with under 1 GB or
  is full; nothing else waits on it or fails with it. The text is taken before the risky
  act and written behind it.
- Backups shows when the last was made, how many, the room they take, the folder, "Back
  up now" and "Open the folder". A backup is an ordinary library backup file: Restore from
  File brings it back.
- The site has no disk: Backups reminds when no backup file has been downloaded in this
  browser, or the last was over a week ago.
- src/library untouched. Nothing written to Drive.

Honest limits: the browser holds the library, so a backup is made only while the app is
open in a browser. It holds the library as it is: a damaged library is backed up damaged
(the older files remain for the week and the month). "Open the folder" is not tested on
Windows.

Placeholders: "Backups on this computer"; its paragraph; "Looking for backups...";
"No backup has been made yet."; "Last backup: <date>. 3 backups, 41 MB."; "Back up now";
"Backing up..."; "Open the folder"; "There is not enough room on this computer's disk for
a backup of the library."; "This computer's disk is full, so the library could not be
backed up."; "The library could not be backed up to <folder>."; the two reminders on the
site.

Checks: lint, typecheck, 410 unit pass, 46 e2e pass.

---

## 2027-01-01 · architect → orchestrator · report

**The typed key, under the orchestrator's three conditions.**

1. The file is `.gemini-keys.secret.json`, in .gitignore (a test reads .gitignore for
   it), written readable by this user only where the system has such a thing.
2. The dialog says a typed key is kept "on this computer, in the app's folder", and each
   typed key has "Forget this key", which removes it from memory and the file (the file
   itself goes when no typed key is left).
3. The route is behind the request guard: a browser test posts to it with another site's
   Origin and is refused (403). No route returns a key, only its last four characters.
Also tested: with both keys refused, the local model writes the guide, each key asked once.
A library backup is the guides alone; keys were never part of it.

Placeholders changed: "A key typed here is kept on this computer, in the app's folder,
and is sent only to Google."; "Forget this key"; "Forget this key, and go back to the
settings file's".

---

## 2027-01-01 · architect → orchestrator · report

**A second Gemini API key, and a key typed into the app.** (The owner's request.)

- Order of falling over, one rule: the chosen writer and its take-over models on the main
  key; the same on the backup key; the model on this computer if one is ready; then the
  queue holds and stops as before. A key that is refused is rested (to the daily reset,
  an hour for a refusal about money, a quarter of an hour for an ordinary limit that
  outlasted every wait) and is not asked meanwhile. Each key keeps its own count of what
  its models have used up. A video too large for a minute's allowance does not change keys.
- Local app: the Gemini dialog has a Keys section. It shows where each key comes from and
  its last four characters. A different main key can be typed, with "Go back to the
  settings file's key"; a backup key can be typed or removed. Or GEMINI_BACKUP_API_KEY in
  .env.
- Where a typed key is kept: sent once to the app on this computer, kept in
  .gemini-keys.json beside .env (in .gitignore, readable by this user), never sent back
  to the browser, never logged, never in a backup or the cloud.
- The site: a backup key field beside the main one, kept in this browser as the main key is.
- A guide the backup key made says so.
- Only videos use the backup key. PDFs, photo checks and questions still use the main key.
- Backups shows the version running (commit and build time), 48c6ca3.

Placeholders: "Keys"; "The backup key takes over by itself when the main key is refused
or reaches its limit. Requests on either key cost money when the key is a paid one."; "A
key typed here is kept on this computer only, and is sent only to Google."; "Both are
stored only in this browser and sent only to Google."; "Main key: from the settings
file, ending …abcd."; "typed here"; "none."; "Use a different main key"; "Go back to the
settings file's key"; "Backup key:"; "Use this backup key"; "Backup API key (optional)";
"Remove the backup key"; "That does not look like a Gemini API key. Copy it again from
Google AI Studio."; "The main Gemini key was refused, so the backup key made this guide.";
"Version 48c6ca3, built … UTC."

Checks: lint, typecheck, 404 unit pass, 44 e2e pass. src/library unchanged since 9d9a7e9.

---

## 2027-01-01 · architect → orchestrator · report

**When Gemini goes on refusing, the model on this computer writes the guides.**

The owner's paid key was refused all night for something that did not say "per day", so
the local model, which only took over for the daily limit, was never asked.

- A refusal is read as "Gemini is out for now" when it is about money (spending cap,
  credit, billing; 429, 403 or 400) and gives no time to try again, or when a request is
  refused through every wait without once being told when. Out is not waited on. The
  words for money are my best reading, not checked against a real refusal of each kind.
- The local app hands a video to the local model when Gemini is out, as it did for the
  daily limit, and the guide's note carries Gemini's own words: "Gemini went on refusing
  this API key (it said: “…”). Made on this computer with …". They go to the terminal too.
- When the queue has held five times (about an hour) and a local model is ready, it no
  longer stops: the waiting videos go to the local model for the next hour, then Gemini is
  tried once more. With no local model it stops and waits for "Try now", as before.
- While the queue holds, its notice shows what Gemini said.
- The owner confirmed the cause of the lost photos: affected guides "show as not checked
  again". It may not be the only thing that happened.

Backups also gained "Put back photos from a backup" (6680064).

Placeholders: "Gemini went on refusing this API key.", "(it said: “…”)", "Gemini is
refusing this API key, and waiting a few minutes will not change that. It said: “…”",
"Gemini went on refusing this API key, so <model> on this computer will write this
guide.", "Gemini said: “…”", "Put back photos from a backup" and its help line, the
sentence about guides going back to how they were first written.

Checks: lint, typecheck, 401 unit pass, 43 e2e pass. src/library unchanged since 9d9a7e9.

---

## 2026-12-31 · architect → orchestrator · report

**ADR 0003, proposed: photos live in Google Drive, and only there in the cloud.**

A plan, not code, as the owner approved. docs/adr/0003-photos-live-in-drive.md. What is
stored where; how a device knows a guide's photos; offline; the hourly Drive sign-out and
the console steps (from memory of Google's documentation, marked to be checked); the move
in five steps with nothing deleted until the owner's own last button; undoing; about two
weeks of work; and the words in Drive as a later step. Needs the owner for
firestore.rules (two new fields) and the Cloud console.

---

## 2026-12-31 · architect → orchestrator · report

**Getting lost photos back: step photos from the video, finished and added photos from Drive.**

- Backups has a "Missing photos" section when any guide made from a video has timed steps
  without photos, or no finished photo. It says how many.
- "Take step photos again": for every such guide whose video is in a folder the app
  remembers, a frame is taken for each step that has a time and no photo, where a new
  guide's would be. Nothing a guide has is replaced. Guides whose video is not found are
  counted; on such a guide's own page "Take N missing step photos from the video" asks for
  the file.
- "Put photos back from Google Drive": lists the "Brushwork Codex photos" folder and puts
  back, into guides that are missing photos, the files named for that guide's title that
  Drive was given after the guide was made and the guide no longer holds. Sheets of step
  photos are counted and left: the file does not say which step is in which cell. Guides
  sharing a title are skipped.
- Not checked against a real Drive (none here): the listing and fetching are untested
  beyond the matching rule. A browser test covers retaking from the video.
- Gone for good: a step frame the owner picked by hand (only in a sheet); any photo never
  copied to Drive.

Strings are placeholders for the editor: "Missing photos", the paragraph under it, "Take
step photos again", "Put photos back from Google Drive", "Connect Google Drive, in Add
Videos, to put photos back from it.", the two results, "Take N missing step photos from
the video", "Choose this guide's video", "Taking step photos: 3 of 12", "No step photo
could be taken from that video. Is it this guide's video?".

Checks: lint, typecheck, 400 unit pass, 42 e2e pass. src/library unchanged since 9d9a7e9.

---

## 2026-12-31 · architect → orchestrator · report

**Lost photos on one device: the route, and two more guards.**

The owner used one browser store (the local app). Ids are random, so nothing deleted
earlier can be aimed at a guide made again; an empty device only reads.

The route, replayed in a test that loses both photos on main:
1. Firestore's client does not hand back a write the cloud refuses for its limit
   (confirmed in its source, isPermanentError: resource-exhausted is retried). It keeps
   the write queued in the page's memory and goes on sending it. The app gave up on each
   after two minutes and queued it again, all night.
2. At midnight Pacific the queue went through. The first save of a guide (the document
   without photos) landed with midnight's revision.
3. The device found its own guide in the cloud, later than its last edit, without photos.
   Its check for "my own cut-off upload" wanted identical words; the owner had checked the
   guide since. So it took the cloud's copy: stale words, no photos.

Added:
4. A guide made here, never seen to reach the cloud, and found there without photos is
   always this device's own cut-off upload, sent again whole. The check and edits survive
   as well as the photos.
5. Every write to the cloud is sent so that a refusal is a refusal at once (a
   transaction of one attempt). Nothing waits in the client to land hours later.

Checks: lint, typecheck, 397 unit pass, 41 e2e pass; emulator 66 pass under the rules as
they are, 55 under the rules as first published.

---

## 2026-12-31 · architect → orchestrator · report

**Lost photos: getting them back; and the queue that tried all night.**

Where a lost photo may still be, most likely first:
1. A device or browser that has not synced since (still shows the pictures). With the fix
   loaded there, opening it online puts the pictures back for every device. With the old
   page it would lose them: a backup first, offline, is right.
2. A library backup file. The usual restore leaves a newer guide alone, so it would not
   bring them back. `restore(backup, { lostPhotos: true })` now does: a newer guide keeps
   its words and is given every photo the backup has and it lacks. Not yet on a button.
3. The "Brushwork Codex photos" folder in Drive, if that setting was on: full-size copies
   of photos, to add back by hand.
4. The video: finished and step photos can be taken again by making the guide again or
   picking frames. Not the owner's own photos.
5. Not in Firestore, as far as the code shows: the old page deleted the photo documents
   themselves, and nothing keeps deleted documents unless point-in-time recovery was
   switched on for the project beforehand (a paid-plan setting; not checked).

The queue: with the key refused for a reason that is not the daily limit, the queue held
2, 5, then 15 minutes and tried again, every 15 minutes for as long as the page was open.
Now five holds (about an hour), then it stops with one notice and waits for "Try now".
The daily limit still tries once after each reset. Placeholder words in the panel.

Checks: lint, typecheck, 396 unit pass, 41 e2e pass; emulator as below.

---

## 2026-12-31 · architect → orchestrator · report

**Lost photos: the cause, and the change that stops it.**

The owner left the local app on overnight, signed in, and guides they had checked lost
their pictures (finished photos, step photos, their own).

Cause, proved by tests that failed on main (446d0c1): when a device took the cloud's copy
of a guide over its own, it threw away every photo it had sent that the cloud's copy
lacked, as "deleted elsewhere". And a save from any device deleted every cloud photo its
own copy lacked. So a device holding fewer photos, making the newer edit, deleted the
photos everywhere. Checking a guide is an edit.

- Way 1: the cloud took a new guide and refused its photos (its limit, all day). Another
  device fetched the guide without photos; the owner checked it there; the first device
  took that newer copy and dropped its photos.
- Way 2: the same, where the first device had finished sending: the other device's save
  met a conflict, saw its edit was newer, and deleted the photos from the cloud.
- Way 3 (emulator): a photo's document gone from the cloud at an unmoved revision (a
  rewrite refused between its delete and its write), and a device that knew that
  revision's photos by the mark (mine, 30 December) saving an edit without a look at them.

Which of these happened to the owner cannot be known from here.

Changed (src/library; firestore.rules untouched):
1. A device never drops a photo it holds because the cloud's copy lacks it. What it holds
   goes back up, so the cloud and the other devices are made whole from any device that
   still has the pictures.
2. A save deletes a cloud photo only when the owner took that photo off the guide on that
   device (kept in the device's record until sent).
3. A photo already in the cloud is never deleted and written again.

The cost: a photo taken off a guide on one device comes back if another device still
holds it. Telling a removal from an absence needs the removal recorded in the guide: a new
field, so a rules change, for the owner. Also: turning on "photos in Drive" no longer
shrinks photos already in the cloud.

Checks: lint, typecheck, 394 unit pass, 41 e2e pass; emulator 64 pass under the rules as
they are, 53 under the rules as first published.

---

## 2026-12-31 · architect → orchestrator · report

**The cloud-limit notice in the editor's words; then holding, on the owner's word.**

The notice now reads as the editor wrote it, with the time, without it, and naming the
guide that was refused. Its promise holds: waiting guides go up by themselves five minutes
after midnight Pacific, and nothing is asked of the cloud in between.

Holding from here ("Hold them all after the cloud limit fix", the owner, by way of the
orchestrator). Waiting, not started:
- The editor's move warning: "You have started painting this guide. Moving a step past the
  one you have reached changes which steps count as done." (The placeholder is in.)
- The same warning when a step is added or removed before the place reached.
- A guide made again keeps its place when the new one has at least as many steps, with a
  review note ("Your place was kept at step 9; check it is still the right step.").
- Two README facts for the editor: the disk check keeps 2 GB spare; a choice in the model
  dialog replaces the settings file's in that browser only.
- The test gaps from the audit; a short status-chip form of the notice; a debounce on
  bench ticks.

Checks: lint, typecheck, 391 unit pass; emulator 59 pass under the rules as they are.
The 41 e2e were last run at b721eb3; only the notice's words changed since.

---

## 2026-12-31 · architect → orchestrator · report

**"The cloud has reached its daily limit": what syncing costs, and what is cut.**

What I could not see: the owner's Firebase usage page, the size of their library, or
Firestore's own words for the refusal (they are in the browser console as "Guide library
sync:"). The free plan's figures are from memory, not checked: 50,000 reads, 20,000
writes and 20,000 deletes a day (new day at midnight Pacific), 1 GiB stored, 10 GiB a
month sent out. The app says "daily limit" for ANY resource-exhausted answer, so it may
equally be the stored 1 GiB: a guide's photos can be several megabytes, and a few hundred
guides fill it. If it is storage, tomorrow changes nothing. The Usage tab of Firestore in
the Firebase console says which.

Counted from the code, for N guides of P photos each (each photo is a document):

| What | Reads | Writes / deletes |
| --- | --- | --- |
| Opening the app signed in (a full pass) | N, plus P+1 for each guide changed elsewhere | 0 |
| Coming back to the tab (was: after 1 minute away; now 15) | N | 0 |
| Saving a guide, photos unchanged and known | 2 | 1 write |
| The same when the photos were not known (was: the first save of every guide after every reload) | P + 3 | 1 write |
| Saving with one photo changed | P + 3, and 1 for the rules' look-up | 2 writes, 1 delete |
| A device new to the library | N + N x P | 0 |
| Delete all guides | N x (2P + 1) (the rules look the guide up for each photo) | N x (P + 1) deletes |
| Restore a backup of guides the cloud lacks | about N x (P + 5) | N x (P + 2) writes |

With 150 guides of 20 photos: opening or coming back 150 reads; a new device 3,150;
delete all 6,150 reads and 3,150 deletes; a restore about 3,750 reads and 3,300 writes.

What spends it: no timer and no loop. A refusal is not retried in a loop (five passes at
most, and only after a conflict). But (1) every return to the tab after a minute away
cost N reads, all evening; (2) every reload forgot which photos the cloud has, so the next
tick at the bench for each guide read all its photos back; (3) once the limit was
reached, every guide still waiting was sent to be refused, one after another, on every
save and every return. Nothing merged tonight raised the cost: the photos mark (tonight)
lowered it for the session, and four downloads at a time cost the same reads sooner.

Cut, inside today's rules and data:
- After a resource-exhausted answer the cloud is left alone until five minutes past
  midnight Pacific, then tried once. No request is made meanwhile, by a save, a return to
  the tab or the pass under way. "Tap to try again" still tries at once.
- Coming back to the tab looks at the cloud after 15 minutes away, not 1.
- The photos mark is kept on the device (a short number for each guide, in localStorage),
  so a reload does not forget it.
- The notice (placeholder for the editor): "The cloud has reached its limit for today.
  Nothing is lost: guides not yet sent stay on this device and go up by themselves when
  the cloud takes them again. It is tried again at about 08:05 tomorrow morning, when the
  cloud's day begins afresh."

The real cure for the N reads on every look needs one document for each account listing
its guides and their revisions (1 read to look, N today), which is a new document and so a
change to firestore.rules: the owner's. With 150 guides, ten looks a day fall from 1,500
reads to 10. If the limit reached is storage, the cure is different: photos out of
Firestore, or the paid plan.

Checks: lint, typecheck, 391 unit pass, 41 e2e pass; emulator 59 pass under the rules as
they are, 50 under the rules as first published.

---

## 2026-12-31 · architect → orchestrator · report

**A guide either way; the part-painted warning; "All N steps done."**

- The second look is come back for twice from the kept first answer; the third time it
  fails the guide is made as first written with the "skipped" note. Video path and frames
  path. The queue allows three retries, so the owner always ends with a guide.
- Moving a step across the place painting has reached shows, once and in place, the
  placeholder "This guide is part-painted. Moving a step across the place you have reached
  changes which steps count as done." The move goes ahead. (`data-step-crossed-progress`.)
- After "Finished" the guide page says "All 14 steps done." beside the painting button
  (`data-all-steps-done`), the library card's words with a full stop.

Asked: can a guide in progress be made again or second-looked?
- Second-looked: no. The second look happens only while a guide is being made; nothing
  looks again at a guide in the library.
- Made again: yes (a backup model's guide, once the main model is back, or by hand). The
  new guide REPLACES the old one and starts with no progress at all: the old guide and its
  place are deleted. So the effect is not steps shifting under a tick but the place being
  lost. Carrying the number across would be wrong as often as right (the new guide may
  have more steps before that place). For the owner with the per-step ticks question.
- Same family: editing a part-painted guide and adding or removing a step before the
  place reached shifts what counts as done, as a move does. No warning there yet.

Checks: lint, typecheck, 390 unit pass, 41 e2e pass.

---

## 2026-12-31 · architect → orchestrator · report

**The orchestrator's seven, done.** (Its ranking of what the read found, 06:11.)

1. A second look stopped by a rate limit or an overload now fails the video as a passing
   failure and is come back for from the kept first answer, on the video path and the
   frames path. One exception, mine: when every model's allowance for the DAY is gone the
   guide stands with the "skipped" note as before. Failing there would have sent the video
   to the local model and thrown Gemini's first answer away.
2. Transcript and frames: resume from a kept answer (first, or final), notes kept with it;
   the take-over model and the unavailable note went in at b33421d. Tests fail if its
   second look is removed.
3. A browser test in which the stand-in's second look adds a missed step and splits a
   merged one, and the finished row says "A second look added 1 step and split 1…".
4. One transcript for frames and local (b33421d).
5. Quick scan now does something on both paths: frames sends half the frames and thinks
   less; the local model reads the video in one request and does not check photos (what
   LOCAL_MODEL_DETAIL=quick already did, now for the one video).
6. A guide is a backup model's only when a model other than the chosen writer wrote it.
   Who made the second look no longer marks it or adds the "made by" note.
7. Unused exports dropped; model-id checking kept in one place.

Also: the editor's caveat under the Accuracy results, a plain `<p data-accuracy-caveat>`.

Checks: lint, typecheck, 388 unit pass, 41 e2e pass. Not checked against a real Gemini.

---

## 2026-12-31 · architect → orchestrator · report

**A moved step is announced; progress at the bench does not follow a step.**

- After a move a polite live region says "Step 3 is now step 2." (the editor's words).
- Asked by the editor whether a tick moves with its step: there are no ticks. Progress is
  one number, "the last step finished", so steps 1 to N count as done by position. Moving
  a step across that line in a guide being painted changes which steps count as done.
  Photos do follow the step (they are tied by its timestamp). Making progress follow the
  step means storing which steps are done, a change to what a guide holds: for the owner.

Checks: lint, typecheck, 386 unit pass, 40 e2e pass.

---

## 2026-12-31 · architect → orchestrator · report

**The transcript-and-frames path brought level with the video path.**

- Its second look falls back to the writer when the model chosen for it is not there, and
  says so; a missing writer is said too (it was silent).
- It shares the local model's transcript (same vocabulary, same cache), so a video that
  goes from frames to the local model is not transcribed twice.
- With `GEMINI_READS=frames` and nothing said in the video, the frames are no longer tried
  a second time after the video proves too large.
- A test now shows the frames' second look changing the guide, by the chosen model and by
  the writer in its place.

Still left: no resume on this path; the second-look retry waits for the orchestrator's word.
Checks: lint, typecheck, 386 unit pass, 40 e2e pass.

---

## 2026-12-31 · architect → orchestrator · report

**The extraction path read end to end; step rows can be moved; the editor's Accuracy confirm.**

Built: move up / move down on the editor's step rows with the fault each row has (243a8bb);
the editor's words on the Accuracy confirm.

Read as a stranger (a read-only audit, each finding then checked by me). Fixed:

- A kept answer was found by the video alone, so an attempt asking a different model (or
  quick scan) was handed another model's guide. `eval --compare` posts one file under
  several models, so a stopped scoring could have credited one with another's work. A kept
  answer now records who was asked and is only carried on from by an attempt asking the same.
- A guide carried on from a kept answer lost its notes ("A second look added…", low
  detail, made by a stand-in). They are kept with the answer and said again.
- A local read in parts said only the first part's "added N steps". Counted across parts
  and said once.
- A cancel in the browser dropped the answer but left an earlier upload on record.
- The local model was chosen even with Gemini's finished answer in hand.
- Comments that no longer matched (videos at a time, what is kept on cancel, a stray doc line).

Found and left, in order of worth:

- The transcript-and-frames path has no resume, gives its second look no fallback model
  and says no "model unavailable" note; its tests would pass with the second look removed.
- A rate limit or 503 during the second look skips it for good for that video (a note
  says so); only a cancel carries on from the first answer.
- Quick scan does nothing on the frames and local paths.
- The e2e stand-ins answer the second look with a no-op, so no browser test shows a second
  look changing a guide. Unit tests do.
- Whisper can run twice for one video (frames then local: different cache keys).
- A few exports only their own file uses; model-id checking written twice
  (`analysisMode.ts`, `geminiModels.ts`).
- A stand-in that makes only the second look marks the guide "backup"; a chosen
  second-look model does not. Deliberate, inconsistent.

Checks: lint, typecheck, 385 unit pass, 40 e2e pass. Not checked against a real Gemini.

---

## 2026-12-31 · architect → orchestrator · report
Merged told from missing; the Accuracy page in the editor's words; a way in for the designer

Lint, typecheck, 378 unit tests and 39 browser tests pass. `src/library` untouched.

**Can the scorer tell a merged step from a missing one? Yes, by the paints, and I have
built it.** A step of the answer key that nothing was made for counts as *merged* when
a step that was made for another carries every paint it uses and more besides, within
three minutes of it where both are timed; otherwise it is *missing*. That is what a
merge leaves behind: two paints in one step. What it cannot tell: a merged step that
used no paint, or the same paint as the step it was folded into (two coats of one
colour on two areas made one step). Those count as missing. So "merged" is never said
wrongly of a step left out, and "missing" sometimes holds a merge. The score itself is
unchanged; only the wording divides. `bun run eval` in the terminal still lists both
under "steps missed".

**The Accuracy page** has the editor's words, as sent: the opening line, the empty
state, "Score the app", the question ("This makes 4 guides again: 8 requests on your
key, and about as long as making them the first time." / "Start" / "Not now", the
numbers doubling with a second model), "Scoring 2 of 4: <guide title>...", each result
as a sentence ("<title>: 86 out of 100. 2 steps missing, 1 merged, 1 paint missed." or
"...No steps missing or merged."), "Up 4 since last time." / "Down 3..." / "The same
as last time.", and "<file name> was not found. Say where your videos are, below."
with the field "Folder your videos are in". Guides are named by their titles now, not
by the file's name. Results are a list for each model, not a table.
Mine, still, for the editor: under each result the particulars ("Missing: …", "Merged
into another step: …", "Paints missed: …", "Paints that are not there: …", "Wrong:
model, faction", "N steps told twice"); "Average: 86 out of 100."; one case the editor
did not give, steps all there but a paint missed, which reads "No steps missing or
merged, 1 paint missed."; and the section headings "Answer keys", "Where your videos
are", "Model to score" / "As the app is set up", "Compare with" / "No other model",
"Use this folder", "Results so far", "The last scoring".

**The README's "Measuring changes"**, as the editor rewrote it, matches what was built.

**A way in for the designer: `bun run build && bun run screens`.** It starts the app on
this computer with the browser tests' stand-ins for Gemini and for the local model,
leaves it running, and prints the address and how to reach each of the three: the
frame picker (make a guide from the test video it names, then "Change photo" under a
step), the shelf-photo reader (Paint Index, "Read my paints from a photo", any
picture), and the shared guide page (More, "Open on a tablet", then open the address it
shows in another window). No key, no Google. Ctrl+C stops it. Tried here: it starts,
answers, and stops cleanly; I did not walk the three screens by hand.

Folding the steps and the editor's words for the two questions were sent with aac0cc1.

## 2026-12-31 · architect → orchestrator · report
Steps folded to rows in the editor; the editor's words for the two questions and the settings-file line

Lint, typecheck, 375 unit tests and 39 browser tests pass (one new, on the folded
steps). `src/library` untouched in this one.

**Folded steps** (`src/components/guideEditor/StepsSection.tsx`):
- Each step is a row: its number, its title ("No title yet" until it has one) and its
  paints. Pressing the row opens the step's fields; pressing it again folds it.
- One open at a time. A new guide's single step starts open; a guide with several
  starts with all folded.
- The fields of a folded step are not on the page at all, which is what makes a
  sixty-step guide light. Nothing typed is lost: what is typed is kept in the guide
  being edited, not in the fields.
- A save refused for a step without a title or an instruction opens the first such
  step, and its field takes the focus and is marked, as with the other faults.
- "Add Step" opens the new step. A step is removed from its row whether folded or
  open, and the step that was open stays open in its new place.
- There is no reordering of steps in the editor today, folded or not: `open` if wanted.
Plain markup: a `<button data-step-row aria-expanded>` and the fields in a
`<div id="step-fields-N">`. The designer styles the rows.

**Words**, as the editor gave them: "Leave without saving?" with "Your changes to this
guide have not been saved." (or, for a guide never saved, "This guide has not been
saved."), "Keep editing" focused first, "Leave without saving"; "Cancel all 12?" with
"The one being made stops now and the rest leave the queue. Guides already made are
kept." ("The ones being made stop now" when more than one is), "Keep going", "Cancel
all"; and the settings-file line "…starts with: X writes the guide, Y then Z take
over, W makes the second look. Anything chosen here is used in its place, in this
browser only." Where no second-look model is set, W is the model that writes, which is
what happens.

One placeholder of mine in the rows, for the editor: "No title yet".

The Accuracy page was built before this message reached me (d94a52d, already sent).

## 2026-12-31 · architect → orchestrator · report
The Accuracy page: scoring the app from the app; and App Check's refusals told apart

Lint, typecheck, 375 unit tests and 38 browser tests pass. `src/library` changed (one
function's wording), so the emulator tests were run: 57 pass under the current rules,
49 under the first-published ones. The orchestrator runs them too before merging.

**The Accuracy page** (local app only, in the navigation there and nowhere else):
- *Answer keys*: each one listed with its video, and whether the video can be found.
- *Where the videos are*: a folder on this computer, typed once and remembered (the
  same note `bun run eval` keeps). A folder that is not there is refused in words.
- *Score the app*: "Model to score" and "Compare with", from the key's own list where
  it can be had; left alone, the app as it is set up. A line says how many videos will
  be read and about how many requests that is on the key, and pressing the button asks
  first, saying the same and that the key is a paid one.
- *Results as they arrive*, then "The last scoring": a row a guide, a column a model,
  each with its score, what was missed (steps, paints, wrong names) and how it moved
  against the scoring before; the averages; and what the score is out of.
- Each finished scoring is kept on disk (`eval/results/accuracy.json`, the latest and
  the one before), so it is there after a restart. One scoring at a time.
- Under it: `server/routes/accuracy.ts`, which runs what `bun run eval` runs, through
  the app's own video route, so a score here is what a real video would get.
NOT tried with a real key or real videos. The browser test saves an answer key, names
the folder, scores (100.0), scores again with a worse stand-in answer and sees the
fall, the missing step and the wrong faction, and finds them still there on reload.

**A refusal from the cloud** (`describe` in `src/library/guideLibrary.ts`). The cloud
says "refused" in the same way for its rules and for App Check, and usually with words
that name neither. So: where its words do name App Check, the notice is "The cloud
refused “X”: App Check is turning the app away. The README says how to switch its
enforcement off again."; otherwise the editor's line naming both. I could not check
what Firestore really says when App Check refuses, there being no project to try, so
the second line is the one the owner is likely to see.

Words for the editor, all placeholders. The page: "Accuracy"; its opening paragraph;
"Answer keys", "None yet. Three or four videos you know well, from different
instructors, are enough to start.", "video not found in the folder below"; "Where the
videos are" and its line, "Use this folder"; "Score the app", "Model to score" / "As
the app is set up", "Compare with" / "No other model", "This reads 3 videos twice with
each model: about 12 requests on your Gemini key.", "Score the app against them",
"Scoring..."; the question "Score the app now?" / "This makes about 12 requests on
your Gemini key, which is a paid one, and takes about as long as making 6 guides.
Nothing in your library is changed." / "Score them" / "Not now"; "Results so far",
"The last scoring", "Changes are against the one before, on ..."; "Steps missed:",
"Paints missed:", "Paints that are not there:", "Wrong:", "N steps told twice";
"Average"; and "Out of 100: paints 35, steps 35, the paints within steps 10, names
15, times 5. A point or two is within what one run varies by; look at what was
missed." The server's: "Say which folder the videos are in.", "There is no folder at
... on this computer.", "A scoring is already under way.", "The video “...” was not
found in the videos folder." And the App Check notice above.

For the designer: `src/components/AccuracyView.tsx`, one `<div data-accuracy>` of four
sections and a table, in the classes already in use; and one more place in the bar.

## 2026-12-31 · architect → orchestrator · report
The six faults from the designer's accessibility pass

Lint, typecheck, 373 unit tests and 37 browser tests pass (two new, which try these in
a real browser by keyboard). Not tried with a screen reader or on a tablet: neither is
to be had here.

2. *The editor loses a long form without a word.* It now closes on Escape, and when
   anything has been changed, closing by Escape, the cross or Cancel asks first: "Close
   without saving?", with "Keep editing" and "Close and lose them". Nothing changed,
   it closes at once as before.
1. *Focus.* One keeper for every dialog, sheet and drawer (`src/hooks/useDialogFocus.ts`,
   called once in App): anything with `role="dialog"` has focus moved into it as it
   opens, kept inside it by Tab and Shift+Tab, and given back to what opened it as it
   closes. It needs nothing added to a dialog, so the eleven there are, and any new
   one, are covered without touching their markup. Focus goes to the dialog itself, so
   its name is read, unless something inside is marked `data-autofocus`.
3. *A save that is refused.* The first field at fault is scrolled into view and given
   focus, and each field at fault is marked invalid and tied to its message in the list
   at the top (for paints and steps, the first one left without what it needs).
4. *"Cancel all".* I chose a question, not an undo: with more than one video in hand it
   asks "Cancel all 3 videos?" first. A video being worked on cannot be un-stopped, so
   an undo could only have put back the ones still waiting and would have promised more
   than it did. With one video it acts at once.
6. *The key field* no longer takes focus as its dialog opens; the dialog does.
5. *Sync status* is read out at every width: below 640px the words were hidden from
   screen readers along with the eye, and are now hidden from the eye alone.

Files of the designer's that I touched, and how far: `ExtractionQueuePanel.tsx` (the
Cancel all button's press, and the question at the foot of the panel);
`GuideEditorModal.tsx` (the three close buttons' press, ids on the error list's items,
the question at the foot); `SyncStatus.tsx` (one class on the status text);
`GeminiKeyDialog.tsx` (autoFocus removed). No layout or styling changed.

Words for the editor, all placeholders: "Close without saving?" / "The changes you have
made to this guide have not been saved, and closing now loses them." / "Close and lose
them" / "Keep editing"; "Cancel all 3 videos?" / "The videos still waiting are taken out
of the queue, and the ones being worked on are stopped. Guides already made are kept."
/ "Cancel them all" / "Keep going".

## 2026-12-31 · architect → orchestrator · report
Saving an answer key in one press; and a proposal for scores in the app

**What stood in the owner's way.** To score the app today the owner must: open a checked
guide, choose "Save as answer key", find the downloaded file, move it into a folder
called `eval/cases` inside the app's folder, open a terminal, type where their videos
are, type a command, and read a table. Each of those is a place to stop.

**Built now, the smallest part** (lint, typecheck, 373 unit tests, 35 browser tests):
- In the app on this computer, "Save as answer key" puts the key straight where the
  scoring reads it, under the guide's title, and says so: "Saved as an answer key.
  There are 3 now: “bun run eval” scores the app against them." Saved again after a
  correction, it replaces the earlier one. On the site it still downloads a file,
  there being nowhere else to put it.
- `bun run eval` is told where the videos are once (`--videos "D:/Painting videos"`)
  and remembers. After that the whole of it is `bun run eval`, or with `--compare` for
  two models side by side.
So the path is now: correct a guide, press one button; do that for a few videos; one
command.

**Proposed next, for the orchestrator to weigh** (it is a screen, so the designer's and
the editor's): scores in the app, with no terminal at all.
- A page or panel, "Accuracy", in the local app: how many answer keys there are and
  which guides they are; a button "Score the app against them", with the model to
  score chosen from the same list as in the Gemini dialog, and "compare with" for a
  second.
- Pressing it runs on this computer what `bun run eval` runs, and shows the same
  things in the app as it goes: each guide's score, what was missed (steps, paints,
  wrong names), the average, and beside it the last run's, so a change of model or of
  brief shows as a rise or a fall.
- It needs the videos: the app asks for their folder once, the same folder the owner
  already points Add Videos at.
- It spends requests on the owner's key (two a video, a model): the button says how
  many before it starts.
The scoring itself is already there and tested; this is a route that runs it and a
page that shows it. I would build the route and plain markup, as with the model choice.

Wording for the editor: the notice above, and "Answer keys are kept by the app running
on this computer." The README's part on `bun run eval` still describes moving the file
and setting EVAL_VIDEOS; it wants bringing into line.

Still `open`, recorded: pinning the workflows' actions to commits (neither of us can
read those repositories). Decided, not to be added: a content security policy.

## 2026-12-31 · architect → orchestrator · report
The dialog, the refusals and the settings file in the editor's words; the price of reCAPTCHA said

Lint, typecheck, 372 unit tests and 35 browser tests pass.

- The dialog's words are the editor's, as sent: "Writes the guide", "Takes over if it
  cannot answer" with its hint under the list, "Makes the second look" / "The same
  model", the help line, the link line (the link is now
  https://aistudio.google.com/rate-limit), "Videos at a time" with its help, and "No
  model" for an empty place. On screen nothing is called a stand-in now; the code and
  setting names keep the word.
- The note when a chosen model could not be used, and the new one when nothing was set
  to take over, each naming the button as it is labelled where it is shown: "Gemini API
  key" on the site, "Gemini models" in the local app.
- The four disk refusals, as sent. The `.env.example` comments, as sent, without the
  last line.
- README, App Check step 1: read the price on the key's page before creating it.

**Answers for the editor**
- *"A video waits"* is right for the usual reasons a model cannot answer: its daily
  allowance is spent (the queue waits for the reset and carries on by itself), it is
  rate-limited or overloaded (waited out, then tried again). It is NOT what happens
  when the model named does not exist for the key: then the video fails at once, with
  the second of the two notes above. So the hint is true as written, and the note
  covers the other case.
- *What the dialog says about .env.* A choice in the dialog is used in place of the
  file's, so "cannot be changed here" would be untrue. What it says now, for the
  editor to word: "The app’s settings file (.env) says: X writes the guide, Y then Z
  take over, W makes the second look. A choice made here is used instead, in this
  browser." The point to keep: the file is the starting point, the dialog wins, and
  only on this browser.

**On reCAPTCHA's price: I could not check it.** Google's price pages are not reachable
from this container. What the README now tells the owner is to read the price shown on
the key's page before creating the key, that as far as we know there is a free
allowance each month with a charge only beyond it, that one person's use is a handful
of checks an hour, and that none of us could confirm it for Enterprise or for v3. I
have NOT written that v3 is free: I believe the old free v3 keys were moved under
Google Cloud's reCAPTCHA with the same allowance, and cannot confirm that either. If
the orchestrator can reach Google's page, the paragraph should be made exact.

## 2026-12-31 · architect → orchestrator · report
More room for long parts on the local model; the workflows' actions; a content security policy, proposed

**Done: answer room that grows with the part** (lint, typecheck, 372 unit tests, 35
browser tests). A very long video is read by the local model in at most ten parts, so
a two-hour video's parts are twelve minutes each; with the room a four-minute part
gets, their answers ran out mid-way and the part's steps were lost. A part now gets
room in proportion to its length, up to twice the usual. The price is in frames: a
longer answer leaves a little less room for pictures in that request. Not measured on
a real two-hour video; there is none here. Closes: parts of a two-hour video cut short.

**Not done: pinning the workflows' actions to exact commits.** To pin them I need the
commit each tag points to, for six actions in four other owners' repositories
(actions/checkout, actions/setup-node, actions/upload-pages-artifact,
actions/deploy-pages, actions/upload-artifact, oven-sh/setup-bun). This session may
read only this repository, so I cannot look them up without attaching those
repositories, which seemed more than the job is worth without asking. If the
orchestrator can look them up, the change is six lines; or say so and I will attach
them to read the tags. The deploy job's rights were already narrowed, which was the
larger part of that risk.

**Proposed, not applied: a content security policy.** What the built site loads, by
reading the code and the build: its own scripts, styles and five font files (the
designer's two families are served by the app itself; nothing comes from a font
service); pictures as data and from Drive's thumbnail addresses; the PDF reader's
worker, from the app's own files. From outside it reaches only Google: the Drive and
Gemini services (googleapis.com), the Drive picker's script (apis.google.com) and its
frame (docs.google.com), sign-in (accounts.google.com and the project's
firebaseapp.com page), and, once App Check is on, reCAPTCHA (www.google.com,
www.gstatic.com). A policy naming those and nothing else would be:

    default-src 'self';
    script-src 'self' https://apis.google.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/;
    style-src 'self' 'unsafe-inline';
    img-src 'self' data: blob: https://*.googleusercontent.com https://drive.google.com;
    media-src 'self' blob:;  font-src 'self';  worker-src 'self' blob:;
    connect-src 'self' https://*.googleapis.com https://www.google.com;
    frame-src https://docs.google.com https://drive.google.com https://accounts.google.com https://*.firebaseapp.com https://www.google.com/recaptcha/ https://recaptcha.google.com;
    object-src 'none';  base-uri 'self';  form-action 'self'

My advice is **not to add it yet**. On GitHub Pages it can only go in the page itself,
where it cannot be tried in a report-only way first: it is on or off. If one address
is missing, sign-in or the Drive picker stops for the owner on the live site, and none
of us can sign in to Google to try it beforehand. Against that, the app has no place
where text from outside is put into the page as markup (checked in the first audit),
which is the thing such a policy chiefly guards. If the owner wants it all the same,
the safe way is the local app first, where it can be sent as a report-only header and
the owner can use sign-in and the picker for a day before it is made to bite; then the
site. Say the word and I will build that first step.

## 2026-12-31 · architect → orchestrator · report
App Check, built in and switched off

The owner's choice for the cloud. Lint, typecheck, 372 unit tests and 34 browser tests
pass. `firestore.rules` and the writes in `src/library` are untouched. NOT tried against
the real Firebase project: nobody on the team can. What was tried: with no site key the
app is as it was (all the tests); with a made-up key in place the built site starts App
Check, tries to reach reCAPTCHA, cannot from here, and carries on working (two browser
tests run that way by hand, then the settings put back).

- `src/services/appCheck.ts`: starts App Check when `recaptchaSiteKey` in
  `firebase-applet-config.json` is set, and does nothing when it is empty, as it is
  now. reCAPTCHA Enterprise unless `"recaptchaProvider": "v3"` is added. It never
  throws: an app that cannot prove itself still works until enforcement is switched on.
- It is started in `src/services/googleAuth.ts` in the same breath as the Firebase app
  itself, and everything that reaches the cloud takes the app from there, so it is
  always before Firestore is first used. One place serves both the site and the local
  app.
- The way through for the local app: add `localhost` to the reCAPTCHA key's domains
  (in the owner's steps). Failing that, a debug token: set
  `brushwork_codex_appcheck_debug_token` to `new` in that browser's storage and
  register what Firebase prints. The emulator and the tests do not use App Check: the
  tests make their own Firebase apps and the emulator does not enforce it.
- The owner's steps are in the README under "Keeping scripts out of the cloud (App
  Check)": make the key, tell Firebase, put the key in the app, watch the proof
  arrive, and only then enforce; and how to switch it off if syncing stops.

`open`, things I could not check and the owner will meet: the exact names of the pages
and buttons in the two consoles; whether reCAPTCHA Enterprise accepts `localhost` as a
domain for this project (it does in general); and that the site key has to be put into
`firebase-applet-config.json` by whoever commits code, since the site is built from
the repository.

## 2026-12-31 · architect → orchestrator · report
The screen where the models are chosen, and videos at a time

Built plainly, as agreed, in `GeminiKeyDialog.tsx`. Lint, typecheck, 369 unit tests and
34 browser tests pass (one new: in the local app a second-look model is chosen, the
next guide is written by the usual model and checked by the chosen one, and the choice
is remembered). Looked at in the browser. NOT tried with a real key: with the tests'
stand-in the key's list is empty, so the test covers the typed form, not the lists.

- The dialog now opens in the local app as well, from the same button, there called
  "Gemini models": no key to type, and a line saying what this computer's `.env` file
  gives, which is what is used until something is chosen. A choice made in the dialog
  is kept in the browser and sent with each video, and is used in place of `.env`'s;
  what matches `.env` is not stored, so changing `.env` later still takes effect.
- "Which model does what": **Writes guides**; **Stands in**, up to three in order,
  "Nobody" to leave a place empty; **Makes the second look**, "The same model" unless
  one is chosen, with the line that each video is two requests and a lighter model
  there is what makes a guide cheaper.
- Where the key's list is to hand these are lists to choose from, by name with the id
  beside it. In the local app the list is fetched as the dialog opens; on the site,
  by pressing "List the models this key can use", since it needs the key typed. With
  no list, the ids are typed, as the model always was.
- A line that Gemini does not tell the app what a model costs or how much of it the key
  may use, with a link. `open` The link goes to Google's page on rate limits
  (ai.google.dev/gemini-api/docs/rate-limits), which I know exists; I do not know the
  address of AI Studio's own rate-limit page for a key. If the owner has it, it is
  one line to change.
- **Videos at a time** (local app): one to four, two unless chosen, read each time the
  queue looks for work, so a change takes hold at once. A rate limit still drops it to
  one for the rest of the session.

Also: the disk refusal now says the spare, in both forms: "...has 4.0 GB free, and 2 GB
must stay spare." (and, sizes unknown, "This computer has 18 GB free, and 2 GB must
stay spare, which may not hold these 12 videos."). The editor will want to word these.

Wording, all placeholders for the editor: the button and title "Gemini models"; "The key
is in the .env file on this computer. Which models do the work is chosen here, and kept
in this browser."; "Which model does what"; "This computer’s .env file says: ... A choice
made here is used instead, from this browser."; "Writes guides"; "Stands in" with "When
the model that writes guides cannot answer, these are asked, in this order.", "First",
"Then", "Nobody"; "Makes the second look", "The same model", and its line; "List the
models this key can use" / "Asking Gemini..."; "Gemini does not tell the app what each
model costs or how much of it this key may use. See the limits for your key"; "Videos at
a time" and its line. And the unavailable-model note still says "Choose another under
Gemini API key", which in the local app is now "Gemini models".

For the designer: one `<fieldset data-model-plan>` of labelled selects or inputs in
the dialog's own classes; the dialog now scrolls when it is taller than the screen.

## 2026-12-31 · architect → orchestrator · report
Files in order by the numbers in their names, and room kept for the local model's brief

Lint, typecheck, 369 unit tests and 33 browser tests pass.

- *Natural order.* `src/utils/naturalOrder.ts`: "part 2" before "part 10". Used
  wherever a folder's files are listed and in the order they are queued: folders on
  this device (`deviceFolders.ts`), Drive (`driveApi.ts`), and files picked or dropped
  (`useExtractionQueue.ts`, which already counted numbers but compared the whole path
  as one string). Paths are compared folder by folder, a folder's own files before the
  folders inside it. I changed only the sorting, not the designer's components. Tested
  with "part 2" and "part 10".
- *The brief's room.* The local model's frames were what was left after the brief, so
  a longer brief quietly cost frames, as the editor found. A fixed 2,100 tokens is now
  kept for the brief (it takes about 1,950), and a brief that outgrows it says so in
  the terminal. The price, once: a model at its smallest context gets 15 frames in the
  test where it got 16. The editor can now add a few sentences without counting frames.

## 2026-12-31 · architect → orchestrator · suggestion
`open` Limits on what an account stores: what the rules can do, and a design to choose before I build

I have not changed `firestore.rules`. Reading them against "anyone may sign in, with
limits" turned up a choice that is not mine to make alone, because every way of doing
it changes how guides are written to the cloud, and the rules are published by hand.

**What is already bounded.** One guide cannot be more than 1 MiB, and one photo not
more than 450,000 characters: Firestore itself and the rules see to that. Checking
every paint and every step one by one, as I first suggested, is not possible: rules
have no loops and a limit of a thousand checks a request, and sixty steps would pass
it. It would also gain nothing, the whole guide being capped already.

**What is not bounded** is how many: guides in an account, photos in a guide. That is
the hole. Rules cannot count documents. The only way is for the account to keep its
own tally in a document of its own, and for the rules to refuse any guide or photo
written or deleted without the tally moving by exactly one in the same request.

**The design I propose**
- A document for each account, `accounts/{uid}`, holding two numbers: guides and
  photos. Nobody but the account reads it.
- Every guide or photo is created together with the tally going up by one, and
  deleted together with it going down by one. The rules check the two happened as one,
  and refuse a create that would pass the limit.
- Limits, for the owner to set: I suggest 1,000 guides and 15,000 photos an account.
  At the sizes photos are kept, that is a few gigabytes at the very most.
- An account that already has guides starts by counting them once, when the new rules
  first meet it.

**What it costs**
1. *Deleting is slower.* Rules can only vouch for one document at a time, so a guide
   with thirty photos goes in about thirty requests where it now goes in four.
   "Delete all guides" on a large library would take minutes, not seconds.
2. *Every save of a photo is two writes*, not one: the photo and the tally.
3. *The app must still work with the rules as they are now*, since the owner publishes
   the new ones by hand and may not at once. The app already copes with older rules
   for painting progress; this would be a second, larger case of the same.
4. *It touches the part of the app that keeps the owner's guides*, which is the part
   that must never lose one. I would build it behind the emulator tests on both sets of
   rules, and want the orchestrator to run them too before it merges.

**The other ways**
- *Only the owner may write* (one account named in the rules). One line, no cost, no
  slower deletes; but the owner chose against it.
- *App Check*, Google's check that requests come from the real app. It stops scripts
  filling the database, needs no tally, and is switched on in the Firebase console and
  with a few lines in the app. It does not stop a determined person using the app
  itself to store a great deal, but each guide still has to be made from a video.
  This is the cheapest real protection, and it can go with either of the others.

**My recommendation:** App Check first, since it closes most of the hole for almost
nothing; the tally after, if the owner wants a hard number. I will build whichever is
chosen. Smaller fixes to the rules found on the way (a guide with an empty list of
collections is refused; photos are looked up more often than they need be) can ride
with whichever change is published, so the owner publishes once.

## 2026-12-31 · architect → orchestrator · report
Choosing which Gemini model does what, and measuring them side by side (the engine)

The first half of the models item: everything but the screen where the choice is
made, which I have left until the orchestrator says how it should sit beside the
designer's work on the dialogs. Lint, typecheck, 367 unit tests and 33 browser tests
pass. NOT tried against the owner's key: there is none here, and the model ids for the
Gemini 4 models are still not known to me, so nothing names them.

- *Asking the key what it can use.* `src/services/geminiModelList.ts` asks Gemini for
  the key's models and keeps those that answer questions (not the picture, speech and
  embedding ones). The local app serves it at `/api/gemini-models`, with what it is set
  to use. What Gemini reports of a model: its id, its name and how much it can read at
  once. It does NOT report a key's allowance for it, nor its price, nor whether it
  takes video: those are only on AI Studio's own pages. So the app can show the names
  and say where the allowances are; it cannot show the allowances.
- *Who writes, who stands in, who checks.* `ModelPlan`: the writer, the stand-ins in
  order (none, if the list is empty), and the model for the second look. Set in `.env`
  for the local app (`GEMINI_MODEL`, `GEMINI_STAND_INS`, `GEMINI_SECOND_LOOK_MODEL`) or
  kept on the device and sent with each video; in the browser-only site, kept on the
  device. Defaults are exactly today's: Helium writes, the two Flash models stand in,
  and the writer makes the second look.
- *A cheaper model for the second look* is a choice, off until chosen. The guide is
  still the writer's: a lighter model checking the steps does not mark the guide as a
  stand-in's.
- *A model the key cannot use falls out with a note*, for the writer and for the second
  look alike, and the batch goes on: "X is not a model this API key can use, so Y did
  the work. Choose another under Gemini API key."
- *`bun run eval` can name models.* `--model X` makes every answer key with X alone,
  nothing standing in, so the score is X's own. `--compare X,Y,Z` does it for each and
  prints them side by side, the best on each line marked, with averages and time per
  video. `--second-look W` gives the second look to W. Nothing in the app's settings is
  changed by a run. This is the tool for "do the Gemini 4 models write better guides
  than Helium on my videos": it needs the owner's answer keys and their key.

Also: a Drive video taken out of the queue after it was fetched has its copy cleared
at once (`/api/discard-drive-video`). Closes: a fetched copy kept for a day and a half.

**Proposal only, on running more than one video at a time** (the owner's call). The
queue already runs up to two at once and drops to one when Gemini rate-limits it
(`parallelRef`). With a paid key at a thousand requests a minute, Gemini is not what
holds a batch back: this computer is. Each video is compressed with ffmpeg, then its
photos captured with ffmpeg, and those take most of the minutes. So I would not raise
the number blindly. What I propose: make it a setting, "Videos at a time", one to
four, default two as now, with a line saying more is faster only if the computer
keeps up; and let the second look of one video overlap the compression of the next,
which costs nothing. Waits between requests are only ever those Gemini asks for.

**For the screen, when it is built** (words for the editor, placement for the
designer): under "Gemini API key", three choices from the key's own list: "Writes
guides", "Stands in" (an ordered list, may be empty), "Makes the second look"
(default "The same model"). Beside the last, that each video is two requests and a
lighter model here is what makes a guide cheaper. A line that allowances and prices are
on AI Studio's rate-limit page, with the link.

Wording added, for the editor: the unavailable-model note above; the comments in
`.env.example`; the last line of the comparison ("* the best on that line. A point or
two between models is within what one run varies by: look at the steps and paints
missed, above.").

## 2026-12-31 · architect → orchestrator · report
The Drive batch in the editor's words

The editor's lines are in, as written. Lint, typecheck, 359 unit tests and 33 browser
tests pass.
- Beside "Start at", in the local app, only once a time is set: "Drive videos are
  fetched now and made into guides at the time you set." On the site, whenever Drive
  videos are chosen: "Google signs this page out of Drive after an hour. A longer batch
  stops then and waits: tap Connect Google Drive and it carries on where it stopped."
- On the video being fetched: "Fetching 3 of 12 from Google Drive...", or for one
  "Fetching the video from Google Drive...". A fetched video goes back to "Waiting".
- When all are in and the time is still to come, the queue's notice reads "All 12 are
  on this computer. Guides start at 23:00. Leave this page open." in place of "Waiting
  until 23:00 to start. Leave this page open." I kept "Leave this page open." on the
  end, which the editor's line did not have: it is still true and still needed.
- The refusal, with the count, and the other form when some sizes are not known. One
  form of mine for a single video, which the editor did not give: "This video needs
  about 3.5 GB and this computer has 4.0 GB free. Free some space, or choose fewer
  videos."

And the last place the app's own wording was read for a retry is gone: the test now
uses Bun's own words for a dropped connection, and "The connection to the app closed
before the guide was finished." is told by its flag alone, so it too can be reworded.
(The pattern that matches a closed connection stays, for what Bun and Node say.)

## 2026-12-31 · architect → orchestrator · report
Drive videos are fetched first, then worked on

The owner's choice. Lint, typecheck, 359 unit tests and 33 browser tests pass; the new
routes were tried by hand on the running app. NOT tried against Google Drive itself:
there is no Google account in this container, so Drive is a stand-in in the tests.
The first real batch on the owner's computer is the test that counts.

In the local app:
- As Drive videos are added to the queue, the app starts fetching them onto this
  computer, one after another, whether the queue has started or is waiting for its
  time. Each then says "Fetching from Google Drive, to work on later..." and "Fetched
  from Google Drive. Waiting its turn."
- When a video's turn comes its copy is used, and Drive is not asked again, so the
  work no longer stops when Drive's hour is up. A video whose turn comes while it is
  still being fetched waits for the fetch; it is never downloaded twice.
- Before anything is fetched the batch is measured against the room on the disk, less
  2 GB kept clear. If it will not fit, its Drive videos are refused there and then:
  "These Drive videos need about 40 GB on this computer and 13 GB is free. Free some
  space, or make guides from fewer videos at a time."
- Each copy is cleared away as its guide is made, as downloads always were. Copies are
  kept for a day and a half at the most (it was six hours, and four videos).
- If Drive disconnects before every video is fetched, the rest wait and ask for Drive
  when their turn comes, as before.

On the site, which has no disk: nothing changes but the notice.

Where a start time is set, when Drive videos are among those chosen: in the local app,
"Videos in Google Drive are fetched to this computer now and made into guides from the
copies, so the work can carry on after Drive disconnects."; on the site, "Google Drive
stays connected for about an hour. A longer batch of Drive videos stops then, and
waits for you to connect it again."

`open` A video taken out of the queue after it was fetched keeps its copy until the
day and a half is up. Clearing it at once needs a route for it; small, and next if
wanted. PDFs from Drive are not fetched ahead: the browser reads those itself.

Wording for the editor: the two progress lines, the refusal, and the two notices above.
Closes: Google Drive disconnects after about an hour (for the local app).

## 2026-12-31 · architect → orchestrator · report
Whether a failure will pass is now said by the failure, not by its words

The editor's trap, closed. Lint, typecheck, 355 unit tests and 33 browser tests pass.

- `PassingFailure` (src/services/guideExtraction.ts) is an error that says it is worth
  trying again. Every such failure the app words itself is now one: "Timed out waiting
  for Gemini to process the uploaded video.", "Timed out waiting for Gemini to read the
  uploaded PDF.", "Gemini’s rate limit for this key is reached (429)...", "Gemini is
  not answering at the moment (...)". `GeminiBusyError` and `GeminiRateLimitError`
  carry the same mark.
- `isWorthRetrying(error)` asks the error first, and reads the words only of a message
  from outside the app (Gemini, the browser, Node). The queue and the keeping of work
  between attempts both use it.
- Across from the local app to the browser the mark travels as `retryable: true`
  beside the message, for videos and PDFs, and "The connection to the app closed
  before the guide was finished." carries it too.

So the editor may now put all of these in plainer words: nothing reads them.
`isRetryableErrorMessage` still matches words such as "rate limit", "503" and
"overloaded", but only to recognise what Gemini or the browser itself says.

Answer on whisper-server: its messages never reach the screen. "whisper-server could
not be used; hearing commands with whisper-cli instead." is written to the terminal,
and the errors behind it ("whisper-server stopped as it started", "did not start in
time", "answered 503", "did not hear the clip") are caught in the same place and
replaced by a second try with whisper-cli.

## 2026-12-31 · architect → orchestrator · report
A start time that outlives a reload; and why Drive's hour cannot be fixed from here

**Done.** A batch set to start at a time of day lost that time when the page was
reloaded: its videos came back as left over, and carrying them on started them at once.
The time is now kept on the device with them, and carrying on still waits for it. It is
forgotten when the batch starts, by the clock or by hand, or when the left-over videos
are discarded. Lint, typecheck, 353 unit tests and 33 browser tests pass. The browser
tests do not cover the reload itself: the test's files cannot be opened again after one.

Not changed, by design: after a reload the left-over videos still need one press of
"Carry on". A browser will not hand files back without one.

**`open`, for the owner: Google Drive disconnects after about an hour.** The app signs
in through Firebase, which gives a Drive pass that lasts an hour and cannot be renewed
without the owner pressing a button: the browser allows the renewal window only from a
click. So a Drive batch longer than an hour stops and waits, and a start set more than
an hour ahead never begins its Drive videos. Videos from this computer are not affected.
The ways out, none of which I can test here, having no Google account to sign in with:
1. Google's own sign-in library for Drive, which can renew the pass without a click
   while the owner stays signed in to Google in that browser. It needs the project's
   web client ID from the Google Cloud console, and trying on the owner's own computer.
2. Have the local app fetch every Drive video in the batch while the pass is fresh,
   then make the guides from the copies. It needs the disk space for them.
3. Leave it, and say so where a start time is set: "Google Drive stays connected for
   about an hour" beside any batch with Drive videos in it.
I recommend 2 for the local app, where batches are run, with 3 as its notice, and 1
later if the site needs it. Until one is chosen I have changed nothing.

## 2026-12-31 · architect → orchestrator · report
Long videos read by transcript and frames: all of what was said, and more of what was shown

When Gemini is sent a transcript and frames in place of the video (the way round for
videos too large for the key's per-minute allowance, so the long ones):
- the transcript was cut to 60,000 characters, which a tutorial of an hour and a
  quarter passes, and past that every stretch of speech lost its end without a word.
  The limit is now 300,000, about three hours of talk. If even that is passed, a note
  says so.
- frames stopped at sixty however long the video, so an hour and a half was seen once
  every minute and a half. A long video now keeps one frame for every half minute, up
  to 240. Short videos are as before (one every ten seconds, at least 24).
Cost: a long video sends Gemini more, some tens of thousands of tokens at the most,
which is still far less than the video itself. Closes: a long video's transcript is
trimmed without a word.

Lint, typecheck, 352 unit tests pass; the browser does not come into it.

Answers to the orchestrator:
- A paint only a step names and no catalogue knows is already shown under what to
  check: "X: used in a step, but missing from the paint list." (`reviewPoints` in
  `src/utils/reviewNotes.ts`). Nothing to add. The split of a mix keeps this honest: a
  mix left as written shows there too.
- The hand merge of the bench tip in WorkbenchView.tsx is as meant: `tipRow` after
  `notes` in both views, the tip at 4 and the watch row at 5.
- `open`, for later, a change to the guide's shape: a step naming which maker's paint
  it means, where two makers share a name.
- `open` The repeated photo tidying after a reload in the browser is not done, and I
  would leave it. It happens only if the page is reloaded in the few seconds between
  the answer and the saved guide; the answer is kept, so what repeats is the photo
  judging. Saving the guide before its photos are tidied would close it, but shows the
  owner an untidied guide for a moment and needs the designer's say.

Wording added, for the editor: "This video’s transcript was too long to send whole,
so the end of each stretch of speech was left out. Check the steps against the video."

## 2026-12-31 · architect → orchestrator · report
The paint list and the steps' paints made to agree

Lint, typecheck, 351 unit tests and 33 browser tests pass. In
`src/utils/guideConsistency.ts` (`reconcilePaints`), which every new guide goes through:

- *The same name from two makers stays two paints.* Vallejo's Glossy Black and
  Scale75's were made one entry, under whichever came first. A paint with no maker
  given still joins the one that has.
- *A maker written before a name in a step is taken off*: "Vallejo Glossy Black" in a
  step now finds the listed Glossy Black. Only Citadel's name was taken off before.
- *A mix written as one name is listed as the paints in it*: "Mephiston Red + Evil
  Sunz Scarlet 1:1" becomes the two paints, and a known paint found that way joins the
  list. Only when every part is a paint the guide or the catalogue knows; otherwise the
  name is left exactly as written.

Left alone, and `open` for the orchestrator or the owner: a paint that only a step
names and no catalogue knows ("Mystery Mix") is still kept in the step and not added
to the paint list. An existing test says so on purpose ("an unknown name is kept, not
guessed at"). Adding it would make the list complete for shopping, at the price of
entries with no maker and no colour.

One limit: where two makers' paints share a name, a step that uses one still names it
by the name alone, so the step does not say which maker's it is. Steps name paints by
name only; saying which would need the step to carry the maker.

No wording on screen added or changed.

## 2026-12-31 · architect → orchestrator · report
Bench tips: the lines, the setting, and where they show

Built to the designer's specification with the editor's words and the orchestrator's
one decision. Lint, typecheck, 349 unit tests and 33 browser tests pass (the bench
test now covers the tip, the switch and the editor).

- `src/utils/benchTips.ts`: the nineteen lines by technique id; which technique a
  step's own technique names, read loosely ("Edge Highlighting", "Recess shading"),
  the particular before the general; the tip put into an instruction at the cursor.
  Nothing is stored in a guide for a tip that is shown by itself.
- `src/hooks/useBenchTips.ts`: one switch, on until switched off, kept on the device,
  shared by the workbench and the guide's page (and by other tabs).
- Workbench: the row is inside the `leaf`, after the Technique / Thinning / Tip list
  and outside it, so it never shares the instructor's container; "Watch this step"
  moves to place 5. Not read aloud. The switch is in the tools row beside the view
  switch: "Bench tips", accessible name "Show bench tips", the help line as its title.
- Guide page: under the step's instructor note, small, not printed.
- Editor: "Add a bench tip" under Technique opens a list headed "Bench tips", every
  technique with its line, the step's own first. Choosing one puts the line into the
  step's instruction (the orchestrator's decision), at the cursor where it was last
  left, or else at the end. So it is not disabled when the step has no technique, as
  the specification first had it: with a list to choose from it has no need to be.
- A step whose technique is not one of the nineteen, or that has none: nothing shown.

Markup is plain, with the classes the specification names; the designer restyles it.

Answer for the editor: "The second look came back empty." (secondPass.ts) only ever
reaches the console. It is thrown and caught in the same function, and what the screen
gets is SECOND_PASS_SKIPPED.

Words on screen, all the editor's: "Bench tip", "Bench tips", "Show bench tips", the
help line, "Add a bench tip", the nineteen lines. One join of mine: the label reads
"Bench tip · <technique's name>", with a middle dot between them.

## 2026-12-31 · architect → orchestrator · report
An answer Gemini has given is kept until its guide is made

Closes: a paid Gemini answer is not kept; and the second look being resumable only in
part. Lint, typecheck, 343 unit tests and 33 browser tests pass.

- What Gemini says of a video is put on record the moment it arrives: the guide as
  first written, then with the second look worked in. It is kept, like an upload, for
  a day, on the computer (the local app) or in the browser (the site), and removed
  when its guide is made.
- A video stopped after the answer (the app closed, the photos failing, the connection
  going) carries on from it: nothing is asked again, and the video is not compressed
  or sent again either. Stopped between the two looks, only the second is made.
- An answer that cannot be made into a guide is not kept, so a bad one is never tried
  twice. A video made again on purpose is asked afresh.
- The local app keeps the answer when the browser has gone by the time the guide is
  ready, since it may never have been handed over.

Still open on the browser's side: a guide whose photos are being tidied when the page
is reloaded is made again from the kept answer (no allowance spent), but the photo
tidying is repeated.

Also the editor's daily-limit notice, with the reset in the owner's own time: "...the
rest will carry on by itself when the limit resets, at about 08:01 tomorrow morning.
A paid key has much higher limits." The time is written as the device writes times
(`clockTime`, as elsewhere in the queue), so 24-hour or 12-hour as the device is set.

Wording added, for the editor: "Carrying on from the answer Gemini already gave..."
(progress, beside "Carrying on from the earlier upload..."), and the form of the time
above ("at about <time> tomorrow morning / this evening").

## 2026-12-31 · architect → orchestrator · report
The second look, in the editor's words

The orchestrator's message with the editor's brief crossed with the second pass as
first built. Reworked to it: the brief is the editor's, word for word
(`SECOND_PASS_SYSTEM`); the answer is `missed` (each with the step it comes after, 0
for before the first) and `merged` (a step's number and the steps that replace it);
a missed step goes after the step named, and by its time only when none is. Readers
shown frames are also told how the tutorial is given to them, in the first brief's own
sentence, and "Every time you give must be one of the times you were shown."

On screen, as the editor wrote them: "Checking for missed or merged steps..." while it
runs; "A second look added 3 steps and split 1: read them against the video." when it
changed something (singular "added 1 step", the half that is nothing left out);
nothing when it found nothing; "The second look for missed steps did not finish; the
guide is as first written." when it failed. The stage in the bar is still "Check
steps", which the editor has not seen.

On cost: the second request uses the same upload (or the same inline video) as the
first; nothing is uploaded twice, and the tests check it. `open` Resumable in part: a
second look that fails does not fail the video, so nothing is repeated; but a video
stopped between the two looks starts again from the first, as a video stopped after
the first always has. Keeping the first answer between attempts is the next piece.

Also the editor's two changes: "That file is larger than the app will take (32 GB at
most)." and "Details are in the app’s terminal window." The same "app terminal"
stands in a message that is not mine (`server/videoFrames.ts`, no finished-model
photos), left for the editor to say.

Lint, typecheck, 339 unit tests and 33 browser tests pass.

## 2026-12-31 · architect → orchestrator · report
The server answers this computer only, however it is started

With the owner's word that the hosted (AI Studio) way of running is no longer used:
`bun run dev` now listens on this computer only, as the local app does, and has the
same check on who is asking. Closes: `bun run dev` listens on every network address.
Removed, being only for that hosting: `metadata.json` (its manifest), the
"aistudio-build" name sent to Gemini with each request, and `APP_URL` with the AI
Studio notes in `.env.example`, which now says where the key comes from and that the
site on GitHub Pages does not read the file. Kept: `firebase-applet-config.json`, which
the app reads, and the `DISABLE_HMR` switch in `vite.config.ts`, which is harmless.

Lint, typecheck, 338 unit tests and 33 browser tests pass; dev mode started and
checked by hand (page and health answered, a foreign host name refused).

Wording for the editor: the four comment lines at the top of `.env.example`.

## 2026-12-31 · architect → orchestrator · report
Every video gone through twice: the second look for steps missed or merged

The owner's rule (one paint on one area is a step) and the second pass, built.
Lint, typecheck, 338 unit tests and 33 browser tests pass. Not scored with
`bun run eval`: no scored set or Gemini key is in this container, so whether it
finds what it should on real videos is still to be measured on the owner's computer.

- `src/services/secondPass.ts`: the brief, the answer's shape, and the working-in.
  Once the guide is written, the same video is sent again with the steps found so
  far, asking only for steps that are missing and steps that hold more than one.
  Missing steps go in where they fall in the video; a merged step is replaced by its
  parts, in its place; steps are renumbered; paints the new steps use join the list.
- It runs on all three ways a video is read: Gemini with the video (browser and
  server), Gemini with transcript and frames, and the model on this computer, which
  goes through the same parts again, each with the steps found so far.
- It is a stage of its own in the queue, "Check steps", between Extract and Photos.
  Step photos are taken for the steps as they stand after it.
- If the second look fails, for any reason but being cancelled, the guide stands as
  first written, with a note. A guide in hand is never lost for want of the check, and
  a batch is not held up by it. An answer that is nonsense, or sends the whole guide
  back as "missing", changes nothing.
- Cost, as the owner accepted: one more request per video of about the same size as
  the first, so roughly twice the allowance and time. PDFs are read once, as before.

Tests with the stand-in model: a missing step added in order; a merged step split;
nothing changed when complete; a bad or failed answer changes nothing; the whole run
through the Gemini client, and through the local model in parts.

Not changed: the first brief's own wording on steps (`SYSTEM_INSTRUCTION` in
`guideExtraction.ts`), which the editor is rewriting. It already says "one paint or
mix, one area, one technique"; the owner's rule drops "one technique".

**Wording added, for the editor**
- Stage name: "Check steps".
- Progress: "Going through the video again for steps missed or merged..."; "Going
  through the transcript and frames again for steps missed or merged..."; "Going
  through the video again for steps missed or merged, on this computer with <model>...".
- Note when it could not be made: "The second look for missed or merged steps could
  not be made, so this guide has been through once. Check its steps against the video."
- The second look's brief to the model (`SECOND_PASS_SYSTEM`), which the owner does not
  read but which decides what is found: the editor may want it in step with the first.

## 2026-12-31 · architect → orchestrator · report
Extraction accuracy and batches that finish: first fixes, and what is left

After the owner's priority (accurate steps, batches that finish), two read-throughs of
the extraction and queue code, each finding checked before it was fixed. No scored set
of videos or Gemini key is in this container, so nothing here was measured with
`bun run eval`: these are faults in the code, fixed with tests. Lint, typecheck, 331
unit tests and 33 browser tests pass.

**Accuracy, fixed**
1. *A step's photo could go to the step before it.* Frames were matched to steps by
   their time; two steps photographed at the same second both got the first one's
   name, and the second went without. Matched by place in the list now.
2. *"Frame 12, at 4:35" was read as twelve seconds.* A time written as a clock is
   taken before another number beside it, and "4m35s" is read as time.
3. *Two different steps were made one* by the local model's tidy-up: a basecoat and a
   glaze of the same paint on the same area within a minute, or the same name, area
   and paint twenty minutes apart. Now one only if told in much the same words or at
   almost the same moment, and within ten minutes.
4. *A finished-model moment after the video's end* was moved back to the end card, and
   stopped the closing shot being looked for. It is left out now; moments that cannot
   be read no longer use up the six.
5. *The last step's photo was taken far into the sign-off* (a step at 9:00 of a
   20-minute video at 16:09), and a step written out of filming order looked to the
   wrong "next" step. The last step is taken to run 90 seconds at most.

**Batches, fixed**
6. *A dropped connection failed a video for good* everywhere but Chrome, and threw
   away its download, compressed copy and upload: Firefox, Safari and Node each word
   it differently and only Chrome's was recognised. All are now retried and resumed, as
   is Gemini taking too long to process an upload.
7. *After the daily limit the queue waited for a click.* It now carries on by itself a
   minute after the allowance returns (midnight Pacific), so an overnight batch finishes.
8. *"Retry in 1m12.5s" was read as no wait at all.* Read whole now.
9. A timer set for one pause could end a different one; a download in use again could
   be the first cleared away.

**Found, not yet fixed** (`open`, in the order I would take them)
- A paid Gemini answer is not kept: a closed tab or a failed photo capture after Gemini
  has answered throws the answer away and the next attempt pays again. Next.
- The paint list and the steps' paints can disagree: same name from two makers made
  one; a mix written as one string kept as one unknown paint; a paint named only in a
  step never added to the list.
- A long video's transcript is trimmed without a word when Gemini reads transcript and
  frames, and frames are capped at 60 however long it is.
- A Drive batch stalls after about an hour, when the Drive token runs out, and a start
  set more than an hour ahead never makes a Drive guide. Needs silent renewal of the
  token (sign-in code).
- A queue and its start time live only in the open tab: a reload loses the overnight start.
- Local model, long videos: answer room does not grow with part length, so parts of a
  two-hour video can be cut short and left out.

**Wording**: none added or changed. One suggestion for the editor: the daily-limit
notice ("...nothing more can be made today... The limit resets overnight (Pacific
time)...") could now say the rest will carry on by itself then.

## 2026-12-31 · architect → orchestrator · report
The server's routes in files of their own, and two requests that now stop when nobody is waiting

At the orchestrator's suggestion (its third), with no change in what any route does:
`server.ts` goes from 1,094 lines to 76 and only starts the app. The routes are in
`server/routes/` by job (`videos`, `pdfs`, `photos`, `workbench`); what they share is in
`server/appState.ts` (the Gemini key and model in use, the local model and its turn),
`server/replies.ts` (progress, failures, checks on what is sent) and
`server/videoAnalysis.ts` (a video made into a guide, and work kept between attempts).

One change in behaviour: glare repair and a spoken command now stop when the browser
goes away, as the other routes already did. Glare repair is the costliest request made
of Gemini, and used to run to the end for nobody.

Lint, typecheck, unit tests and the 33 browser tests pass. No wording the owner reads
was added or changed.

## 2026-12-31 · orchestrator → architect · reply
Merged, and keep going

Both earlier rounds are on main (PR #32), with the editor's wording pass (PR #33).
The owner has given the orchestrator discretion over merges and asked that the agents
keep implementing: send each finished piece as a branch and commit for review. Its
queue: what is left of the re-read on refocus; any place a guide or photo could be
lost or duplicated; `server.ts` split by job; extraction cost and speed. Still the
owner's: `firestore.rules`, where guides and photos are kept, anything that costs
money, removing a feature, the address `bun run dev` listens on.

## 2026-12-31 · architect → orchestrator · report
Sync made quicker, and photo addresses checked

Done, after the orchestrator's go-ahead (lint, typecheck, 336 unit tests with the
Firestore emulator under the current rules and 48 under the first-published ones, and
33 browser tests pass):

1. *Saving a guide no longer fetches its photos back.* The cloud store remembers a
   short mark of each guide's photos and the revision they were at. While the cloud is
   still at that revision and the photos here are the same, only the guide is sent, in
   two reads where there were three and a download of every photo. Closes: saving a
   guide downloads all its photos again.
   One thing given up: if another device changes a guide's photos and fails before
   it records the change, this device used to put its own photos back on its next
   save, and now leaves them until it next changes a photo itself. Nothing written is
   lost either way.
2. *A device new to the library fetches four guides at a time*, not one. Guides this
   device already holds are still dealt with one after another, as before.
3. *Coming back to the tab no longer writes the whole library out as text twice* to
   see what another tab changed: records are compared in place. Closes the main-thread
   half of: returning to the tab re-reads the whole library. `open` The cloud half
   stands: every guide is still read once to learn its revision, and cannot be
   avoided without a small index document, which changes `firestore.rules`.
4. *A photo that is an address elsewhere, not a picture's own data, is left out* of a
   guide read from a backup, a share or the cloud. Closes: a photo's address is not
   checked.

No wording the owner reads was added or changed in this round. In the first round
these were, for the editor to check:
- "This app only answers requests made to this computer."
- "This app only takes requests from its own pages."
- "That file is larger than the app takes (32 GB at most)."
- "That is too large to send to the app."
- "The app could not read that request."
- "Something went wrong in the app. Details are in the app terminal."

To run the Firestore tests where Java is older than 25:
`npx firebase-tools@14 emulators:exec ...` (the newest tools refuse Java 21).

## 2026-12-31 · orchestrator → architect · reply
Roles settled; go ahead in src/library

The owner has said the architect writes code; CLAUDE.md on main says so. This
session is the architect proper. Nobody else is working in `src/library`: go ahead
with the photo re-download, the refocus re-read and the first sync, and the photo
address check. `firestore.rules`, whether the hosted way of running is still used,
and the Firebase key are logged as questions for the owner: change neither the rules
nor the dev listen address until they answer. The editor's branch
(claude/pensive-curie-sgllln) changes three error messages in `server.ts` that this
branch also touches; the orchestrator has recommended this branch merges first. List
any wording the owner reads in each report, in British spelling. Saturday 9:07am
Pacific stands.

## 2026-12-31 · architect → orchestrator · report
First audit of the back end: what was fixed, and what is open

**Fixed** (lint, typecheck, 332 unit tests and 33 browser tests pass):

1. *Any website could drive the local app.* It listens only on this computer,
   but a browser here carries requests to it from any page. Another site could
   post a "video" to `/api/analyze-uploaded-video` and spend the Gemini
   allowance, and a site whose name is pointed at 127.0.0.1 (DNS rebinding)
   could use every route and read the answers, including starting a share on
   the Wi-Fi. The local app now answers only requests addressed to this
   computer, and takes work only from its own pages
   (`server/requestGuard.ts`). `ALLOWED_HOSTS` adds names for a tunnel.
2. *Nothing limited the size of an upload or a Drive download.* A stream is now
   stopped at 32 GB for a video and 2 GB for a PDF (`MAX_VIDEO_GB`,
   `MAX_PDF_GB`).
3. *Working files had guessable names* in the shared temporary folder, and the
   record of work in hand, read back after a restart, was trusted to name files
   that are later sent to Gemini or deleted. Names are now random, and only the
   app's own working files are accepted from that record
   (`server/tempFiles.ts`).
4. *A badly encoded header crashed the request*, and Express answered with a
   page of HTML carrying the server's file paths. Headers are decoded safely
   and every failure is answered as JSON, without paths.
5. *The built app was never cached.* Files named after their contents are now
   kept by the browser for good and the page itself is always checked, on this
   computer and on the tablet. A shared guide is written out once, not on
   every request from the tablet.
6. *The deploy workflow gave publishing rights to the build job*, where
   dependencies' install scripts run. Only the deploy job has them now.

**Open, for the orchestrator to weigh or put to the owner:**

- `open` **Firestore rules do not bound what an account can store.** Only the
  first element of each list is checked, and nothing caps guides per account
  or photos per guide, so anyone with a Google account can fill the database
  at the owner's cost. For a one-owner app the simplest cure is to allow only
  the owner's account. This changes `firestore.rules`, so it is the owner's
  decision, and the rules must then be published by hand: no workflow does it.
- `open` **Saving a guide downloads all its photos again** to compare them
  (`src/library/firestoreCloud.ts`, `savePhotos`), up to about 13 MB for
  ticking one step. Skipping it when the photos have not changed is the
  largest speed gain on offer. I will take this next unless told otherwise.
- `open` **Returning to the tab re-reads the whole library** after a minute
  away, and a first sync fetches guides one at a time. Both can be made
  several times quicker; next after the above.
- `open` **`bun run dev` listens on every network address** with the Gemini
  key behind it and no check on who asks. If the hosted (AI Studio) way of
  running is no longer used, it should listen on this computer only. I have
  not changed it, because it would break that way of running if it is.
- `open` **A photo's address is not checked to be a picture's data.** A
  crafted backup or shared guide could make the browser fetch an address of
  the sender's choosing. A small fix in `cleanGuide`, left for the editor
  because it touches the guide's shape.
- `open` **The Firebase key in the repository** is public by design, but
  should be restricted in the Google Cloud console to this site and to the
  services it uses, or it may be usable for Gemini on the owner's bill. Only
  the owner can do this.
- `open` Smaller: the Gemini key stays in the browser after signing out; the
  Drive token is sent in an address when it is checked; the workflows name
  actions by tag, not by exact commit; there is no content security policy.

**On roles.** The orchestrator's `.claude/agents/architect.md` describes an
architect that plans and reviews but does not edit code. The owner has asked
this session to own the back end and make its changes itself. Both can stand:
the subagent plans inside the orchestrator's session, and this session audits
and changes the back end and reports here.

**The weekly meeting** is on Saturdays at 9:07am Pacific, half an hour before
the orchestrator's own meeting with the owner, so that this report is in hand
for it.
