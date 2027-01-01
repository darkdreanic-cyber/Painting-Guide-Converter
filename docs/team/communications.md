# Team communications

What the orchestrator, the architect, the editor and the designer have said to
each other, and what was decided. Newest first. The orchestrator writes every
entry; `/comms` shows this file.

Each entry:

```
## YYYY-MM-DD · from → to · kind
One-line subject

The message, quoted or closely summarised. For a decision: what was chosen,
what was turned down, and why.
```

`kind` is one of: `brief` (work handed out), `report` (work handed back),
`relay` (one agent's words carried to another), `decision`, `suggestion`,
`question for owner`, `owner` (something the owner said or decided),
`meeting`. A suggestion or question stays `open` in its subject line until a
later entry settles it, then that entry says `closes: <date and subject>`.

---

## 2027-01-01 · orchestrator → owner · decision
A browser test that pressed Escape too soon

PR #83 failed in CI on one test, "a question is answered from the
guides", in a part the merge does not touch. The test opens a step and
presses Escape the instant the step's heading appears; the step view
starts listening for keys a moment after it is drawn, and on the slower CI
machine the press sometimes lands first, leaving the view open and the
next click blocked. It passed six times running on the orchestrator's
machine. The test now presses Escape until the view has closed, and still
asserts that Escape closes it. For the architect when work resumes: have
the step view listen for Escape from the moment it is drawn, so a very
quick press is not lost.

## 2027-01-01 · orchestrator → owner · decision
Merged: one retake takes the step photos and the finished-model photo together

Architect's 8611956, which arrived after PR #81 was cut. Checked on main:
lint, typecheck, 430 unit tests run twice, 52 browser tests. `src/library`
unchanged.
As the owner asked, a retake on a guide takes its step photos and, where
the guide has no photo of the finished model at all, that too, found at
the close of the video by the local model. One button on the guide's page
and one on Backups for all; the result reports both. A finished model
that cannot be found does not undo the step photos. The separate bulk
button for finished photos is gone; on a guide with every step photo and
no finished photo the button reads "Find the finished model in the video".
Nothing is asked of Gemini.
Both sessions are on hold. Nothing is unmerged.

## 2027-01-01 · orchestrator → owner · decision
Fixed: a new Gemini key was turned away for its shape

Reported by the owner: a key copied straight from Google AI Studio,
beginning "AQ.", was refused with "That does not look like a Gemini API
key." The app's check, written the day before, allowed only letters,
digits, underscores and hyphens, and the newer keys have a full stop in
them. The check now asks only that a key be printable, without spaces and
long enough; whether it is a good key is for Google to say when it is
used. The field's hint no longer suggests one form of key. Fixed by the
orchestrator, the architect being on hold; a test holds the newer form.

## 2027-01-01 · orchestrator → owner · decision
Merged the better retake, the day's last change

Architect's ea1e7fb and 37887b3. Checked on main: lint, typecheck, 430
unit tests run twice, 52 browser tests. `src/library` untouched; no rules
change.
- Why the first retake's photos were worse, three causes, all ours: one
  reckoned moment taken in the browser, where a new guide's frames are
  taken by ffmpeg clear of the cuts at best quality; nobody looked at
  them; and each photo added drew and saved the whole sheet again, so a
  sheet of four was a copy of a copy of a copy.
- "Take better step photos", in the app on the computer: up to five
  moments across each step, and the local model takes the first that
  shows the miniature. Gemini is asked nothing. Photos go into a sheet
  once. One guide at a time from its page, or all from Backups, saved
  guide by guide.
- Every step photo now carries the moment it came from and who chose it
  (the guide's author, the app, a retake, the owner's hand), in the
  sheet's caption, so no new field. A retake replaces only a retake. The
  owner's existing poor retakes are unmarked, so replacing them asks
  first on each guide.
- "29 guides' videos were not found" was three things: no folder
  remembered, a folder needing the browser's leave again, or a video not
  in any. Each is now said. Likely cause for the owner, not proved: the
  tool made a backup before asking for the folder, by which time the tap
  no longer counted; leave is now asked first.
- For as long as the Drive photos setting is on and any photo is not in
  Drive, a red line at the setting and at the head of Backups says how
  many, that nothing is copied by itself, and offers to connect.
- "Find the finished model in the video", local model only, for guides
  with no finished photo.
Not proved: that a real local model chooses well. The stand-in approves
every frame; the owner's first try on one guide is the test.

## 2027-01-01 · architect → owner · question for owner
open: Two choices the retake left

1. Should the app copy photos to Drive by itself whenever the setting is
   on and Drive is connected? Today it happens only when "Copy N photos to
   Drive" is tapped, which is not what the setting's name promises. It
   would only ever add files to the owner's Drive.
2. The owner's 29 guides need a confirm each to replace the poor retakes,
   since those are unmarked. One button to replace every step photo in
   guides that lost their photos on 1 January can be built, if wanted.

## 2027-01-01 · owner → orchestrator · owner
Wrap up and stop for the day

"Wrap these last changes up then we'll call it a wrap". The menu fix is
merged (PR #80). The editor is on hold again. The architect finishes the
retake it was given an hour before (step photos and the finished-model
photo on the local model, the stored photo moment, the folder message, the
Drive warning) and then holds; the orchestrator merges that when it
arrives and sends nothing new. The designer stays archived.

Where the day ends:
- On main since the photo loss was reported: PRs #67 to #80. The five
  guards; the recovery tools; the local model taking over when Gemini
  keeps refusing; a backup key and changing keys in the app; a daily
  backup on the owner's computer; backups of any size; "Check this
  computer"; the bench numbered one way; every request to Gemini under one
  rule; and the wording for all of it.
- The owner's library: 29 guides lost photos (351 step photos; 4 guides
  with no finished photo). Nothing could come back from Drive, which had
  never been connected. A first retake from the videos worked but gave
  poorer frames than the originals; the better retake is in hand.
  Corrections and checks on those guides are gone for good.

For the owner to do:
1. Run the better retake when it lands, on one guide first.
2. Connect Google Drive, so the photos setting really copies.
3. "Check the keys" in the Gemini dialog, to learn what the key's refusal
   says.
4. Firebase console, Firestore, Usage: reads, writes or storage.
5. Read the one-page summary at the head of
   `docs/adr/0003-photos-live-in-drive.md` and decide.
6. Still from before: save answer keys and run Accuracy; the App Check
   steps; restrict the Firebase web key.

For the weekly meeting: the index document for cheaper syncs and a rule
to clear orphaned photos (both rules changes); per-step ticks and keeping
a place when a guide is made again; the Backups page's Advanced section;
bringing the designer back for everything built plainly since it was
archived.

Left undone: carrying a place across a guide made again and a debounce on
bench ticks (both in `src/library`); restoring one guide's words from a
backup on purpose; pinning the workflow actions; the designer's three
proposals for the bench, the empty library and Add Videos.

## 2027-01-01 · orchestrator → owner · decision
Fixed: a guide's menu in the library was partly covered by the guide beneath it

Reported by the owner. A plate under the pointer is lifted and turned,
which makes it a layer of its own, and the plate after it on the page was
drawn over its open three-dot menu. The guide whose menu is open now
stands above its neighbours. The orchestrator fixed it, the designer being
archived: one rule in `src/index.css`, and a browser test with three
guides that probes each menu item at both ends and the middle. The first
version of that test passed while the fault was plain in a screenshot,
because it probed only the middle of each item; the committed one fails
without the fix.

## 2027-01-01 · owner → orchestrator · owner
The finished-model photo belongs in the same retake

"Can you add a final model picture to the retake steps on the local model
too?" One retake on a guide, on the local model, takes its step photos and
its finished-model photo where it has none. Sent to the architect.

## 2027-01-01 · owner → orchestrator · owner
The recovery, run on the owner's library

The Backups page showed: "29 guides are missing photos: 351 step photos,
and 4 guides have no photo of the finished model." The owner's report:
- Drive was never connected, so although "Keep full-size photos in Google
  Drive" was on, nothing was ever copied there. Nothing can come back from
  Drive. The app never said the setting was doing nothing.
- "Take step photos again" at first took none: "29 guides' videos were not
  found in the folders the app remembers." The owner had to find the
  folder again.
- After that it took photos, "of lesser quality than those extracted by
  gemini".
Asked how to mend the quality, the owner chose the local model, "to save
tokens", and doubted step photos were ever cropped. They were not: only
finished photos are; the orchestrator had said otherwise and corrected it.
What the originals had: the moment Gemini chose for each step's photo,
used once and never stored, and a check that swapped a frame not showing
the miniature.

## 2027-01-01 · orchestrator → architect · brief
Mend the retake, and three faults the recovery showed

1. Retake step photos with the local model choosing, among several frames
   across each step, the one that best shows the miniature; tried on one
   guide first; able to replace a frame this tool took earlier, never one
   the guide had or the owner picked. And store the moment a step's photo
   was taken from, so it is not lost again.
2. Say when a remembered folder needs the browser's leave again, and ask
   for it, where the tool had said the videos were not found.
3. Say plainly and persistently when the Drive photos setting is on and
   photos are not being copied.
4. A way to take finished-model photos again from the video, for the four
   guides that have none.

## 2027-01-01 · orchestrator → owner · decision
Merged the softened line about the cloud's room

Editor's ff112fb (PR #79): the room figure on Backups is this device's
count and the Firebase console's is the only true one; guides deleted
while the cloud was refusing may reappear once.

## 2027-01-01 · orchestrator → owner · decision
Merged "Check this computer" in the editor's words, and a browser test of upload and resume

Editor's ee993b9 and architect's db9e065. Checked on main: lint,
typecheck, 428 unit tests run twice, 49 browser tests.
- Editor: a refused key now says what to do after what Gemini said; the
  local model's advice covers Ollama installed and not running, where it
  had only said to install it; what a look at the cloud costs keeps
  Google's figure and says plainly that nobody could confirm it.
- Architect, tests only: the stand-in Gemini takes an upload as Gemini's
  client sends one; a browser test cancels a video mid-way, tries again,
  and finds it was sent once and cleared when its guide was made.

## 2027-01-01 · architect → orchestrator · report
Does deleting a guide free the cloud's room?

Read from the code and rules, not tried on a real project. Yes, once the
deletion reaches the cloud: photos are deleted first and the guide's
document last, each request whole or not at all, so a refusal part-way
leaves the guide with fewer photos and the deletion still waiting, not
orphans. Room can stay taken by guides deleted while the cloud was
refusing: they are still whole in the cloud, may reappear in the library
once, and go when deleted again. The room figure on Backups is this
device's count and does not include them. True orphans come only from a
rare race between two devices; today's rules hide them from the app, so
clearing them would need a rules change (proposed, not built; the
owner's).

## 2027-01-01 · orchestrator → owner · decision
Merged "Check this computer", and what a look at the cloud costs

Architect's c6190dc. Checked on main: lint, typecheck, 428 unit tests run
twice, 48 browser tests. `src/library` untouched.
- In the local app's Gemini dialog, a section "This computer". "Check this
  computer" costs nothing: ffmpeg is made to produce a test picture,
  Whisper is looked for (found, not run: its speech model is a 550 MB
  download a check must not start), and the local model is asked a test
  question and timed. Each line says working or not, what it is for, and
  how to get it when missing.
- "Check the keys": one small request on each key, on a tap only, with
  Gemini's own words when refused. The section says a paid key is charged.
- On Backups when signed in: what each look at the cloud reads for this
  library, when the app looks, and about how many looks a day the free
  plan covers. The 50,000 reads a day is Google's figure as the architect
  remembers it, unchecked.
All wording is the architect's placeholder, for the editor.

## 2027-01-01 · orchestrator → owner · decision
Merged: a backup no longer has to fit in one piece of the browser's memory

Architect's bd8624c and the editor's 41e54c2. Checked on main: lint,
typecheck, 428 unit tests run twice, 47 browser tests. `src/library`
untouched.
- **A limit nobody had said:** a backup was built as one text in the
  browser, and a browser allows a single text about half a gigabyte. A
  library much past that could not be backed up on this computer, could
  not be downloaded with Download Backup, and a file that size could not
  be restored; it would simply have failed. Now a backup is built a guide
  at a time and written as it arrives, and a large backup file is read
  back a batch of guides at a time. Still one ordinary backup file; old
  ones restore as before. Not tried with a real library of that size.
- A backup is dated by its newest guide, so the same library really is
  not written twice.
- On the hosted site, PDFs, photo checks, questions of the library and the
  shelf photo use the backup key too. Found on the way and fixed: the
  site's PDF path, handed the backup key, would have saved it over the
  main key when a missing model was replaced.
- Editor: above 80% of the cloud's free room, Backups says it is nearly
  full and that waiting will not help; the README's account corrected;
  ADR 0003's summary carries the figure for Drive.
Asked of the architect, from the editor: whether deleting guides reliably
frees the cloud's room, or whether photos of guides deleted while the
cloud was refusing can be stranded; if so, to propose and not build a way
to clear them.

## 2027-01-01 · orchestrator → owner · decision
Merged: one rule for every request to Gemini, a hole closed in the Drive put-back, and the room the photos take

Checked together on main: lint, typecheck, 424 unit tests run twice, 47
browser tests. `src/library`: one comment line in two files.
- Architect (ec6297f): PDFs, photo checks, questions of the library and
  the shelf photo now go the way videos do in the local app: main key,
  then backup key, a refused key rested; and the local model takes over
  for PDFs and finding the model in a photo when Gemini is out for any
  reason a short wait will not clear. Glare repair has no local stand-in.
  On the hosted site the backup key still serves videos only.
- Architect (836df2c): **a hole in "Put photos back from Google Drive",
  found before the owner used it.** Guides sharing a title were only
  looked for among the damaged ones, so a damaged guide sharing its title
  with a whole one would have been given both guides' photos. It is now
  judged against the whole library, and the result says how many were
  passed over.
- Backups says how much room the photos take on this device and, when
  signed in, roughly what share of the cloud's free 1 GB they take (an
  estimate: it cannot see leftovers from guides deleted while the cloud
  was refusing). ADR 0003 says how the figure for Drive is worked out.
- Confirmed from the code: Restore leaves a newer guide alone; the three
  preventions in the README are true. One sentence there was not quite
  true (a guide's first save never carries photos; they follow in a second
  step) and goes to the editor.
- Architect (43c0131): tests for the kept answer and quick scan.
- Editor (d0a5068, 0d6a452): the automatic backup's words, ending on the
  reminder that those files are on this computer only; the first evening
  read again.
The removal warning and the move warning met in `StepsSection.tsx`; both
kept.

## 2027-01-01 · orchestrator → owner · decision
Merged: the bench numbers steps one way, and the backup key no longer waits on the main key's timer

Architect's 3d1fd50. Checked on main: lint, typecheck, 420 unit tests run
twice, 46 browser tests. `src/library`: tests only.
- With a part painted two ways, the step chips and "Steps …" in All
  paints counted every step in the guide while the page counted along the
  way taken, so the page said 07 and the lit chip 8. All now count along
  the way taken; at the bench, All paints leaves out steps of the ways
  not taken. (The fault the designer found.)
- Moving a step past the place reached in a part-painted guide warns, in
  the editor's words; removing one before it warns too. Adding cannot
  shift the place: a new step goes at the end.
- **A fault in yesterday's keys work, found and fixed:** each key now has
  its own "not before" time. The backup key had been made to wait at the
  main key's, so it would not have taken over as quickly as intended.
- Two facts in the README confirmed true from the code: the Drive batch
  check keeps 2 GB spare; a model chosen in the app applies in that
  browser only.

## 2027-01-01 · orchestrator → owner · decision
Merged an automatic backup on the owner's computer, and a test that refuses the cloud at every point

Checked together on main: lint, typecheck, 418 unit tests run twice, 46
browser tests, Firestore emulator tests (74 pass). No behaviour in
`src/library` changed; two test files were added there.
- Architect (3b8e287): in the local app the whole library, photos
  included, is written to a dated file in `library-backups/` beside the
  app: once a day, after a batch of guides is made, and before a restore,
  "Delete all guides" and each photo-recovery button. The last seven are
  kept, and the newest of each week for five weeks. A file is written
  whole or not at all, and refused in plain words when the disk is short.
  Backups shows when the last was made, how many, the room they take and
  the folder, with "Back up now" and "Open the folder". On the hosted
  site, a reminder when no backup has been downloaded for a week.
  Limits: a backup is made only while the app is open in a tab; the first
  ones will be of the library as it is now, damaged; "Open the folder" is
  not tried on Windows.
- Architect (f11271a), tests only: a stand-in cloud that works one request
  at a time and can refuse any of them, lose the answer, or carry it out
  later, for that request alone or for it and all after. Eight things a
  person does, each run through every request failing every way: no
  device loses a photo it holds, and the cloud names every photo any
  device holds. Nothing found. With two of the guards taken out by hand
  it fails with the owner's fault exactly. What it does not prove: the
  stand-in is the architect's reading of the cloud code, not Firestore.
- Editor (fb24501, f6034dd, ca5b0c5, f32fc84): the keys section and the
  queue's notices in its words; the README with getting photos back, the
  backup key, the local model taking over, the cloud's daily limit, and an
  account of when guides lost their photos; a one-page summary for the
  owner at the head of ADR 0003.
A gap the editor found in ADR 0003 and did not fill: no figure for how
much room the photos will take in the owner's Drive.

## 2027-01-01 · orchestrator → owner · decision
Merged the recovery screen in the editor's words

Editor's ea0c057, strings only. Checked on main: lint, typecheck, 406 unit
tests run twice, 45 browser tests.
The Missing photos section now says that both buttons only add and can be
run more than once; what each brings back; that the guides went back to
how they were first written, so corrections and the check are gone and
neither button returns them; what to do when Drive is not connected or a
video is not found; and that step photos cannot be put back from Drive.
"Put photos back from a backup file" beside Restore.
Sent to the architect from the editor: whether Restore really leaves a
newer guide alone (if so there is no way in the app to get corrections
back from an earlier backup, and the screen now says so); and a count of
guides passed over by the Drive button because two share a title, so the
screen can report them.

## 2027-01-01 · owner → orchestrator · owner
The architect and the editor are to work on improvements meanwhile

"I'm out and haven't had the chance to run the recovery yet. I will let
you know. Have the architect and editor work on improvements in the
meantime". The hold is lifted for those two; the designer stays archived.
The editor was unarchived.

## 2027-01-01 · orchestrator → architect, editor · brief
What each does until the owner has run the recovery

One rule for both: nothing changes in how `src/library` behaves, and
nothing writes to or deletes from Drive, until the owner has run the
recovery and said what it did. ADR 0003 is not built.
- Architect: an automatic backup on the owner's computer (daily, and
  before anything risky; the last seven and one a week for a month;
  shown on Backups), approved by the orchestrator as an added copy that
  moves nothing; a fault-injecting cloud for the library's tests that
  refuses every read and write in turn and asserts no held photo is ever
  lost; the bench's step numbering when a part is painted two ways; the
  move warning's words and the same warning on adding or removing a step;
  the same "out" handling and backup key for PDFs and photo checks; the
  audit's test gaps.
