# Back up the library

A user can export the whole library to a JSON file, import such a file into any browser, and read the schema the data follows.

## Sub-features

- `backup-export` downloads every guide as JSON.
- `backup-import` merges a JSON file into the library.
- `backup-invalid` rejects a file that is not a guide backup, and changes nothing.
- `schema-view` switches between tables, SQL and JSON Schema.

## How to get to it (user POV)

- The `Database Schema` tab.

## Driving it with control

Preconditions:

- The seeded baseline from [README.md](./README.md).

- **Open.** Run `control click --role button --name "Database Schema" --within navigation`. Then `control expect --role heading --name "Database Storage & Google Drive Sync"` passes.
- **Export.** Run `control download --role button --name "Export JSON"`. The printed file is `brushwork-codex-guides.json`, and its `guides` array holds the three seeded guides.
- **Delete a guide.** Run `control click --role button --name "Guide Library" --within navigation`, `control click --role button --name "Delete guide Verify Death Guard Rust"` and `control click --role button --name "Delete Guide" --exact --within dialog`. Then `control expect --role article --count 2` passes.
- **Restore by import.** Run `control click --role button --name "Database Schema" --within navigation` and `control upload --role button --name "Import JSON" --file .claude/skills/verify-brushwork-codex/fixtures/seed-guides.json`. Then `control expect --role status` passes, and after `control click --role button --name "Guide Library" --within navigation`, `control expect --role article --count 3` passes.
- **Reject a wrong file.** Run `control click --role button --name "Database Schema" --within navigation` and `control upload --role button --name "Import JSON" --file package.json`. Then `control expect --text "JSON file does not contain a valid guides array."` passes, and `control expect --role button --name "Guide Library 3"` shows the library is unchanged.
- **Schema formats.** Run `control click --role button --name "SQL DDL"`. Then `control expect --text "CREATE TABLE"` passes. Run `control click --role button --name "JSON Schema"`. Then `control expect --text "PaintingGuideDatabase"` passes.
- **Proof.** Run `control reload`, `control expect --role article --count 3`, `control db` and `control shot backup-library`.

## Gotchas

- To prove a full round trip, import the exported file itself: `--file .claude/skills/verify-brushwork-codex/artifacts/<run>/brushwork-codex-guides.json`.
- Import merges; it never removes guides. For a guide already in the library, the newer `updatedAt` wins.
- The error message disappears after 4.5 s. Run its `expect` straight after the upload, in the same shell call.
- `Load from Drive` and `Save Library to Drive` appear only with a connected Google account.
