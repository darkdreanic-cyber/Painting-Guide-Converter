# Brushwork Codex

Turns miniature-painting tutorial videos into structured painting guides that one person collects, searches and paints from.

## Language

**Guide library**:
One person's whole collection of painting guides, belonging to a single Google account.
_Avoid_: Database, guide database

**Library backup**:
A saved file holding a copy of a **guide library** as it was at one moment, read only when its owner chooses to restore it.
_Avoid_: Drive sync, library file, database JSON

**Restore**:
Filling in a **guide library** from a **library backup**: missing guides are added and older ones updated, and newer guides are left alone.
_Avoid_: Import, load from Drive, merge, roll back

**Unsynced guide**:
A guide whose latest edit or deletion exists only on the device where it was made.
_Avoid_: Local-only guide, dirty guide, pending guide

**Bench tip**:
A standing reminder for a technique, in the app's own words, shown beside any step that uses it and never mixed with what the instructor said.
_Avoid_: Stock phrase, standing tip, hint, instructor tip
