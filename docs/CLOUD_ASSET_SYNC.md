# Cloud asset synchronization repair

## Root cause

The original upload pipeline sent real file contents, verified signatures/extensions, reserved quota in MongoDB and stored bytes in an account/generation filesystem directory. The failure was not metadata-only uploading.

The project download path decided whether to request each file from the **previously fetched `/me` asset list**, rather than the project being opened. A dashboard loaded before another device's uploads completed could subsequently load the new configuration but never request its files. Missing placeholders had no automatic download retry. Early returns protecting newer/dirty local configuration also skipped media hydration. A clean project pull could erase a still-needed asset-upload outbox job after configuration had already been acknowledged.

Upload success was accepted from any successful HTTP response without checking a persisted-byte receipt. Conversely, `ready` metadata could outlive a missing filesystem file, causing upload skipping and unreliable downloads. An interrupted upload reservation returned a permanent conflict instead of a retryable state.

## Changes

- Project responses carry a fresh authorized asset manifest. The browser independently hydrates all referenced project assets, including when it retains a newer local draft.
- Download requests use same-origin session credentials, expected workspace generation, a bounded timeout based on file size and size/SHA-256 verification. Only verified bytes populate the cache. Individual failures retain honest placeholders and do not prevent other media from loading.
- Missing cache entries trigger automatic reconciliation every five seconds while the authorized account is signed in. IndexedDB preserves that retry state across reloads. Network/upload jobs retain bounded backoff and cross-tab leases.
- Cache commits atomically recheck project existence, workspace generation, current asset metadata, replacements and deletion tombstones. File-only updates enqueue uploads, and opening clean configuration preserves pending upload/deletion jobs.
- Server manifests and downloads verify actual persisted size/checksum. Upload receipts include stable ID, hash, byte count, generation and readiness. Matching missing/corrupt files can be repaired without changing IDs or double-counting quota. Concurrent active reservations return a temporary error; abandoned matching reservations can retry after 60 seconds.
- Logout releases owned leases and preserves local configuration/blobs. Jobs belonging to another account/workspace are not sent. Explicitly detaching and enabling cloud saving again clears old file receipts, so an authorized fresh opt-in after expiry can upload original local bytes. Generation-bound reads and manual upload guards reject the wrong account. Status text distinguishes an unavailable cloud account from a confirmed cloud save.
- Last acknowledged asset hashes distinguish deliberately removed cloud copies from unsent local files, so ordinary editing does not silently restore deletions. Explicit restoration remains available. Expired generations remain protected from resurrection.
- Export attempts authorized hydration before displaying its existing missing-file confirmation. Phase 4 website/backup separation, deployment targets, generic runtime paths and navigation are preserved.

The account asset quota remains **10,485,760 bytes (10 MiB, displayed as 10 MB)** by default. Over-quota files remain complete in the original browser and appear unavailable elsewhere. Eligible local files retry when space becomes available; deliberate upload opt-outs remain respected.

### GIF transfers on slower connections

Uploads send a byte snapshot read from the stored Blob, preserving the entire original GIF and its animation. File transfers allow 30 seconds of overhead plus time at 32 KiB/s, capped at five minutes; configuration requests retain their 30-second timeout. The sync worker uses the same transfer deadline and renews the owning upload lease every 15 seconds. Cancellation on suspension/logout stops both the request and its renewal timer. Download deadlines also account for file size, with the watchdog updated for each file.

Browser `Load failed` errors identify the affected file and remain retryable. HTTP errors from a proxy retain their status even when the body is HTML: a 413 size rejection explains the server/proxy limit instead of becoming a JSON parsing error with endless automatic retries. Type/size rejections require an explicit retry. Cloud quotas, original local files, file-signature checks and GIF animation bytes are unchanged.

`tests/transfer.test.ts` exercises slow GIF uploads/downloads beyond 30 seconds, browser network failures followed by retry, bounded stalls and immediate cancellation. The browser regression in `cloud-resume.spec.ts` uploads a valid multi-frame GIF with a large comment extension, injects a network failure, then delays its receipt for 55 real seconds. It checks lease renewal beyond the original 45-second window, byte-for-byte authenticated download and image decoding in the preview. WebKit runs in normal isolated browser contexts with the byte storage described below.

### Safari Blob storage repair

The reported errors were `Error preparing Blob/File data to be stored in object store` and `The object can not be found here` on iPhone Safari, even though the GIF still appeared after reopening. The earlier transport changes still persisted native Blob objects and re-inserted them when updating sync status. A readable Blob can fail that rewrite, so increasing upload timeouts does not repair this storage failure.

Local database version 3 persists asset contents as ArrayBuffer byte data and constructs Blobs only for runtime consumers such as previews, uploads and exports. Selected files are copied before later asynchronous work or input resets. Size checks precede that copy. Readable version 2 Blob rows migrate lazily without changing project references, asset IDs, hashes, cloud receipts, sync preferences or pending work. Native file reads also fall back to FileReader if Safari's arrayBuffer API rejects a handle.

