# Read a guide

The guide page shows one recipe: model details, numbered steps, and paints with swatches. A user can add photos of the finished model, inspect them full size, and download the guide as Markdown.

## Sub-features

- `read-open` opens a guide and returns to the library.
- `read-photo-add` attaches a photo of the finished model.
- `read-photo-inspect` opens and closes the full-size view.
- `read-markdown` downloads the recipe as a `.md` file.
- `read-paint-link` goes from a paint to every guide using it.

## How to get to it (user POV)

- `Open Guide`, the title, or the picture on a library entry.
- `Open Extracted Guide` in the extraction queue, covered by [extract-video.md](./extract-video.md).

## Driving it with control

Preconditions:

- The seeded baseline from [README.md](./README.md), with the Guide Library open.

- **Open by button.** Run `control click --role button --name "Open Guide" --within "article:Verify Ultramarine Armour"`. Then `control expect --role heading --name "Verify Ultramarine Armour"`, `control expect --text "Basecoat the armour"` and `control expect --text "Wick away any pooling."` pass.
- **Back.** Run `control click --role button --name "Back to Guide Library"`. Then `control expect --role article --count 3` passes.
- **Open by title.** Run `control click --role button --name "Verify Ultramarine Armour" --exact`. Then `control expect --role button --name "Back to Guide Library"` passes. Run `control click --role button --name "Back to Guide Library"`.
- **Open by picture.** Run `control click --role button --name "Open Verify Ultramarine Armour finished model gallery"`. Then `control expect --text "No finished model photos attached yet"` passes.
- **Add photo.** Choose a picture file. Run `control upload --role button --name "Add Finished Photos" --file src/assets/images/workbench_painting_studio_1798582205059.jpg`. Then `control expect --role img --name "workbench painting studio"` passes.
- **Inspect photo.** Run `control click --role button --name "Inspect finished model photo full size"`. Then `control expect --role dialog --name "Finished model photo inspector"` passes. Run `control shot read-inspector`.
- **Close inspector.** Press Escape. Run `control press Escape`. Then `control expect --role dialog --absent` passes.
- **Confirm photo persistence.** Run `control db`, whose Ultramarine guide has one entry in `finishedImages`. Run `control reload`. Then `control expect --role img --name "Finished Primaris Intercessor"` passes in the library.
- **Download Markdown.** Run `control click --role button --name "Verify Ultramarine Armour" --exact` and `control download --role button --name "Download Markdown"`. The printed file is `verify-ultramarine-armour.md`. It contains a `Macragge Blue` row in the paint table, three numbered steps, and the photo's caption.
- **Paint link.** Choose a paint in the ledger. Run `control click --role button --name "Nuln Oil" --nth 0`. Then `control expect --role article --count 2` passes, with the paint filter set to `Nuln Oil`.
- **Proof.** Run `control click --role button --name "Open Guide" --within "article:Verify Ultramarine Armour"` and `control shot read-guide`. It shows the title and the added photo.

## Gotchas

- `Verify Ultramarine Armour` is part of five button names on a library entry. Use `--exact` for the title.
- Adding a photo updates the guide, so it moves to the top under `Recently Updated`.
- Photos are resized and re-encoded. Do not compare them byte for byte with the source file.
- `Save to Drive` appears only with a connected Google account, so its absence here is expected.
