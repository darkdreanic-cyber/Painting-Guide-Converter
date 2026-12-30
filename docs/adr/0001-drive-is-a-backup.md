# Google Drive holds a library backup, not a second synced copy

Firestore is the only copy of a guide library that syncs between devices. The file in Google Drive is a library backup, read only when its owner restores it. Treating both as live copies meant that connecting Drive silently merged an old file and brought deleted guides back, and two remote stores would each need their own record of what was deleted.
