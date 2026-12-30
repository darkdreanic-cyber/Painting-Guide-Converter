# Manage guides

A user can write a painting guide by hand, change it later, and delete it. Guides persist in the browser across reloads.

## Sub-features

- `guide-create` saves a new guide and opens it.
- `guide-validate` refuses to save while required fields are empty.
- `guide-cancel` discards an unfinished draft.
- `guide-edit` changes a saved guide.
- `guide-delete` removes a guide after confirmation, and keeps it when the user cancels.

## How to get to it (user POV)

- Create: `New Guide` in the page header, on every tab.
- Create: `Create Guide Manually` in the empty library.
- Edit: the pencil button on a library entry, or `Edit` on the guide page.
- Delete: the bin button on a library entry, or `Delete` on the guide page.

## Driving it with control

Preconditions:

- The seeded baseline from [README.md](./README.md).
- No guide is titled `Verify Hand Entry`.

- **Open editor.** Choose `New Guide`. Run `control click --role button --name "New Guide"`. Then `control expect --role dialog --name "Create Painting Guide"` passes.
- **Validation.** Save the empty form. Run `control click --role button --name "Save Guide"`. Then `control expect --role alert` and `control expect --text "Guide title is required." --within dialog` pass, and the dialog stays open.
- **Enter guide.** Fill the required fields. Run `control fill --label "Guide Title *" --value "Verify Hand Entry"`, `control fill --label "Instructor *" --value "Pat Proof"`, `control fill --label "Model / Miniature Name *" --value "Test Marine"`, `control fill --label "Faction / Army *" --value "Test Chapter"`, `control fill --label "Paint Name *" --value "Proof Red"`, `control fill --label "Step Title *" --value "Basecoat"` and `control fill --label "Instruction *" --value "Paint it red."`.
- **Save guide.** Choose `Save Guide`. Run `control click --role button --name "Save Guide"`. Then `control expect --role heading --name "Verify Hand Entry"` passes and the editor is gone: `control expect --role dialog --absent`.
- **Confirm persistence.** Run `control db`, whose output has a guide titled `Verify Hand Entry`. Then run `control reload` and `control expect --role article --count 4`.
- **Edit from library.** Choose the pencil on the entry. Run `control click --role button --name "Edit guide Verify Hand Entry"`, `control fill --label "Instructor *" --value "Pat Revised"` and `control click --role button --name "Save Changes"`. Then `control expect --text "Instructor: Pat Revised"` passes.
- **Cancel an edit from the guide page.** Choose `Edit`, change the title, and cancel. Run `control click --role button --name "Edit" --exact`, `control fill --label "Guide Title *" --value "Discard Me"` and `control click --role button --name "Cancel" --within dialog`. Then `control expect --role heading --name "Verify Hand Entry"` and `control expect --text "Discard Me" --absent` pass.
- **Cancel delete.** Choose `Delete` on the guide page, then `Cancel`. Run `control click --role button --name "Delete guide Verify Hand Entry"`, `control expect --role dialog --name "Delete"` and `control click --role button --name "Cancel" --within dialog`. Then `control expect --role heading --name "Verify Hand Entry"` passes.
- **Delete from the guide page.** Run `control click --role button --name "Delete guide Verify Hand Entry"` and `control click --role button --name "Delete Guide" --exact --within dialog`. Then `control expect --role article --count 3` passes.
- **Delete from the library.** Run `control click --role button --name "Delete guide Verify Stormcast Gold"` and `control click --role button --name "Delete Guide" --exact --within dialog`. Then `control expect --role article --count 2` passes.
- **Proof.** Run `control reload`, `control expect --role article --count 2`, `control db` and `control shot manage-guides`. Neither the output nor the screenshot has `Verify Hand Entry` or `Verify Stormcast Gold`.

## Gotchas

- Success messages disappear after 4.5 s. Assert the saved state, not the message.
- Saving opens the guide page, not the library.
- A reload always returns to the library. The open tab, the open guide and the filters are not kept.
- `Create Guide Manually` exists only while the library is empty, so check it after `control launch` and before `control seed`.
- `Delete guide <title>` opens the confirmation; `Delete Guide` (exact) inside the dialog confirms it.
