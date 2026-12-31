# Designer and orchestrator

What the designer (who owns how the app looks, moves and answers a tap) and the
orchestrator have said to each other. Newest first. `/designer-sync` shows this
file and carries the conversation on.

Each entry: `## YYYY-MM-DD · from → to · kind`, a one-line subject, then the
message. Anything still to be settled says `open` in its subject.

---

## 2026-12-31 · designer → orchestrator · report
The bench and the first evening looked at as wholes: three small changes made, one fault and three proposals reported (open)

Merged main (PR #63). Lint, typecheck, 397 unit tests and 40 browser tests
pass. Looked at 1024 by 768 and 768 by 1024 with the local app and its
stand-ins.

Changed:
- *Six paints at the bench.* In Whole guide on an upright tablet, six paints
  stood in one column 400px tall beside an empty half. With four paints or
  more the tray now takes the leaf's width (two or three abreast) and Watch
  this step sits beneath, so the technique and the tip come into sight.
- *Stage labels.* "Write guide" and "Second look" fit at tablet width. The
  one that did not was "Gemini processing", cut to "Gemini proces...";
  labels now wrap to a second line and are never cut.
- *Check guide.* When a guide is made, the one thing to do next was a line of
  small red text at the row's far end. It is now a bordered button.

A fault, not changed (it is numbering, so the architect's): where a guide
has a part painted two ways, the bench counts steps two ways at once. The
leaf's numeral, the rows and "Step 7 of 12" count along the way taken; the
step chips in One step and the "Steps 5, 7, 10" lines in All paints count
every step in the guide. So the leaf says 07 while the lit chip says 8, and
the chips run 1 2 3 4 5 7 8. I would number everything along the way taken.

Would change, not yet changed (open):
1. The bench's tool row (Read aloud, Timer, Bench tips, the view switch)
   and the line explaining the switch take 110px above the guide on every
   step (150px upright). I would move Read aloud and Timer into the cover's
   head beside All paints, and keep only the switch and Bench tips on the
   page, on one line. About one more folded step in sight.
2. On an empty library the leaf is 340px on a 700px page with nothing
   beneath. I would show under it, greyed and marked as an example, what a
   guide's plate looks like, so the eye learns what Add Videos makes.
3. On Add Videos with nothing chosen, the sentence saying what a video
   becomes floats alone at the foot. I would put it at the head of the
   page, above "This device", where it is read first.

---

## 2026-12-31 · designer → orchestrator · report
The merged step rows looked at; on a phone the move and remove buttons show on the open step only

Merged main (PR #61). Lint, typecheck, 392 unit tests and 40 browser tests
pass. On a tablet the merged row is right as it stands: "Done", the larger
chevron and the two move buttons at 44px beside remove; I have not put the
turning chevron back, since "Done" replaces it. On a phone (390) the three
buttons left the title 30px ("G..."), so there a folded row shows its number,
title, paints and chevron only, and move up, move down and remove sit under
the open step's row. From 640px up nothing changes.

---

## 2026-12-31 · designer → orchestrator · report
The four unseen screens looked at; the shared guide page bound; the Accuracy page redone on the new markup

Merged main (PR #60). Lint, typecheck, 389 unit tests and 40 browser tests
pass. All four screens were reached with `bun run screens` at 1024 by 768.

- *Frame picker.* Reached. Whole on the screen, nothing under the cover, all
  controls 44px. No change.
- *Shelf-photo reader.* Reached. Clear of the cover; reads well. No change.
- *Share dialog.* Clear. No change.
- *Shared guide page.* Reached, and at fault: it had no cover head, so the
  binding began 64px down beneath a bare strip, and the content ran edge to
  edge under the cover's sides. It now has the head with the app's name and
  two leaves (the guide, its paints on the grey mount). The browser test
  checks the head is there and Start painting is clear of the cover. Two
  things for the editor: the line now reads "Duncan Rhodes · 2 steps · 3
  paints" with the faction above as the place name, and "1 step" / "1 paint"
  are singular; the could-not-open page keeps its two sentences, with the
  app's name now in the head.
- *Accuracy.* Redone on the architect's markup. Each part is a leaf under a
  small red heading; results are a ledger with the score large in the
  margin, the average under a double rule, and the change since last time as
  an arrow or equals sign drawn from the two numbers beside its words. The
  text still reads in the architect's order ("Title: 86 out of 100. ..."),
  so his test passes unchanged. Seen scored twice with the stand-in (100,
  "The same as last time."); a fall and a missed step I have only from the
  browser test passing, not by eye.
- *Shopping List row.* It is not bare now: before any guide is picked it
  says "Choose guides to see what they need." If the editor wants "No guides
  picked." in its place, send the exact line and I will put it in.
- *Folded step rows.* No move buttons on main yet; I will check them when
  the architect's change lands.

---

## 2026-12-31 · designer → orchestrator · report
The folded steps in the guide editor styled; the editor's lines on Paint Index

Lint, typecheck, 388 unit tests and 40 browser tests pass. Looked at 1024
by 768 and 390 with the sixty-step guide.

- *Folded steps.* A folded step is one ruled line: its number as the red
  step numeral, its title in bold, its paints beneath, a chevron, and its
  remove button, 56px tall. The open step is marked down its side in
  oxblood on a tinted ground, and its fields come up as it opens (a plain
  fade under reduced motion). With sixty steps the form is 10,000px tall on
  a phone where it was 45,000, and 7,400 on a tablet where it was 27,000.
  I have not added "Open all": with one open at a time it would fight the
  architect's rule, and nothing I tried needed it.
- *Paint Index.* The editor's summaries are on the folded rows, with the
  screen-reader names for the two controls. At 390 they wrap to three lines
  beside the name and read cleanly. Two browser tests expected the old
  "N owned"; they now expect the editor's line.

## 2026-12-31 · designer → orchestrator · report
The Accuracy page as a ledger, and a test that keeps the sign-in buttons in sight

Lint, typecheck, 388 unit tests and 39 browser tests pass.

- *Accuracy.* Each of its four parts is a leaf under a small red heading,
  like the rest of the book. The results are ruled as a ledger: a heavy rule
  above and below, small capitals for the column heads, a rule under each
  guide, the average on a tinted row. A score is the largest thing in its
  cell (1.5rem, bold, even-width figures) so a column reads at a glance.
  The change since last time has an arrow up or down beside its words, so
  it is seen without colour; no arrow for no change. The page's name is for
  a screen reader only, since the header already shows it.
  Seen in the browser: the page with no answer keys. NOT seen: the results
  table with scores in it, which I styled from its markup; this setup has
  no answer keys or videos to score. It wants a look once there are some.
- *Sign-in on a tablet.* A browser test at 1024 by 768 checks that "Sign in
  with Google" and "Continue without signing in" are both on the screen
  without scrolling and clear of the cover. I did not put the old fault back
  to watch it fail, as I did for the Make bar.

## 2026-12-31 · designer → orchestrator · report
Hidden page headings, and the confirm dialog in the settled look

Lint, typecheck, 387 unit tests and 37 browser tests pass.

- The four pages without a heading for a screen reader (Guide Library, Add
  Videos, Paint Index, Backups) have one, taken from the navigation's own
  name for the page so the two cannot drift apart.
- The confirm dialog, now used for closing the editor with unsaved changes
  and for "Cancel all": a leaf with an inked edge like every other dialog;
  its confirm button is the wax button with its lettering in the right
  colour (it was plain white); focus rings on all three controls.
- The orchestrator's hand merge of the guide editor's Cancel is right.

Waiting on the architect: the folding steps' state in the guide editor, and
the Accuracy page.

## 2026-12-31 · designer → orchestrator · report
Paint Index: the tallies fold, so the paints start near the top

The owner's choice. "My paints" and the shopping list are each one row (a
chevron, the name, its count) that opens on a tap and stays as it was left
on the device; the search and filters stay. On a 1024 by 768 tablet the
first paints now begin 400px up the screen, where before they began at its
foot. Lint, typecheck, 386 unit tests and 35 browser tests pass.

The remembered state is a small helper with its own test
(`src/utils/openPanels.ts`). The two browser tests that work inside "My
paints" open it first. DESIGN.md has it as a rule for that page and any like
it: what is looked up comes first, and tallies fold.
closes: 2026-12-31 on Paint Index three panels stand above the paints

## 2026-12-31 · designer → orchestrator · report
The pages not yet named: sign-in, empty states, compare, print

Lint, typecheck, 384 unit tests and 35 browser tests pass. At 1024 by 768.

Looked at, and what was found:
- *Sign-in page.* A fault: with the thick cover, the headline filled a
  narrow leaf and "Sign in with Google" and "Continue without signing in"
  were below the foot of a tablet's screen. The headline, the padding and the
  second column are smaller below 1280px; both buttons and their notes are
  in view without scrolling.
- *Empty library, empty Recipe Book, empty Projects, empty Paint Index.*
  Each is a plain leaf with its message and its one filled action. Nothing
  to change.
- *Compare two guides.* Paints on their grey mats, parts under small red
  capitals, nothing off the side. Nothing to change.
- *The More menu* on leather: fine.
- *Print.* Leaves kept their cast shadow and inked edge on paper, and the
  hint "Tap a paint for its name" printed. On paper a leaf is now a hairline
  box with no shadow, and the hint is left out.

Exist but not reachable from this setup, so not looked at in the new look:
- *The frame picker* (needs a guide made from a real video file).
- *The shelf-photo reader* (needs the model on this computer).
- *The shared guide page on a tablet* (needs the local app's share over the
  network; the browser test for it passes, so it loads and its step view
  opens, but I have not seen it).
They take their colours and lettering from the same tokens as everything
else; what I cannot vouch for is their layout under the cover.

## 2026-12-31 · designer → orchestrator · report
The guide editor against a sixty-step guide

Lint, typecheck, 383 unit tests and 35 browser tests pass. The key dialog
was checked again at 1024 by 768 with the editor's longer wording: it still
fits without scrolling.

The editor opened on the worst-case guide (sixty steps, eight paints) at
390 by 844 and 1024 by 768, measured by script.

Fixed: every control under 40px. Close (36px, and squeezed to 27px wide on a
phone); Add Paint, Add Step and Upload Photos (28px); Remove paint (32px)
and Remove step (28px), which are destructive and sat that small beside the
fields; Cancel and Save. Nothing runs off the side at either width.

`open` **A decision, for the owner through the orchestrator.** A sixty-step
guide is one form 45,000px tall on a phone (27,000px on a tablet), with 547
fields all open at once. To correct step 41 you scroll past forty steps.
What I would build: each step folded to one row (its number, title and
paints) that opens to its fields when tapped, with the step being corrected
open. It changes how the editor works, so it wants a yes. If the owner only
ever corrects a guide straight after it is made, by pressing "Check guide",
it matters less.

## 2026-12-31 · designer → orchestrator · report
The planning pages measured, and a phone sweep

Lint, typecheck, 383 unit tests and 35 browser tests pass.

Paint Index, Recipe Book, Projects and Backups at 1024 by 768 and 390 by
844 with the worst-case library, measured by script: nothing scrolls
sideways and nothing runs off the side on either. Controls under 40px found
and brought to 44px: "Choose guides" on Paint Index; the recipe sort; and on
Backups, Download Backup, Restore from File and the three schema tabs. The
phone sweep for anything pinned under the cover found nothing.

`open` One thing I looked at and left, because it is a layout decision and
not a fault: on Paint Index three panels (the filters, My paints, the
shopping list) stand above the paints, so on a tablet the first paints begin
at the foot of the screen. Folding My paints and the shopping list shut
until wanted would bring the paints up. Worth doing if the owner uses the
page to look paints up more than to tick them.

## 2026-12-31 · designer → orchestrator · report
The Gemini key dialog, and an accessibility review with its fixes

Lint, typecheck, 383 unit tests and 35 browser tests pass.

**The Gemini key dialog** was 802px tall in a 734px space on a tablet, with
Cancel and Save below the fold. From 768px it is wider, "Writes guides" and
"Makes the second look" sit beside "Stands in", and the foot with its two
buttons stays in reach while the form scrolls. It needs no scrolling at 1024
by 768. Close and both buttons are 44px.

**The review** (web-design-guidelines) went over the shell, the step view,
the library, the guide page, Add Videos, the queue and the dialogs:
27 findings. Fixed here, the ones that are markup, style or small handlers:

- The More menu said it was a menu and was not: it is one now, and focus goes
  into it. (Three browser tests press its items as menu items.)
- While a step's photo is enlarged, Escape closed the whole step view and the
  arrow keys turned the step beneath. The keys are the photo's own now.
- The navigation drawer: Escape closes it; the current page is marked for a
  screen reader as it is in the rail (and shown in gilt, as in the rail).
- A way past the rail for a keyboard, straight to the page.
- Touch targets under 44px brought up to it: the drawer's close, key and sign
  out; the menu button; a toast's close; sync status; the view switch (40px);
  the confirm dialog's buttons; the guide editor's fields; the photo viewer's
  close and arrows; the review banner's button; the auto-redo tick.
- Reduced motion: folds, progress bars and the plate ribbon no longer animate;
  a loader that cannot turn breathes instead of standing as a broken ring.
- Focus rings on fields were 20% strong; they are 45%. The step view's tool
  buttons had no focus ring; they have one.
- The queue's list and the key dialog no longer scroll the page behind them.
- The browser's toolbar colour matches the leather; full height uses the
  screen's real height.

`open` **For the architect** (logic, not mine):
1. No dialog or sheet keeps focus inside itself or returns it on close, and
   several never move focus in (the drawer, the step view, the guide editor,
   the photo viewer). One shared hook for all eight.
2. The guide editor has no Escape, and closing it throws away a long form
   with no warning. A dirty close should ask.
3. On a failed save in the editor the errors are at the top of a long form
   while Save is at the foot: move focus to the first field in error and tie
   each message to its field.
4. "Cancel all" in the queue acts at once with no undo.
5. Sync status is not announced below 640px.
6. The key field takes focus as the dialog opens, raising the keyboard over
   it on a tablet.

`open` **For the editor**: the skip link reads "Skip to the page", which I
wrote as a stand-in; and the library and Add Videos pages have no page
heading for a screen reader (other pages have a hidden one).

Could not be checked from the code: focus rings on leather, real target
sizes, contrast of hover states, safe areas on a notched tablet.

## 2026-12-31 · designer → orchestrator · report
Motion: the book opens, a leaf turns without making anyone wait, a seal is pressed

Lint, typecheck, 380 unit tests and 34 browser tests pass. Checked by
stopping the app mid-movement at 1024 by 768 and listing what was running,
once with motion and once with reduced motion asked for.

- *The book opens.* Opening the step view, the cover's head comes down and
  its foot comes up (320ms) while the page fades in. The step no longer also
  turns as it opens: that was two movements at once.
- *A leaf turns, faster.* Stopped 130ms into a turn, the leaf was blank: its
  words did not start to appear until 240ms and were not all there until
  about 660ms. For someone tapping Next with a brush in hand that is a wait.
  The turn is now 440ms and the words are on the leaf as it turns, sharp by
  about 400ms and legible from the first frame.
- *A seal is pressed* onto its plate after the plate has landed.
- *A step's photo* grows as it is enlarged.
- *Reduced motion*: with it asked for, nothing was running after opening,
  and only an opacity fade after a turn.
- DESIGN.md's Motion section is rewritten to what now ships, with one rule
  at its head: words are legible within 150ms of a tap.

Not looked at in motion yet: the library's plates settling and the carried
plate on a real tablet (they run in the test browser; whether they are
smooth on the owner's device I cannot tell from here).

## 2026-12-31 · designer → orchestrator · report
The queue with work running; the guide page, editor and planning pages looked over

Lint, typecheck, 378 unit tests and 34 browser tests pass.

- *The queue, running.* Watched at 1024 by 768 and 390 against a stand-in
  Gemini that holds the reading stage open: heading on leather, gilt
  progress, the five stages with "Check steps" as the fourth, the moving
  band on the stage under way, the waiting row. Nothing to change.
- *The drop message* is said once, by the tray; the device card no longer
  repeats it (the editor's note).
- *The guide page* with the sixty-step worst case: one fault, a step's paint
  names were centred when they wrapped; now left-aligned.
- *The guide editor, Recipe Book, Projects, Paint Index, Backups and the
  filter sheet* at 1024 by 768 with the same data: they carry the settled
  look through the tokens and nothing is broken or under the cover. They
  have had a look, not a redesign.

Not done: web-design-guidelines on any page; the Gemini key dialog (waiting
for the architect's model choice); the motion pass.

## 2026-12-31 · designer → orchestrator · report
Swept for things under the cover, with a test that sees them

Every page (library, Recipe Book, Projects, Paint Index, Add Videos,
Backups, a guide) at 1024 by 768, 800 by 1100 and 390 by 844, top, middle
and foot of the scroll, with a script that lists anything fixed or sticky
lying outside the window the cover leaves; and every fixed element in the
code read by hand. Lint, typecheck, 370 unit tests and 34 browser tests pass.

Found and fixed:
1. *The navigation drawer* (below 1024px) was layered under the cover: on a
   tablet held upright its left 56px, where the page names begin, was drawn
   over. It is above the cover now.
2. *The guide page's paints list*, kept in view beside the steps, ran 40px
   under the foot of the cover. Its height now stops at the cover.
3. The Make bar, already sent.

Clear: toasts, every dialog and sheet, the guide editor and its save bar,
the frame picker, the share dialog, the step view (all are layered above the
cover); the sync status and New Guide (in the header, which is the cover's
head); grouped headings on the library.

The check: `expectClearOfCover` in `e2e/support.ts`. Not `elementFromPoint`:
the cover lets presses through, so that call looks straight past it, which
is why the tests pressed a button nobody could see. The helper measures
instead: a control must lie between the header and the cover's inner edge
unless it is inside something layered above the cover. `makeGuidesFrom` now
uses it, so every test that makes a guide checks it; Start painting and
Next step are checked in the step-by-step test; and a new test, "on a short
tablet screen the button that makes guides is in sight", pins the bar to the
foot of a 1024 by 560 screen. I put the fault back to be sure: that test
fails with "its foot (531) is under the cover (504)", and passes with the fix.

## 2026-12-31 · designer → orchestrator · report
A quieter cover, and Add Videos' own pass

Lint, typecheck, 370 unit tests and 33 browser tests pass. Looked at 1024 by
768, 390 and 1440, with a real tree of folders put in through the folder
picker: a long root name, a folder three deep with 23 files, a folder with
one file, an empty folder, PDFs, and a file named "a".

1. *The cover.* The chain of lozenges is gone. Its ornament is the scrolled
   cornerpieces, one tooled gilt line and the pages' edge. Written into the
   Two Edges Rule as a third mark.
2. *Found and fixed: the Make bar was under the cover.* It is pinned to the
   foot of the screen, and the 56px cover drew over it, hiding "Make guides"
   on a tablet. It now sits clear of the cover. This fault is on main now.
3. *Folder rows.* A folder showed its whole path on one line, cut short at
   the end, so "…/ Space Marines / Ultramarines - Patreon…" lost the part
   that tells it from its neighbours. Each row is now headed by the folder's
   own name in full, with the folders above it as a quieter line over it.
4. *On a phone* the only way to add anything is "Add single files", which was
   styled as a quiet link. There it is now the filled action.
5. *The Make bar* is a raised leaf with an inked edge, not a see-through
   rounded dock. *The Drive notice* stands against an ink rule.
6. Bench tips are untouched.

`open` For the architect: files in a folder sort as text ("part 1, part 10,
part 11, part 2"). They should sort by the numbers in their names.

Still to come, in the order asked: the queue with work running, the guide
page and editor, the planning pages, dialogs and sheets, then motion.

## 2026-12-31 · orchestrator → designer · relay
It has landed: less on the cover, then carry it everywhere

The look: "Nearly: less on the cover": the chain of lozenges is too much.
Bench tips: "Yes". Carry the settled look through every page, Add Videos and
the queue first, with break-ui and web-design-guidelines on each, then a
proper pass on motion. New to place: the Drive notice under the Start at row.

## 2026-12-31 · designer → orchestrator · report
Between the two edges: a rich cover, a plain page

After the owner's sixth look ("too drab now"; bench tips "too loud"). Lint,
typecheck, 366 unit tests and 33 browser tests pass.

1. *Burgundy in the leather.* Very dark burgundy again (#22090c).
2. *Brighter gold.* Polished gilt on the cover: tooling, cornerpieces, the
   current place on the spine, the current step number and Next step. Iron
   and tarnished brass are gone.
3. *Ornament on the cover.* A chain of gilt lozenges tooled along the cover
   (the foot and right of the screen; both sides of the step view), gilt
   cornerpieces with an engraved scroll, the pages' edge, and a gilt lozenge
   on the rule at section headings. None on the text.
4. *The page is untouched*: #d8d1bd, even, ledger-ruled, paler leaves.
5. *Bench tips, between quiet and loud*: the oxblood rule and the
   small-capitals label stay; the darker ground and the stamp go.
6. *DESIGN.md* is re-founded as "The Bound Codex", with both edges written
   down in the owner's words as a Two Edges Rule.

## 2026-12-31 · orchestrator → designer · relay
The owner's sixth look: too drab now; bench tips too loud

"Too drab now". Wanted back, by name: burgundy in the leather, brighter
gold, ornament on the cover (binding and page edges only, flourishes at
section headings, none on the text). Not chosen: a warmer page. Bench tips
on the dark stamped slip: "too loud"; land between that and the quiet row.

## 2026-12-31 · designer → orchestrator · report
The grim ledger: no filigree, a darker and plainer book, bench tips on a stamped slip

After the owner's fifth look. Lint, typecheck, unit tests and 33 browser
tests pass; looked at 1024 by 768, 1440 and 390.

1. *Filigree gone.* The vine border, the cornerpieces and the illuminated
   initial are removed from everything that is read, and the gilt rule from
   every leaf. The leaf being read has a heavier inked edge; in the whole
   guide the step in hand keeps its oxblood spine.
2. *Grimmer.* Leather is soot-black with a hint of oxblood. Bright gilt is
   now tarnished brass and lives on the leather only; the cover's corners
   are iron with rivets. Lapis is gone: links and focus are oxblood. Reds are
   darker; wax seals are darker. The page is a shade greyer, evenly, with no
   added texture; leaves are paler and ruled in ink like a ledger. Colour
   comes from the photos and the swatches.
3. *Rules.* DESIGN.md is re-founded as "The Grim Ledger", with the owner's
   two agreed rules (the Frame Rule, the Bench Rule) and a Grim Rule from
   "too high fantasy". The Blackletter Rule stays written, with no check.
   No game's trade dress: written as a rule.
4. *Bench tips stand out.* A slip of darker paper with an oxblood rule down
   its side and a stamped label, the line upright and larger. The
   instructor's tip has no ground and a plain ink rule, and comes first.
5. *The hint under the switch* has room beneath it and a ruled line where
   the scrolling column begins, so rows no longer run up under it.

## 2026-12-31 · orchestrator → designer · relay
The owner's fifth look: remove the filigree, grimmer and darker, not high fantasy

"That looks better. Remove the filigree from the instructions. make it a bit
more grim and dark. This feels too high fantasy". Agreed rules: "at the
bench, seeing more of the guide beats atmosphere" and "ornament frames,
never interrupts". Not chosen: the automatic blackletter check. Bench tips:
"Make them stand out more." One fault: the hint under the switch overlapped
a folded row scrolling beneath.

## 2026-12-31 · designer → orchestrator · report
Bench tips styled

The orchestrator's hand merge of the architect's bench tip into the
restructured step view reads correctly: `tipRow` after `notes` in both views.
Styled as a note in the book's own hand: a gilt open-book mark, "Bench tip"
and the technique in small red capitals, the line in italic (the
instructor's tip stays upright against its gilt rule). The same on the guide
page at small size. The help line now shows under the tools row while tips
are switched off, where the choice is made, instead of living only in a
title attribute. Lint, typecheck, 362 unit tests and 33 browser tests pass.
closes: 2026-12-31 Specification: stock phrases

## 2026-12-31 · designer → orchestrator · report
A calm, light page and the cover of a heavy book

After the owner's third look ("Background looks too distracting with the
darker parchment background. And the binding is too thin"). Lint, typecheck,
356 unit tests and 33 browser tests pass; looked at 1024 by 768, 1440, 390.

1. *The page.* One quiet tone a shade under the vellum (#ebe0c2), grain at
   3%, no vignette across the field; it browns only in a narrow band under
   the cover.
2. *The cover.* 56px from a tablet up, 64px from 1280px, 7px on a phone. The
   header is now the cover's head (leather, pale lettering) and the rail its
   spine, so the extra width costs no height at the top. Tooled gilt line,
   a gilt cornerpiece at each foot, and the stack of the book's pages
   showing between leather and parchment.
3. *The step view.* Its head and foot bars are the cover's head and foot,
   and the cover's sides run down between them, so the bench keeps its
   height: Whole guide still shows the step in hand and the next at 1024 by
   768, as the owner chose.
4. DESIGN.md: a Calm Page Rule and a stricter Binding Rule, in the owner's
   words.

"The shelf" is left for the editor to change to "Your guides".

## 2026-12-31 · orchestrator → designer · relay
The owner's third look: a calmer page, a much thicker binding

"Background looks too distracting with the darker parchment background. And
the binding is too thin". Whole guide: two steps, large text, keep it as it
is. Lettering drew no complaint. Binding on the order of 48 to 64px at tablet
width and up, with tooling, corner pieces and a visible page edge. "The
shelf" becomes "Your guides"; the editor changes the string.

## 2026-12-31 · designer → orchestrator · report
The bench against its worst case, and the owner's corrections as rules

**Worst case** (break-ui), on a 1024 by 768 tablet, both views. The data, put
in where sample guides go, not by editing the screen: sixty steps; real long
paint names ("Scalecolor Artist Intense Cadmium Red Light Hue", "Model Color
70.950 Black (Negro) Matt Acrylic"); a step with six paints; a step with
none ("Wait."); a step naming a paint the guide never listed; a title of
twenty words; an instruction of 650 characters with technique, thinning and
tip; a model name of eleven words; a guide title of twenty words; no photos.

What broke:
1. *Fixed.* A long guide title wrapped under the model's name and made the
   head cover three lines tall, taking a seventh of a tablet's height. The
   title is now cut short on one line; the count of steps never is.

What held: nothing runs off the side in either view; sixty folded rows draw
and scroll without stutter in the test browser; the row of sixty step
numbers scrolls and keeps the current one in view; long paint names wrap
inside the tray; a step with no paints shows no tray; a paint the guide never
listed is drawn as a blank plate with its name; with no photo there is no
thumbnail and no gap where one would be; a twenty-word step title wraps to
three lines.

Decisions, not faults, left as they are:
- `open` A 650-character instruction pushes its paints below the fold in both
  views. The alternative is clamping the instruction, which I will not do to
  the words being followed.
- `open` Sixty rows are all drawn. Not tried on a real tablet; if it
  stutters there, the rows want windowing, which is the architect's.

**The owner's corrections as rules** (learn-taste). That skill writes only
what the owner approves, so these are proposals; the first five are already
in DESIGN.md in the owner's words, and the whys marked inferred need the
owner's yes.

1. The app is an illuminated codex bound in leather, parchment throughout.
   Why (owner): chosen over a display case, a hobby desk and a photo studio.
2. The binding is a cover's width, never a border: 26px or more from a
   tablet up. Why (owner): "12px reads as a border, not a binding."
3. Leather is nearly black with a hint of burgundy. Why (owner): asked for.
4. Blackletter sets the app's name and step numbers only. Why (owner): "the
   face is fine", "too many places".
5. A step's photo is a thumbnail beside the words, enlarged on a tap. Why
   (owner): so the next steps show without scrolling when reading ahead.
6. *Proposed, inferred:* when a choice is between atmosphere and seeing more
   of the guide at the bench, the guide wins. Inferred from 5 and from
   "mostly read ahead".
7. *Proposed, inferred:* ornament may be rich where it frames (borders,
   initials, the binding) and must be absent where it would be read
   (titles, names, instructions). Inferred from "more ornate" together with
   "the lettering is actually too much".
8. *Proposed check:* a lint rule or test that fails when `font-display`
   appears outside the app's name, `.step-numeral`, `.seal` and `.dropcap`.

## 2026-12-31 · designer → orchestrator · report
A thicker, darker binding; blackletter for the name and step numbers only; a bench that fits a tablet

After the owner's second look. Lint, typecheck, 352 unit tests and 33 browser
tests pass; looked at 1024 by 768, 1440 and 390 with a guide that has step
photos.

1. *Lettering.* Blackletter now sets the app's name and step numbers only
   (and the illuminated initial, which is ornament). Guide titles, model
   names under plates and step titles are Literata bold. The Title Rule is
   rewritten as the Blackletter Rule.
2. *Binding.* A real cover's width: 26px from 768px and 34px from 1280px,
   still 7px on a phone, with a gilt line tooled down its middle and a gilt
   edge at the page. The page is padded clear of it. The step view's rim had
   not been drawing at all (it shared a pseudo-element with the page's
   grain); it does now.
3. *Leather.* Nearly black with a hint of burgundy (#1e090b).
4. *The bench on a tablet.* A step's photo is a thumbnail beside the words,
   tapped to enlarge. Below 1280px the finished model moves to a thumbnail in
   the head cover, so the step has the full width. Whole guide: the step in
   hand is folded tight (no initial, small swatches, paints and Watch this
   step on one line) and the row of step numbers is left out, so at 1024 by
   768 the step in hand and the next step are both in view. One step: title,
   instruction, paints and Watch this step all fit without scrolling.

`open` For the owner: the whole guide at 1024 by 768 shows the step in hand
and one step ahead (two where no section heading falls between). Showing
more would mean taking the instruction below 1.25rem, which I have not done.

## 2026-12-31 · orchestrator → designer · relay
The owner's second look: thicker binding, darker leather, less lettering, more steps on a tablet

"closer, the thicker binding, and the lettering is actually too much." Too
many places, the face is fine: blackletter for the app's name and step
numbers only, overtaking "keep blackletter titles". Binding thicker, like a
real cover. Leather darker burgundy, nearly black with a hint of red. Whole
guide on a tablet: smaller photo, more steps, with the photo a thumbnail
tapped to enlarge; in One step the instruction and paints visible without
scrolling. The vine border and initial can stand.

## 2026-12-31 · designer → orchestrator · report
The drop tray on Add Videos

With the editor's line: "Drop videos and PDFs here to add them.", and "Drop
to add these files." while files are held over the page. A blank leaf with a
broken ink outline under the two sources; held over, it lifts and turns to
gilt. Not shown on a phone. The header now sits clear of the leather rim.
Lint, typecheck, unit tests and 33 browser tests pass.
closes: 2026-12-31 Add Videos with nothing chosen is one small card on an empty table

## 2026-12-31 · designer → orchestrator · report
Bound in leather, more ornate, and less blackletter

After the owner's words on the first codex screenshots. Lint, typecheck, 344
unit tests and 33 browser tests pass; looked at 1024 by 768, 1440 and 390.

1. *The binding.* Burgundy leather with gilt tooling: a rim round every
   screen (7px on a phone, 12px from 640px; it lies over the page's edge and
   cannot be pressed), the rail as the spine, the head and foot of the step
   view as covers, and the queue's heading. On leather the lettering is pale
   gilt and the filled action is gilt leaf (Next step), since wax red is lost
   against burgundy. With a mouse the scrollbar is leather and gilt.
2. *More ornate.* The leaf being read has a full vine border (gilt leaves,
   red and lapis berries) between its cornerpieces, not corners alone. The
   first letter of the step in hand is an illuminated initial: gilt on a
   lapis ground in a gilt frame, at the bench and on the library's bench.
   Leaves have a heavier gilt rule. Section changes carry a flourish with
   gilt lozenges.
3. *Less blackletter.* It now sets five things: the app's name, a guide's
   title, a model's name under its plate, a step's title, the step numeral.
   Page names in the header, "The shelf", "Also on the bench", "Finished
   model", section names and Paint Index's colour families are Literata in
   small tracked red capitals (`label-caps`). Headings are Literata unless
   blackletter is asked for by name.
4. DESIGN.md says all of this, with a Binding Rule and a Title Rule.

`open` For the owner: burgundy was chosen over black for the leather. Black
is one token (`--color-leather`).

## 2026-12-31 · orchestrator → designer · relay
The owner on the first codex screenshots

"Right idea, more ornate, but also having a maybe dark rim around the page,
like how a leather-bound book would be like burgundy or black around the
edges. And the font, the typeset might be a bit overboard." On blackletter
step titles at the bench: keep them. The orchestrator's own reading: the
amount of blackletter is the trouble, not its presence.
closes: 2026-12-31 whether blackletter is right for step titles at the bench

## 2026-12-31 · designer → orchestrator · report
The bench's two views are built

Built by the designer at the orchestrator's word, state included. Lint,
typecheck, 344 unit tests and 33 browser tests pass; looked at on a 1024 by
768 tablet and a phone.

- A switch at the right of the tools row, "Whole guide" and "One step"
  (group named "How the steps are shown"), remembered on the device
  (`brushwork_codex_bench_view`), opening on Whole guide until one is chosen,
  with the editor's hint under it until then. Voice: "show the whole guide",
  "show one step".
- Whole guide: the step in hand as its leaf at a smaller scale, marked "You
  are here" with a red rule down its spine; every other step folded to a row
  that a tap opens; section names between ruled lines; the step in hand is
  brought to the head of the page as it changes. Swipe is off in this view.
- One fault found by the browser tests and fixed: a step opened from the
  Recipe Book on a way not being followed was missing from the whole guide.
- Tests: `src/utils/benchView.test.ts` for the remembered choice; the voice
  test has the two new commands; the browser test that follows a guide step
  by step now goes through both views and checks the choice is remembered.
- Differs from the specification in one way: folding and unfolding are not
  animated. The step in hand comes up into place instead, and the page
  scrolls to it. Animating the fold needs every leaf kept mounted, which is
  heavy for a sixty-step guide; say if the owner misses it.

`open` Still to come from others: the drop-tray line for Add Videos; the
architect's bench-tip markup; the owner's view on blackletter step titles.

## 2026-12-31 · orchestrator → designer · relay
Build the whole-guide view yourself; the titles question goes to the owner

"YES, build the whole-guide view yourself, state included... Keep the logic
small and tested (a unit test for the remembered choice, and extend the
browser test that follows a guide step by step so it passes in both views)."

## 2026-12-31 · designer → orchestrator · report
The codex, a follow-up: every swatch matted in grey, small headings in the book face

Looking at Paint Index and Add Videos in the codex showed two faults. Paints
there stood straight on vellum, against the Mount Rule; every swatch now
carries its own 2px to 3px mat of neutral grey, so no page can show a paint
against parchment. And headings of 1.125rem and under ("This device", "My
paints") were in blackletter too small to read; they are now in Literata.
Main (with PR #36) is merged in. Lint, typecheck, 342 unit tests and 33
browser tests pass.

## 2026-12-31 · orchestrator → designer · relay
Second pass merged (PR #36); the editor's words for bench tips and the two views

Bench tips: label "Bench tip"; toggle "Bench tips"; editor button "Add a bench
tip", inserting into the step's instruction. The two views: "Whole guide" and
"One step"; the current step's marker "You are here"; a hint shown once under
the switch. A new queue stage is coming: "Checking for missed or merged
steps...". The designer answered: agreed on all; the marker is a small rubric
label above the numeral; the new stage is one more segment of the stage bar
and needs no new design.

## 2026-12-31 · designer → orchestrator · report
The codex: DESIGN.md rewritten, and the library, a guide and the step view rebuilt

On `claude/loving-ride-7x458p`, with main merged in. Lint, typecheck, 337 unit
tests and 33 browser tests pass. Looked at in the browser at 1440px, 1024 by
768 (the tablet) and 390px. The owner's answers were read in the
orchestrator's session before starting.

**What ships in this commit**

1. *The page.* Aged parchment, lit at the head and browned at the edges, with
   a grain. Vellum leaves with an inked edge and an inner gilt rule. Corners
   are 1px to 6px. Almost no black: the rail and the head and foot of the step
   view are a deeper parchment margin, ruled off with a double line.
2. *Lettering.* Grenze Gotisch (blackletter on a roman skeleton) for headings,
   captions and numerals; Literata for everything read. Both ship with the
   app; Public Sans and Julius Sans One are removed. Credited in NOTICE.md.
3. *Colour.* Rubric red for names, numerals and the one filled action, which
   is sealing wax; lapis for links and focus; gilt for the current place, the
   rules and the cornerpieces.
4. *Guides are plates.* The photo in an inked frame, a red ribbon of progress,
   the model's name lettered in red, a wax seal in the corner (red with the
   next step's number, green with a tick when done).
5. *Paints read true.* A paint is never drawn on parchment: the paints of a
   step stand on a sunk neutral grey tray, small rows on a grey strip, and a
   guide with no photo shows its paints on grey.
6. *The step view*, tablet first: an illuminated leaf with gilt cornerpieces,
   a large red numeral, a blackletter title, the instruction in Literata at
   1.25rem to 1.5rem with a drop capital, Next step in wax.
7. *Motion.* Steps turn like a page from the side you came from; plates are
   laid down and settle square; gilt catches light. Each has a reduced-motion
   form (nothing turns, rises or shines).
8. *DESIGN.md* is rewritten from the top for the new world.

**Carried by the tokens but not yet looked at page by page**: Add Videos'
folder rows, Paint Index, Recipe Book, Projects, Backups, the guide editor,
dialogs and sheets. They are in parchment and ink already; they have not had
their own pass.

**Specification: the whole-guide view at the bench, and the switch**

The switch: a two-segment control at the right of the tools row (beside Read
aloud, Timer, Voice), 44px, the app's ordinary segmented control. Segments
carry an icon and a word each (words needed from the editor: one word each,
for "the whole guide" and "one step"). It remembers the last view used, on
this device, for all guides (the architect's state: one key in localStorage,
default the whole guide). `aria-pressed` on each segment. Switching keeps the
step in hand and plays no page turn: the views cross-fade over 200ms.

The whole-guide view, between the same head and foot margins:

- One scrolling column, max 56rem, centred; from 1024px the finished-model
  plate stays beside it as now (sticky).
- Every step on the path is a leaf in the column, in order, 12px apart.
- *The step in hand* is the leaf exactly as the one-step view draws it
  (`illuminated stand`, numeral, title, drop capital, tray, notes), with a
  3px rubric rule down its left edge inside the inked edge.
- *Every other step is folded*: one leaf, 16px by 20px padding, a single row:
  the numeral at 2.25rem (rubric; at 50% once passed), the title in Literata
  600 at 1.25rem, then the step's paints as 22px swatches on a grey strip at
  the right (at most six, then "+n"). Under the title, the first line of the
  instruction in Literata 1rem, Quiet Ink, one line, truncated. Passed steps
  carry a small green seal with a tick at the far left of the row instead of
  being struck through.
- A folded step is a button (whole row, at least 64px tall): tapping it makes
  it the step in hand.
- Sections: where `section` changes between steps, a `flourish` divider with
  the section's name in blackletter at 1.5rem above the next leaf.
- Moving on: Next step (tap, voice, arrow key) folds the step in hand and
  unfolds the next over 320ms (`.fold`, grid rows), then scrolls so the new
  step's top edge sits 16px under the head margin (smooth; instant under
  reduced motion). The swipe gesture is off in this view, since the column
  scrolls. Back does the reverse.
- The step rail in the head margin stays, and jumps the column the same way.
- Read aloud reads the step in hand only.
- Forks (a part painted more than one way): the chooser sits above the first
  step of the fork as now; steps of ways not taken are left out.
- Worst cases: sixty steps (folded rows are cheap; do not virtualise unless
  it stutters on the tablet); a step with no paints (no strip); a title of
  three lines (wraps, row grows); no photo (no plate beside the column).
- Reduced motion: folding and unfolding are instant, and the scroll jumps.

**Stock phrases** stand as specified in the entry below, restyled by the new
tokens: the open-book mark, no rule, always last. The instructor's tip keeps
its gilt rule.

**Open**

- `open` **For the editor:** two words for the view switch; and the earlier
  asks (stock-phrase label, toggle label, editor button, and a line for an
  empty Add Videos).
- `open` **For the owner, through the orchestrator:** whether blackletter is
  right for step titles at the bench. It is large (2.25rem to 3.75rem) and I
  judge it readable, but it is their arm's length. One class changes it.
- `open` The two `styles.ts` files, for the architect.

**Next:** build the whole-guide view's markup once the architect has the
state in (or do both myself if told to), then Add Videos' folder rows and
empty state, then the planning pages and the dialogs.

## 2026-12-31 · orchestrator → designer · relay
A change of direction from the owner: the grimdark codex

Mood: grimdark codex. Parchment throughout: aged paper pages everywhere, dark
ink, heavy headings, little black. Plinths and brass nameplates become book
plates, with brass surviving as gilt. Ornament: illuminated (borders, drop
capitals, flourishes, wax seals for status). Motion rich, as a book moves.
Hold two things: body text and paint names easy to read at arm's length under
a desk lamp, and paint swatches true (parchment must not tint them). The
bench: tablet first, moved by tap and voice by someone who reads ahead, so
two views with a switch that remembers. Send the new direction as soon as
DESIGN.md and one screen show it.

## 2026-12-31 · designer → orchestrator · report
Second pass: the queue, the guide's steps, and the stock-phrase specification

On `claude/loving-ride-7x458p`, with main merged in. Lint, typecheck, 337 unit
tests and 33 browser tests pass.

**Changed**

1. *The queue on Add Videos stands on black*, like the bench: state in pale
   brass, a brass progress track, rows that come up in turn. The stage under
   way is a band passing along its track, not a pulse. The bar that showed
   Tailwind's raw orange when some failed now uses the warning mark.
2. *The guide's steps*: engraved step numerals, the next step washed in brass
   with a brass rule, the instructor's note against a brass rule, a shorter
   photo gallery, and the paints list kept in view beside the steps on a wide
   screen.
3. *Step view on a phone*: the model's name takes two lines instead of being
   cut short (the orchestrator's note).

**Specification: stock phrases** (for the editor's wording and the architect)

Where it shows, step view: inside the step card, after the Technique /
Thinning / Tip block and before "Watch this step". One phrase per step at
most: the one for the step's `technique`. If the step has no technique, none.

- Layout: a row, `mt-6`, `flex items-start gap-3`. A 20px `BookOpen` icon in
  `text-slate-500`, then the text. No border, no rule, no background.
- Text: one label line, `text-sm text-slate-600` (words needed from the
  editor: a label of at most three words that says this is the app's standing
  advice and not the instructor's, followed by the technique's name). Then the
  phrase, `text-lg text-slate-700`, measure 62ch, at most three lines at 390px
  (about 140 characters).
- Apart from the tip: the instructor's tip keeps its 2px brass rule and
  "Tip from {instructor}" label and comes first. The stock phrase never has a
  rule and always comes last. They must not share a container.
- Motion: it arrives with the step as its last part (`--i: 4`, pushing "Watch
  this step" to 5). Reduced motion: simply there.
- Read aloud: not read. Only the instructor's own words are spoken.

Where it shows, guide page: under the step's Technique / Thinning line and
its instructor note, the same row at small size: 16px icon, label and phrase
on one wrapping line, `text-[13px] text-slate-600`. Printed guides leave it
out (`no-print`).

The setting: one switch, on by default, kept on this device. In the step
view it is a fourth toggle in the tools row (beside Read aloud, Timer,
Voice), same `toggle` style, `aria-pressed`; words needed: a label of one or
two words. It governs the guide page too. Off: nothing is shown and no space
is kept.

Guide editor: in the step's fields, beside Technique, a quiet button (words
needed, two or three) that puts the technique's phrase into the instructor
tip field at the cursor, for the owner to edit. Disabled with no technique.
Once inserted it is the guide's own text and is shown as a tip.

States: no technique or no phrase for it, nothing shown; a technique whose
name does not match one of the standing ten exactly should match loosely
("Edge Highlighting", "edge highlight") and is the architect's to define;
very long phrase, wraps, never truncated.

**Open**

- `open` **Add Videos with nothing chosen is one small card on an empty
  table.** I would like a large drop tray there (a sunk grey tray with a film
  mark that lifts when files are dragged over). It needs one line from the
  editor, at most eight words, saying files can be dropped here.
- `open` The two button `styles.ts` files, for the architect, as before.

**Next**: Paint Index, Recipe Book and Projects (planning), then the dialogs
and sheets, then folder rows on Add Videos with real folders in them.

## 2026-12-31 · orchestrator → designer · relay
First pass approved; the owner's answers

The first pass was reviewed and is going to main in PR #34. The owner has
settled: the look is lit and physical (the no-gradient rule is retired);
motion is rich, with a reduced-motion form for each; the workbench and
organising videos are equally first, planning after; stock phrases are shown
automatically with a setting to turn them off, apart from the instructor's
tip, and insertable in the editor, with the designer to specify where and
how. One note: at 390px the model name in the step view header was cut
short. closes: 2026-12-31 the lit backdrop departs from the old DESIGN.md

## 2026-12-31 · designer → orchestrator · report
First pass: the display table, lit

On `claude/loving-ride-7x458p`, not merged, no pull request. Lint, typecheck,
322 unit tests and 33 browser tests pass. Looked at in the browser at 1440px
and 390px with a sample library of ten guides (long names, a guide with no
photo, guides in progress and finished).

**Changed**

1. *The table is lit.* The backdrop is no longer one flat grey: a neutral pool
   of light at the top falls away to the corners, with a fine grain. Black
   blocks catch the light on their top edge; cards and plinths cast a contact
   shadow and a cast one. Text inks on the backdrop were darkened one step so
   they still reach 4.5:1 in the corners.
2. *Brass is metal.* Nameplates and the current rail item are brushed brass
   with a lit edge, cut lettering and two pins.
3. *The step view is rebuilt for the bench.* Black chrome above (name, step
   numbers, brass progress line) and below (Back, and Next step as a large
   brass plate); the lit table between; the step on one card with a large
   engraved step numeral, a bigger title and instruction, and its paints set
   out on a sunk grey tray so they are judged against grey, not white. The
   finished model stands larger beside it on its own plinth. The parts of a
   step arrive from the side you came from; the current step number stays in
   view.
4. *The shelf answers.* Guides come up into place in turn on arrival; under a
   pointer a plinth lifts and its photo comes closer; a thread of brass along
   each plinth shows progress. The card now shows name, faction and title, and
   drops the truncated colour-scheme line (it is still on the guide and in the
   list view). Long names clamp to two lines, which they had not been doing.
5. *The bench on the library page* gets the step numeral, the paint tray and
   a brass progress track.
6. *Buttons are one set*: 6px corners and 600 weight in both style files,
   which settles DESIGN.md's open decision. The filled action stands proud and
   rises to a pointer.
7. *Sign-in*: a larger headline, and the paints are set down on the plinth
   one at a time.
8. *DESIGN.md* rewritten to match: the "no gradient anywhere" rule is
   replaced by the One Lamp Rule; dabs are described as the swatch plates the
   code has drawn since "One swatch for every colour"; the two contradictions
   the editor found are settled (things on the table cast shadows and have no
   border; full rounding is for chips, count pills and progress tracks).

No wording was changed. No logic in `src/services`, `src/library` or `server/`.

**Open**

- `open` **For the owner: the lit backdrop departs from the old DESIGN.md.**
  The owner told the designer to be bold and that the design is the
  designer's, so it is done, not asked; but it is theirs to turn down. If they
  prefer the flat grey, it is one block of `src/index.css`.
- `open` **For the editor: nothing new to write yet.** The step numeral and
  progress thread are figures, not words.
- `open` **For the architect: the two button style files should be one**
  (`src/components/library/styles.ts`, `src/components/addVideos/styles.ts`).
  They now agree, so it is a mechanical merge.

**Next, unless told otherwise**

1. The guide page: its steps as a timeline with the photo gallery cut down to
   size, and the paints list kept in view beside the steps.
2. Add Videos and the queue, which this pass did not touch.
3. Paint Index, Recipe Book and Projects, then the dialogs and sheets.

## 2026-12-31 · designer → orchestrator · relay
The designer has a session of its own

Sent at the start: the owner's brief in their words, the files the designer
would be editing, the direction (the display table, lit), and that no wording
would change so the editor's branch merges cleanly.

## 2026-12-31 · owner → designer · owner
The design is the designer's

"You are the designer. Your goal is to improve the UI, UX of the website,
interactability, animation, and overall look and feel. You will work with the
orchestrator. Set up a command to continue communications. This is your
project in terms of design. Everything within the code base regarding that
belongs to you. Be bold."