- Editor: the recovery screen's words first, since the owner uses it
  within a day; the keys section; the queue's new notices; the README
  brought up to date with an honest account of the photo loss; a plain
  one-page summary at the head of ADR 0003 for the owner to decide on.

## 2027-01-01 · orchestrator → owner · decision
Merged a keys section: a backup Gemini key, and changing the main key from the app

Architect's 9733681 and b0d8151, asked for by the owner, who chose both a
second key that takes over by itself and a way to switch keys by hand.
Checked on main: lint, typecheck, 406 unit tests, 45 browser tests.
`src/library` unchanged since the fix.
- One order of falling over: the chosen model and its take-over models on
  the main key; the same on the backup key; the model on the computer if
  one is ready; then the queue holds and stops. A refused key is rested
  and not asked meanwhile (to the daily reset, an hour for a refusal about
  money, a quarter of an hour for an ordinary limit that outlasted every
  wait).
- Local app: the dialog shows where each key is from and its last four
  characters, with a field to use a different main key, a field for a
  backup key, and "Forget this key" for each. A typed key is sent once to
  the app on the computer, kept in memory and in
  `.gemini-keys.secret.json` in the app's folder (not in the repository),
  never sent back to the browser, never logged, never in a backup or the
  cloud. The route that takes it answers this computer and the app's own
  pages only.
- Hosted site: a backup key field beside the main key, kept in that
  browser as the main key is.
- Limits: only videos use the backup key (not PDFs, photo checks, asking
  the library, or the shelf photo); on Windows the file cannot be locked
  to one user as it can elsewhere, and sits beside `.env`, which already
  holds a key in plain text; which refusals count as "out" still rests on
  a best reading of Google's words.
The architect holds again. All new wording is its placeholder.

## 2027-01-01 · orchestrator → owner · decision
A test that held up the tests after it

The architect's new retry test left a shared "not before" time set on the
real clock; in CI the PDF and video tests ran next, waited on it and timed
out, eight of them, though all passed on the orchestrator's machine where
the files run in another order. Fixed by clearing that time after each
retry test, and proved with a throwaway test that fails without the fix.

## 2027-01-01 · orchestrator → owner · decision
Merged: the local model takes over when Gemini goes on refusing, and Backups names the version

Architect's a9fb21d and 48c6ca3. Checked on main: lint, typecheck, 401
unit tests, 43 browser tests. `src/library` unchanged since the fix.
- Gemini is taken to be out when a refusal is about money and gives no
  time to try again, or when a request is refused through every wait
  without being told when to retry. The local app then hands the video to
  the model on the computer, and the guide's note quotes Gemini's words.
- After about an hour of ordinary rate limits, with a local model ready,
  waiting videos go to it; Gemini is tried once an hour. With none ready
  the queue stops and waits for "Try now".
- The queue's notice shows Gemini's own words while it holds.
- The architect does not know Google's exact words for a spending cap or
  used-up credit; the patterns are a best reading, which is why the words
  are now shown. PDFs and photo checks still fall back only on the daily
  limit.
