---
name: Brushwork Codex
description: An illuminated painting codex bound in leather that is nearly black, with a hint of burgundy. Aged parchment pages, vellum leaves, iron-gall ink, rubric red, lapis and gilt; each guide a plate in the book. Paints are always mounted on neutral grey.
colors:
  parchment: "#ebe0c2"
  parchment-lit: "#efe5c9"
  parchment-edge: "#e6dab8"
  page-edge: "#d9cba2"
  vellum: "#f4ecd6"
  vellum-raised: "#fbf6e6"
  leather: "#1e090b"
  leather-deep: "#120506"
  mount-grey: "#a9abad"
  ink: "#1d150b"
  ink-body: "#322617"
  ink-quiet: "#3a2d1c"
  ink-faint: "#433521"
  edge-ink: "#7a6846"
  rule: "#d2c29a"
  wash: "#ece2c6"
  rubric: "#8a1c14"
  rubric-pressed: "#6d130d"
  on-rubric: "#fbeecb"
  lapis: "#1f3d73"
  lapis-deep: "#142a52"
  gilt: "#b08a2e"
  gilt-pale: "#e6cc85"
  gilt-deep: "#8a6a1e"
  gilt-wash: "#f1e3b4"
  gilt-wash-mid: "#ead596"
  gilt-wash-edge: "#c7a44a"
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

**Creative North Star: "The Illuminated Codex"**

The app is an old painting codex, and it finally looks like one. The owner chose this on 31 December 2026, over the grey display table that came before: *grimdark codex, parchment throughout, guides as book plates, illuminated, with rich motion*. Every screen is a page of parchment: calm, light, close to the vellum of the leaves that lie on it, and browned only in a narrow band where it meets the cover. (The first pages were a mid-brown with a strong grain and vignette; the owner found that "too distracting".) What is read lies on paler leaves of vellum, each ruled with an inked edge and a second line inside it. Headings are lettered in blackletter; the words to be followed are set in a sturdy book face. Red is the rubric: the name under a plate, the number of a step, the wax of the one filled action. Lapis is for links. Gilt marks what is precious and where you are.

The book is bound. On seeing the first parchment pages the owner asked for "a dark rim around the page, like how a leather-bound book would be like burgundy or black around the edges", for more ornament, and for less blackletter. So the cover shows round every page: a cover of leather, nearly black with a hint of burgundy, tooled in gilt, the rail as the book's spine, and the head and foot of the step view as its covers. The leather is where the app's dark weight is; the pages stay parchment.

Two things outrank the ornament, and the owner named both:

1. **Reading at arm's length under a desk lamp.** Instructions and paint names are never set in blackletter, never smaller than 1.25rem at the bench, and always dark ink on vellum.
2. **Paints read true.** Parchment is warm and would tint what stands on it, so a paint is never shown on parchment or vellum. Swatches stand on a neutral grey mount.

Printing uses a separate, plainer set of values kept in the `@theme` block (white page, blue links).

