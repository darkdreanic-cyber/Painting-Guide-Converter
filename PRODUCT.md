# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person: the owner, a miniature painter with a collection of tutorial videos kept mostly in folders on their own computer, with some in Google Drive. They use it in three situations:

- **While painting:** following a guide step by step at the bench.
- **Planning a project:** choosing a scheme and checking which paints it needs.
- **Organising videos:** turning a backlog of tutorial videos into guides.

It is a personal tool, not a product for a wider audience.

## Product Purpose

Turns miniature-painting tutorial videos into structured, searchable painting guides, so a method can be found and followed without rewatching the video.

## Positioning

Guides come from the owner's own video library. Gemini extracts the instructor, model, faction, paints with colour swatches, step-by-step method, and stills of the finished model.

A step is one paint on one area. Steps that are missing or merged are the commonest fault in a new guide, so every tutorial gets a second look to catch them.

## Operating Context

- Videos come from folders on this device, which the app remembers where the browser allows, and from a Google Drive folder. Single files and PDFs can be added for one batch.
- The collection is worked through folder by folder; a file with the same name and size on this device and in Drive is one video.
- Guides are stored in Firestore under the owner's Google account and cached locally.
- Guides can be exported to Drive as Markdown or JSON.
- The main areas are Guide Library, Recipe Book, Projects, Paint Index, Add Videos, and Backups.
- The bench is used on a tablet, by tap and by voice, by someone who reads ahead. It has two views, Whole guide and One step.
- Bench tips are the app's own standing reminders for a technique, shown beside a step and kept apart from what the instructor said.
- The app looks like a grim, worn codex bound in dark leather. Wording stays plain.

## Capabilities and Constraints

- Runs in two modes, chosen automatically: static (GitHub Pages, with the Gemini key held in the browser) and server (Express, with the key held on the server).
- Signing in with Google is required, except in the local app, which can be used without signing in; guides then stay in the browser.
- Terms in use: guide, instructor, model, faction, paint, step, finished model.
- The interface uses British spelling ("colour").

## Brand Commitments

- Current name: Brushwork Codex. The owner did not mark it as fixed.

## Evidence on Hand

- No photographs ship with the app; the sign-in page is drawn in code. The owner's own model photos live in their guides.
- No testimonials, usage figures, or press. Do not invent any.

## Product Principles

- Guides stay private to the owner's own Google account and library.
- Serve one expert user's own workflow before any general audience.
- Support all three situations: painting, planning, and organising.

## Accessibility & Inclusion

No specific needs or required standard have been established.
