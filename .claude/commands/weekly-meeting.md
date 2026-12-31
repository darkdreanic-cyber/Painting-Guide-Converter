---
description: Run the weekly meeting: what changed this week, what the team suggests, what needs the owner
---

Run the weekly meeting with the owner. You are the orchestrator (CLAUDE.md).

1. Find the period: from the date of the newest file in
   `docs/team/meetings/` (or the start of the log if there is none) to today.
2. Gather, from the sources and not from memory:
   - `git fetch origin main` then `git log` for the period on `main` and on
     the current branch: what shipped, and what is done but not merged.
   - `docs/team/communications.md` for the period: decisions made, and every
     suggestion and question for the owner still open, however old.
   - The state of the checks: run `bun run lint`, `bun run typecheck` and
     `bun test` and report the real result.
3. If the week was quiet, ask the architect and the designer each for their
   three most worthwhile suggestions for the app as it stands, and log their
   replies. Otherwise use the suggestions already logged.
4. Write the minutes to `docs/team/meetings/YYYY-MM-DD.md`:
   - **Changes made**: each in a sentence the owner would recognise from
     using the app, with its commit. Say plainly if nothing changed.
   - **Decisions I made for you**: each with what was turned down and why.
   - **Needs your decision**: open questions for the owner, each with your
     recommendation.
   - **Suggestions**: from the team, ranked by you, with who raised it and
     roughly how much work it is. Mark the ones you intend to do next week
     unless told otherwise.
   - **Health**: checks, anything failing, anything left unfinished.
5. Add a `meeting` entry to the communications log, commit both files to the
   working branch and push.
6. Put the decisions you need, and one or two questions about design
   language or direction, to the owner with the question card
   (AskUserQuestion).
7. Present the minutes to the owner in the conversation, short, ending with
   the decisions you need from them. When they answer, log each answer as an
   `owner` entry that closes the question, and act on it.
