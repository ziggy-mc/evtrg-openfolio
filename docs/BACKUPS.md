# Backups, restoration, and deletion

Local browser projects are controlled by the user. The server cannot back them up or delete them. Use Download Project Backup for editable settings/source/original assets, or Export Website for deployable website files only. Website-only ZIPs do not contain project.json and cannot be reimported. Both flush local edits and do not require successful cloud synchronization. Available cloud files are retrieved before the export dialog checks for missing files. Unavailable files require explicit acknowledgement before an incomplete ZIP can be generated. Encourage regular downloadable ZIP backups. Users should keep those privately, since custom source/media may contain personal information.

For server backups, **pause API and cleanup writers**, then back up the MongoDB database and asset directory together. Use `mongodump --uri="$MONGODB_URI" --archive=backup.archive` with credentials sourced privately from your environment, and a filesystem snapshot/archive of `ASSET_DIRECTORY`. Protect backups with encryption and restricted access. Do not put secrets or backup contents into application logs or Git. Snapshot provider tools are an alternative if they produce a consistent database/filesystem pair. Restart writers after completion.

For restoration, stop writers, restore the matched database dump using `mongorestore`, restore filesystem ownership/permissions and the matching asset directory, then restart the application and run `npm run admin -- cleanup` before making it public. Cleanup expires workspaces using the current server clock, not the backup timestamp. Restoring an old generation may revive session or cooldown metadata from the snapshot; invalidate all sessions (`db.sessions.deleteMany({})` in an authenticated maintenance shell) after restoration and follow your operator deletion ledger before reopening service. Do not restore user data already scheduled for erasure from an old backup without reconciling deletion records.

Deletion distinctions:

| User action               | Effect                                                                                                                      |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Delete local project      | Removes that project's local configuration and blobs on this browser only                                                   |
| Remove from component     | Clears only the selected component reference; keeps the local file, other references, and cloud copies                      |
| Delete asset from project | Clears all references, removes the manifest entry/blob atomically, records a tombstone; optional shared-safe cloud deletion |
| Delete cloud file         | Removes the active synchronized copy and frees quota; local blobs remain                                                    |
| Delete cloud project      | Removes active configuration and files no longer referenced by another cloud project; local copies/backups remain           |
| Workspace expiry          | Removes active cloud configurations/files, rotates generation, retains minimal identity/cooldown metadata                   |
| Delete account            | Removes active account/session/project/file data; local copies and user backups remain                                      |

Application-managed deletion removes active cloud records and files; it does not claim immediate erasure from operator-managed backups, provider snapshots, disks, caches outside the application, or already downloaded copies. Publish a concrete backup retention period for your instance and implement expiry of backup archives yourself. The application does not create server backups automatically. Do not advertise stronger erasure guarantees than your backup practice supports.
