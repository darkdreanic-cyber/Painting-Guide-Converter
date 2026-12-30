---
name: Brushwork Codex
description: A neutral charcoal workbench for miniature-painting guides, where paint swatches and model photos carry the colour.
colors:
  charcoal-primer: "#21201e"
  slate-panel: "#2b2a27"
  raised-panel: "#3d3b36"
  bone-white: "#f4f2ed"
  bone-muted: "#c9c5bb"
  stone-label: "#b0aca1"
  seam: "#45433e"
  seam-strong: "#6a675f"
  cobalt: "#3b63e0"
  cobalt-deep: "#2f55cf"
  pale-cobalt: "#a9bffb"
  pale-cobalt-bright: "#c9d7ff"
  cobalt-wash: "#2b3346"
  warning-amber: "#e8b65a"
  danger-coral: "#f08a80"
  done-green: "#6cc795"
  violet: "#8b57c6"
  pale-violet: "#cdb3f3"
  teal: "#08817e"
  pale-teal: "#9cccc9"
  magenta: "#bf4483"
  pale-magenta: "#f1a8c7"
  brass: "#81733d"
  pale-brass: "#c9c1a3"
typography:
  display:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.022em"
  headline:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.014em"
  title:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.008em"
  body:
    fontFamily: "Plus Jakarta Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Plus Jakarta Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
rounded:
  xs: "2px"
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  "1.5": "6px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
components:
  button-primary:
    backgroundColor: "{colors.cobalt}"
    textColor: "#ffffff"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.cobalt-deep}"
  button-secondary:
    backgroundColor: "{colors.slate-panel}"
    textColor: "{colors.bone-white}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-quiet:
    textColor: "{colors.bone-muted}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "44px"
  input-text:
    backgroundColor: "{colors.slate-panel}"
    textColor: "{colors.bone-white}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  nav-item:
    textColor: "{colors.bone-muted}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
  nav-item-active:
    textColor: "{colors.pale-cobalt}"
  panel:
    backgroundColor: "{colors.slate-panel}"
    textColor: "{colors.bone-white}"
    rounded: "{rounded.lg}"
    padding: "20px"
  chip-filter:
    backgroundColor: "{colors.slate-panel}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "4px 10px"
  swatch:
    rounded: "{rounded.sm}"
    size: "20px"
---

# Design System: Brushwork Codex

## Overview

**Creative North Star: "The Neutral Workbench"**

A grey cutting mat under a daylight lamp. The interface is the mat: neutral, matte, and out of the way, so that the things laid on it, paint swatches and photos of finished models, are seen in their true colour. Every surface is a warm-leaning charcoal with almost no chroma, and the only saturated colour the interface owns is the hue of the section you are in, kept for the action to take next and for marking where you are.

It is a tool for one expert who uses it at the bench, so density is welcome and patterns are familiar: a sidebar, bordered panels, compact rows, small labels. Structure comes from one-pixel seams between surfaces of slightly different lightness, with shadow kept for the few things that float. Motion is physical and short: controls sink under the finger, sheets and dialogs settle on a spring without overshoot, and leaving is quicker than arriving.

This must not become a generic SaaS dashboard: no big shadowed cards, hero metrics, gradient buttons, or decorative illustration.

**Key Characteristics:**
- Neutral charcoal chrome; colour belongs to paint and photos.
- One hue per section, used for the primary action and the current place; Cobalt is the Guide Library's.
- Seams and tonal steps instead of shadows.
- Dense, small type with tabular figures and monospaced hex codes.
- Dark on screen, light on paper: the same classes print on white.

## Colors

A near-achromatic warm charcoal scale, one hue for each section, and three muted status hues.

### Primary
- **Cobalt** (`cobalt`): fill of the one primary action in a view, with white text. Hover and pressed use **Cobalt Deep** (`cobalt-deep`).
- **Pale Cobalt** (`pale-cobalt`): links, the active navigation item, focus outlines, checkboxes, and progress fills. Hover uses `pale-cobalt-bright`. Cobalt itself is too dark to read as text on charcoal, so text is always the pale tint.
- **Cobalt Wash** (`cobalt-wash`): the quiet tinted background behind a link-style button on hover or a selected row.