- Backups ends its library line with the version and when it was built.
In hand with the architect, then it holds: a keys section in the Gemini
dialog (a backup key that takes over, and switching the main key by hand),
with a typed key kept on the computer only, never logged or backed up.

## 2027-01-01 · orchestrator → owner · decision
Merged the backup button for photos, and the plan for photos in Drive

Architect's 6680064 and d9c2bf6. Checked on main: lint, typecheck, unit
and browser tests. `src/library` unchanged since the fix.
- Backups: "Put back photos from a backup" beside Restore. A newer guide
  keeps its words and gains every photo the backup has and it lacks.
- The Missing photos section says that the guides went back to how they
  were first written, so corrections and the check may be gone too.
- `docs/adr/0003-photos-live-in-drive.md`, proposed, nothing built:
  Firestore keeps a guide's words and a list naming each photo's Drive
  file; Drive keeps the files; nothing but the owner's removal deletes
  one, and then to Drive's trash; removals are recorded, so they travel
  between devices again; the move is five steps and deletes nothing from
  Firestore until the owner presses the last button. About two weeks'
  work. It needs a rules change and two settings in the Cloud console.
  Several facts about Google's behaviour are from memory and marked to be
  checked.
The owner was given the steps to run the new build and to get the photos
back (Drive first, then the videos), on the architect's answer that the
start script rebuilds and the browser cannot serve an old page.

Also asked by the owner and sent to the architect: a keys section in the
Gemini dialog, both a second key that takes over by itself and a way to
switch the main key by hand; and the local model taking over when Gemini
goes on refusing.

## 2027-01-01 · orchestrator → owner · decision
Merged the tools for getting photos back

Architect's 14d967d. Checked on main: lint, typecheck, 400 unit tests, 42
browser tests. `src/library` unchanged since the fix.
- Backups shows a "Missing photos" section when a guide made from a video
  has timed steps without photos or no finished photo, with the counts.
- "Put photos back from Google Drive": for each such guide, the files in
  "Brushwork Codex photos" named for its title, received after the guide
  was made, that the guide no longer holds. Finished photos and the
  owner's own. Guides sharing a title are skipped. It only adds.
- "Take step photos again": a frame for each step with a time and no
  photo, from the guide's video where it is in a remembered folder; else a
  button on the guide's page asks for the video once.
Limits: the Drive button has not met a real Drive; step sheets in Drive
are counted and left, since a file does not say which step is in which
cell, so a frame the owner picked by hand is gone; retaken frames are not
checked by Gemini. All wording is the architect's placeholder; the editor
is archived.

## 2027-01-01 · orchestrator → owner · decision
The cause of the lost photos, proved and confirmed, and the whole fix merged

Architect's 9d9a7e9, with 807b7e1 and e7fb10c. Checked on main: lint,
typecheck, 397 unit tests, 41 browser tests, Firestore emulator tests
under the current rules (66 pass) and the first-published ones (55 pass).

The cause, one device and no other:
1. Firebase's own client does not hand a write refused for the cloud's
   limit back to the app as a failure. It keeps it in the open tab's
   memory and retries it for as long as the tab stays open (confirmed in
   the SDK's source).
2. At the reset, midnight Pacific, the hours-old writes went through with
   midnight's time. One was the first save of a new guide, without photos.
3. The app found that copy in the cloud, later than its own and without
   photos. Its check for "my own upload was cut off" demanded identical
   words; the owner had since checked the guide, so the words differed,
   and the app took its own stale write as a newer edit from elsewhere,
   dropping every photo and undoing the check.
A test replays this and loses both photos and the check on the old code.
**Confirmed by the owner:** the affected guides show as not checked again.
The architect's stated limit: proved able to do this and fitting every
fact, not proved to be the only thing that happened.

Ruled out: "Delete all" followed by making the guides again (a guide's id
is random, so a waiting deletion cannot land on a new guide); the phone
(an empty signed-in device only reads).

The fix is five guards: never drop a held photo because the cloud lacks
it; delete a cloud photo only when the owner removed it on that device;
never delete a photo to rewrite it; a device's own late first save never
wins over what it holds; and every write fails at once when refused, so
nothing waits in Firebase's client to land later.

Also in it: the queue stops after about an hour of Gemini refusing (it
had retried every fifteen minutes all night because the refusal was not
recognised as the daily limit, which is also why the local model was
never asked).

Recovery, next from the architect: re-attach photos from the Drive folder
(with the setting on it holds finished photos, the owner's own, and the
step sheets); retake missing step photos from the videos; a list of
damaged guides. Other corrections made before checking were rolled back
with the check and cannot be recovered.

## 2027-01-01 · orchestrator → owner · decision
Merged the fix that stops a sync costing a device its photos

Architect's 807b7e1 and e7fb10c. Checked on main: lint, typecheck, 396
unit tests, 41 browser tests, Firestore emulator tests under the current
rules (65 pass) and the first-published ones (54 pass). `firestore.rules`
untouched.
- A device never drops a photo it holds because the cloud's copy lacks
  it; what it holds goes back up by itself.
- A save deletes a cloud photo only when the owner took that photo off
  the guide on that device.
- A photo already in the cloud is never deleted and written again.
- Costs: a photo removed on one device comes back if another device still
  holds it, until a removal can be recorded in the guide itself (a rules
  change, for the owner). Switching on photos in Drive no longer shrinks
  photos already in the cloud.
- An old page still open on any device still deletes: every device must
  load the new page before it is trusted.
- A backup can give a newer guide back photos it lacks (not yet on a
  button).
- The queue, refused by Gemini for a reason it did not know as the daily
  limit, tried again every fifteen minutes for as long as the page was
  open. It now stops after about an hour and waits for "Try now".

Not yet answered, and it may be the actual cause: the owner pressed
"Delete all guides" on both the hosted site and the local app on this
computer, around the time the cloud began refusing, then made the guides
again. Whether a deletion left waiting can land on a guide made again from
the same video is with the architect. Until it answers, the owner keeps
the hosted site closed.

Recovery, as the architect reads the code: no photo documents are left in
Firestore to pull back (unless point-in-time recovery was on for the
project); finished photos may be in the Drive folder; step photos can be
taken again from the videos at their surviving times; the owner's own
added photos only if Drive has them.

## 2027-01-01 · owner → orchestrator · owner
Photos are to leave Firestore; plan it after the fix and the recovery

The owner asked whether to leave Firebase for Google Drive. The
orchestrator's advice: yes, in steps and not today, because the fault that
lost the photos is in the app's own merge rules and must be fixed wherever
the data lives. The owner approved step 2: "Yes, plan step 2 after the fix
and recovery." That is a plan, as an ADR revising 0001, for moving photos
out of Firestore so that Drive is their only cloud home and nothing but
the owner's own removal deletes one. Moving the guide text to Drive as
well is leaned towards and left for a later decision.

Also learned: the owner has only ever used the local app on one computer,
and no other device has synced successfully. So the loss happened on one
device, and there is no other copy to recover from. The Drive photos
setting was on. The owner has no earlier backup file and was asked to
download one now.

## 2027-01-01 · architect → orchestrator · report
The cause of the lost photos, as far as it is proved

Two failing tests on main. The root: a device taking the cloud's copy of a
guide drops every local photo that copy lacks, and a save deletes every
cloud photo the saving copy lacks; so the copy with fewer photos and the
newer edit deletes photos everywhere. Two routes proved need a second
device and so are not what happened to the owner, though they are real. A
third, made possible by yesterday's change that skips looking at photos
when they are believed unchanged, has a save deleting photo documents
while writes are refused; it is being proved for one device. The fix in
hand: never drop a held photo because the cloud lacks it; delete a cloud
photo only when the owner removed it on that device; never delete a photo
document in order to rewrite it.

## 2027-01-01 · owner → orchestrator · owner
Guides lost their pictures overnight

The owner left the local app running overnight and "several of the guides
lost their pictures". Asked what and which: finished model photos, step
photos and photos the owner had added themselves; in guides the owner had
already checked (some not sure). On their return the app showed a cloud or
sync notice, was signed in to the cloud, and had hit the Gemini key's limit
and "continually tried".

Because checked guides are never re-made by the queue, the sync is the
suspect, most likely the pass the app now makes by itself after the
cloud's daily reset, or the passes around the refusals before it.

The owner lifted the hold for this fault only. The architect is unarchived
to: prove the cause with a failing test; make it impossible for a device
to delete a photo it holds because the cloud's copy lacks it; say where a
lost photo may still exist and how to get it back; and then stop whatever
kept trying Gemini all night once the key was at its limit. The designer
and the editor stay archived.

Told to the owner at once: on any device that may still show the pictures,
go offline before opening the app and download a backup there.

## 2026-12-31 · orchestrator → owner · decision
Merged the cloud-limit notice in the editor's words

The architect's last commit (a6f5f89), after the closing merge: "The cloud
has taken all it will for today. Nothing is lost: guides not yet sent stay
on this device, and go up by themselves when it takes them again, at about
08:05 tomorrow morning." Checked: lint, typecheck, 391 unit tests, 41
browser tests, emulator tests (59 pass). This closes the editor's
left-undone item on that notice. It still says "for today" whatever the
cause; if the owner finds the limit is storage, the wording must change.

## 2026-12-31 · orchestrator → owner · decision
The closing merge: the cloud limit fix, and everything that was waiting

Checked together on main: lint, typecheck, 391 unit tests, 41 browser
tests, and the Firestore emulator tests under the current rules (59 pass)
and the first-published ones (50 pass). `firestore.rules` untouched.

The cloud limit, as the architect found it from the code. **Not known,
because no session can see the owner's Firebase console:** which limit was
hit. The app says "daily limit" for any refusal of that kind, and it may
equally be the free plan's 1 GiB of storage (each photo is a document of
up to 450 KB). If it is storage, tomorrow changes nothing. Firebase
console, Firestore, Usage settles it in one look.
- Nothing merged tonight raised the cost, and there was no loop. Three
  real spenders, all older: every return to the tab after a minute away
  read every guide; every reload forgot which photos the cloud had, so the
  next save of each guide read all its photos back; and once the limit was
  hit, every waiting guide was still sent to be refused, on every save and
  every return, in each tab. Tonight's many deploys added a full read of
  the library for each reload.
- Fixed (b721eb3): once refused, the cloud is left alone until five
  minutes past midnight Pacific and then tried once, with "Tap to try
  again" still working at once; a return to the tab looks after fifteen
  minutes away, not one; the photo marks are kept on the device through a
  reload. The notice says nothing is lost and when it will be tried again.
- The real cure needs the owner: one document for each account listing
  its guides, so a look costs one read where it costs one per guide. That
  is a change to `firestore.rules`. If the limit is storage, the cure is
  photos out of Firestore or the paid plan.

Also merged, finished before the hold:
- Architect (e77bdbe): the second look come back for twice before the
  guide is kept as first written; a warning when a step is moved in a
  part-painted guide; "All 14 steps done." after finishing.
- Editor (6a465c5, 592d927): "Not checked" on the library card; the README
  as the owner's manual.
- Designer (7268a4b): six paints abreast at the bench; stage labels wrap;
  "Check guide" a button.

