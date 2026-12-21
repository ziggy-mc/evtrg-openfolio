# First-open media read recovery

The reported `Could not read local file` notification came from `FileReader.onerror` in the shared preview loader. The loader read every file into one result: one rejected read discarded the whole result, including files that were readable. There was no retry associated with that failure. Opening/reloading the project created another read pass, explaining why a manual refresh could restore the images. Obsolete editor reads continued running after effects were replaced, and their errors could still raise notifications.

The loader now returns readable media and a separate list of temporarily unreadable files from one IndexedDB snapshot. A failed native read does not erase or modify any original Blob. Both the editor and private preview retry failed reads automatically, beginning at 250 ms and backing off to four seconds while mounted. A readable file's data URL is cached for the component lifetime by asset ID, content hash, size and MIME; replacements invalidate it and deleted/orphan files are excluded. This avoids rereading every image during unrelated autosave/sync status updates.

Each read pass has an AbortController. Replacing a pass or leaving the page aborts its native FileReader, settles abort events, removes listeners and clears retry timers. Cancelled passes cannot update the current preview or report stale file errors. Private preview account verification remains separate from media retry; revocation/logout/offline behavior still removes the preview.

A short status names files still being retried. Other images remain visible. Truly unavailable original bytes cannot be reconstructed by retrying; their original cached record remains intact and existing replacement controls remain available.

## Verification

`tests/browser/media-loading.spec.ts` runs the built application in Chromium with real IndexedDB. It makes a PNG's native FileReader error for the first 1.8 seconds while a GIF remains readable, then allows the same unmodified Blob to read normally. The old cloud-opening path reproduced the exact error and lost the healthy background. New regressions verify healthy media immediately and automatic recovery without reloading in:

- Reopening a saved local project.
- Opening a cloud project in an empty browser profile.
- Opening an authorized private preview URL.

The synthetic error is intentional fault injection: the particular browser/OS reason for the original native read failure was not supplied and is not claimed to have been reproduced. The application failure handling and recovery are exercised with actual browser FileReader events. Unit regressions verify per-file isolation, unchanged original bytes, caching, replacement/deletion invalidation, active-read cancellation and spontaneous native abort events.

Validation: **123 automated tests** across ten files and **24 Chromium workflows** passed. Build, TypeScript checks, lint and formatting passed. Local/cloud/private-preview read recovery was verified without any page reload in those journeys.