### Neutral
- **Charcoal Primer** (`charcoal-primer`): the page behind everything.
- **Slate Panel** (`slate-panel`): the sidebar, panels, inputs, dialogs. The most used colour in the interface.
- **Raised Panel** (`raised-panel`): anything floating above a panel: the dock, the selected segment of a segmented control.
- **Bone White** (`bone-white`): primary text and headings.
- **Bone Muted** (`bone-muted`): secondary text, resting navigation, quiet buttons.
- **Stone Label** (`stone-label`): field labels, captions, placeholders, metadata.
- **Seam** (`seam`): the one-pixel border between panels and the divider between rows.
- **Seam Strong** (`seam-strong`): borders of things you can type in or press: inputs, secondary buttons, swatches.

### Section hues
- **Violet** (`violet`, tint `pale-violet`): Find a Step.
- **Teal** (`teal`, tint `pale-teal`): Add Videos.
- **Magenta** (`magenta`, tint `pale-magenta`): Paint Index.
- **Brass** (`brass`, tint `pale-brass`): Database Schema.
- Cobalt and Pale Cobalt above are the Guide Library's, and the default for anything outside a section. Every tint is at least 7:1 on a panel and white on every fill is at least 4.5:1. The hues stay clear of the three status colours.

### Status
- **Warning Amber** (`warning-amber`): guides that need review; shown as amber text and border on a dark amber wash (#3a3020).
- **Danger Coral** (`danger-coral`): errors and destructive actions; text on a dark red wash (#3d2826).
- **Done Green** (`done-green`): finished and synced states.

### Named Rules
**The True Colour Rule.** Chrome is never tinted. Backgrounds, borders, and text stay on the charcoal scale so a swatch or photo is judged against neutral grey.

**The Section Colour Rule.** Each section has one hue, and where you are is told by it: Cobalt for the Guide Library, Violet for Find a Step, Teal for Add Videos, Magenta for Paint Index, Brass for Database Schema. In a section, that hue's fill is the main button and its pale tint is links, focus, selection, the current navigation item and progress lines. A section never borrows another section's hue. The hues are defined once in `src/index.css` and applied by remapping the action and selection tokens, so components keep using `accent`, `link` and the `blue` washes.

**The One Fill Rule.** The section's fill appears on one action per view. Everything else that needs the hue uses its pale tint as text or outline.

**The Swapped Greys Rule.** The grey scale swaps ends between screen and print, so components use the scale names (`slate-900` for text, `slate-200` for seams) and never a fixed hex. The frontmatter records the screen values.

## Typography

**Display Font:** Bricolage Grotesque (with ui-sans-serif, system-ui). Applied automatically to `h1`, `h2`, `h3` with optical sizing and balanced wrapping; never set by class on other text.
**Body Font:** Plus Jakarta Sans (with ui-sans-serif, system-ui). Everything that is not a heading or a code.
**Mono Font:** JetBrains Mono (with ui-monospace). Hex codes, counts in navigation, file names, schema.

The type is small and steady. Most of the interface is set at 14px and 12px, with weight, not size, marking importance.

### Hierarchy
- **Display** (700, 1.5rem, line-height 1.1, tracking -0.022em): the page title and large stat figures.
- **Headline** (700, 1.125rem, 1.2, -0.014em): section headings and empty-state titles.
- **Title** (600, 1rem, 1.3, -0.008em): dialog titles and card headings.
- **Body** (400 to 600, 0.875rem, 1.43): rows, buttons, inputs, descriptions. Long explanatory text uses relaxed leading and is capped near 28rem wide.
- **Label** (500, 0.75rem, 1.33): field labels, captions, chips, metadata. The most common size in the app. Sentence case, never uppercase.
- **Mono** (400, 0.75rem or 11px): hex codes and counts, always with tabular figures.

### Named Rules
**The Tracking By Size Rule.** Tracking and leading are set on the heading elements, tighter as type grows. Do not add tracking or leading classes to headings.

## Layout

A fixed 256px sidebar beside a fluid main column, with a 64px sticky header. Below 1024px the sidebar becomes a left sheet. Main content is padded 16px on phones and 32px from 640px up.

- **Breakpoints:** 640px (most changes), 768px (form grids), 1024px (sidebar appears, rows go horizontal).
- **Rhythm:** a 4px base. Controls use 12px by 8px padding, panels 20px, dialogs 24px. Stacked sections sit 24px apart; items within a row sit 8px or 12px apart.
- **Lists and the gallery:** paints, and guides in the compact list, are divided rows inside one panel. The default guide gallery is the exception: separate photo cards, because each guide is recognised by its photo. Stat groups are one panel split by one-pixel seams (a 1px grid gap over a seam-coloured background).
- **Touch:** controls in the Guide Library and the Add Videos flow hold a 44px minimum target; small chips keep a 32px look with the target extended around them. Inputs use 16px text on phones so the page does not zoom.
- **Gallery:** photo cards fill the row at a 210px minimum width (three across on a tablet, four on a desktop, two on a phone).

## Elevation & Depth

Flat with tonal layering. Depth is read from lightness: page, then panel, then raised panel, each separated by a seam. Shadows mark only what floats over content.

### Shadow Vocabulary
- **Small** (`shadow-sm`): the selected segment in a segmented control.
- **Large** (`shadow-lg`): dialogs and toasts.
- **Extra large** (`shadow-xl`): the full-height guide editor sheet.
- **Raised material** (`inset 0 1px 0 rgb(255 255 255 / 0.07), 0 12px 32px rgb(0 0 0 / 0.28)`): the floating dock, with its bright top edge.

### Materials
- **Material** (surface at 72% with 20px blur, 160% saturation): the sticky header.
- **Raised material** (raised at 78% with 24px blur): the dock that floats over a list.
- **Scrim** (near-black at 50% with 12px blur): behind dialogs and sheets.

### Named Rules
**The Floating Only Rule.** A surface gets a shadow or a see-through material only if content scrolls underneath it. Structural surfaces (sidebar, panels, rows) are solid and flat.

**The Single Material Rule.** One material is never laid over another, and materials turn solid when blur is unsupported or the person asks for less transparency or more contrast.

## Shapes

Small, even corners and hairline borders.

- **Controls** (6px): buttons, inputs, navigation items, thumbnails, toasts.
- **Open decision:** the shared button and input set in the Add Videos flow (`src/components/addVideos/styles.ts`) uses 8px corners and a 44px minimum height, unlike the 6px controls elsewhere. Not yet unified; new controls follow 6px until this is decided.
- **Panels and dialogs** (8px); the floating dock is 12px.
- **Pills** (full): filter chips, progress tracks, avatars.
- **Swatches** (2px at 12px and 16px sizes, 4px at 20px): nearly square, like a dab of paint on a card, always with a Seam Strong border so dark paints stay visible on charcoal.
- **Borders:** always 1px, always on the charcoal scale. No thick or coloured side stripes.

## Components

### Buttons
Plain and compact; the label does the work.
- **Primary:** Cobalt fill, white text, 14px at weight 600, 6px corners, 16px by 8px padding. Hover goes to Cobalt Deep.
- **Secondary:** Slate Panel fill, Seam Strong border, Bone text at weight 500. Hover lightens the fill one step.
- **Quiet and icon:** no fill or border, Bone Muted text; hover brings Bone White text on a faint grey fill. Icon buttons are 44px square.
- **Link:** Pale Cobalt text; hover adds Cobalt Wash behind it.
- **Destructive:** the primary shape in danger red.
- **States:** every button scales to 0.97 while pressed (60ms down, 160ms back). Focus shows a 2px Pale Cobalt outline offset 2px. Disabled drops to 50 to 60% opacity.

### Inputs
Slate Panel fill, Seam Strong border, 6px corners, 12px by 8px padding, 14px text, Stone Label placeholder. A 12px medium label sits 4px above. Focus turns the border Pale Cobalt and adds a soft 2px Pale Cobalt ring at 20%.

### Navigation
Sidebar items are full-width rows: 16px icon, 14px medium label, and an optional mono count at the right. Each icon is always in its own section's pale tint, so the sidebar doubles as the key to the section colours; the header repeats the current section's icon in a tinted square. Resting is Bone Muted; hover adds a faint grey fill; the current item is Pale Cobalt text on Pale Cobalt at 10%. A thin progress line can run along an item while its work is under way.

### Panels and rows
A panel is Slate Panel with a Seam border and 8px corners. Lists live inside one panel as rows divided by faint seams, 20px padded, with a barely-there hover fill. In the compact list a guide row leads with an 80px-wide 4:3 thumbnail of the finished model, or its swatches when there is no photo.

### Resume strip (signature)
The first panel in the Guide Library: the guide being painted, with its photo, model, faction and colour scheme, the step reached, a thin Pale Cobalt progress line, and the view's one Cobalt button ("Continue at step N"); while it shows, the header's New Guide button drops to the secondary style. Other guides in progress follow as compact rows named by model and faction. A guide with every step done never leads, and its status reads in Done Green. Stopping tracking is done from the guide itself, not from the strip. With nothing in progress the panel lists recently opened guides instead.

### Photo card
A guide as a panel led by a 4:3 photo of the finished model, then title, model and faction, colour scheme (two lines), a row of 16px swatches, and counts. The whole card opens the guide. A guide without a photo fills the photo's place with its own paints as edge-to-edge bands, so it is still recognised by its colours.

### Segmented control
A row of choices on the page colour inside a Seam border; the chosen segment is a Raised Panel with the small shadow and semibold text. Used for grouping and for gallery or list.

### Overflow menu
A 44px icon button that opens a Raised Panel menu (208px wide, 8px corners, large shadow) holding edit, collections and delete, so nothing destructive sits on a card face. It opens towards whichever side keeps it on screen.

### Group heading
A full-width row that sticks under the header while its group scrolls: chevron, group name in semibold, mono count at the right. Tapping folds the group.

### Sources panel
On Add Videos, one panel of seamed rows: each remembered folder on this device on a single line (name, what it holds, when it was checked, and its actions), then Google Drive as one row. Removing a folder takes a second, deliberate tap.

### Backlog line and folder cards (signature)
The collection is shown by folder. A backlog panel states how many videos have guides out of the total, with a thin Pale Cobalt line that turns Done Green when complete. Below it each folder is its own card (12px corners, the Add Videos flow's radius): name, source, "N of M done" with the same thin line, and one outlined "Select N left" button that selects and never starts work. A folder with selections says how many, in Pale Cobalt. Opened, it lists its videos as seamed rows, each stating its own state in words: waiting, making, failed with the reason, not checked, or backup model. Nothing about a video's state is hover-only.

### Chips
Pills with a 1px border and 12px medium text. The review filter is amber-bordered when off and filled with amber wash when on.

### Paint swatch (signature)
A small bordered square of the paint's own colour, followed by the paint name in semibold and its hex code in mono at the right. This is the only place strong colour appears, and it is never decorated.

### Stage bar (signature)
One thin pill segment per extraction stage, 4px tall on a Seam track. Done stages are solid Pale Cobalt, the current one pulses gently between 60% and 25% opacity, later ones are empty. Segments never part-fill, because progress within a stage is unknown.

### Dialogs, sheets, toasts
Dialogs are 448px-wide panels over a blurred scrim, scaling in from 0.96. The editor is a right-hand sheet up to 768px wide; the mobile navigation is a left sheet. Toasts drop in from the top. All arrive on the settle spring (600ms) and leave in 200ms without overshoot.

## Do's and Don'ts

### Do:
- **Do** keep every background, border, and text colour on the charcoal scale so swatches and photos read true.
- **Do** use the section's fill for one primary action per view, and its pale tint for links, focus, and the current item.
- **Do** separate surfaces with a 1px Seam border and a step in lightness.
- **Do** show lists as divided rows inside one panel.
- **Do** set hex codes and counts in JetBrains Mono with tabular figures.
- **Do** give every swatch a Seam Strong border.
- **Do** use the grey scale names so the same markup prints light.
- **Do** respect reduced motion, reduced transparency, and increased contrast, as the stylesheet already does.

### Don't:
- **Don't** drift toward a generic SaaS dashboard: big shadowed cards, hero metrics, gradient buttons, or decorative illustration.
- **Don't** tint the chrome or add gradients or glows.
- **Don't** put a shadow or blur on anything that content does not scroll beneath.
- **Don't** lay one see-through material over another.
- **Don't** use a section's fill as text on charcoal; use its pale tint.
- **Don't** set labels in uppercase or add tracking classes to headings.
- **Don't** part-fill a stage bar segment.
- **Don't** let anything overshoot on the way out; only gesture-thrown motion may overshoot on the way in.