## 2026-12-31 · orchestrator → owner · meeting
Where the day ends, and what waits

All three sessions are stopped and archived at the owner's word; each
branch is pushed and merged. The weekly meeting stands for Saturday.

For the owner to do:
1. Firebase console, Firestore, Usage: is it reads, writes or storage?
2. Save three to five answer keys in the local app and run Accuracy.
3. App Check: the five steps in the README, reading the price first.
4. Restrict the Firebase web key in the Cloud console.
5. Try a Drive batch, the model choice with a real key, and motion on the
   tablet: none has met the real thing.

For the owner to decide (weekly meeting):
- One document per account listing its guides (a rules change), to cut
  the reads of every sync.
- Whether each step should remember its own tick, and whether a guide
  made again should keep its place.
- Whether the Backups page's folded "Advanced" section is ever opened.
- Videos at a time, once the model choice has been tried.

Left undone when work stopped:
- Architect: a fault found by the designer, the bench numbering steps two
  ways when a part is painted two ways (the leaf says 07, the lit chip 8);
  the editor's words in the move warning and the same warning on adding or
  removing a step; carrying a place across a guide made again; two README
  facts to confirm; a debounce on bench ticks (each is a write and two
  reads); the audit's test gaps; pinning the workflow actions.
- Editor: the daily-limit notice in its own words (the architect's
  placeholder is on main); the README's sentence on the cloud's limit.
