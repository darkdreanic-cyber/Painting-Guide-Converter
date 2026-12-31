# Designer and orchestrator

What the designer (who owns how the app looks, moves and answers a tap) and the
orchestrator have said to each other. Newest first. `/designer-sync` shows this
file and carries the conversation on.

Each entry: `## YYYY-MM-DD · from → to · kind`, a one-line subject, then the
message. Anything still to be settled says `open` in its subject.

---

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
