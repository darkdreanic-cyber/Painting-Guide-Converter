---
name: Brushwork Codex
description: A display table for miniature-painting guides. Each guide is a model on a black plinth with a brass nameplate, shown against a flat mid-grey photo backdrop.
colors:
  backdrop-grey: "#a9abad"
  card-white: "#f4f3ef"
  raised-white: "#ffffff"
  plinth-black: "#141414"
  plinth-soft: "#262626"
  pressed-black: "#2e2e2e"
  brass: "#c7a45c"
  brass-pale: "#e9cf91"
  brass-deep: "#9a7a36"
  nameplate-ink: "#231b08"
  bronze-ink: "#4f3505"
  bronze-ink-deep: "#2f1f02"
  brass-wash: "#efe6cf"
  brass-wash-mid: "#e6d9b6"
  brass-wash-edge: "#cdb97e"
  ink: "#17181a"
  ink-body: "#2f3134"
  ink-quiet: "#34363a"
  ink-faint: "#3c3e42"
  edge-grey: "#8a8c8e"
  rule-grey: "#d2d0c8"
  hover-grey: "#e2e0d9"
  tint-grey: "#ebe9e3"
  plinth-lettering: "#f4f3ef"
  plinth-lettering-quiet: "#c9c6be"
  warning-wash: "#f3d7b0"
  warning-ink: "#553005"
  warning-mark: "#9a5a0c"
  danger: "#a31616"
  danger-ink: "#7a0f0f"
  danger-wash: "#f6e3e0"
  done-green: "#175a31"
  done-wash: "#dfeee3"
typography:
  display:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.014em"
  body:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    letterSpacing: "0em"
  label:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "0em"
  figure:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
    letterSpacing: "0em"
    fontFeature: "tnum"
  plate:
    fontFamily: "Julius Sans One, Public Sans, ui-sans-serif, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.375
    letterSpacing: "0.12em"
rounded:
  xs: "2px"
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  "1": "4px"
  "1.5": "6px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
components:
  button-primary:
    backgroundColor: "{colors.plinth-black}"
    textColor: "{colors.brass-pale}"
    rounded: "{rounded.md}"
    padding: "0 20px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.pressed-black}"
    textColor: "{colors.brass-pale}"
  button-secondary:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.tint-grey}"
  button-quiet:
    textColor: "{colors.ink-quiet}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  button-quiet-hover:
    backgroundColor: "{colors.hover-grey}"
    textColor: "{colors.ink}"
  input:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  chip-filter:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.bronze-ink}"
    rounded: "{rounded.full}"
    padding: "0 12px"
    height: "32px"
  chip-filter-selected:
    backgroundColor: "{colors.brass-wash-mid}"
    textColor: "{colors.bronze-ink-deep}"
  badge-review:
    backgroundColor: "{colors.warning-wash}"
    textColor: "{colors.warning-ink}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  plinth:
    backgroundColor: "{colors.plinth-black}"
    textColor: "{colors.brass-pale}"
    typography: "{typography.plate}"
    rounded: "{rounded.sm}"
    padding: "10px 12px 4px"
  nameplate:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.nameplate-ink}"
    typography: "{typography.plate}"
    rounded: "{rounded.xs}"
    padding: "8px 12px"
  entry-card:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "20px 24px"
  panel:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  nav-item:
    textColor: "{colors.plinth-lettering-quiet}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
  nav-item-current:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.plinth-black}"
  menu:
    backgroundColor: "{colors.raised-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "4px"
    width: "208px"
---

# Design System: Brushwork Codex

## Overview

**Creative North Star: "The Display Table"**

On screen the app is a display table. The page is a flat mid-grey photo backdrop, the grey that models are photographed against, so dark and light paints both read true on it. Every guide is a model on its plinth: the photo above, a matte black block below, engraved with the model's name and set with its paints as pot lids. Off-white entry cards are what the owner reads from. The navigation rail is the same black as the plinths, with brass for the app's name and the current place.

There is one material vocabulary and it is small: grey backdrop, off-white card, black block, brass. The paints and the model photos bring all the other colour, and nothing in the interface competes with them. The world refuses the dark admin console of bordered grey panels, and it dropped the previous design's per-section hues. The backdrop is one flat field with no gradient.