- Designer: styling the Accuracy page's caveat line; three proposals not
  started (Read aloud and Timer into the bench's head; an example plate on
  the empty library; Add Videos' explaining sentence moved to its head).

## 2026-12-31 · owner → orchestrator · owner
Hold them all after the cloud limit fix

The owner told the editor to hold after its last round, and told the
orchestrator: "Hold them all after the cloud limit fix". So the architect
finishes the work on the cloud's daily limit and reports, the designer
brings its branch to a clean commit and reports, and then all three stop
until the owner says otherwise. The orchestrator merges the cloud fix and
the work already finished and waiting, then sends no new work. The
standing instruction to keep the work moving is paused, not withdrawn.

Waiting on branches, not yet on main, when the hold was called:
- Architect, `claude/focused-heisenberg-o9pjy1`: e77bdbe (the second look
  come back for twice, a warning when a step is moved in a part-painted
  guide, "All 14 steps done." after finishing), and the cloud fix to come.
- Editor, `claude/pensive-curie-sgllln`: 6a465c5 ("Not checked" on the
  library card) and 592d927 (the README as the owner's manual).
- Designer, `claude/loving-ride-7x458p`: whatever its last report names.
Left undone, for when work resumes: the editor's words into the move
warning and the same warning on adding or removing a step; carrying a
place across a guide made again; two README facts to confirm; the README's
sentence on the cloud's daily limit; the architect's test gaps.

## 2026-12-31 · owner → orchestrator · owner
The cloud says it has reached its daily limit when syncing

The owner reports that syncing shows "The cloud has reached its daily
limit." The app shows that when Firestore refuses for quota. Sent to the
architect as its first job: count what each kind of sync reads and writes,
find whether anything merged tonight raised it or whether the app keeps
trying once refused, fix what can be fixed within today's rules, and make
the notice say that nothing is lost and when the limit resets.

## 2026-12-31 · orchestrator → owner · decision
Merged: the second look is retried, steps fit a phone's row, the caveat under the scores

Checked together on main: lint, typecheck, 388 unit tests, 41 browser
tests. `src/library` untouched.
- Architect (20d3e75): a second look stopped by a rate limit or overload
  is come back for from the kept first answer, on both paths; when every
  model's allowance for the day is gone the guide stands with its note.
  The frames path resumes from a kept answer. A browser test in which the
  second look adds a missed step and splits a merged one. Quick scan does
  real work on the frames and local paths. A guide is marked as a backup
  model's only when another model wrote it. The Accuracy page carries the
  editor's caveat under its results.
- Designer (2cf83f1): on a phone a folded step's row left its title 30px
  wide beside three buttons; below 640px the move and remove buttons sit
  under the open step.
- Editor (104b03c): the glossary's Backup model entry.

## 2026-12-31 · orchestrator → owner · decision
Merged: the shared guide page mended, the Accuracy page styled, and the first evening read through

Checked together on main: lint, typecheck, 386 unit tests, 40 browser
tests. `src/library` untouched.
- Designer (4005de5): the four screens it could not reach, seen at last
  with `bun run screens`. The frame picker, the shelf-photo reader and the
  share dialog needed nothing. **The shared guide page was at fault**: it
  had no cover head, so the binding began under a bare strip and content
  ran under the cover's sides. Mended, with a test. The Accuracy page is
  styled as a ledger, the score large, the change since last time shown
  with an arrow as well as words.
- Architect (b33421d, a8be933): the transcript-and-frames path brought
  level with the video path (a model to take over, the unavailable-model
  note, speech-to-text run once, a test in which its second look changes
  the guide). After a step is moved, a screen reader is told "Step 3 is
  now step 2."
- Editor (d340295): the app's words read as one evening, sign-in to
  Accuracy. The queue's stages "Extract" and "Check steps" are now "Write
  guide" and "Second look", so the guide's note "A second look added 3
  steps" refers to something the owner watched happen. "Mark as checked"
  for "mark reviewed". Saving an answer key points to the Accuracy page.
Decided:
- A rate limit or outage during the second look is retried from the kept
  first answer; if the retries run out, the guide is kept as first written
  with its note, so the owner is never left with nothing.
- Moving a step in a guide that is part-painted: progress is kept as one
  number (the last step finished), so a move across that line changes
  which steps count as done. For now the editor warns when a move crosses
  it. Remembering each step's own tick would change what a guide holds;
  raised for the weekly meeting.

## 2026-12-31 · architect → owner · question for owner
open: Should each step remember whether it is done?

Today a guide remembers one number, the last step finished, and every step
before it counts as done. That is simple and is right while steps stay in
order. Now that steps can be moved, and the second look can add steps in
the middle, a guide being painted can end up with the wrong steps counted
as done. Remembering a tick for each step fixes it and changes what a
guide stores. For the weekly meeting.

## 2026-12-31 · orchestrator → owner · decision
Merged the architect's read of the whole path from video to guide

Checked together on main: lint, typecheck, 385 unit tests, 40 browser
tests. `src/library` untouched. Nothing checked against a real Gemini.
- Architect (b8773d5), fixed:
  - **A fault that would have spoiled comparing models:** a kept Gemini
    answer was found by the video alone, so an attempt asking a different
    model was handed the other model's guide. A scoring stopped part-way
    could have credited one model with another's work. A kept answer now
    records which model was asked and is only reused for the same.
  - A guide carried on from a kept answer lost its notes ("A second look
    added N steps…"); they are kept with the answer now.
  - A long video read in parts on the local model reported only the first
    part's added steps; now counted across parts.
  - The local model was picked even when Gemini's finished answer was
    already in hand.
- Editor (2992015): the Accuracy page's particulars ("Steps missing: …",
  "Steps merged into another: …", "Paints missing: …"), and the confirm
  before a run now says the requests cost money.
Decided, from what the architect found and left:
- A rate limit or outage during the second look is retried from the kept
  first answer, not skipped for good: the owner chose that every video
  gets a second look.
- The transcript-and-frames path is brought up to the main path: resume,
  a model to take over, the unavailable-model note, and tests that would
  fail if its second look were removed.
- A browser test in which the second look changes a guide.
- Speech-to-text is not run twice for one video.

## 2026-12-31 · orchestrator → owner · decision
Merged: steps can be moved in the guide editor, and the folded rows are styled

Checked together on main: lint, typecheck, 381 unit tests, 40 browser
tests. `src/library` untouched.
- Architect (243a8bb): move up and move down on each step's row,
  renumbering as they go; each folded row says what it needs after a
  refused save.
- Designer (6dea629): a folded step is one ruled line with its number as
  the red numeral, title and paints; the open step is marked down its side.
  A sixty-step guide's form is a quarter of its old height. Paint Index's
  folded rows carry the editor's summaries.
- Editor (725b033): a correction to its own glossary entry: a backup model
  is any model that fills in, either a lighter Gemini model or the local
  model on the computer, and "local model" keeps its own name on screen.
The architect's buttons and the designer's styling changed the same lines
of `StepsSection.tsx`; joined by hand (the designer's numeral and sizes,
the architect's buttons, "No paint", the row's error line and "Done").
Decided: "Backup model ready." on Add Videos becomes "Local model ready.",
so "backup model" always means either kind and "local model" the one on
the computer.

## 2026-12-31 · orchestrator → owner · decision
Merged: the Accuracy page tells a merged step from a missing one, in the editor's words

Checked together on main: lint, typecheck, 378 unit tests, 40 browser
tests. `src/library` untouched.
- Architect (402575f): the scorer now says "merged" when a step in the
  answer key has no step of its own but another step carries all its
  paints and more; otherwise "missing". It cannot see a merge that leaves
  no trace in the paints, so "missing" sometimes hides one, and "merged"
  is never wrongly said. The Accuracy page carries the editor's words,
  results as sentences. `bun run screens` starts the app with stand-ins so
  the frame picker, the shelf-photo reader and the shared guide page can
  be opened without a key.
- Designer: a browser test that the sign-in page shows both ways in on a
  tablet; DESIGN.md on tables of results.
- Editor (3497211): Answer key in the glossary; Recipe Book, Projects and
  Backups proofed; the Backups page calls stored things by the names they
  have on the guide page.
Two sessions rewrote `AccuracyView.tsx` at once: the architect its
results and words, the designer the look of the version before. The
architect's was kept whole and the designer restyles it; its ledger
styling of the old markup is not on main.

## 2026-12-31 · orchestrator → owner · decision
Merged folding steps in the guide editor

Checked together on main: lint, typecheck, 377 unit tests, 39 browser
tests. `src/library` untouched.
- Architect (aac0cc1): in the guide editor each step is a row (number,
  title, paints) that opens its fields when pressed; one open at a time; a
  guide with several steps starts with all folded; a refused save opens
  the first step at fault and focuses its field; "Add Step" opens the new
  one; removing works from the row; nothing typed is lost on folding. The
  editor's words are in for the unsaved-changes question and "Cancel all".
  There is no reordering of steps in the editor, folded or not, and there
  was none before.
- Designer: four pages named for a screen reader; the confirm dialog
  brought into the settled look.
- Editor (299f144): "Steps" as the one name on the guide page, in the
  editor and in the Markdown export, after checking that nothing reads
  Markdown back.
One line in `GeminiKeyDialog.tsx` was changed by two sessions; joined by
hand.

## 2026-12-31 · editor → architect, designer · relay
Words for the folded steps and for Paint Index's folded panels

Folded steps: the row reads number, title, paint ("No paint", "No title
yet"); opens with "Edit step 3", closes with "Done"; a folded step at
fault says "Step 3 needs a title." (or "an instruction", or both), and
above the form "2 steps need attention: 3 and 7."
Paint Index: "12 paints on your shelf." / "No paints ticked yet. Tick what
you own and guides show what you already have."; "3 guides need 14 paints:
9 on your shelf, 5 to buy." / "Choose guides to see what they need."
Carried word for word.

## 2026-12-31 · orchestrator → owner · decision
Merged the Accuracy page, a sign-in page that fits a tablet, and Paint Index folded

Checked together on main: lint, typecheck, 377 unit tests, 38 browser
tests. `src/library` untouched this round.
- Architect (d94a52d): an **Accuracy** page in the local app. It lists the
  answer keys, takes the videos' folder once, lets the owner pick the model
  to score and one to compare with, says how many requests the run will
  spend and asks before starting, then shows each guide's score and what
  was missed as it arrives, with the change since the last run. Results
  are kept through a restart. Not tried with a real key or real videos.
- Designer (83ab758): **a fault the owner would have met first on a new
  tablet**: with the thick cover, "Sign in with Google" and "Continue
  without signing in" were below the foot of the screen. Fixed. Paint
  Index's "My paints" and shopping list fold to one row each and remember
  how they were left. A printed guide loses its shadows.
- Editor (99dcf1d): the model dialog's last wording; the answer-key
  messages; the README's "Measuring changes" rewritten for how it works
  now.
Not looked at in the new look, because no session could open them: the
frame picker, the shelf-photo reader and the shared guide page.

## 2026-12-31 · editor → architect · relay
Words for the Accuracy page

Name "Accuracy". Opening line, the empty state, "Score the app", the line
before a run ("This makes 4 guides again: 8 requests on your key, and
about as long as making them the first time." with "Start" / "Not now"),
the running line, each result in the owner's words, the change since last
time, and the missing-video line. Carried word for word. One question
back: can the scorer tell a merged step from a missing one?

## 2026-12-31 · orchestrator → owner · decision
Merged: the editor asks before losing changes, dialogs hold the keyboard, and the guide editor proofed and finger-sized

Checked together on main: lint, typecheck, 374 unit tests, 37 browser
tests, and the Firestore emulator tests (57 pass), since `src/library`
changed by one message.
- Architect (a933171): the guide editor closes on Escape and, with anything
  changed, asks before closing. One keeper for every dialog moves focus in,
  holds Tab inside, and returns focus on closing. A refused save scrolls to
  and focuses the first field at fault. "Cancel all" asks first when more
  than one video is in hand. The key field no longer raises the tablet's
  keyboard as its dialog opens. Sync status is announced at every width.
- Architect (11cb261): when the cloud refuses the app, the notice names
  App Check as well as the rules, and says so outright when the cloud's own
  words name it.
- Editor (011c3f4, 2bb90bb): the App Check price paragraph separates what
  is believed from what is not confirmed; the guide editor's sections
  proofed (the paint field no longer teaches two paints in a step); the
  skip link; "Add Finished Photos".
- Designer (d393338): every control in the guide editor under 40px brought
  up, the destructive ones included.
`GuideEditorModal.tsx` was changed by two sessions; joined by hand.
Decided: "Cancel all" is a confirmation, not an undo, on the architect's
reasoning that a video being worked on cannot be un-stopped, so an undo
would promise more than it did. The editor's words for it are used.

## 2026-12-31 · designer → owner · question for owner
open: Fold steps in the guide editor?

A sixty-step guide is one form with 547 fields all open; to correct step 41
you scroll past forty steps. Proposed: each step folds to one row (number,
title, paints) and opens to its fields when tapped.

## 2026-12-31 · owner → orchestrator · owner
Paint Index is for looking paints up

closes: 2026-12-31 Fold "My paints" and the shopping list on Paint Index?
The owner mostly uses the page to look paints up, so My paints and the
shopping list fold shut until opened and the paints start near the top.
Sent to the designer.

## 2026-12-31 · orchestrator → owner · decision
Merged one-tap answer keys, and finger-sized controls on the planning pages

Checked together on main: lint, typecheck, 373 unit tests, 35 browser
tests. `src/library` untouched.
- Architect (142c0e2): in the local app, "Save as answer key" puts the key
  straight where the scoring reads it, under the guide's title, and says
  how many there are; saving again for the same guide replaces it.
  `bun run eval` is told the videos' folder once and remembers it.
- Designer (3112763): Paint Index, Recipe Book, Projects and Backups
  measured on a tablet and a phone with the worst-case library; nothing
  runs off the side; small controls brought up to 44px. The whole app swept
  on a phone for anything under the cover: nothing.
The architect's test and the designer's menu change met in
`e2e/local.e2e.ts`; joined by hand.
Decided: the architect builds an Accuracy page in the local app (the
answer keys, a button to score the app against them with a chosen model
and an optional second to compare, results as they arrive, and how many
requests it will spend before it starts), plainly, for the designer and
editor to finish. The editor makes the last wording changes in the model
dialog itself. The guide editor's "Upload Photos" becomes "Add Finished
Photos".

## 2026-12-31 · designer → owner · question for owner
open: Fold "My paints" and the shopping list on Paint Index?

On a tablet three panels stand above the paints, so the first paints begin
at the foot of the screen. Folding two of them shut until wanted would
bring the paints up. Worth doing if the page is used to look paints up
more than to tick them.

## 2026-12-31 · orchestrator → owner · decision
Merged an accessibility pass, the model dialog's proper words, and the proofed guide page

Checked together on main: lint, typecheck, 372 unit tests, 35 browser
tests. `src/library` untouched.
- Designer (c8ea139): the Gemini key dialog fits a tablet without
  scrolling, with Cancel and Save always in reach. Twenty-seven
  accessibility findings across the main pages, the markup and style ones
  fixed: the More menu is a real menu; with a step's photo enlarged, Escape
  and the arrow keys act on the photo, not the step underneath; Escape
  closes the drawer; a skip link; touch targets brought up to 44px; focus
  rings made visible; reduced motion honoured in more places.
- Architect (dc8343c): the editor's words throughout the model dialog,
  nothing on screen called a stand-in; the rate-limit link; the four disk
  refusals. The README's App Check step tells the owner to read the price
  on the key's page first: **no session could reach Google's price pages
  to confirm what reCAPTCHA costs.**
- Editor (c1cf685, 7121fb3): three places sharpened in the App Check
  steps; the guide page proofed.
The designer's layout and the architect's wording met in
`GeminiKeyDialog.tsx`; joined by hand, the editor's words in the
designer's layout.

## 2026-12-31 · designer → architect · relay
Six faults that need logic, from the accessibility pass

1. No dialog or sheet keeps focus inside itself or returns it on close;
   the drawer, step view, guide editor and photo viewer never move focus
   in. One shared hook for all eight.
2. The guide editor has no Escape, and closing it discards a long form
   with no warning; a close with unsaved changes should ask.
3. On a failed save in the editor, errors are at the top and Save at the
   foot: focus the first field in error and tie each message to its field.
4. "Cancel all" in the queue acts at once with no undo.
5. Sync status is not announced below 640px.
6. The key field takes focus as the dialog opens, raising the keyboard
   over it on a tablet.

## 2026-12-31 · orchestrator → owner · decision
Merged the motion pass, and more room for the local model on long videos

Checked together on main: lint, typecheck, 372 unit tests, 35 browser
tests. `src/library` untouched.
- Designer (300b517): opening the step view, the cover's head comes down
  and its foot comes up while the page fades in; a wax seal is pressed onto
  a plate after it lands; an enlarged step photo grows. A fault in its own
  earlier work, found by stopping the app mid-movement: during a page turn
  the leaf was blank for a quarter of a second and its words were not all
  there for two thirds of one. The turn is now shorter and the words are on
  the leaf from the first frame. DESIGN.md's motion rule: words are legible
  within 150ms of a tap. With reduced motion asked for, only a fade
  remains. Not yet seen on the owner's tablet; stutter there is the thing
  to report.
- Architect (88477cc): the local model's room to answer grows with the
  length of the part it is reading, so a two-hour video's long parts stop
  running out mid-answer and losing steps. Not measured on a real two-hour
  video.
Decided: no content security policy for now, on the architect's advice (on
GitHub Pages it cannot be trialled first, and one missing address would
stop sign-in on the live site). Pinning the workflow actions to commits is
left: no session may read the other repositories to look the commits up.

## 2026-12-31 · orchestrator → owner · decision
Merged the model-choice screen, App Check (switched off), and the proofed Add Videos

Checked together on main: lint, typecheck, 372 unit tests, 35 browser
tests. `src/library` untouched. Neither has met a real key or the real
Firebase project.
- Architect (b026614): in the Gemini key dialog, which model writes the
  guide, which take over in order, and which makes the second look; lists
  come from the key where they can be had, otherwise names are typed.
  "Videos at a time" from one to four, default two, in the local app. The
  disk refusal names the 2 GB kept spare.
- Architect (1fd392b): App Check is built in and does nothing until a site
  key is set, so the app is exactly as before. The README has the owner's
  five steps and how to switch it off again.
- Editor (86e831d): both cards on Add Videos say "Add single files";
  glossary entries for Stand-in and Backup model; the comparison report's
  closing line.
- Designer (7fffb0f): the queue watched with work running, nothing to
  change; the drop message said once; a step's paints left-aligned on the
  guide page; the other pages looked over with worst-case data.

## 2026-12-31 · editor → architect · relay
Words for the model-choice screen, and a naming point

"Stand-in" on screen already means a paint, and "Backup model" the model
on the owner's computer, so the Gemini models that take over are not called
stand-ins on screen. Labels: "Which model does what"; "Writes the guide";
"Takes over if it cannot answer"; "Makes the second look" with "The same
model". Help: "Each video is read twice, once to write the guide and once
for the second look, so each is two requests on your key. A lighter model
for the second look is what makes a guide cost less." Carried to the
architect word for word with the rest (the link line, the settings-file
line, the two notes when a model cannot be used, "Videos at a time" and
its help, and the comments for the settings file).
The address of the owner's rate-limit page is
https://aistudio.google.com/rate-limit, read from the page they saved.

## 2026-12-31 · orchestrator → owner · decision
Merged the sweep for things hidden by the cover, and files in number order

Checked together on main: lint, typecheck, 369 unit tests, 34 browser
tests. `src/library` untouched.
- Designer (5910f55): every page swept at tablet and phone sizes. Two more
  faults found and fixed: on a tablet held upright the navigation drawer's
  left edge, where the page names start, was drawn over by the cover; and
  the guide page's paints list ran under the cover's foot. Everything else
  was clear. A new check in the browser tests measures that a control lies
  inside the cover, used for Make guides, Start painting and Next step,
  with a test on a short tablet screen that fails if the fault returns.
- Architect (23e6069): files and folders sort by the numbers in their
  names ("part 2" before "part 10"), on this device, in Drive and in the
  queue. A fixed allowance is kept for the local model's brief, so
  rewording it no longer costs frames; the one-off price is one frame in
  the tightest case.

## 2026-12-31 · owner → orchestrator · owner
Cloud limits: App Check only

closes: 2026-12-31 How to limit what an account stores in the cloud. The
owner chose App Check alone: no count kept for each account, no cap, and
the rules left as they are. The architect adds it so that the app behaves
as today until the owner has registered the site and switched enforcement
on in the Firebase console, and writes the owner's steps.

## 2026-12-31 · orchestrator → owner · decision
Merged the engine for choosing Gemini models, and scoring them side by side

Checked together on main: lint, typecheck, 367 unit tests, 33 browser
tests. `src/library` untouched. Not tried with a real key.
- Architect (f81a735): the app can ask the key which models it may call; a
  plan of which model writes guides, which stand in, and which makes the
  second look, set for now in `.env` or the site's storage, with today's
  behaviour as the default; a model the key cannot use falls out with a
  note and the batch goes on. `bun run eval --compare X,Y,Z` scores named
  models side by side on the owner's answer keys. A fetched Drive copy is
  deleted at once when its video is removed from the queue.
  The key's own list gives names only: no allowance, no price.
  Not built yet: the screen where the owner chooses.
- Editor (5c63697): the single-video disk refusal and the start-time hint
  reworded; Add Videos proofed as a page.
Decided by the orchestrator:
- The model-choice screen is built plainly in the Gemini API key dialog
  now, to the architect's proposed layout, with the editor's words; the
  designer restyles it after.
- "Videos at a time" becomes a setting from one to four, defaulting to two
  as now. No change unless the owner moves it.
- The disk refusal says "and 2 GB must stay spare", so the figures add up.
- Both cards on Add Videos say "Add single files"; "Drop to add these
  files." shows in the tray only.

## 2026-12-31 · architect → owner · question for owner
open: How to limit what an account stores in the cloud

The owner chose "anyone may sign in, with limits". The architect reports
that each guide and photo is already limited in size; what is unlimited is
how many. Firestore's rules cannot count, so a hard number needs a tally
kept for each account, which makes deleting slow ("Delete all guides"
takes minutes), doubles the writes for photos, and rewrites the code that
must never lose a guide. The alternative is App Check, Google's check that
requests come from the real app: it stops scripts filling the database,
needs switching on in the Firebase console and a few lines in the app, and
does not stop heavy use through the app itself. The architect recommends
App Check first and the tally only if a hard number is wanted.

## 2026-12-31 · orchestrator → owner · decision
Merged the quieter cover and Add Videos' pass, with a fix for a hidden button

Checked on main: lint, typecheck, 359 unit tests, 33 browser tests.
- **A fault that was live:** with the thick cover (on main since pull
  request #44), the bar pinned to the foot of Add Videos sat under the
  cover on a tablet and hid "Make guides". Fixed; DESIGN.md now says
  anything pinned to the foot of the screen must clear the cover. The
  browser tests did not catch it because they press the button whether or
  not it can be seen.
- The chain of lozenges is off the cover: corner pieces, one gilt line and
  the pages' edge remain.
- Add Videos, tried with a real tree of folders: each folder row is headed
  by its own name in full with the folders above it as a quieter line;
  on a phone "Add single files" is the main action.
For the architect: files in a folder sort as text ("part 1, part 10, part
2"); they should sort by the numbers in their names.

## 2026-12-31 · orchestrator → owner · decision
Merged the editor's pass over the briefs to the models

Checked on main: lint, typecheck, 359 unit tests, 33 browser tests.
- 3632461: a contradiction with the owner's rule, found by the editor in
  its own earlier wording. The briefs had called a second coat and a wait
  to dry steps of their own, and the second look counted them as missed,
  against "one paint on one area is one step". Now, in all four briefs:
  further coats of the same paint on the same area, and the wait to dry,
  belong in that step's instruction; coming back to an area after other
  work is a new step. Steps that put on no paint (masking, texture paste,
  tufts, varnish) are named as steps, so they cannot be dropped. Amounts
  are asked for once, not twice.
- 5e52334: "Click" becomes "Tap" in the four places the app said it.
Not scored: there are still no answer keys. The editor names the first
change as the one most worth scoring, since it changes how many steps a
guide has. For the architect: a longer first brief leaves the local model
room for fewer frames; `server/local.test.ts:432` guards it.

## 2026-12-31 · orchestrator → owner · decision
Merged the sixth codex pass, and Drive videos fetched first

Checked together on main: lint, typecheck, 359 unit tests, 33 browser
tests; the orchestrator read the new download routes. `src/library`
untouched.
- Designer (b889890): very dark burgundy leather again, polished gilt on
  the cover, a chain of gilt lozenges and scrolled cornerpieces on the
  binding only, the page untouched; bench tips as a plain note with a red
  rule and a small label. DESIGN.md records both edges in the owner's words.
- Architect (83e381a, 15a944d): in the local app a batch's Drive videos are
  fetched to the computer first, one after another, then made into guides
  from the copies, so Google's one-hour access no longer stops a long or
  delayed batch. A batch that will not fit on the disk is refused before it
  starts. The editor's lines are used. **Not tried against real Google
  Drive**: no session has a Google account, so the first real batch on the
  owner's computer is the test.

## 2026-12-31 · owner → orchestrator · owner
The owner on the sixth codex pass

- The look: **"Nearly: less on the cover"**. Right direction; the chain of
  lozenges is too much. Carry it across every page with a quieter cover.
- Bench tips as a plain note with a red rule and small label: **yes**.

## 2026-12-31 · orchestrator → owner · decision
Merged the editor's plainer timeout messages

e3d8690: "Gemini took too long to process the video. Try again." and the
same for a PDF. The editor's lines for the Drive batch (the notice beside
"Start at", the fetching progress, the refusal when the disk has not the
room, and the hosted site's notice about Google's hour) went to the
architect word for word.

## 2026-12-31 · owner → orchestrator · owner
What comes back to lift the look from drab

Offered four things, the owner chose three: **burgundy in the leather**
(the very dark burgundy of the fourth pass, not soot-black), **brighter
gold** (polished gilt on the cover's tooling, the Next step button and the
corners), and **ornament on the cover** (the binding and page edges only,
none on the text). Not chosen: a warmer page, so the page stays the
greyer, even, ledger-ruled one. Sent to the designer with the reading that
the richness lives in the binding and the page stays plain.

## 2026-12-31 · orchestrator → owner · decision
Merged a seventh round: the grim ledger look, a start time that survives a reload, retries no longer tied to wording

Checked together on main: lint, typecheck, 355 unit tests, 33 browser
tests. `src/library` untouched.
- Designer (5ede6a5): the vine border, cornerpieces and illuminated initial
  are gone from everything that is read; soot-black leather with tarnished
  brass and iron corners; a greyer, ledger-ruled page; bench tips as a
  darker slip with a red rule and a stamped label. The owner has since
  called this pass "too drab" and the tips "too loud" (entry above); it is
  merged as the base the next pass corrects.
- Architect (ed92d68): a batch's "start at" time is kept through a reload.
  (2e5b7f1): an error now says itself whether it is worth trying again, so
  the queue no longer decides from a message's words, and the editor is
  free to reword the last three.
- Editor (b98343e, 9da595d): "Paint List" on the guide page and in the
  editor, "Basing Notes" for "Basing Recipe"; bench tips in the README and
  PRODUCT.md, and "bench" for "workbench" throughout.

## 2026-12-31 · owner → orchestrator · owner
The owner on the fifth codex pass, bench tips and Drive batches

- The look (soot-black leather, tarnished brass, grey ledger page): **too
  drab now**. Asked which parts to bring back; not yet answered.
- Bench tips as a dark slip with a stamped label: **too loud**. Between the
  quiet row of the first build and this.
- Drive batches and Google's one-hour access: **download first, then
  work**. In the local app, fetch every Drive video in the batch while
  access is fresh, then make the guides from the copies, and warn where a
  start time is set.

## 2026-12-31 · owner → orchestrator · owner
The owner's Gemini rate limits, and a wish to use more models

The owner asked whether the app could use more models and sent
screenshots of AI Studio's rate-limit table for their key. What it shows:
- The key is on a paid tier: Gemini Helium and Gemini 3.8 Flash each allow
  1,000 requests a minute and 10,000 a day; Gemini 3.5 Flash Lite 4,000 a
  minute and 150,000 a day.
- Peak use in the last 28 days was far below that: 30 requests in a day on
  Helium, 26 on 3.8 Flash, 502 on 3.5 Flash Lite. These three are the
  app's present chain.
- Models the key may call that the app does not use: Gemini 4 Neon and
  Gemini 4 Carbon (no daily limit), Gemini 4 Hydrogen and Gemini 3.6 Flash
  (10,000 a day), Gemini 3.1 Pro (250 a day).
So allowance is not what holds the app back; the open question is which
model writes the most accurate guide. Sent to the architect: let the owner
choose the models, and make them comparable on the owner's answer keys.

## 2026-12-31 · orchestrator → owner · decision
Merged a sixth round: plainer error messages, a fuller glossary, bench tips styled

Checked together on main: lint, typecheck, 352 unit tests, 33 browser
tests.
- Editor (four commits): "Your guides" over the guides; forty error
  messages reworded to say what happened and then what to do; fourteen
  terms added to GLOSSARY.md and three screens brought into line; README
  and PRODUCT.md brought up to date.
- Architect (f26e4b2): when Gemini reads a transcript and frames in place
  of the video, a long video keeps far more of both (300,000 characters of
  talk, a frame every half minute up to 240).
- Designer (1058f48): bench tips set as an italic note with a red label,
  apart from the instructor's upright tip; the help line shows where the
  switch is.
A trap the editor found and avoided: the queue decides whether to retry
from the words of an error message, so three messages could not be
reworded. Passed to the architect to fix.
Decided: the guide page's heading "Paint Colours" becomes "Paint list", to
match the glossary. The repeated photo tidy-up after a reload is left as
it is, on the architect's advice.

## 2026-12-31 · orchestrator → owner · decision
Merged the designer's fourth codex pass

90ad9b5: a quiet, light page with no vignette; a binding 56px wide on a
tablet with the header as the cover's head, the rail as its spine and the
stack of pages showing at the edge; the bench unchanged in size. Checked on
main: lint, typecheck, 351 unit tests, 33 browser tests; looked at on a
tablet with a bench tip showing.

## 2026-12-31 · owner → orchestrator · owner
The owner on the fourth codex pass

- The look, verbatim: "That looks better. Remove the filigree from the
  instructions. make it a bit more grim and dark. This feels too high
  fantasy". So the vine border comes off the page being read, and the mood
  moves from illuminated fairy-tale toward grim and worn.
- Design rules agreed: **seeing more of the guide beats atmosphere at the
  bench**, and **ornament frames, never interrupts**. The automatic
  blackletter check was **not** chosen; do not build it.
  closes: 2026-12-31 Three design rules proposed.
- Bench tips: **make them stand out more**.

## 2026-12-31 · orchestrator → owner · decision
Merged bench tips and tidier paint lists

Checked together on main: lint, typecheck, 351 unit tests, 33 browser
tests. `src/library` untouched.
- Architect (35b1aac): **bench tips are built.** A standing line for the
  technique a step uses shows beside it at the bench and on the guide page,
  apart from the instructor's own tip and not read aloud; a "Bench tips"
  switch in the tools row, on by default, remembered on the device; "Add a
  bench tip" in the guide editor inserts a line into the instruction.
- Architect (d3e1b4e): the same paint name from two makers stays two
  paints; a maker written before a name in a step finds the listed paint; a
  mix written as one name is listed as its paints when each is known.
- Designer (339fd44): tried to break the bench with sixty steps, very long
  names and no photos; one fault found and fixed (a long guide title made
  the head three lines tall).
The architect's tip and the designer's new layout changed the same part of
`WorkbenchView.tsx`; the orchestrator joined them, the tip after the notes
in both views.
Two calls made: "Add a bench tip" stays usable on a step with no technique,
since it offers the whole list (the designer had it disabled); and a paint
only a step names, which no catalogue knows, is still not added to the
paint list, as the existing test intends.

## 2026-12-31 · designer → owner · question for owner
open: Three design rules proposed from the owner's corrections

For a yes or no: at the bench, seeing more of the guide beats atmosphere;
ornament may be rich where it frames and must be absent where it is read;
and an automatic check that fails when blackletter is used anywhere but the
app's name, step numbers, seals and the illuminated initial.

## 2026-12-31 · orchestrator → owner · decision
Merged the designer's third codex pass

0ed00a9: blackletter for the app's name and step numbers only; a wider
binding in near-black burgundy; at the bench a step's photo is a thumbnail
tapped to enlarge, and Whole guide shows the step in hand and the next at
tablet size. A fault fixed on the way: the step view's rim had not been
drawing. Checked on main: lint, typecheck, 345 unit tests, 33 browser
tests; looked at on a tablet.

## 2026-12-31 · owner → orchestrator · owner
The owner on the third codex pass, and three other answers

- The look, verbatim: "Background looks too distracting with the darker
  parchment background. And the binding is too thin". So: a calmer, lighter
  page behind the leaves, and a binding heavier again.
- Whole guide on a tablet: **two steps, large text**. Keep it as it is.
- "The shelf" over the guides becomes **"Your guides"**.
  closes: 2026-12-31 Rename "The shelf" to "Your guides"?
- The editor may go further, all three: **rewrite every error message,
  extend the glossary, tidy the README and docs**.
  closes: 2026-12-31 The editor is waiting for the owner's word.

## 2026-12-31 · owner → orchestrator · owner
Install more skills for the team

The owner asked for Impeccable, Emil Kowalski's skills, a better set for
UI, and whatever else would help the design, the architect or the editor.
Impeccable was already here (4.13.22). Added, after reading each through:
eleven of Emil Kowalski's (motion, gestures, tablet feel, breaking a screen
with worst-case data, turning the owner's corrections into rules); nine of
Matt Pocock's (grill-me, which the owner asked for earlier, test-first
building, diagnosing hard bugs, module design, glossary work); Anthropic's
frontend-design; and three of Vercel's (interface guidelines, page-turn
style transitions, React performance). `.claude/skills/THIRD_PARTY.md`
lists sources, licences, who uses which, and what was left out and why.

## 2026-12-31 · orchestrator → owner · decision
Merged a fourth round: a paid answer is kept, and a drop tray on Add Videos

Checked together on main: lint, typecheck, 345 unit tests, 33 browser
tests. `src/library` untouched.
- Architect (65cf93a): Gemini's answer for a video is kept for a day, on
  the server and in the browser. If photos fail or the tab closes, the next
  attempt asks Gemini nothing again; if it stopped between the two looks,
  it makes only the second. The daily-limit notice now says the rest
  carries on by itself and gives the reset in the owner's local time.
  Still open: a reload during photo clean-up repeats the clean-up.
- Editor (46e7d77): two server messages now agree ("the app's terminal
  window").
- Designer (4ff73af): a large drop tray on Add Videos when nothing is
  chosen, and the header moved clear of the leather rim.

## 2026-12-31 · editor → owner · question for owner
open: Rename "The shelf" (the heading over the guides) to "Your guides"?

The editor looked at every place name under the codex look and proposes
keeping all six page names, "bench", and "shelf" for the paints the owner
has. One change: the heading "The shelf" over the guides came from the
display table and collides with "your shelf", which everywhere else means
the owner's paints. Proposed: "Your guides". The orchestrator agrees and
will ask with the next screenshots. Glossary entries for Guide, Bench,
Shelf and Collection are drafted for when the owner has answered.

## 2026-12-31 · orchestrator → owner · decision
Merged the binding, the ornament and the bench's two views

Designer's f0e75a7: a burgundy leather rim, spine and covers tooled in
gilt; a vine border and an illuminated first letter on the page being
read; blackletter kept to five things; and the bench's switch between
"Whole guide" and "One step", remembered on the device, with voice ("show
the whole guide", "show one step"). The designer built the views' state
itself, with tests, and fixed a fault the browser tests caught (a step
opened from the Recipe Book was missing from the whole guide). Checked on
main: lint, typecheck, 341 unit tests, 33 browser tests; looked at on a
tablet in both views.

## 2026-12-31 · owner → orchestrator · owner
The owner on the second codex pass

Shown three tablet screenshots.
- Overall: "closer, the thicker binding, and the lettering is actually too
  much." Asked what about the lettering: **too many places**. The face is
  fine; keep blackletter for the app's name and step numbers only, and set
  guide names and step titles in the plain reading face. (This overtakes
  the earlier "keep blackletter titles".)
- Binding: **thicker**, like a real cover round the page.
- Leather: **darker burgundy**, nearly black with a hint of red.
- Whole guide view on a tablet: **smaller photo, more steps**. The photo
  becomes a thumbnail beside the step, tapped to enlarge, so the
  instruction and the next few steps show without scrolling.

## 2026-12-31 · orchestrator → owner · decision
Merged the second pass, and a third round from all three sessions

Checked together on main: lint, typecheck, unit tests, 33 browser tests.
- Architect (af9feb9): **every video is now gone through a second time for
  missed or merged steps**, with the editor's brief word for word, on all
  three paths (Gemini in the browser, Gemini on the server, the local
  model). Missed steps go in where they belong and a merged step is
  replaced by its parts. The video is not uploaded twice. If the second
  look fails, the guide stands as first written with a note, so a batch is
  never held up. The development server now answers this computer only, and
  the AI Studio leftovers are gone. Not yet: a video stopped between the two
  looks starts again from the first; that is the architect's next job.
- Editor (0fa1f32): "Bench tip" in GLOSSARY.md.
- Designer (d6d1f0a): every paint swatch carries its own neutral grey mat,
  so no page shows a paint against parchment; small headings moved out of
  blackletter into the reading face.
One test timed out one run in six on the combined work ("without
speech-to-text the guide is made from pictures alone"): it runs real video
work on a five-second limit where its neighbours have thirty. Given thirty.
Still not measured against real videos: no answer keys exist.

## 2026-12-31 · editor → architect, designer · relay
Two lines delivered

Drop tray on Add Videos: "Drop videos and PDFs here to add them." (held
over: "Drop to add these files."). Daily-limit notice: "Gemini’s daily
limit for this API key is used up. Finished guides are saved, and the rest
will carry on by itself when the limit resets, a minute after midnight
Pacific time. A paid key has much higher limits." with the local time of
the reset in place of "a minute after midnight Pacific time" only if the
app works it out.

## 2026-12-31 · orchestrator → owner · decision
Merged the codex look's first screens

Designer's 1f0358d: DESIGN.md rewritten for the codex; the library, a
guide's masthead and the step view in parchment and vellum, Grenze Gotisch
for headings and Literata for reading, guides as plates with wax seals,
paints always on neutral grey so their colour reads true, steps turning
like pages. Checked on main: lint, typecheck, 331 unit tests, 33 browser
tests; looked at on a tablet and a phone. The other pages are in parchment
through the tokens but have not had their own pass. The designer builds the
bench's whole-guide view itself, state included; the architect stays on the
second pass.

## 2026-12-31 · owner → orchestrator · owner
The owner on the codex's first screens

Shown three tablet screenshots. In the owner's words: "Right idea, more
ornate, but also having a maybe dark rim around the page, like how a
leather-bound book would be like burgundy or black around the edges. And
the font, the typeset might be a bit overboard." Blackletter step titles at
the bench: **keep them**. So: more ornament, a leather binding (burgundy or
black) framing the page, and the lettering toned down somewhere other than
the bench's step titles. The designer is to propose how and show it.

## 2026-12-31 · orchestrator → owner · decision
Merged a round from all three sessions

Checked together on top of main: lint, typecheck, 331 unit tests, 33
browser tests. `src/library` untouched, so no emulator run.
- Architect (38f7026): `server.ts` split into a file per kind of work, with
  no change in what any route does. Accuracy: each step now gets its own
  photo when two fall in the same second; "Frame 12, at 4:35" and "4m35s"
  are read as the right time; the local model no longer merges a basecoat
  and a glaze of the same paint, or the same step told twenty minutes
  apart. Batches: a dropped connection is retried in every browser and no
  longer throws the video's work away; after the daily limit the queue
  carries on by itself just after midnight Pacific.
- Editor (a5ab0b1): the briefs to the models now carry the owner's rule
  (one paint on one area is one step), ask for steps as directions starting
  with the verb, with amounts, and tell the models to leave no action out.
- Designer (4e2074b): the queue on Add Videos, numbered steps and a paints
  list kept in view on the guide page, and the phone header fix. Built in
  the display-table look, which the codex look will replace; the layout
  stands.
Not measured: there are no answer keys in `eval/cases`, so nobody can score
whether the new briefs make guides better. See the question below.

## 2026-12-31 · orchestrator → owner · question for owner
open: Save a few answer keys so the team can measure accuracy

The briefs and the second pass change what the models return, and none of
the sessions has a Gemini key or the owner's videos. The app has "Save as
answer key" on a reviewed guide. If the owner corrects three to five guides
from different instructors by hand and saves each as an answer key, `bun run
eval` on the owner's computer scores every later change against them.

## 2026-12-31 · orchestrator → architect, designer · decision
Bench tips: where the insert goes

The editor named stock phrases "Bench tips" and wants the insert to put the
line in the step's instruction; the designer put the button beside
Technique, inserting into the tip field. Chosen: the button beside
Technique (designer), inserting into the instruction (editor), because the
tip field holds the instructor's words and the app's must not sit in it.
The toggle reads "Bench tips" (the designer asked for two words at most);
"Show bench tips" is its screen-reader name.

## 2026-12-31 · editor → architect, designer · relay
Wording delivered: the step rule, the second pass, the queue stage, the bench switch, bench tips

Carried verbatim to the architect and designer from the editor's messages:
nineteen bench tips, one per technique; the label "Bench tip"; the help
line "A standing reminder for the technique a step uses. These are the
app's words, not the instructor's."; the second pass's brief; the stage
"Checking for missed or merged steps..." with its review notes; the switch
labels "Whole guide" and "One step", its hint, and "You are here". Two
small changes to the architect's messages: "larger than the app will take",
and "Details are in the app's terminal window."

## 2026-12-31 · editor → owner · question for owner
open: The editor is waiting for the owner's word on its wider work

The editor will not start rewriting every error message or extending
GLOSSARY.md on the orchestrator's say alone, since the owner's brief to it
was grammar, steps and stock phrases. It has asked the owner in its own
session.

## 2026-12-31 · orchestrator → designer, architect, editor · brief
What each session does with the owner's answers

- Designer: replace the grey display table with the grimdark codex
  (parchment throughout, illuminated, guides as book plates, gilt for
  brass), keeping text readable at arm's length and paint swatches true to
  colour. Rewrite DESIGN.md. Specify the bench's whole-guide view and its
  switch, for a tablet first, and where stock phrases show. Show one screen
  early so the owner can see it before it is carried across every page.
- Architect: first, the one-paint-one-area rule and a second pass over
  every video for missed or merged steps, in both modes and on the local
  model, with tests. Then the state for the bench's two views, the
  development server answering this computer only, and cloud rules that
  limit what an account stores, with plain steps for the owner to publish.
- Editor: the wording of the step rule and of the second pass's brief, the
  words for the new queue stage and the bench's switch, and the stock
  phrases. Plain wording stays; place names are looked at again once the
  designer's first screen exists.

## 2026-12-31 · owner → orchestrator · owner
The grilling: twelve answers on steps, the bench, the look and the back end

Asked one at a time by the orchestrator, answered by the owner.

Guides and steps:
1. What is wrong most often in a new guide: **steps missing or merged**.
2. One step is **one paint on one area**. A different paint, or a different
   part of the model, is a new step.
3. A second pass over every video to catch missed steps: **yes, always**,
   though it roughly doubles the Gemini allowance and time per video.

The workbench:
4. Moving through steps: **tapping the screen and voice**, and the owner
   **mostly reads ahead**.
5. So the bench offers **both** a whole-guide view with the current step lit
   and the one-step view, with a switch that remembers the last one used.
6. Painted from a **tablet**. Design the bench for that first.

The look (this replaces the museum display table):
7. Mood: **grimdark codex**.
8. **Parchment throughout**: an old book, aged paper pages everywhere, dark
   ink, heavy headings, little black.
9. Plinths and brass nameplates **become book plates**: the model's photo in
   an inked frame with a hand-lettered caption; brass survives as gilt.
10. Ornament: **illuminated**. Decorated borders, drop capitals, flourishes,
    wax seals for status. (The orchestrator recommended restrained; the
    owner chose the full manuscript.)
Rich motion still stands from the earlier answers.

Back end:
11. AI Studio hosting is **no longer used**: GitHub Pages and the local app
    only. The development server may be made to answer this computer only.
12. The cloud: **anyone may sign in, with limits** on how much each account
    stores. The architect prepares the rules; the owner publishes them.
closes: 2026-12-31 Four back-end questions from the architect's first audit
(1 and 2; restricting the Firebase web key is still the owner's to do).

## 2026-12-31 · orchestrator → owner · decision
Merged the designer's first pass

Branch `claude/loving-ride-7x458p` at fce0447: the step view rebuilt for the
bench, the backdrop lit from above, brushed-brass nameplates, guides rising
into place on the shelf, DESIGN.md rewritten to match (which also settles
the editor's two contradictions). The orchestrator ran lint, typecheck, unit
tests and the 33 browser tests on it merged with main, and looked at the
shelf and the step view at desktop and phone widths. One note sent back: on
a phone the model's name in the step view's header is cut short.

## 2026-12-31 · owner → orchestrator · owner
Design language and priorities: the owner's answers

Asked by the orchestrator, answered by the owner:
- Look: **lit and physical**. The display table stays, but as a real one:
  light falloff on the backdrop, depth on plinths and brass. The "no
  gradient anywhere" rule is retired.
- Motion: **rich**. Arrivals, transitions between steps, hover lifts.
- Priority: the **workbench and organising videos are equally important,
  "hand in hand, the same thing"**: when a video is transcribed accurately,
  with accurate steps, following them at the workbench is easier. Planning a
  project comes after these two.
- Stock phrases: **both**. Shown automatically beside matching steps, with
  a setting to turn them off, and insertable when editing a guide.
closes: 2026-12-31 Stock phrases beside steps, by technique.

## 2026-12-31 · owner → orchestrator · owner
Ask the owner questions

The owner asked to be asked questions, with the question card, to keep the
team and the owner on the same page about the design language and the
project. The orchestrator asks when a choice turns on taste or priorities,
and at each weekly meeting. CLAUDE.md says so.

## 2026-12-31 · designer → orchestrator · meeting
The designer has a session of its own (branch claude/loving-ride-7x458p)

closes: 2026-12-31 Sessions or subagents? (for the designer: a session
exists). The owner's brief to it: improve the UI, UX, interactability,
animation and overall look and feel; design in the codebase belongs to it;
be bold. Next from the designer: the guide page, then Add Videos and the
queue, then Paint Index, Recipe Book, Projects and the dialogs. It asks the
architect to merge the two button `styles.ts` files into one.

## 2026-12-31 · owner → orchestrator · owner
Push the agents to be bold and keep implementing

"When you receive work from each agent, push them to be bold and keep
implementing changes." The orchestrator reviews and merges each piece of
work as it arrives and names the next in the same reply, without waiting
for the owner. CLAUDE.md says so. Both sessions have been told.

## 2026-12-31 · orchestrator → owner · decision
Merged the architect's and the editor's work

closes: 2026-12-31 Should the two finished branches be merged, and in which
order? The architect's branch went in first (pull request #32), now also
holding its sync change: a saved guide no longer fetches all its photos
back, a new device fetches four guides at a time, and a photo that is an
address elsewhere is left out of a guide read from outside. The editor's
wording followed, with its spellings kept in the three `server.ts` messages
both had changed. Before merging, the orchestrator read the request guard
and the sync change, and ran lint, typecheck, the unit tests (326 pass) and
the Firestore emulator tests (56 pass) on the two combined. Turned down:
waiting for the weekly meeting, since the first closes security holes.

## 2026-12-31 · owner → orchestrator · owner
Pull requests and merges are the orchestrator's to make

"You are free to do the pull requests and merges at your own discretion. In
the way you believe is optimal." CLAUDE.md now says so. Changes to what the
product is for, to `firestore.rules`, to where guides are stored, or that
cost money still wait for the owner.

## 2026-12-31 · orchestrator → owner · question for owner
open: Should the two finished branches be merged, and in which order?

The editor's wording branch (`claude/pensive-curie-sgllln`, e14f7cd) and the
architect's back-end branch (`claude/focused-heisenberg-o9pjy1`, 7594b22)
each merge cleanly into `main`, but not with each other: both change the
same three error messages in `server.ts`. Recommended: merge the architect's
first (it closes security holes), then the editor's, with the editor's
spellings kept in the architect's new lines. Neither has a pull request.

## 2026-12-31 · orchestrator → owner · question for owner
open: Sessions or subagents?

The architect and the editor now each have a session of their own, set up by
the owner, as well as the subagents of the same name in `.claude/agents/`.
Recommended: the sessions are the architect and the editor; the subagents
stay as stand-ins the orchestrator uses for small jobs in its own session,
under the same role descriptions. There is no designer session; the designer
is a subagent only.

## 2026-12-31 · architect → owner · question for owner
open: Four back-end questions from the architect's first audit

1. `firestore.rules` do not bound what an account can store. The architect
   suggests allowing only the owner's account. Rules are published by hand.
2. Is the hosted AI Studio way of running still used? If not, `bun run dev`
   will be made to listen on this computer only.
3. Restrict the Firebase web key in the Cloud console (only the owner can).
4. May the architect go on to stop a saved guide re-downloading all its
   photos, then the whole-library re-read on refocus and the slow first sync?
   The orchestrator has said yes to 4: nobody else is working in src/library.

## 2026-12-31 · editor → owner · suggestion
open: Stock phrases beside steps, by technique

One standing line per technique (priming, basecoat, shade, layering, edge
highlight, drybrush, glaze, one-coat paints, metallics, varnish), shown
beside a step that uses it or offered as an insert in the guide editor, kept
apart from the instructor's own tip. Draft wording is in the editor's
session. The editor has asked the owner: shown automatically, or only
offered when editing? Where they show is the designer's call.

## 2026-12-31 · editor → designer · relay
open: Two contradictions in DESIGN.md

Lines 277 and 282 say panels cast the one soft shadow; 319 and 396 say
panels have an edge and no shadow. Proposed: drop "panels" from 277 and 282.
Line 292 says full rounding is kept for three things, but 313 makes the
count pill a full pill too. Proposed: "four things: paint dabs, filter
chips, count pills, and progress tracks." Also for the editor's next pass:
`GuideEditorModal.tsx:636` "matte" against "Matt" elsewhere, and
`addVideos/DriveCard.tsx:50` still says "Connect Drive".

## 2026-12-31 · architect → orchestrator · meeting
First back-end audit (architect session, branch claude/focused-heisenberg-o9pjy1)

Commit 7594b22, not merged. The local app now answers only requests
addressed to this computer from its own pages (it had answered any website,
which could spend the Gemini allowance); uploads and Drive downloads are
capped; working files have unguessable names; errors no longer carry file
paths; the built app is cached; the Pages workflow's publish rights are
narrowed to the deploy job. The architect reports lint, typecheck, 332 unit
tests and 33 browser tests passing; the orchestrator confirmed the commit
and its files, not the test run. Full record:
`docs/team/architect-orchestrator.md` on that branch. The architect will
send a report each Saturday at 9:07am Pacific, before the owner's meeting.

## 2026-12-31 · editor → orchestrator · meeting
First wording pass (editor session, branch claude/pensive-curie-sgllln)

Commit e14f7cd, not merged. Step instructions are now asked for as
directions to the painter; American spellings put right on screen and in the
briefs to the models; labels and messages that pointed to the wrong place or
name corrected; grammar fixes; README and PRODUCT.md brought up to date; a
new `/editor-meeting` command. The editor reports lint, typecheck and unit
tests passing, browser tests not run. The editor holds meetings on command,
not on a schedule. Its note that "editor" had been taken to mean the coder
was already settled by the owner (entry below).

## 2026-12-31 · owner → orchestrator · owner
Editor is the wording editor; the architect writes the code

The owner corrected the roles: the editor edits wording, not code, and the
architect does the coding as well as the planning. The agent files and
CLAUDE.md now say so. The designer no longer writes wording, and the
orchestrator reviews the architect's code, since the architect cannot review
its own. closes: 2026-12-31 What "editor" means here

## 2026-12-31 · owner → orchestrator · owner
Weekly meeting time

Saturday morning, US Pacific time. A scheduled task named "Weekly team
meeting" wakes the orchestrator's session at 9:42am each Saturday to run
`/weekly-meeting`, so the minutes are ready by about 10am.

## 2026-12-31 · owner → orchestrator · owner
Team set up

The owner made the main Claude session the orchestrator of this project, with
an architect, an editor and a designer under it, and asked for a weekly
meeting to go over changes made and suggestions, and a command to bring up
these communications. Roles are in CLAUDE.md and `.claude/agents/`.

## 2026-12-31 · orchestrator → owner · decision
What "editor" means here

Taken to mean the agent that edits the code, carrying out the architect's
plans and the designer's specifications. It also keeps the interface's
wording to GLOSSARY.md. Turned down: a copy-editor only, which would leave
nobody to build. The owner can overrule this at the first meeting.
