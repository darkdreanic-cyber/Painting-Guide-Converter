# Find guides

A user can narrow the library by free text, model, paint, faction, brand, colour family and difficulty, sort it, and go from a paint in the Paint Index to the guides that use it.

## Sub-features

- `find-text` matches titles, instructors, steps, techniques and tags.
- `find-filters` combines model, paint, faction, brand, colour family and difficulty.
- `find-shortcut` filters by clicking a paint swatch or faction on an entry.
- `find-sort` reorders the results.
- `find-empty` explains when nothing matches and offers a reset.
- `paint-index` lists every unique paint and links to its guides.

## How to get to it (user POV)

- The search panel at the top of `Guide Library`.
- Paint swatches and faction names on library entries.
- Paint and faction names on a guide page.
- `Find Guides` on a row of the `Paint Index` tab.

## Driving it with control

Preconditions:

- The seeded baseline from [README.md](./README.md), with the Guide Library open.

- **Text search.** Search for a step technique. Run `control fill --role searchbox --name "Search Guides" --value "sponge"`. Then `control expect --role article --count 1` and `control expect --role heading --name "Verify Death Guard Rust"` pass.
- **No match.** Run `control fill --role searchbox --name "Search Guides" --value "volcano"`. Then `control expect --role heading --name "No guides match your current search"` passes.
- **Reset.** Choose `Reset Filters`. Run `control click --role button --name "Reset Filters"`. Then `control expect --role article --count 3` and `control expect-value --role searchbox --name "Search Guides" --value ""` pass.
- **Paint filter.** Run `control fill --label "Paint Colour Used" --value "Nuln Oil"`. Then `control expect --role article --count 2` passes.
- **Combined filters.** Add a difficulty. Run `control select --label "Difficulty" --value "Advanced"`. Then `control expect --role article --count 1` and `control expect --role heading --name "Verify Death Guard Rust"` pass.
- **Clear.** Choose `Clear filters`. Run `control click --role button --name "Clear filters"`. Then `control expect --role article --count 3` passes.
- **Model filter.** Run `control fill --label "Model" --exact --value "Liberator"`. Then `control expect --role article --count 1` passes. Run `control click --role button --name "Clear filters"`.
- **Brand and colour family.** Run `control select --label "Paint Brand" --value "Citadel"` and `control select --label "Colour Family" --value "Metallic"`. Then `control expect --role article --count 1` and `control expect --role heading --name "Verify Ultramarine Armour"` pass. Run `control click --role button --name "Clear filters"`.
- **Swatch shortcut.** Choose a swatch. Run `control click --role button --name "Filter by paint Bright Gold"`. Then `control expect --role article --count 1` and `control expect-value --label "Paint Colour Used" --value "Bright Gold"` pass. Run `control click --role button --name "Clear filters"`.
- **Faction shortcut.** Choose a faction name. Run `control click --role button --name "Stormcast Eternals"`. Then `control expect --role article --count 1` and `control expect-value --label "Faction" --value "Stormcast Eternals"` pass. Run `control click --role button --name "Clear filters"`.
- **Sort.** Run `control select --label "Sort By" --value "titleAsc"`. Then `control expect --role heading --name "Verify Death Guard Rust" --within "main"` passes, and `control shot find-sorted` shows Death Guard, Stormcast, Ultramarine in that order.
- **Paint Index.** Run `control click --role button --name "Paint Index" --within navigation` and `control fill --role searchbox --name "Search Paint Colours" --value "nuln"`. Then `control expect --role button --name "Find Guides" --count 1` passes, with a usage count of 2 in `control shot paint-index`.
- **Paint Index to guides.** Run `control click --role button --name "Find Guides"`. Then `control expect-value --label "Paint Colour Used" --value "Nuln Oil"` and `control expect --role article --count 2` pass.
- **Proof.** Run `control shot find-guides`. It shows `Nuln Oil` in the paint filter and the two matching guides.

## Gotchas

- `--label "Model"` needs `--exact` if another label containing "model" is on screen.
- `select` takes the option's value (`Citadel`, `titleAsc`), not its text (`Citadel (2)`, `Title (A–Z)`).
- Brand and colour family are checked separately, so a guide can match on two different paints.
- A paint with the `Metallic` finish belongs to the Metallic family whatever its hex colour.
- The paint filter also searches brand, range and area applied, so `Citadel` or `Trim` match too.
- Sub-factions show in brackets on an entry (`Ultramarines (2nd Company)`), but the filter is set to the faction alone.
