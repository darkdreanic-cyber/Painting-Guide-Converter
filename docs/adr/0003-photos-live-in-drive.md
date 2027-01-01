# Photos live in Google Drive, and only there in the cloud

Status: proposed (31 December 2026). A plan, not yet built. Revises
[0001](0001-drive-is-a-backup.md) for photos only: the library backup file in Drive stays
a backup, read only when its owner restores it.

## For the owner: the decision in one page

This summary changes nothing in the plan below; it is the plan in short, for deciding.

**The proposal.** Your guides' photos would be kept as ordinary files in your own Google
Drive, in the folder "Brushwork Codex photos", and nowhere else in the cloud. The app's
cloud (Firestore) would keep only the words of each guide and a list saying which Drive
file each photo is. Every device still keeps its own full copy of the photos it has.

**Why.** A photo is the one part of a guide that cannot be made again from its words.
Today photos sit in a store that is rewritten on every sync, which is how they were lost
on 30 and 31 December. The guards added since stop that fault; this removes what made it
possible. In Drive a file, once written, stays until someone deletes it.

**What changes for you.**
- No sync can delete a photo. Only your removing a photo from a guide does, and then the
  file goes to Drive's trash, not straight to deletion.
- Removing a photo would work across your devices again. Since the guards of 31 December
  it does not: a removed photo comes back from a device that still holds it.
- The cloud's storage limit stops mattering, because it would hold text only.
- Every device that did not make a photo needs Google Drive connected to show it. A
  device that never connects Drive can use guides made on it, but cannot show photos made
  elsewhere. That is the cost of the decision.
- Painting from a guide offline is unchanged: the device has its photos.

**What you would have to do.**
1. Publish new cloud rules once (as you have before), so the cloud accepts the photo list.
2. In the Google Cloud console, once: add the app's two addresses to the OAuth client's
   "Authorised JavaScript origins", set the consent screen to "In production", and give
   the client's id to whoever looks after the code.
3. When the copying is done, open your library on every device you use, check the photos
   are there, and save a library backup file.
4. Press one button to clear the old photo copies out of the cloud. This is the only step
   that deletes anything, it is yours, and it comes last. Until you press it, the whole
   change can be undone by ignoring the new list.

**What it costs.** About two weeks of work. The plan names no new charge from Google. The
photos would take room in your own Drive: about 2.5 MB for a typical guide, so 100 guides
about 250 MB and 400 about 1 GB, out of the 15 GB a free Google account shares with Gmail
and Google Photos. Those are estimates, not measured on your library. The Backups page
now shows what your photos take on this device, which is what Drive would be asked to
hold.

**What is not yet confirmed about Google.** Each of these is marked in the plan as from
memory, to be checked before building:
- that Drive sign-in can be renewed without a pop-up every hour. Today Drive signs the
  page out hourly, and with photos in Drive that would stop photos syncing each hour. The
  app is planned not to depend on it: if renewal fails, photos wait and the app says so.
- whether Google will ask for the app to be verified because it reads your Drive videos.
  If it does, the choice is to live with Google's "unverified app" warning, or to give up
  reading videos straight from Drive.
- that Drive empties its trash after thirty days.

**The decision asked of you.** Whether to build this. Nothing has been built, and your
photos today are protected by the guards already in place.

## The plan

A guide's photos are kept as files in the owner's Google Drive. Firestore keeps the small
text of a guide and, for each photo, a line saying which Drive file it is. A photo file is
never deleted by the app except when the owner removes that photo, on purpose, from a
guide. Each device still keeps the photos it has, whole, in its own storage.

## Why

On 30 and 31 December 2026 guides lost their photos. Photos were documents in Firestore,
each up to 450 KB, and the sync treated a photo the cloud's copy lacked as a photo deleted
elsewhere. A cloud at its limit, a write that landed hours late and a device taking the
cloud's copy as newer were enough to delete the only copies. The guards added since stop
that fault. They do not change what made it possible: photos sat in a store that is
rewritten on every sync, counted against a daily allowance, and filled the free plan's
1 GiB with a library of a couple of hundred guides.

A photo is the one part of a guide that cannot be made again from its words. It belongs
in a store where a file, once written, stays until someone deletes it.

## What is stored where

