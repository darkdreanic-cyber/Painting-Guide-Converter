# Brushwork Codex verification map

This directory is the maintained source for verifying the user-facing behavior of Brushwork Codex. Read this index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- `control` is the helper defined in [../SKILL.md](../SKILL.md), run from the repo root.
- `control launch`, `control doctor` and `control seed` have all succeeded, in that order.
- The library then holds `Verify Ultramarine Armour`, `Verify Death Guard Rust` and `Verify Stormcast Gold`, and the page shows the Guide Library.
- Never drive an instance that was not started by this verification run.

## Driving conventions

- Start each recipe from the baseline unless its preconditions say otherwise. The quickest reset is `control stop`, `control launch`, `control seed`. Seeding again restores deleted seed guides but does not undo edits or remove extra guides.
- Run the bullets of a recipe in order. Each one starts from the state the previous one left.
- Treat every command as literal. Keep quoted names and flags unchanged.
- Navigation buttons carry counts in their names (`Guide Library 3`). Match without the count and add `--within navigation`.

## Proof and skip reporting

- Capture the action and the resulting state, with a `shot` that shows the app name in the sidebar.
- Prove a mutation twice: on screen, and in `control db` or after `control reload`.
- Name the sub-feature ID and entry point with every artifact you report.
- Report an unreachable path with the attempted command and the unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with control` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map.

## Features

- [Manage guides](./manage-guides.md) covers creating, validating, editing, cancelling and deleting a guide by hand.
- [Find guides](./find-guides.md) covers search, filters, sorting, empty results and the Paint Index.
- [Read a guide](./read-guide.md) covers the guide page, finished-model photos and Markdown download.
- [Back up the library](./backup-library.md) covers JSON export and import and the schema reference.
- [Extract a guide from a video](./extract-video.md) covers local video analysis and the Gemini key dialog.

## Not mapped

These need a real Google account, which the harness blocks: Google sign-in past the landing page, Firestore sync, scanning and picking Drive videos, and saving to Drive. Printing is also unmapped.
