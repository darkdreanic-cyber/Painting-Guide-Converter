# Team communications

What the orchestrator, the architect, the editor and the designer have said to
each other, and what was decided. Newest first. The orchestrator writes every
entry; `/comms` shows this file.

Each entry:

```
## YYYY-MM-DD · from → to · kind
One-line subject

The message, quoted or closely summarised. For a decision: what was chosen,
what was turned down, and why.
```

`kind` is one of: `brief` (work handed out), `report` (work handed back),
`relay` (one agent's words carried to another), `decision`, `suggestion`,
`question for owner`, `owner` (something the owner said or decided),
`meeting`. A suggestion or question stays `open` in its subject line until a
later entry settles it, then that entry says `closes: <date and subject>`.

---

## 2026-12-31 · owner → orchestrator · owner
Editor is the wording editor; the architect writes the code

The owner corrected the roles: the editor edits wording, not code, and the
architect does the coding as well as the planning. The agent files and
CLAUDE.md now say so. The designer no longer writes wording, and the
orchestrator reviews the architect's code, since the architect cannot review
its own. closes: 2026-12-31 What "editor" means here

## 2026-12-31 · owner → orchestrator · owner
Weekly meeting time

Saturday morning, US Pacific time. A scheduled task named "Weekly team
meeting" wakes the orchestrator's session at 9:42am each Saturday to run
`/weekly-meeting`, so the minutes are ready by about 10am.

## 2026-12-31 · owner → orchestrator · owner
Team set up

The owner made the main Claude session the orchestrator of this project, with
an architect, an editor and a designer under it, and asked for a weekly
meeting to go over changes made and suggestions, and a command to bring up
these communications. Roles are in CLAUDE.md and `.claude/agents/`.

## 2026-12-31 · orchestrator → owner · decision
What "editor" means here

Taken to mean the agent that edits the code, carrying out the architect's
plans and the designer's specifications. It also keeps the interface's
wording to GLOSSARY.md. Turned down: a copy-editor only, which would leave
nobody to build. The owner can overrule this at the first meeting.