| Thing | Where | Notes |
| --- | --- | --- |
| A guide's words (title, paints, steps, tags, progress) | Firestore, one document a guide | As now. A few kilobytes. |
| The list of a guide's photos | The same document: `photos`, a list of `{ id, driveFileId, caption, angle, timestamp, source, kind }` | New field. Order is the list's order. `kind` says finished photo or sheet of step photos; a sheet's layout moves here from its caption. |
| Photos removed on purpose | The same document: `removedPhotos`, a list of ids | New field. This is what lets a removal be told from an absence. Kept for the life of the guide; ids are short. |
| The pictures | Drive, folder "Brushwork Codex photos", one sub-folder a guide named by the guide's id | One file a photo, named by the photo's id. The folder and files are made by the app, so the `drive.file` permission it already has is enough. |
| The pictures, on a device | IndexedDB, as now | Whole. A device is never asked to give up a photo it holds. |
| Photo documents in Firestore (`paintingGuides/{id}/images`) | Gone, after the move | See "Moving the existing library". |

Both new fields need `firestore.rules` to list them, and the rules for `images` stay until
the move is finished. Rules are published by the owner, separately from the site. The app
must therefore work under the old rules and the new: it already does this for `progress`
and `collections`, by sending a guide without the fields the cloud refuses.

## How much room the photos take in Drive

Worked out from what a guide holds. The sizes are estimates, not measured on the owner’s library; the Backups page gives the real figure.

- A guide made from a video keeps up to six finished photos and a sheet for every four
  step photos, at most fifteen sheets. A typical guide of twelve steps is six photos and
  three sheets: nine files.
- A finished photo is a JPEG cropped to the model, perhaps 150 to 400 KB. A sheet is
  four frames of 640 pixels side by side, perhaps 150 to 350 KB. The cloud refuses
  anything over 450 KB of text today (about 340 KB of picture), and the app shrinks a
  photo to fit; in Drive that limit goes and a photo is kept at the size it was taken.
- So a typical guide is 2 to 3 MB, and N guides need about N x 2.5 MB: 100 guides about
  250 MB, 400 guides about 1 GB. A guide with photos added by hand takes more, by the
  size of those photos.

A free Google account has 15 GB, shared with Gmail and Google Photos. The library is
small beside that, but the owner should know the figure before the move: the Backups
page now says how much room the library's photos take on this device, and about how much
of the app's own cloud (1 GB on its free plan) they take today. The first number is what
Drive would be asked to hold.

## How a device knows which photos a guide has

It reads the guide's document: `photos` is the truth. For each entry:

- held on this device: shown from the device, nothing fetched;
- not held: the file is fetched from Drive by `driveFileId` when the guide is opened, kept
  on the device from then on, and shown as a grey plate with its caption until it arrives;
- in `removedPhotos`: dropped from the device as well. Only this drops a photo.

A photo this device holds that is in neither list is one the cloud has not been told of
yet (made offline, or its upload failed). It is uploaded to Drive, then added to `photos`.
It is never deleted for being absent.

Sending a photo is two steps in a fixed order: the file to Drive first, its line in the
guide's document second. A failure between the two leaves a file in Drive that no guide
names, which costs a little room and nothing else. The reverse order would leave a guide
naming a file that is not there.

## Offline, and Drive not connected

- Reading and painting from a guide needs neither: the device has its photos.
- A new guide or a new photo made offline waits on the device, as guides do now, and goes
  to Drive and then Firestore when both can be reached.
- Signed in to the cloud but not to Drive: the words sync, photos held here wait to be
  sent, and photos not held here show their plate with "Connect Google Drive to fetch
  this photo". Nothing is lost by waiting.
- A device that never connects Drive can still use a library made on it. It cannot show
  photos made elsewhere. This is the cost of the decision and should be said on screen.

## The hourly Drive sign-out

Today the app signs in through Firebase with a pop-up and is handed a Drive access token
that lasts about an hour. A browser is given no way to renew it, so after an hour Drive
asks again. With photos in Drive this would stop photos syncing every hour.

The plan is to ask Google directly for the Drive token, with Google Identity Services'
token client, which can renew a token without a pop-up while the owner is signed in to
Google in that browser and has already agreed to the permission. This part is from
memory of Google's documentation and must be checked before it is built.