**Key characteristics:**
- A calm, light parchment page (#ebe0c2, a shade under the vellum of the leaves), with a grain at 3% and ageing only at its very edge.
- Vellum leaves (#f4ecd6) with an inked edge and an inner gilt rule: the `stand` utility. No rounded cards: corners are 1px to 6px.
- Leather, nearly black with a hint of burgundy (#1e090b), round every page as the cover of a heavy book is: 56px from a tablet up and 64px from 1280px, 7px on a phone. The header is the cover's head, the rail its spine. Tooled in gilt, with a gilt cornerpiece at each foot and the stack of the book's pages showing between leather and parchment.
- Blackletter (Grenze Gotisch) for two things only: the app's name and step numbers. Everything else is Literata, with weight and size doing the work, and small tracked red capitals for the names of places and parts.
- Rubric red (#8a1c14) for names, numerals and the one filled action, which is sealing wax.
- Paints only ever on the neutral grey mount (#a9abad): `paint-tray`, `paint-mount`.
- A vine border with gilt cornerpieces on the leaf being read; an illuminated initial (gilt on lapis) opening the step in hand; wax seals for the state of a guide.
- 44px minimum targets; 56px for Back and Next at the bench. The bench is designed for a tablet first.

## Colors

### Page and leaves
- **Parchment** (#ebe0c2, `page`): every page. It runs only from #efe5c9 at the head (`page-lit`) to #e6dab8 at the foot (`page-dim`), with a grain at 3% and a brown shadow in a band `--rim` + 14px wide at the very edge. It must stay calm: the leaves and plates carry the eye, not the ground they lie on.
- **Vellum** (#f4ecd6, `surface`): leaves, fields, secondary buttons. **Raised vellum** (#fbf6e6, `raised`): what floats above a leaf.
- **Leather** (#1e090b, deep #120506; the owner asked for "darker burgundy, nearly black with a hint of red"): the binding, and the `on-plinth` scope: the rail, the head and foot of the step view, the heading of the queue, menus opened from them. The scope keeps its old name; it re-points the same tokens to pale lettering on leather, so components inside need no second set of colours. Leather carries a faint light on its upper edge and a 1px line of gilt tooling 5px in from the edge that meets the page.
- **Mount Grey** (#a9abad, `mount`): the neutral ground for paints. It is the one colour that must never be warmed.

### Ink
- **Ink** (#1d150b, `slate-900` and `plinth`), **Body** (#322617, `700`), **Quiet** (#3a2d1c, `600`), **Faint** (#433521, `500`): from headings down to captions. Faint ink reaches 8:1 on the page, so any of these may be written straight on parchment.
- **Edge Ink** (#7a6846, `slate-300`): borders of controls, 4.7:1 on vellum. **Rule** (#d2c29a, `200`), **Wash** (#e4d8b8, #ece2c6; `100`, `50`): dividers and quiet hover.

### Rubric, lapis, gilt
- **Rubric** (#8a1c14, `accent` and `rubric`; pressed #6d130d): the caption under a plate, the step numeral, drop capitals, progress, and the fill of the one primary action with pale lettering (#fbeecb, 9:1).
- **Lapis** (#1f3d73, `link`; deep #142a52): links, focus outlines, selection, ticks, the moving band of a stage. 6.8:1 on parchment.
- **Gilt** (#b08a2e `brass`, pale #e6cc85 `brass-pale`, deep #8a6a1e `brass-deep`): the current place in the rail and the current step number (gilt leaf with ink lettering), the inner rule of a leaf, cornerpieces, the edge of a drop capital. On leather, lettering is pale gilt (`brass-pale`) and the filled action is gilt leaf, since wax red would be lost against burgundy.
- **Gilt Wash** (#f1e3b4, #ead596, edge #c7a44a): what is selected or pointed at. In code these are `blue-50`, `blue-100`, `blue-200`, remapped; they are not blue.

### Status
Pale wash with dark ink of the same hue: **Warning** (wash #f0d2a0, ink #553005, mark #9a5a0c), **Danger** (#a31616, ink #7a0f0f, wash #f3dcd2), **Done** (#114526, wash #dfe8cf).

### Named rules
**The Mount Rule.** A paint is never drawn on parchment or vellum. The paints of a step stand on a sunk grey tray; a row of small swatches stands on a slim grey strip; a guide with no photo shows its paints on a grey ground. `PaintSwatch` is the only way a paint is drawn. As a last guard, every swatch carries its own 2px to 3px mat of Mount Grey, so one placed on vellum by a page that has not had its pass is still seen against grey.

**The Reading Rule.** Blackletter is for headings, captions and numerals. Instructions, paint names, buttons, labels and anything under 1.125rem are Literata. The first letter of the step in hand may be a drop capital; no other body text is decorated.

**The Calm Page Rule.** The page behind the leaves is one quiet tone, within a shade of vellum. No vignette across the field, no visible grain, no mid-brown. Age lives at the edge, under the cover.

**The Binding Rule.** The cover is a cover, not a border: at least 56px from a tablet up. The owner said "thicker" twice, at 12px and at 26px.

**The Dark Rule.** Dark belongs to the binding: the rim, the spine and the covers. Nothing on a page is filled with dark but the selected segment of a view switch. A page is never set inside a dark panel.

**The Blackletter Rule.** Blackletter sets the app's name and step numbers, and nothing else: not a guide's title, not a model's name, not a step's title. The owner saw it on titles and captions and said the face was fine but in too many places. The illuminated initial is ornament, not lettering, and keeps it.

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
- **Place label** (`label-caps`: Literata 700, uppercase, 0.14em, rubric, 0.75rem to 1rem): the name of the place in the header, "The shelf", "Also on the bench", "Finished model", section names in the whole guide, colour families in Paint Index.
- **Bench body** (Literata 400, 1.25rem, rising to 1.5rem from 1280px in the one-step view, 62ch): the instruction being followed. Paint names at the bench are Literata 600, 1.25rem to 1.5rem.
- **Title** (Literata 600, 1rem to 1.25rem): step titles in lists, panel headings.
- **Body** (Literata 400, 0.875rem to 0.9375rem) and **Label** (500, 0.75rem to 0.8125rem). A faction under a caption is italic.
- **The app's name** (Grenze 600, pale gilt on the spine, 1.125rem to 1.625rem).

## Layout

The shell is a bound book: a cover, a spine and a page. The cover's width is `--rim`: 7px on a phone, 56px from 768px, 64px from 1280px. The 64px header is the cover's head, in leather with pale lettering; the cover runs down the right side and along the foot as an overlay that cannot be pressed, with a gilt line tooled down its middle, a gilt cornerpiece at each foot, and between leather and parchment the stack of the book's pages (`--pages`, 7px of cream and tan lines) edged in gilt. The page is padded clear of it. From 1024px the rail is the spine, fixed at the left, 88px wide with icons above stacked labels, 240px with labels beside icons from 1280px, tooled with two gilt lines along the edge that meets the page; the rim runs round the other three sides. With a mouse the page's scrollbar is coloured as leather and gilt. Below 1024px it is a drawer. The header stays at the head of the screen as the page scrolls under it.

Content sits in one centred column, at most 72rem wide. The library opens with the bench: the plate of the model being painted beside the leaf of its next step. Below it the shelf is a grid of plates: two columns on a phone, then as many 190px-minimum columns as fit.

**The step view fills the screen and is designed for a tablet first** (1024 by 768, landscape, propped beside the model). In the step view the head and foot bars are the cover's head and foot, and the cover's two sides run down between them with the pages' edge. Leather above: close, the model's name in pale gilt, the step numbers, a gilt progress line. Leather below: Back, and Next step in gilt leaf. Between them the page, with the step on one illuminated leaf. The finished model stands beside it as a plate only from 1280px; below that it is a thumbnail in the head cover, so the step has the page's whole width. **On a 1024 by 768 tablet the one-step view shows the title, the instruction, the paints and Watch this step without scrolling, and the whole guide shows the step in hand and the next step.**

## Elevation and depth

Paper, not glass. A leaf has an inked edge (1px, ink at 62%), 3px of its own vellum, then a 1px gilt rule, and casts a short warm shadow (`0 1px 1px rgb(60 40 10 / 0.22), 0 12px 24px -10px rgb(60 40 10 / 0.5)`) as paper that does not lie quite flat. The picture on a plate has an inked frame with a pale gilt line 3px inside it (`plate-frame`). The grey tray is sunk (`inset 0 1px 2px rgb(0 0 0 / 0.3)`) with an inked edge.

Nothing structural is see-through.

## Ornament

Ornament is drawn in CSS and inline SVG; no pictures ship with the app.

- **The vine border** (`illuminated`): cornerpieces with a gilt leaf, and between them a vine of gilt leaves with red and lapis berries along all four edges. Only on the leaf being read: the step at the bench, the bench on the library page, a guide's masthead, the sign-in leaf. Never on every panel.
- **Caption rules** (`nameplate`): the model's name in red blackletter between two pairs of ruled lines, ink and gilt.
- **Illuminated initial** (`dropcap`): the first letter of the instruction in hand, at the bench and on the library's bench: 2.7em blackletter in pale gilt on a lapis ground, in a gilt frame with an inked edge.
- **Wax seals** (`seal`): pressed into the corner of a plate's picture. Red with the number of the step to do next while a guide is being painted; green with a tick when every step is done. `seal-lg` is 52px.
- **Flourish** (`flourish`): a double rule either side of a label, with gilt lozenges and red dots where a section changes: "The shelf", section names in the whole guide.
- **Gilt that catches light** (`gilt`): gilt lettering with a band of light that crosses it once on arrival and again under a pointer.

## Components

### Buttons
All at least 44px high, 0.875rem Literata, 3px corners, sink to 97% while pressed, 50% opacity when disabled, 2px lapis focus outline.
- **Primary** (`primaryButton`, `btn-block`): sealing wax. Rubric gradient, pale lettering at 600, a lit upper edge and a darker foot; rises 1px and brightens under a pointer. One per view: Continue on the bench, Start painting on a guide, Mark done on the next step. On leather it is gilt leaf instead (`brassButton`): Next step and Finished in the step view.
- **Secondary:** vellum with ink lettering and an Edge Ink border. **Quiet:** no fill. **Gilt** (`brassButton`): gilt leaf with ink lettering, for a second action that still wants to be found.
- The set is written twice (`src/components/library/styles.ts`, `src/components/addVideos/styles.ts`); the two agree and should become one file.

### Plate (signature)
A guide on the shelf: a vellum leaf with 10px of margin; the model's photo at 4:3 in an inked frame; a 3px red ribbon under it showing how far the painting has got; the model's name in red blackletter, at most two lines; the faction in italic; the guide's title, at most two lines; up to eight 16px swatches on a grey strip; a line of progress or counts beside the overflow menu. A wax seal sits in the lower right corner of the picture once painting has begun. With no photo, the guide's paints stand in the frame on grey. Under a pointer the leaf lifts 4px and turns a fraction, and the picture comes 4.5% closer; under a finger it sinks.

### Bench plate and the masthead
The same plate at large scale, on the library's bench and at the head of a guide: the framed photo, the caption between its rules with the faction in small tracked capitals, and every paint as a 44px button on a grey strip, the tapped paint named underneath.

### The step's photo
A step's photo is a thumbnail in an inked frame at the right of the leaf (112px to 160px wide in the whole guide, 144px to 288px in the one-step view), with the words running beside it; a tap enlarges it over the page and another tap puts it away. It never sits above the words, which is what pushed them off a tablet's screen.

### The leaf of a step (signature)
At the bench: an illuminated leaf, 4px corners, 32px to 56px padding. The numeral and the title; the instruction with its illuminated initial; the paints on the sunk grey tray as 82px swatches with their names; technique and thinning side by side; the instructor's tip against a 2px gilt rule; then Watch this step.

### Panels, inputs, chips
- **Panel:** a section of a page is a leaf like any other, with rows divided by Rule.
- **Inputs:** vellum, Edge Ink border, 3px corners, 44px; focus swaps the border to lapis with a 2px lapis ring at 20%.
- **Filter chip:** a full pill, vellum with lapis lettering and a gilt edge; selected is Gilt Wash. Full rounding is kept for chips, count pills and progress tracks.
- **Badge:** a small tag in a status wash ("Needs review").
- **Segmented control:** the selected segment is the one ink-filled thing in the app.

### Navigation
- **Rail (the spine):** leather. The app's name in pale gilt blackletter. Items are icon and label in pale lettering; the current one is gilt leaf with ink lettering. While videos are being processed a 2px line runs along the foot of the Add Videos item.
- **Header (the cover's head):** leather. The name of the place in small pale gilt capitals at the left; search, sync status and New Guide at the right.
- **Step rail:** 44px step numbers along the head of the step view; the current one gilt leaf, earlier ones a lifted leather with pale gilt numerals, later ones quiet. The current number is kept in view.

### The queue
On Add Videos, what is being made is headed on leather, tooled with a gilt line: the state in pale gilt at 1.5rem, the count beneath, and a 6px gilt progress track (the warning mark when some failed). Its rows are vellum beneath. The stage under way is a band of lapis passing along its track every 1.8s.

### The drop tray
On Add Videos, under the two sources: a blank leaf 144px tall with a 2px broken ink outline, a film mark and one line saying files can be dropped. While files are held over the page it lifts 4px, its outline turns solid gilt and it fills with Gilt Wash. Not shown on a phone, which cannot drag.

### Bench tips
The app's standing line for the technique a step uses. It is set as a note in the book's own hand so it is never taken for the instructor's words: a gilt open-book mark, "Bench tip" and the technique in small red capitals (`label-caps`, 0.6875rem), then the line in Literata italic (1.125rem in the one-step view, 1rem in the whole guide, 0.8125rem on the guide page). No rule, no ground, always after the instructor's tip, which stays upright against its gilt rule. A "Bench tips" switch sits in the step view's tools row; while it is off, one line under the row says what the tips are.

### Steps on the guide page
Each step opens with its number as a 1.5rem red numeral, faded once done. The step to do next is washed in Gilt Wash with a 3px gilt rule down its left edge. An instructor's note stands against a 2px gilt rule. From 1024px the paints list stays in view beside the steps.

### The bench's two views
A two-segment switch at the right of the step view's tools row, "Whole guide" and "One step", remembered on the device for every guide; the bench opens on Whole guide until one is chosen, with a one-line hint under the switch until then. It also answers to voice.
- **One step:** the leaf of a step alone, as above.
- **Whole guide:** one scrolling column for reading ahead; the row of step numbers is left out, since the column is the list. The step in hand is the same leaf folded tight (numeral 3rem to 3.75rem, title 1.5rem to 1.875rem, no initial, 38px swatches, the paints and Watch this step on one line), marked "You are here" above its numeral and with a 4px rubric rule down its spine. Every other step is folded to one row at least 64px tall: its numeral at 2.25rem (faded once passed), title in Literata 600 at 1.25rem, the first line of its instruction, its paints as 22px swatches on a grey strip, and a small green seal once passed. A tap makes it the step in hand. Where the section changes, its name is lettered between two ruled lines. Moving on brings the new step to the head of the page (smoothly; at once under reduced motion). Swiping is off, since the column scrolls.

## Motion

Motion is what a book does, and it never delays a tap: every entrance plays behind a screen that is already usable. Colour changes take 150ms. Dialogs, sheets and toasts arrive on a no-overshoot spring over 600ms and leave in 150ms to 200ms.

- **A leaf is turned.** Moving between steps turns the page: the leaf swings in from its spine through 62 degrees over 620ms on the ease-out curve, from the left edge going forward and the right going back (`step-in`), and its words come up through a 3px blur 60ms apart once it is nearly flat. After a swipe the leaf has already followed the finger, and none of this plays.
- **Plates are laid down.** On arrival the bench and then the shelf's first dozen plates come up 16px and settle square from a 1.4 degree tilt, 35ms to 45ms apart, over 560ms (`rise`, `rise-each`). Later plates are not waited for, and nothing makes an entrance while a plate is being carried.
- **The carried plate.** Opening a guide carries the plate that was tapped across to the guide's masthead, and Back returns it to the shelf (`src/utils/carry.ts`, 460ms).
- **Paints are set out.** A step's paints arrive on their tray one after another, 70ms apart; on the sign-in page they are set down one at a time on the thrown spring.
- **Gilt catches light** once as it arrives, and again under a pointer.
- **The drawn tick** when a step is marked done; **folding** of folders and groups over 220ms; the **shelf rearranging** between gallery and list.
- **Reduced motion:** nothing turns, rises, tilts or shines. Leaves and plates are simply there, the stage band stands half-filled, and fades and colour changes stay.

## Open

### The whole-guide rows on a real tablet
All the rows of a sixty-step guide are drawn at once; untried on the owner's tablet.

## Do's and Don'ts

### Do
- **Do** put every paint on the grey mount (`paint-tray`, `paint-mount`) and draw it with `PaintSwatch`.
- **Do** set instructions and paint names in Literata, 1.25rem or larger at the bench, ink on vellum.
- **Do** keep blackletter for the app's name and step numbers, and let Literata's weight and size carry every title.
- **Do** make the one filled action sealing wax (`bg-accent text-on-accent` with `btn-block`), one per view.
- **Do** use lapis (`link`) for links, focus and selection, and Faint Ink (`slate-500`) or darker for text on parchment.
- **Do** keep cornerpieces for the leaf being read.
- **Do** give every motion a reduced-motion form, and keep every control at least 44px tall.
- **Do** use British spelling in the interface ("colour").

### Don't
- **Don't** show a paint on parchment or vellum, or as a flat block of its hex.
- **Don't** put a step's photo above its words; it goes beside them, small, and enlarges on a tap.
- **Don't** put a page inside a dark panel or fill things on a page with dark: the dark is the binding, and the pages are parchment throughout.
- **Don't** set anything in blackletter but the app's name and step numbers.
- **Don't** treat `blue-50`, `blue-100` or `blue-200` as blue, or `brass` as brass: they are gilt.
- **Don't** round a leaf past 6px, or give it a drop shadow without its inked edge.
- **Don't** decorate every panel: ornament that is everywhere is wallpaper.
- **Don't** let an entrance block a tap, repeat on every re-draw, or play under reduced motion.
- **Don't** ship a picture for ornament; draw it.
