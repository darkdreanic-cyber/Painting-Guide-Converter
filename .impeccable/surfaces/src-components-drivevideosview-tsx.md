---
version: 1
slug: "src-components-drivevideosview-tsx"
primary_target: "src/components/DriveVideosView.tsx"
related_targets: []
---

# Add Videos: choosing videos

- **Scope:** sources, the folder and video list, selection, and the Make guides bar. The progress queue, extraction and the left-over card are untouched.
- **Mode:** Operate.
- **Audience and job:** the owner working through hundreds of tutorial videos kept mostly on this device, in big batches or a few at a time; see what is done and what is left folder by folder, and queue the next lot in a tap or two.
- **Proof:** real folder names, file names, sizes and lengths, and the guides already made from them.
- **Decisions:** several device folders are remembered; a folder's action selects what is left and does not start work; no time estimate; a file with the same name and size on this device and in Drive is one video.
- **Constraints:** remembering a folder needs Chrome or Edge on a computer; elsewhere it lasts for the visit. Inherits DESIGN.md unchanged; 44px targets.

## Direction contract

- **THESIS:** The screen is a map of the collection by folder with honest progress on each. It refuses three source cards above one flat list.
- **OWN-WORLD:** The Neutral Workbench: charcoal panels with one-pixel seams, Pale Cobalt progress lines, Done Green when a folder is finished, one Cobalt action in the Make guides bar.
- **STORY:** The owner sees how much of the collection has guides, picks a folder, selects what is left in it, reads what will be made, and presses Make guides.
- **FIRST VIEWPORT:** Sources panel (this device beside Google Drive), then the backlog line with its progress bar, then filters and the first folders, each with its count and a "Select N left" button.
- **FORM:** seed: none (pinned) "Sources bar", "Backlog line", "Folders: each a foldable row with its own done-of-total count", "Make guides bar: says plainly what will happen".
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