Migration reads happen outside write transactions. Their commit rechecks the current record so a delayed read cannot overwrite replacements or resurrect deletions. Unreadable legacy rows are retained; verified cloud downloads can replace them, while failed downloads and empty preference updates cannot erase the last stored bytes. An older retained file is not served or exported as a newer expected hash. Transaction completion rejections are observed to avoid duplicate unhandled errors from one failed request.

`tests/asset-storage.test.ts` covers Blob-write rejection, readable migration during sync, NotFoundError read fallback, verified cloud repair, failed migration retention and replacement/deletion races. `tests/storage-migration.test.ts` checks the version 2 upgrade with an old tab still holding the database, including projects, settings and outbox preservation. `tests/browser/asset-storage.spec.ts` rejects native Blob writes and verifies GIF upload, cloud sync, reload and the exact persisted bytes. Safari-engine checks use ordinary isolated WebKit contexts, including the contexts where native Blob persistence fails. These checks run on Linux WebKit rather than physical iOS hardware.

After deploying this storage update, refresh the builder. If another old tab blocks the database upgrade, the application asks you to close the other builder tabs and refresh. No storage reset or project deletion is required. Existing readable GIFs migrate automatically; a file that cannot be read locally and has no verified cloud copy still requires the original file for restoration.

## Open Folder clarification

The user clarified that “Open Folder” meant **opening a cloud project whose synchronized images failed to load**. This repository contains no filesystem Open Folder action. The repair covers cloud dashboard Open project, reopening a local cloud-linked project and cloud download/export actions; no new folder-import feature or UI redesign was introduced.

## Verification

`tests/browser/asset-sync.spec.ts` exercises the built application with real Chromium contexts, MongoDB and a private asset directory. Browser B begins with empty IndexedDB and loads its dashboard **before** browser A uploads any files. A uploads eight files through the editor: profile PNG, background PNG, animated GIF, WebM, WAV, a small original synthetic TTF test font, favicon PNG and social-image PNG. B opens the project, makes eight successful authenticated file downloads and verifies every cached file's size and checksum against A's original bytes. Library images and avatar/background/GIF preview images decode at their expected dimensions. The exported website contains the media bytes and favicon, with no project transport document, blob URLs or authenticated asset URLs.

The test terminates the separate API process and starts a new process against the same MongoDB and asset directory. A third empty browser context downloads all eight files again. Logout leaves local blobs intact. Switching to another account rejects private asset access and does not upload the old project's edits into that account. Signing back into the original account resumes the pending edit.

A second journey injects HTTP 503 upload and download failures, including a lost response after the server has actually persisted the upload, and verifies recovery without manual sync. A fresh verified manifest recovers the persisted receipt and records its acknowledgement locally. While bytes are unavailable, Export Website lists the missing file and disables generation until explicit acknowledgement. Removing the actual persisted server file is repaired automatically from the original authorized browser. A 10,485,761-byte PNG remains complete locally, is absent from server storage, and becomes a placeholder on B. Permanent deletion remains deleted after reload; deleting only a cloud copy also remains deleted when an old cache makes later ordinary edits. Forced workspace expiry clears cloud records and leaves local work intact.

Unit/integration regressions cover stale manifests, dirty-draft hydration, corrupt-download rejection/retry, unverified upload receipts, preservation of asset-only outbox work, deletion during in-flight upload/download, wrong-workspace requests, missing/corrupt server bytes, abandoned reservations and explicit opt-in after workspace expiry. Existing Phase 4 and earlier browser journeys remain part of the full suite.

Validation results:

- `npm test`: **116 passed** across nine files, including 19 real MongoDB API tests.
- `CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e -- --workers=2`: **19 passed**. Both enhanced sync journeys also passed separately, including lost-upload-response recovery and the check that deleting only a cloud copy remains deleted during later ordinary edits.
- `npm run build`, `npm run typecheck`, `npm run lint`, `npm run format:check`: passed.
- `npm audit --omit=dev`: zero vulnerabilities.

## Deployment and limits

- Both MongoDB and `ASSET_DIRECTORY` must survive deployment/restarts. MongoDB records alone cannot reconstruct lost bytes. Back up and restore the matched pair; see [BACKUPS.md](BACKUPS.md). No deployment settings or production data were changed as part of this fix.
- Tests use ordinary server sessions seeded in isolated test MongoDB, with the same cookie/session authorization as the application. **Live Discord sign-in was not exercised** because production OAuth credentials were unavailable. Tests do not add any application authentication bypass.
- Separate Chromium contexts emulate devices; physical devices and a production hosted instance were not tested. Video/audio/font payloads were checked byte for byte; this does not certify playback or font rendering on every browser/platform.
- If no authorized device or backup retains an unavailable original file, missing bytes cannot be reconstructed. Such files remain placeholders and require an explicit incomplete-export acknowledgement. Retry runs while the application is open, signed in and online.
- Supported uploads share the same binary transport; SVG/executable uploads remain intentionally unsupported. Previously synchronized files already cached locally remain local files on that browser after logout, consistent with the existing local-first design.
