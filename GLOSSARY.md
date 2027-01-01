# Brushwork Codex

Turns miniature-painting tutorial videos into structured painting guides that one person collects, searches and paints from.

## Language

**Guide library**:
One person's whole collection of painting guides, belonging to a single Google account.
_Avoid_: Database, guide database

**Library backup**:
A saved file holding a copy of a **guide library** as it was at one moment, read only when its owner chooses to restore it. The owner can download one, or save one to Drive; the local app also makes one by itself each day, on that computer.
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

**Guide**:
The written method for painting one model or scheme, made from one video or PDF: paints, steps and photos.
_Avoid_: Plate, entry, card, tutorial

**Bench**:
Where the owner paints, and the view of a guide made for following it there, step by step.
_Avoid_: Workbench (on screen), painting mode, player

**Shelf**:
The paints the owner has, ticked in the Paint Index.
_Avoid_: Collection, inventory, the shelf (for the guides)

**Collection**:
A set of guides the owner has named, such as an army project.
_Avoid_: Shelf, folder, album

**Recipe**:
The run of steps one guide gives to one part of the model, with its paints in order: how that guide paints gold, or leather, or skin. The Recipe Book sets every guide's recipes for the same part side by side.
_Avoid_: Method, formula, scheme (a scheme is the whole model's colours)

**Tutorial**:
The instructor's video or PDF that a **guide** is made from.
_Avoid_: Source, clip, lesson

**Step**:
One paint put on one area of the model. A different paint, or a different part of the model, is a new step.
_Avoid_: Stage, action, instruction (the instruction is the step's wording)

**Paint list**:
The paints one **guide** uses, each listed once.
_Avoid_: Recipe, palette, paint records

**Paint library**:
The app's own list of some three thousand paints from eighteen ranges, which a guide's paints are checked against.
_Avoid_: Catalogue (on screen), paint database, paint index (the Paint Index is the page)

**Scheme**:
The colours of a whole model: what goes where. A guide teaches one scheme, or several kept apart.
_Avoid_: Recipe, palette, livery

**Technique**:
A way of putting paint on that has a name, such as drybrushing or glazing.
_Avoid_: Method, style, skill

**Second look**:
The pass made over every tutorial after its guide is first written, to find **steps** that were missed or merged.
_Avoid_: Second pass (on screen), re-check, verification

**Project**:
A squad or army the owner is painting from a guide, model by model, with the time logged and their own photos.
_Avoid_: Collection, job, batch

**Queue**:
The videos and PDFs waiting to be made into guides, and the one being made.
_Avoid_: Jobs, batch, pipeline

**Stand-in**:
A paint that can take another's place: one the instructor names, or the nearest in colour from another range.
_Avoid_: Alternative, substitute, equivalent; and "stand-in" for a model (a model that fills in for the one chosen is a **backup model**)

**Backup model**:
Any model that writes a guide because the one chosen to write it could not: a lighter Gemini model that takes over, or the **local model**. Its guides are marked, and made again once the chosen model can be used. Only the model that wrote the guide counts: which model made the **second look** does not mark it.
_Avoid_: Stand-in, fallback, second model

**Local model**:
The model on the owner's own computer, which reads a video from frames and a transcript when Gemini cannot be used that day. It is one kind of **backup model**.
_Avoid_: Offline model, Ollama (the program that runs it), "the backup model" where only this one is meant

**Answer key**:
A guide the owner has checked and put right, kept to score the app against.
_Avoid_: Test case, eval case, golden guide

**Accuracy**:
How closely the guides the app makes match the owner's **answer keys**, and the page in the local app that measures it.
_Avoid_: Eval, benchmark, quality score

**Main key**:
The Gemini API key the app uses first.
_Avoid_: Primary key, default key

**Backup key**:
A second Gemini API key that takes over by itself when the **main key** is refused or reaches its limit.
_Avoid_: Spare key, fallback key, second key; and not to be confused with a **backup model**
