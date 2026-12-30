# Conflicts compare this device's edit time with the cloud's upload time

When a guide changed both here and in the cloud, the later version wins, comparing when it was edited here with when the cloud version was *uploaded*. Each device remembers the cloud revision it last matched, so the times only matter when both sides really changed.

Storing the true edit time in the cloud would be exact, but `firestore.rules` rejects unlisted fields and is published separately from the website: deploying the app before the rules would make every cloud save fail.

## Consequences

The wrong version can win if two devices both edited a guide offline and reconnected in the opposite order, or if a device's clock is wrong.
