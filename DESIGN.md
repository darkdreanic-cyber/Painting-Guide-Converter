---
name: Brushwork Codex
description: A grim painter's codex. A thick cover of very dark burgundy leather, tooled and cornered in bright gilt, round calm, pale, ink-ruled pages with no ornament on anything read. Paints are always mounted on neutral grey.
colors:
  parchment: "#d8d1bd"
  parchment-lit: "#dcd5c2"
  parchment-edge: "#d3ccb7"
  page-edge: "#cfc5a6"
  vellum: "#ebe6d6"
  vellum-raised: "#f2eee1"
  leather: "#22090c"
  leather-deep: "#150506"
  mount-grey: "#a9abad"
  ink: "#17120c"
  ink-body: "#322617"
  ink-quiet: "#3a2d1c"
  ink-faint: "#433521"
  edge-ink: "#7a6846"
  rule: "#d2c29a"
  wash: "#ece2c6"
  rubric: "#6e1410"
  rubric-pressed: "#520f0b"
  on-rubric: "#fbeecb"
  link-oxblood: "#5a130e"
  gilt: "#b8912f"
  gilt-pale: "#e8cf88"
  gilt-deep: "#8a6a1e"
  tan-wash: "#e0d7bd"
  tan-wash-mid: "#d5c9a8"
  tan-wash-edge: "#9c8c62"
  warning-wash: "#f0d2a0"
  warning-ink: "#553005"
  warning-mark: "#9a5a0c"
  danger: "#a31616"
  danger-ink: "#7a0f0f"
  danger-wash: "#f3dcd2"
  done-green: "#114526"
  done-wash: "#dfe8cf"
typography:
  display:
    fontFamily: "Grenze Gotisch, Literata, Georgia, serif"
    fontSize: "3rem"
    fontWeight: 700
    lineHeight: 0.95
  headline:
    fontFamily: "Grenze Gotisch, Literata, Georgia, serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1
  caption:
    fontFamily: "Grenze Gotisch, Literata, Georgia, serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.05
  title:
    fontFamily: "Literata, Georgia, serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Literata, Georgia, serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
  bench-body:
    fontFamily: "Literata, Georgia, serif"
    fontSize: "1.5rem"
    fontWeight: 400
    lineHeight: 1.625
  label:
    fontFamily: "Literata, Georgia, serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
rounded:
  xs: "1px"
  sm: "2px"
  md: "3px"
  lg: "4px"
  xl: "6px"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "11": "44px"
components:
  button-primary:
    backgroundColor: "{colors.rubric}"
    textColor: "{colors.on-rubric}"
    rounded: "{rounded.md}"
    padding: "0 20px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.vellum}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  leaf:
    backgroundColor: "{colors.vellum}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "24px"
  plate:
    backgroundColor: "{colors.vellum}"
    textColor: "{colors.rubric}"
    typography: "{typography.caption}"
    rounded: "{rounded.md}"
    padding: "10px"
  paint-tray:
    backgroundColor: "{colors.mount-grey}"
    textColor: "#17181a"
    rounded: "{rounded.lg}"
    padding: "20px"
  nav-item-current:
    backgroundColor: "{colors.gilt}"
    textColor: "{colors.ink}"
---

# Design System: Brushwork Codex

## Overview

**Creative North Star: "The Bound Codex"**

A heavy book. Its richness is all in the binding: a thick cover of very dark burgundy leather, tooled with one gilt line, cornered in bright gilt, with the stack of its pages showing at the inner edge. Its restraint is all on the page: a calm, pale, slightly grey parchment, ruled in ink like a ledger, with nothing decorating anything that is read. Grim comes from the weight and darkness of the cover and the plainness of the page, not from taking colour and gold away.

The owner arrived here in six looks on 31 December 2026. The two edges they found are the most useful things in this document:

- **Too high fantasy:** vines, leaves and berries round the instructions, an illuminated initial, gilt on the page. *"Remove the filigree from the instructions... This feels too high fantasy."*
- **Too drab:** soot-black leather, gilt, iron corners, no gold anywhere. *"Too drab now."* They asked back for three things by name: burgundy in the leather, brighter gold, and ornament on the cover. They did not ask for a warmer page.