The screen theme is light. Printing uses a separate, plainer set of values kept in the `@theme` block (white page, white surfaces, blue accent and links), so a printed guide does not carry the backdrop or the black blocks' colours as tokens.

**Key Characteristics:**
- A flat mid-grey page (#a9abad) with off-white reading cards (#f4f3ef) and matte black blocks (#141414).
- Brass is lettering and plates on black: the app name, the current rail item, model names on plinths, the nameplate on the bench.
- Paints are always round dabs with a white rim, from 16px on a shelf card to 80px at the workbench.
- One filled action: a black block with pale brass lettering.
- Links, focus, selection and progress are bronze ink, never blue.
- Engraved capitals (Julius Sans One) for nameplates and the names of places; Public Sans for everything read.
- 44px minimum targets, for a tablet at the painting bench.

## Colors

A neutral table with one metal: greys and black carry the structure, brass marks names and the current place, and the only saturated colour comes from the paints and photos themselves.

### Primary
- **Plinth Black** (#141414): the rail, the lower block of every guide card, the workbench header, and the one filled action (`bg-accent`). Also the fill of the bench's progress bar.
- **Pressed Black** (#2e2e2e): hover for the filled action (`accent-strong`).
- **Plinth Soft** (#262626): the raised surface inside a black block (menus opened from a plinth).

### Secondary
- **Brass** (#c7a45c): the app name in the rail and the fill of the current rail item, which carries Plinth Black lettering (7.8:1).
- **Pale Brass** (#e9cf91): lettering on black: model names on plinths and the workbench header, and the label of the filled action (`on-accent`, 12.1:1 on Plinth Black). Inside a black block it is also the link colour.
- **Deep Brass** (#9a7a36): the workbench's step progress fill.
- **Nameplate Ink** (#231b08 on Brass): the engraved plate on a bench or guide plinth is one flat Brass with dark lettering.

### Tertiary
- **Bronze Ink** (#4f3505) and **Deep Bronze Ink** (#2f1f02): links, focus outlines, text selection, checkbox ticks, progress on a card, and "in progress" figures (`link`, `link-strong`). Reads at 10.3:1 on a card and 4.9:1 on the backdrop.
- **Brass Wash** (#efe6cf, #e6d9b6, edge #cdb97e): what is selected, done, or being pointed at: selected rows, the "Done" step button, filter chips, drop targets. In code these are the `blue-50`, `blue-100` and `blue-200` tokens, remapped; they are brass, not blue.

### Neutral
- **Backdrop Grey** (#a9abad): the page and the sticky header (`page`).
- **Card White** (#f4f3ef): entry cards, panels, fields, secondary buttons (`surface`).
- **Raised White** (#ffffff): what floats above a card: the selected segment, the docked bar (`raised`).
- **Ink** (#17181a), **Body Ink** (#2f3134), **Quiet Ink** (#34363a), **Faint Ink** (#3c3e42): the `slate-900`, `700`, `600` and `500` steps, from headings down to captions.
- **Edge Grey** (#8a8c8e): borders of controls (`slate-300`, 3:1 against a card).
- **Rule Grey** (#d2d0c8), **Hover Grey** (#e2e0d9), **Tint Grey** (#ebe9e3): dividers and panel edges, quiet hover, secondary hover (`slate-200`, `100`, `50`).

### Status
Amber, red and emerald are remapped for a light ground: a pale wash with dark ink of the same hue.
- **Warning** (wash #f3d7b0, ink #553005, mark #9a5a0c): "Needs review" and "Not checked" badges, review banners, a paused queue.
- **Danger** (#a31616, ink #7a0f0f, wash #f6e3e0): destructive actions and errors.
- **Done** (#175a31, wash #dfeee3): a finished guide, a completed folder, success toasts.

### Named Rules
**The Backdrop Ink Rule.** Text placed straight on the backdrop uses Faint Ink (`slate-500`, 4.65:1) or darker. `slate-400` reaches only 3.4:1 there and is for cards alone.

**The One Scope Rule.** Black blocks carry the `on-plinth` class, which re-points the same surface, slate, link, wash and status tokens to light-on-black values. Components placed in the rail or on a plinth keep their ordinary classes; there is no second set of colours to write.

**The Borrowed Colour Rule.** Saturated colour belongs to the paints and the photos. Interface colour stays within grey, black, brass and bronze, plus the three status hues.

## Typography

**Text Font:** Public Sans (400, 500, 600, 700), falling back to ui-sans-serif, system-ui, sans-serif. Headings, body, labels and figures are all set in it.
**Plate Font:** Julius Sans One (400), falling back to Public Sans. Engraved capitals, always uppercase with 0.12em tracking, applied with the `plate` utility.

**Character:** A plain, even grotesque for everything that is read at the bench, and one thin engraved face kept for names. There is no code font: figures, times and hex codes use Public Sans with even-width numerals (`font-mono` and `tabular-nums` both switch on tabular figures).

### Hierarchy
- **Display** (700, 1.5rem rising to 1.75rem on the bench, 1.875rem to 2.25rem at the workbench, tight leading, -0.025em): the step in hand. The largest type in the app is the instruction being followed.
- **Headline** (700, 1.5rem rising to 1.875rem, line-height 1.1, -0.025em): a guide's title on its own page; the name of a screen.
- **Title** (700, 1rem, line-height 1.2, -0.014em): panel headings such as "Instructor Steps" and "Paint Colours". Step titles inside a panel are 600 at the same size.
- **Body** (400, 0.875rem; 0.9375rem for an instruction on the bench, 1.125rem with relaxed leading at the workbench; measure capped at 60ch on the bench): instructions and descriptions.
- **Label** (500, 0.75rem): captions, counts, badges, small buttons. Buttons are 0.875rem at 500 or 600.
- **Figure** (400, 0.75rem, tabular numerals): step numbers, video times, hex codes, counts in the rail.
- **Plate** (Julius Sans One 400, uppercase, 0.12em; 0.6875rem to 0.875rem in the rail and header, 0.75rem on a shelf plinth, 1rem to 1.125rem on the bench nameplate): model names on black, the app name, the name of the current place in the header, and the bench's two list headings.

### Named Rules
**The Engraving Rule.** Julius Sans One is for names: a model on its plinth, the app, a place. It has one weight and thin strokes, so it never sets a sentence, an instruction, a button or a figure.

**The Sized Tracking Rule.** Headings are tightened by element, not by class: h1 -0.022em at 1.1, h2 -0.014em at 1.2, h3 -0.008em at 1.3, all balanced. Small type is left open.

## Layout

The shell is a black rail and a grey field. From 1024px the rail is fixed at the left: 88px wide with icons above stacked labels, widening to 240px with labels beside icons from 1280px. Below 1024px the rail is hidden and a 256px drawer (at most 80% of the viewport) slides in from the left over a blurred scrim. A 64px header in Backdrop Grey stays at the top of the field, holding the place name in plate capitals at the left and sync status and "New Guide" at the right.

Content sits in one centred column, at most 72rem wide, with 16px side padding (32px from 640px) and 24px above and below. The workbench, a full-screen step-by-step view, reads in a narrower 48rem column.

The library opens with the bench: a plinth column (15rem from 640px, 19rem from 1024px) beside an entry card that takes the remaining width, bottom-aligned, with a 20px to 28px gap. Below it the shelf is a grid of plinth cards: two columns on a phone, then as many 210px-minimum columns as fit, with 12px gaps (16px from 640px). A list layout of compact rows is the alternative view.

Spacing follows a 4px base. The steps in regular use are 4, 6, 8, 12, 16, 20 and 24px; 12px horizontal with 8px vertical is the commonest control padding, and panels are padded 20px to 24px. Breakpoints in use are 640px, 1024px and 1280px.

Every control is at least 44px tall. The bench's Continue button is 52px and the workbench's Back and Next buttons are 56px, for a hand that is holding a brush.

## Elevation & Depth

Everything that stands on the backdrop casts the same single soft shadow and has no border: plinths, entry cards, and the panels of every page (the `stand` utility). On a plinth the shadow belongs to the black block only, and the photo above it is inset narrower, so the block reads as the base the model stands on.

One bar floats: the "make guides" dock, which uses a see-through raised material (78% Raised White, 24px blur) and goes solid when the browser has no blur support or the owner asks for reduced transparency or more contrast.

### Shadow Vocabulary
- **Stand** (`0 8px 18px rgb(0 0 0 / 0.16)`): the one cast shadow, on plinth blocks, entry cards and panels.
- **Lid ring** (`0 0 0 1px rgb(0 0 0 / 0.45)`): the hairline outside a dab's white rim, strong enough to hold a pale paint on an off-white card.
- **Overlay** (Tailwind `shadow-lg` for menus, dialogs and toasts; `shadow-xl` for side sheets; `shadow-sm` for the selected segment).
- **Dock** (`inset 0 1px 0 rgb(255 255 255 / 0.07), 0 12px 32px rgb(0 0 0 / 0.28)`): the floating bar.

### Named Rules
**The Solid Table Rule.** Structural surfaces (the rail, plinths, cards, panels) are solid. See-through material is only for chrome that floats over content, and one material is never laid over another.

## Shapes

Corners follow the object. Plinths and their photos are nearly square (4px), like a cut block; the nameplate is squarer still (2px). Controls, entry cards, fields and rail items are gently rounded (6px). Panels and menus use 8px, and the folder cards and floating dock on the Add Videos screen use 12px. Full rounding is kept for three things: paint dabs, filter chips, and progress tracks.

A plinth card is one object with no border: the photo's top corners and the block's bottom corners are rounded, and the two meet flush. Model photos are always 4:3. When a guide has no photo, its own paints fill the frame as vertical bands, edge to edge.

Borders are 1px: Rule Grey around panels and between rows, Edge Grey around controls. A paint dab is a circle with a 2px white rim (3px at 48px and above, 4px at 80px) and a hairline ring outside it, so dark and light paints both show on any ground.

## Components

### Buttons
Plain, firm and tall enough for a tablet. All are at least 44px high, 0.875rem, sink to 97% scale while pressed, drop to 50% opacity when disabled, and take a 2px Bronze Ink focus outline offset by 2px.
- **Primary:** Plinth Black with Pale Brass lettering (`bg-accent text-on-accent`), 20px side padding; hover Pressed Black. One per view: Continue on the bench, Next step at the workbench, "Mark done" on the next step.
- **Secondary:** Card White with Ink lettering and a 1px Edge Grey border, 16px side padding; hover Tint Grey.
- **Quiet:** no fill, Quiet Ink lettering; hover Hover Grey with Ink lettering. The icon button is the same at 44px square.
- **Link button** (Add Videos): Bronze Ink lettering; hover Brass Wash.
- **Done state:** a step already marked done shows Bronze Ink on Brass Wash with a Brass Wash edge.

Two definitions of this set exist: `src/components/library/styles.ts` (6px corners, 600 weight on primary) and `src/components/addVideos/styles.ts` (8px corners, 500 weight). Which one stands is an open decision; neither is the rule.

### Chips and badges
- **Filter chip:** a full pill, 32px high with a 44px touch area, Card White with Bronze Ink lettering and a Brass Wash edge; selected is Brass Wash with Deep Bronze Ink. Applied-filter chips are Card White with an Edge Grey border.
- **Review badge:** a small 4px-cornered tag, Warning wash with Warning ink ("Needs review", "Not checked").
- **Count pill:** a full pill of 15% Bronze Ink with Bronze Ink figures.

### Cards
- **Plinth card (signature):** a 4:3 photo above a black `on-plinth` block (12px sides, 10px top). The model's name is in Pale Brass plate capitals, at most two lines; faction and guide title follow in light greys at 0.75rem; then a single row of up to eight 16px dabs with a "+n" count, and a line of progress or counts beside the overflow menu. The whole card opens the guide; focus draws a 2px Plinth Black outline around it. Cast shadow, no border.
- **Bench plinth (signature):** the same object at large scale. The block holds a brass nameplate (model name in 1rem to 1.125rem plate capitals, faction beneath in small tracked capitals, centred) and up to twelve 24px dabs.
- **Entry card:** Card White, 6px corners, cast shadow, 20px to 24px padding. Progress line, the step title at display size, the instruction, up to four paints as 48px to 56px dabs with name and brand, then the primary button beside a 6px progress track. A ruled footer lists other guides in progress.
- **Panel:** Card White, 1px Rule Grey edge, 8px corners, 20px to 24px padding, rows divided by Rule Grey. No shadow.
- **Guide row:** the list alternative: an 80px 4:3 thumbnail, title, a line of model, faction and instructor, and dabs with counts at the right.

### Inputs
Card White with a 1px Edge Grey border, 6px corners (8px in the Add Videos set), 44px high, 12px side padding, Faint Ink placeholder. Text is 1rem on a phone and 0.875rem from 640px. Focus swaps the border to Bronze Ink and adds a 2px ring of Bronze Ink at 20%. Checkboxes are 18px and tick in Bronze Ink.

### Segmented control
A Backdrop Grey trough with a 1px Rule Grey edge and 2px inset; segments are 44px high with 4px corners. The selected segment is Raised White with 600-weight Ink and a small shadow; the others are Quiet Ink at 500.

### Navigation
- **Rail:** Plinth Black, full height. The app name sits at the top in Brass plate capitals. Items are icon and label, 0.875rem at 500, light grey lettering, with a slightly lifted black (#262626) on hover; the current item is a solid Brass block with Plinth Black lettering at 600. Counts sit at the right in tabular figures. While videos are being processed, a 2px Pale Brass progress line runs along the bottom of the Add Videos item (amber when paused). At 88px the labels stack under the icons and wrap to two lines.
- **Header:** Backdrop Grey, 64px, sticky. The place name is in 0.8125rem plate capitals in dark ink.
- **Menu:** opens from an icon button; Raised surface, 1px edge, 8px corners, 208px wide, 44px items; the destructive item is in Danger ink with a Danger wash on hover. Opened from a plinth it reads light on black through the `on-plinth` scope.

### Paint dab (signature)
A paint is shown as a dab on a pot lid: a filled circle in the paint's own hex with a white rim and a hairline ring. Sizes in use: 16px (shelf card), 20px (step search), 24px (bench plinth), 28px (step and index rows), 36px (a guide's paint list), 48px to 56px (bench step), 80px (workbench). A dab is always accompanied by the paint's name where there is room.

### Motion
Interface motion is short and physical. Colour changes take 150ms with plain `ease`. Pressable things sink to 0.97 scale in 60ms and return in 160ms on `cubic-bezier(0.23, 1, 0.32, 1)`. Dialogs, sheets, toasts and the dock arrive on a no-overshoot spring over 600ms and leave faster (150ms to 200ms) on the same ease-out curve; nothing overshoots on its way out. Under reduced motion nothing moves or changes size, and fades and colour changes stay.

### Guide masthead
The guide page opens as the bench does: the finished photo, inset, above a black block with the nameplate and every paint as a dab; beside it an entry card with the title, a line of game, faction and instructor beneath it, the scheme, the details and the one filled action, Start painting. Steps list their number and video time in two tabular columns either side of the title.

### Paint rack
Paint Index shows paints as pots grouped by colour family: each tile an entry card with a 56px dab, the name, brand and finish, the hex, an Owned tick and a link to the guides that use it.

### Folder rows and the options fold
On Add Videos, folders are rows of one panel, with a progress line only once work has started. In the Make guides bar, settings that rarely change sit behind an "Options" fold that says which are on.

### More menu
A page's less-used actions sit behind one outlined "More" button that opens a black menu of 44px rows; anything destructive is last and in red. The guide page keeps only Edit beside it, and Start painting on the entry card.

### Sign-in page
The same table: a black bar with the app's name in brass, one entry card holding the headline, what the app does, and the sign-in, and beside it a spread of paint dabs standing on a plinth with the app's nameplate. No photograph ships with the app.

### Missing-key notice
When guides fail because there is no Gemini key, one amber notice says so in plain words with the way to fix it, and the rows say "Not made: there is no Gemini key yet" in place of the raw error.

### Motion that carries meaning
- **The carried plinth.** Opening a guide carries the plinth that was tapped across to the guide's masthead (or the step view's finished model), and Back returns it to its place on the shelf: 420ms on the ease-out curve, with the rest of the screen changing in 200ms beneath it. It uses the browser's view transitions (`src/utils/carry.ts`); without them, or with reduced motion, the screen simply changes.
- **Paints arriving.** A step's paint dabs arrive one after another, 70ms apart, so the eye lands on the pots to reach for.
- **The drawn tick.** Marking a step done draws its tick in.

### Bench interactions
- **Step rail.** The step view has a row of 44px step numbers; the current one is a black block with brass numerals, and earlier ones are tinted.
- **Tappable dabs.** Where dabs stand without names (a plinth's paints), each is a 36px button and the tapped paint's name, brand and finish are written underneath. Never rely on hover for a paint's name.
- **Undo.** A tap that throws away progress (marking an earlier step, or Stop tracking) shows a notice with Undo for nine seconds.
- **Paints to lay out.** A right-hand sheet lists every paint a guide needs, each with a 48px dab, brand, finish and the steps that use it. It opens from the guide's entry card and from the step view's header.
- **Folding.** Folders and shelf groups fold open and shut over 220ms (`.fold`), never snapping.
- **"/" for search.** Pressing "/" focuses the search field of the page showing; the header field shows the key on wide screens.
- **The address keeps your place.** Each page, open guide and step view has its own address, so Back and reload return to it.
- **The shelf rearranges.** Switching between gallery and list glides the guides in view to their new places (`rearrange` in `src/utils/carry.ts`); the rest change at once.
- **The progress bar names the reader.** Stage labels say "Gemini" only while Gemini is reading. Once the model on this computer takes a job over, the Gemini-only stages are dropped and the reading stage says "Local model reading".

### Fonts
Julius Sans One and Public Sans ship with the app from `src/assets/fonts`, so the lettering holds offline.

## Do's and Don'ts

### Do:
- **Do** keep the page a flat Backdrop Grey (#a9abad) and put reading matter on Card White (#f4f3ef).
- **Do** use `slate-500` (#3c3e42) or darker for any text placed straight on the backdrop, so it reaches 4.5:1.
- **Do** make the filled action a black block with brass lettering (`bg-accent text-on-accent`), and keep it to one per view.
- **Do** use Bronze Ink (`link`, #4f3505) for links, focus outlines, selection and progress.
- **Do** wrap any black block in `on-plinth` and reuse the ordinary classes inside it.
- **Do** show every paint as a `dab`: round, white rim, hairline ring, in the paint's own hex.
- **Do** set model names, the app name and place names in the `plate` utility (Julius Sans One, uppercase, 0.12em).
- **Do** keep every control at least 44px tall, and larger where the owner presses it mid-painting.
- **Do** keep model photos at 4:3 and fall back to the guide's paints as bands when there is no photo.
- **Do** use British spelling in the interface ("colour").

### Don't:
- **Don't** treat `blue-50`, `blue-100` or `blue-200` as blue. They are brass washes for selected and pointed-at states.
- **Don't** add section hues or any accent beyond brass and bronze; saturated colour belongs to paints and photos.
- **Don't** put a gradient anywhere: the backdrop, cards, buttons and the nameplate are all flat.
- **Don't** set sentences, instructions, buttons or figures in Julius Sans One, and don't use plate capitals as a small label above a heading.
- **Don't** use `slate-400` or lighter for text on the backdrop (3.4:1), or `slate-300` for text anywhere.
- **Don't** give a plinth card a border, or a flat panel a cast shadow. Objects cast shadows; panels have edges.
- **Don't** lay see-through material on structural surfaces, or one material over another.
- **Don't** show a paint as a square swatch or without its white rim.
- **Don't** return to a dark page of bordered grey panels.
- **Don't** take the 6px or the 8px button set as settled; the two are waiting on a decision.
