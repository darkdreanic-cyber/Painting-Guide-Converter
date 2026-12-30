---
version: 1
slug: "src-components-guidelibraryview-tsx"
primary_target: "src/components/GuideLibraryView.tsx"
related_targets: ["src/components/GuideDetailView.tsx"]
---

# Guide Library

- **Scope:** whole flow: library landing, browsing and grouping, collections, opening a guide, returning to the same place. Guide detail changes only to record the step reached and collections.
- **Mode:** Operate.
- **Audience and job:** the owner at the bench with a tablet propped beside the work, or planning the next project; reach the right guide among 200 to 500 in one tap when resuming, a few seconds when browsing.
- **Proof:** finished-model photos and paint swatches already extracted; faction, model and colour scheme stay on every card.
- **Constraints:** inherits DESIGN.md unchanged; 44px targets; nothing hover-only; British spelling; progress and collections sync with the guide.
- **Decisions:** several guides may be in progress; the four stats become one quiet line; edit and delete live in an overflow menu.

## Direction contract

- **THESIS:** The library is a bench shelf you recognise by eye: photo-led, grouped, with what you are painting first. It refuses the filter form above a text table.
- **OWN-WORLD:** The Neutral Workbench: charcoal panels with one-pixel seams, Bone text, one Cobalt action, Pale Cobalt for place and progress; colour comes only from model photos and paint swatches.
- **STORY:** The owner sees the guide in progress and the step reached, taps Continue, or searches, groups by faction, model, instructor or collection, and picks a scheme from its photo.
- **FIRST VIEWPORT:** Resume strip across the top with the lead guide's photo, step reached and a Cobalt Continue button; beneath it one search field with Filters, grouping, and gallery or list; then the first row of photo cards.
- **FORM:** seed: none (pinned) "Resume strip", "One search field plus a row of grouping choices", "The guides, as a photo gallery by default with a compact list as the alternative view".
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