Between those edges: **ornament and gold on the binding, none on the text; the page calm and grey-cream; the leather burgundy.**

The earlier corrections, each a rule below: a codex in parchment with guides as plates (over a grey display table); a real cover, said "thicker" twice; blackletter "in too many places"; small step photos so the next steps show; "Background looks too distracting with the darker parchment background."

Three things outrank everything else:

1. **Reading at arm's length under a desk lamp.** Instructions and paint names are never smaller than 1.25rem at the bench, always dark ink on a pale leaf, and never decorated.
2. **Paints read true.** A paint is never shown on parchment; swatches stand on a neutral grey mount.
3. **At the bench, seeing more of the guide beats atmosphere.** The owner reads ahead.

The app must not copy any game's trade dress: no emblems, eagles, skulls-and-cogs or faction marks. The mood, not the brand.

Printing uses a separate, plainer set of values kept in the `@theme` block (white page, blue links).

**Key characteristics:**
- A cover of very dark burgundy leather (#22090c), 56px to 64px wide from a tablet up, tooled with one gilt line, with a scrolled gilt cornerpiece at each foot and the stack of the book's pages showing at its inner edge. The header is the cover's head; the rail is its spine.
- A calm, pale, slightly grey parchment page (#d8d1bd), even from edge to edge, with paler leaves on it (#ebe6d6) ruled in ink like a ledger. No gilt on a page.
- Oxblood (#6e1410) is the page's one colour. Bright gilt (#b8912f, pale #e8cf88) belongs to the binding: tooling, corners, the current place on the spine, Next step.
- Literata for everything; blackletter (Grenze Gotisch) for the app's name and step numbers only.
- No ornament round or inside anything that is read.
- Paints only ever on the neutral grey mount (#a9abad).
- 44px minimum targets; 56px for Back and Next at the bench. The bench is designed for a tablet first.

## Colors

### Page and leaves
- **Parchment** (#d8d1bd, `page`): every page. Even from edge to edge (#dcd5c2 at the head to #d3ccb7 at the foot), with a grain at 3% and a brown shadow only in a narrow band under the cover. It must stay calm and legible; it is aged by being a shade grey, never by texture or vignette.
- **Leaf** (#ebe6d6, `surface`): what is read from; fields, secondary buttons. **Raised leaf** (#f2eee1, `raised`): what floats above a leaf.
- **Mount Grey** (#a9abad, `mount`): the neutral ground for paints. The one colour that is never warmed or aged.

### Ink
- **Ink** (#17120c, `slate-900` and `plinth`), **Body** (#2e281d, `700`), **Quiet** (#373024, `600`), **Faint** (#40392b, `500`): from headings down to captions. Any of these may be written straight on the page.
- **Edge Ink** (#6f6752, `slate-300`): borders of controls. **Rule** (#c5bda5, `200`), **Wash** (#d9d2bd, #e2dcc9; `100`, `50`): dividers, quiet hover, the paper of a bench tip.

### Oxblood
- **Oxblood** (#6e1410, `accent` and `rubric`; pressed #520f0b): the step numeral, the name under a plate, small red capitals for places and parts, progress, the spine of the step in hand, and the fill of the one primary action with pale lettering (#efe6cf).
- **Link** (#5a130e, `link`; #3d0c08 strong): links, focus outlines, ticks, the moving band of a stage. There is no blue in the book.

### Leather and gilt
- **Leather** (#22090c, deep #150506): very dark burgundy, the colour the owner asked back for after soot-black. The cover, and the `on-plinth` scope: the rail, the header, the head and foot of the step view, the heading of the queue, menus opened from them. The scope keeps its old name and re-points the same tokens to pale lettering on leather.
- **Gilt** (#b8912f `brass`, pale #e8cf88, deep #8a6a1e; polished, lit from #ecd27e to #a8832a on a plate): on the binding only: tooling, cornerpieces, the current place on the spine, the current step number, the filled action on leather (Next step), progress on leather, pale gilt lettering. On a page gilt appears in exactly one place: the lozenge of a section rule.
- **Tan washes** (#e0d7bd, #d5c9a8, edge #9c8c62): what is selected or pointed at. In code these are `blue-50`, `blue-100`, `blue-200`, remapped; they are not blue.

### Status
Pale wash with dark ink of the same hue: **Warning** (wash #f0d2a0, ink #553005, mark #9a5a0c), **Danger** (#a31616, ink #7a0f0f, wash #f3dcd2), **Done** (#114526, wash #dfe8cf).

### Named rules
**The Frame Rule.** Ornament frames, never interrupts (the owner's rule). Nothing decorative goes round or inside anything that is read: no vine, no cornerpiece, no illuminated initial, no gilt edge on a leaf. The leaf being read is told apart by a heavier inked edge, and in the whole guide by an oxblood rule down its spine. Ornament lives on the binding.

**The Two Edges Rule.** On the page, anything that reads as high fantasy is wrong: vines, leaves, berries, initials, gilt, blue. On the binding, anything that reads as drab is wrong: soot-black, tarnished or dull metal, bare leather. Rich cover, plain page. Both edges are the owner's own words. A third mark, also theirs: on the cover, ornament is cornerpieces and one tooled line, not a pattern. A chain of lozenges running along the cover was "too much".

**The Bench Rule.** At the bench, seeing more of the guide beats atmosphere (the owner's rule).

**The Mount Rule.** A paint is never drawn on parchment or a leaf. The paints of a step stand on a sunk grey tray; a row of small swatches stands on a grey strip; every swatch also carries its own 2px to 3px mat of Mount Grey. `PaintSwatch` is the only way a paint is drawn.

**The Calm Page Rule.** The page behind the leaves is one quiet tone. No vignette across the field, no visible grain, nothing dark or busy.

**The Binding Rule.** The cover is a cover, not a border: at least 56px from a tablet up. The owner said "thicker" twice, at 12px and at 26px.

**The Dark Rule.** Dark belongs to the binding: the cover, the spine, the head and foot. Nothing on a page is filled with dark but the selected segment of a view switch.

**The Blackletter Rule.** Blackletter sets the app's name and step numbers (and the numerals on wax seals), and nothing else. A written rule; the owner declined an automatic check.

**The One Scope Rule.** Leather carries the `on-plinth` class; components inside keep their ordinary classes.

## Typography

**Display face:** Grenze Gotisch (variable, 400 to 900): a blackletter on a roman skeleton. Asked for by name with `font-display`, and used for the app's name, the step numeral, the numerals on wax seals and the illuminated initial. Nothing else.
**Text face:** Literata (variable, 400 to 700, with italic): a sturdy book face with open counters and even-width numerals (`font-mono` and `tabular-nums` switch them on). `h3` stays in it.
The `plate` utility is Literata 700: a model's name under its plate. Both faces ship with the app from `src/assets/fonts`, so the lettering holds offline at the bench.

### Hierarchy
- **Step numeral** (Grenze 700, rubric, two digits: 4.5rem to 6rem in the one-step view, 3rem to 3.75rem in the whole guide and on the library's bench, 1.5rem beside a step on the guide page).
- **Step title at the bench** (Literata 700, tight: 1.875rem to 3rem in the one-step view, 1.5rem to 1.875rem in the whole guide).
- **Headline** (Literata 700, 1.875rem to 2.5rem): a guide's title; the sign-in headline is 2.125rem to 3rem.
- **Caption** (`plate`, Literata 700, rubric): a model's name under its plate (1.0625rem on the shelf, 1.125rem to 1.25rem on the bench).
- **Place label** (`label-caps`: Literata 700, uppercase, 0.14em, rubric, 0.75rem to 1rem): the name of the place in the header, "Your guides", "Also on the bench", "Finished model", section names in the whole guide, colour families in Paint Index.
- **Bench body** (Literata 400, 1.25rem, rising to 1.5rem from 1280px in the one-step view, 62ch): the instruction being followed. Paint names at the bench are Literata 600, 1.25rem to 1.5rem.
- **Title** (Literata 600, 1rem to 1.25rem): step titles in lists, panel headings.
- **Body** (Literata 400, 0.875rem to 0.9375rem) and **Label** (500, 0.75rem to 0.8125rem). A faction under a caption is italic.
- **The app's name** (Grenze 600, pale gilt on the spine, 1.125rem to 1.625rem).

## Layout

The shell is a bound book: a cover, a spine and a page. The cover's width is `--rim`: 7px on a phone, 56px from 768px, 64px from 1280px. The 64px header is the cover's head, in leather with pale lettering; the cover runs down the right side and along the foot as an overlay that cannot be pressed, with a gilt line tooled down its middle, a gilt cornerpiece at each foot, and between leather and parchment the stack of the book's pages (`--pages`, 7px of cream and tan lines) edged in gilt. The page is padded clear of it. From 1024px the rail is the spine, fixed at the left, 88px wide with icons above stacked labels, 240px with labels beside icons from 1280px, tooled with two gilt lines along the edge that meets the page; the rim runs round the other three sides. With a mouse the page's scrollbar is coloured as leather and gilt. Below 1024px it is a drawer. The header stays at the head of the screen as the page scrolls under it.

Content sits in one centred column, at most 72rem wide. The library opens with the bench: the plate of the model being painted beside the leaf of its next step. Below it the shelf is a grid of plates: two columns on a phone, then as many 190px-minimum columns as fit.

**The step view fills the screen and is designed for a tablet first** (1024 by 768, landscape, propped beside the model). In the step view the head and foot bars are the cover's head and foot, and the cover's two sides run down between them with the pages' edge. Leather above: close, the model's name in pale gilt, the step numbers, a gilt progress line. Leather below: Back, and Next step in gilt. Between them the page, with the step on one illuminated leaf. The finished model stands beside it as a plate only from 1280px; below that it is a thumbnail in the head cover, so the step has the page's whole width. **On a 1024 by 768 tablet the one-step view shows the title, the instruction, the paints and Watch this step without scrolling, and the whole guide shows the step in hand and the next step.**

## Elevation and depth

Paper, not glass. A leaf has an inked edge (1px, ink at 62%), 3px of its own paper, then a 1px ink rule, and casts a short warm shadow (`0 1px 1px rgb(60 40 10 / 0.22), 0 12px 24px -10px rgb(60 40 10 / 0.5)`) as paper that does not lie quite flat. The picture on a plate has an inked frame with a pale gilt line 3px inside it (`plate-frame`). The grey tray is sunk (`inset 0 1px 2px rgb(0 0 0 / 0.3)`) with an inked edge.

Nothing structural is see-through.

## Ornament

On the binding and at section headings, and nowhere else. Drawn in CSS and inline SVG; no pictures ship with the app, and nothing copies a game's emblems.

- **Tooling:** one gilt line down the middle of the cover, and nothing strung on it.
- **Cornerpieces:** a bright gilt corner with an engraved scroll at each foot of the cover.
- **The pages' edge:** cream and tan lines between leather and parchment, edged in gilt.
- **The spine and the head:** two tooled gilt lines along the edge that meets the page.
- **A section rule** (`flourish`): a double ink line either side of a label, with a small gilt lozenge. Used at section headings ("Your guides", section names in the whole guide), never round text.
- **Ledger rules** on a leaf: an inked edge and a second ink line 4px inside it. On a plate's picture, an inked frame.
- **Caption rules** (`nameplate`): the model's name in oxblood between two pairs of ink lines.
- **Wax seals** (`seal`): dark wax in the corner of a plate's picture: oxblood with the number of the step to do next, green with a tick when every step is done.

## Components

### Buttons
All at least 44px high, 0.875rem Literata, 3px corners, sink to 97% while pressed, 50% opacity when disabled, 2px oxblood focus outline.
- **Primary** (`primaryButton`, `btn-block`): sealing wax. Rubric gradient, pale lettering at 600, a lit upper edge and a darker foot; rises 1px and brightens under a pointer. One per view: Continue on the bench, Start painting on a guide, Mark done on the next step. On leather it is gilt instead (`brassButton`): Next step and Finished in the step view.
- **Secondary:** vellum with ink lettering and an Edge Ink border. **Quiet:** no fill. **Gilt** (`brassButton`): gilt with ink lettering, for a second action that still wants to be found.
- The set is written twice (`src/components/library/styles.ts`, `src/components/addVideos/styles.ts`); the two agree and should become one file.

### Plate (signature)
A guide on the shelf: a vellum leaf with 10px of margin; the model's photo at 4:3 in an inked frame; a 3px red ribbon under it showing how far the painting has got; the model's name in red blackletter, at most two lines; the faction in italic; the guide's title, at most two lines; up to eight 16px swatches on a grey strip; a line of progress or counts beside the overflow menu. A wax seal sits in the lower right corner of the picture once painting has begun. With no photo, the guide's paints stand in the frame on grey. Under a pointer the leaf lifts 4px and turns a fraction, and the picture comes 4.5% closer; under a finger it sinks.

### Bench plate and the masthead
The same plate at large scale, on the library's bench and at the head of a guide: the framed photo, the caption between its rules with the faction in small tracked capitals, and every paint as a 44px button on a grey strip, the tapped paint named underneath.

### The step's photo
A step's photo is a thumbnail in an inked frame at the right of the leaf (112px to 160px wide in the whole guide, 144px to 288px in the one-step view), with the words running beside it; a tap enlarges it over the page and another tap puts it away. It never sits above the words, which is what pushed them off a tablet's screen.

### The leaf of a step (signature)
At the bench: a leaf with a heavier inked edge and no ornament, 4px corners, 32px to 56px padding. The numeral and the title; the instruction, plain; the paints on the sunk grey tray as 82px swatches with their names; technique and thinning side by side; the instructor's tip against a 2px ink rule; a bench tip on its slip; then Watch this step.

### Paint Index: what is looked up comes first
The owner mostly uses this page to look paints up, and chose to have the tallies fold. The search and filters stay at the head of the page; "My paints" and the shopping list are each one row (a chevron, the name, and its count: how many owned, how many to buy) that opens on a tap and stays as it was left on the device. The paints start near the top. The same holds for any page where a list is the point: what is looked up comes first, and tallies and tools about it fold.

### Folded steps in the guide editor
The owner chose to have the editor's steps fold. A folded step is one ruled line at least 56px tall: its number as the red step numeral (1.5rem), its title in 600, its paints beneath, a chevron and its remove button. One step is open at a time: it is marked with a 4px oxblood rule down its left on a Wash ground, and its fields come up 6px as they appear over 220ms (a plain fade under reduced motion).

### Tables of results
Results are ruled as a ledger: a hairline under each row and a double rule above the average. The figure being looked for stands in the margin at the row's left, the largest thing on the row (1.75rem, 700, even-width numerals) with "out of 100." small beneath it; the guide's name and what was found follow in body text, and the particulars under them in small text. A row that could not be scored carries a warning mark in the margin where the figure would be. A change is shown with an arrow up or down (or an equals sign) drawn from the two numbers, beside its words, never by colour alone. In the markup the name still comes before the figure, so the row reads aloud as a sentence. Used on the Accuracy page.

### The shared guide page
The page a tablet opens from the computer's code is bound like the rest: the cover's head with the app's name, then two leaves, the guide (place name, title, finished photo as a plate no taller than 42% of the screen, Start painting) and its paints on the grey mount. No rail, no library.

### Dialogs
A dialog is a leaf over a dimmed page. Its foot, with its buttons, stays in reach while a long form scrolls above it. From 768px a dialog with several groups of fields lays them side by side rather than growing taller than a tablet: the Gemini key dialog fits 1024 by 768 without scrolling. Close buttons and every button in a dialog are at least 44px.

### Panels, inputs, chips
- **Panel:** a section of a page is a leaf like any other, with rows divided by Rule.
- **Inputs:** vellum, Edge Ink border, 3px corners, 44px; focus swaps the border to oxblood with a 2px oxblood ring at 20%.
- **Filter chip:** a full pill, a leaf's paper with oxblood lettering and a tan edge; selected is Tan Wash. Full rounding is kept for chips, count pills and progress tracks.
- **Badge:** a small tag in a status wash ("Needs review").
- **Segmented control:** the selected segment is the one ink-filled thing in the app.

### Navigation
- **Rail (the spine):** leather. The app's name in pale gilt blackletter. Items are icon and label in pale lettering; the current one is gilt with ink lettering. While videos are being processed a 2px line runs along the foot of the Add Videos item.
- **Header (the cover's head):** leather. The name of the place in small pale gilt capitals at the left; search, sync status and New Guide at the right.
- **Step rail:** 44px step numbers along the head of the step view; the current one gilt, earlier ones a lifted leather with pale gilt numerals, later ones quiet. The current number is kept in view.

### The queue
On Add Videos, what is being made is headed on leather, tooled with a brass line: the state in pale gilt at 1.5rem, the count beneath, and a 6px gilt progress track (the warning mark when some failed). Its rows are vellum beneath. The stage under way is a band of oxblood passing along its track every 1.8s.

### Folder rows
On Add Videos a folder is known by its own name, the end of its path: that is written in full at 1rem in 600 weight, up to two lines, with the folders above it as a quieter 0.75rem line over it, cut short at the end if it must be. (The whole path on one line cut short at the end made sibling folders look the same.)

### The Make bar
The bar that makes guides stays at the foot of the page as a raised leaf, `--rim` + 12px above the bottom of the screen so the cover never hides it. Anything pinned to the foot of the screen must clear the cover the same way.

### The drop tray
On Add Videos, under the two sources: a blank leaf 144px tall with a 2px broken ink outline, a film mark and one line saying files can be dropped. While files are held over the page it lifts 4px, its outline turns solid gilt and it fills with Tan Wash. Not shown on a phone, which cannot drag.

### Bench tips
The app's standing line for the technique a step uses. The owner found a plain row with a small label too quiet and a dark slip with a stamped label "too loud"; this is between. A 4px oxblood rule down the left, "Bench tip" and the technique in small oxblood capitals (`label-caps`, 0.75rem), then the line in Literata, upright, 1.25rem in the one-step view and 1.125rem in the whole guide (0.875rem on the guide page). No ground, no box, no stamp. It always comes after the instructor's tip, which has a thinner ink rule and its own label. A "Bench tips" switch sits in the step view's tools row; while it is off, one line under the row says what the tips are.

### Steps on the guide page
Each step opens with its number as a 1.5rem red numeral, faded once done. The step to do next is washed in Tan Wash with a 3px oxblood rule down its left edge. An instructor's note stands against a 2px ink rule. From 1024px the paints list stays in view beside the steps.

### The bench's two views
A two-segment switch at the right of the step view's tools row, "Whole guide" and "One step", remembered on the device for every guide; the bench opens on Whole guide until one is chosen, with a one-line hint under the switch until then. It also answers to voice.
- **One step:** the leaf of a step alone, as above.
- **Whole guide:** one scrolling column for reading ahead; the row of step numbers is left out, since the column is the list. The step in hand is the same leaf folded tight (numeral 3rem to 3.75rem, title 1.5rem to 1.875rem, no initial, 38px swatches, the paints and Watch this step on one line), marked "You are here" above its numeral and with a 4px rubric rule down its spine. Every other step is folded to one row at least 64px tall: its numeral at 2.25rem (faded once passed), title in Literata 600 at 1.25rem, the first line of its instruction, its paints as 22px swatches on a grey strip, and a small green seal once passed. A tap makes it the step in hand. Where the section changes, its name is lettered between two ruled lines. Moving on brings the new step to the head of the page (smoothly; at once under reduced motion). Swiping is off, since the column scrolls.

## Motion

Motion is what a book does, and it never delays a tap or a read: every entrance plays behind a screen that is already usable, and words are legible within 150ms of a tap. Colour changes take 150ms. Dialogs, sheets and toasts arrive on a no-overshoot spring over 600ms and leave in 150ms to 200ms. Each of these has a reduced-motion form: nothing turns, slides, tilts, presses or grows; things are simply there, and fades and colour changes stay.

- **The book opens.** Opening the step view, the cover's head comes down and its foot comes up over 320ms on the ease-out curve while the page fades in over 260ms (`book-open`). The step is already lying there: it does not also turn.
- **A leaf is turned.** Moving between steps in the one-step view, the leaf swings in from its spine through 62 degrees over 440ms, from the left edge going forward and the right going back (`step-in`). Its words are on it as it turns and sharpen from a 3px blur over 260ms, starting at 110ms and 35ms apart. After a swipe the leaf has already followed the finger, and none of this plays.
- **The step in hand rises.** In the whole guide the newly current step comes up 16px over 420ms and the column scrolls it to the head of the page.
- **Plates are laid down.** On arrival the bench and then the first dozen plates come up 16px and settle square from a 1.4 degree tilt, 35ms to 45ms apart, over 560ms (`rise`, `rise-each`). Later plates are not waited for, and nothing makes an entrance while a plate is being carried.
- **A seal is pressed.** A wax seal comes down from 1.7 times its size, a little askew, and sets over 380ms, after its plate has landed (`seal`).
- **The carried plate.** Opening a guide carries the plate that was tapped across to the guide's masthead, and Back returns it to its place (`src/utils/carry.ts`, 460ms).
- **Paints are set out.** A step's paints arrive on their tray one after another, 70ms apart; on the sign-in page they are set down one at a time on the thrown spring.
- **A photo is enlarged.** It grows from 94% as the page dims behind it, over 260ms.
- **The queue.** Rows come up in turn; the stage under way is a band passing along its track every 1.8s (it stands half-filled under reduced motion); progress tracks ease over 500ms.
- **The drop tray** lifts 4px and darkens while files are held over the page.
- **The drawn tick** when a step is marked done; **folding** of folders and groups over 220ms; the **shelf rearranging** between gallery and list.

## Open

### The whole-guide rows on a real tablet
All the rows of a sixty-step guide are drawn at once; untried on the owner's tablet.

## Do's and Don'ts

### Do
- **Do** put every paint on the grey mount (`paint-tray`, `paint-mount`) and draw it with `PaintSwatch`.
- **Do** set instructions and paint names in Literata, 1.25rem or larger at the bench, ink on vellum.
- **Do** keep blackletter for the app's name and step numbers, and let Literata's weight and size carry every title.
- **Do** make the one filled action sealing wax (`bg-accent text-on-accent` with `btn-block`), one per view.
- **Do** use oxblood (`link`) for links, focus and selection, and Faint Ink (`slate-500`) or darker for text on parchment.
- **Do** keep cornerpieces for the leaf being read.
- **Do** give every motion a reduced-motion form, and keep every control at least 44px tall.
- **Do** use British spelling in the interface ("colour").

### Don't
- **Don't** show a paint on parchment or vellum, or as a flat block of its hex.
- **Don't** put a step's photo above its words; it goes beside them, small, and enlarges on a tap.
- **Don't** put a page inside a dark panel or fill things on a page with dark: the dark is the binding, and the pages are parchment throughout.
- **Don't** set anything in blackletter but the app's name and step numbers.
- **Don't** treat `blue-50`, `blue-100` or `blue-200` as blue: they are tan washes.
- **Don't** put gold, blue, vines, berries or initials on a page, or any emblem of a game anywhere.
- **Don't** strip the binding: no soot-black, no dull metal, no bare leather. The owner called that drab.
- **Don't** decorate what is read.
- **Don't** round a leaf past 6px, or give it a drop shadow without its inked edge.
- **Don't** decorate every panel: ornament that is everywhere is wallpaper.
- **Don't** let an entrance block a tap, repeat on every re-draw, or play under reduced motion.
- **Don't** ship a picture for ornament; draw it.
