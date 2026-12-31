---
description: Bring up the team's communications (briefs, reports, decisions, suggestions)
argument-hint: "[open | decisions | week | all | architect | editor | designer | <search words>]"
allowed-tools: Read, Grep, Glob, Bash(git log:*)
---

Show the owner the team's communications from `docs/team/communications.md`.
Read the file; do not answer from memory. Change nothing.

Filter: `$ARGUMENTS`

- No filter: the last seven days of entries (or the ten newest if fewer),
  then a list of everything still `open` however old.
- `open`: only suggestions and questions for the owner that no later entry
  has closed. Questions first.
- `decisions`: only `decision` and `owner` entries.
- `week`: everything since the last file in `docs/team/meetings/`.
- `architect`, `editor`, `designer`: entries to or from that agent.
- `all`: the whole log.
- Anything else: entries containing those words.

Lay it out as a short table (date, from → to, kind, subject), newest first,
then the full text of any decision or question for the owner in it. Quote
the entries; do not reword them. If something the owner must answer is open,
say so in the last line. If the filter matches nothing, say that in one line.