What the owner would do once, in the Google Cloud console for the project:

1. APIs and services, Credentials: open (or make) the OAuth client of type "Web
   application" and add both addresses the app runs at to "Authorised JavaScript
   origins": the GitHub Pages address and the address the local app runs at on this
   computer, with its port.
2. OAuth consent screen: set publishing status to "In production". While it is
   "Testing", permission lapses after seven days and only listed test users may sign in.
3. Give the app the client's id (it is not a secret) to put in its settings.

Unknown until tried: whether Google asks for verification of the app because it requests
`drive.readonly`, which is how videos in Drive are read. If it does, the choice is to
live with Google's "unverified app" warning (acceptable for an app one person uses), or
to give up reading videos straight from Drive.

The app must not depend on renewal working. When a token cannot be renewed, photos wait
and the app says so once; nothing fails or is retried in a loop.

## Moving the existing library across

In order, so that at no moment a photo exists in neither place:

1. **Rules.** The owner publishes rules that allow `photos` and `removedPhotos`. Nothing
   else changes yet. The app sees whether the cloud takes the fields, as it does today.
2. **Copy.** For each guide, on a device that holds its photos: every photo not yet in
   Drive is uploaded to the guide's folder, and the upload is checked by reading the
   file's size back. This is today's "Copy photos to Drive", extended to sheets of step
   photos and made resumable. Firestore's photo documents are untouched.
3. **Name.** When every photo of a guide is confirmed in Drive, `photos` is written to
   the guide's document. From here a new device reads `photos` and fetches from Drive.
4. **Wait.** Nothing is deleted from Firestore until the owner has opened the library on
   every device they use and seen their photos, and has a library backup file on disk.
   The Backups page shows how many guides are moved and how many photo documents remain.
5. **Clear.** The owner presses a button to delete the old photo documents. It deletes a
   guide's documents only after checking again that each has a file in Drive. This is the
   only destructive step, it is the owner's, and it is the last.

A photo that is only on another device, or only in Firestore, is fetched to this device
first, then copied. A guide whose photos cannot all be confirmed stays on the old way and
is listed.

## Undoing it

Until step 5 nothing has been removed: the app can go back to reading photo documents by
ignoring `photos`. After step 5 the photos are in Drive and on the devices; going back
would mean uploading them to Firestore again, which the present code can do from any
device that holds them. The Drive files are never deleted by undoing.

## Consequences

- Firestore holds text only: a library of several hundred guides is a few megabytes, and
  a look at the cloud reads one small document a guide. The storage limit stops mattering;
  the read allowance still wants the index document described on 30 December.
- A photo's file is written once and not rewritten. No sync can delete it.
- Removing a photo works across devices, which it does not after the guards of
  31 December (a removed photo comes back from a device that still holds it).
- Photos depend on Drive being connected on every device that did not make them.
- When the owner removes a photo the app moves its file to Drive's trash and does not
  delete it outright. Drive empties its trash after thirty days (from memory of Drive's
  behaviour; to be checked), which is a second chance Firestore never gave.
- Sharing a guide by link with its photos, and the tablet reading a guide from the local
  app, are unaffected: both send photos from the device.

## What it costs in work

Rough, for one person: the photo list and removals in the guide document with rules and
emulator tests, two days; uploading, fetching and the plate for a photo not yet here,
three days; the Drive sign-in that renews, two days and a day of trying it against the
real console; the move with its page, its checks and its button, three days; tests in the
browser against a stand-in Drive, two days. About two weeks, with the owner needed for
the rules and the console steps.

## Later: the words in Drive too

The owner leans toward moving the words of guides to Drive as well. It would take: one
JSON file a guide in the same folder; a way to tell which copy is newer that does not
rely on Drive's modified time alone (a revision number inside the file); a list of
guides that is cheap to read (Drive can list a folder with each file's modified time in
one request, which is better than Firestore's one read a guide); and no sharing rules at
all, since Drive files are the owner's alone. What would be lost is Firestore's
transaction, which is what refuses a save made from a stale copy: Drive can refuse a
write only by a file's version tag, which the plan would have to use carefully. Sign-in
would then need only Google, not Firebase. It is a second step, after photos have been
in Drive long enough to be trusted, and is not planned in detail here.
