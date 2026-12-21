# Architecture and security boundaries

## Modules

- `apps/web`: React/TypeScript/Vite SPA; lazy editor and source editor; IndexedDB persistence; ZIP import/export; opt-in automatic cloud saving backed by an IndexedDB outbox.
- `packages/shared`: versioned Zod schemas, original templates, portable website renderer, standalone server source, pure retention state machine, central branding.
- `apps/api`: Express/TypeScript API; MongoDB store and CAS mutations; Discord OAuth; sessions; filesystem assets; retention worker.
- `scripts`: interactive setup and minimal aggregate maintenance commands.

No microservices, payment infrastructure, public user-site hosting, or AI generation are required. MongoDB and the filesystem can run on the same home server. The account document embeds bounded project configurations and asset metadata. MongoDB compare-and-swap on the account's version serializes quota reservation, revisions, retention, and generation changes without needing multi-document transactions. Project documents are individually size-limited and aggregate configured document size is bounded below MongoDB's 16 MiB limit.

## File lifecycle

1. Browser verifies supported types and stores a Blob before optional synchronization.
2. API authenticates the session, checks Origin/CSRF, validates UUID/name/type, limits actual body bytes, and verifies magic bytes plus extension. No client-submitted account ID, MIME, usage, or retention timestamp is authoritative.
3. File is written to a private temporary path. An atomic account mutation reserves its full size. Concurrent reservations cannot exceed the shared quota.
4. File is renamed atomically into the account/generation namespace, then marked ready. The response acknowledges its stable ID, hash, size and workspace generation; the client validates that receipt before marking the file synced. Manifests and delivery check the actual file size and checksum. Failed writes roll back the reservation. Missing/corrupt files can be repaired with identical original bytes; different bytes require a new ID. Active reservations return a temporary error, and matching abandoned reservations become retryable after 60 seconds.
5. Cleanup rotates expired generations and clears metadata first, then removes their files. Orphan collection handles crash remnants and pending reservations after a grace period. No public filesystem alias exists.

Uploads are immutable by ID in cloud storage. Replacing an already synchronized file assigns a fresh immutable ID and moves references in that local project; other cloud projects keep their original media. Re-uploading a missing original retains its stable reference. A file shared by duplicated project manifests is retained when another referencing cloud project remains. Removing a synchronized file explicitly can produce placeholders in any referencing project; it never deletes local blobs.

## Preview and custom code

Visual settings are escaped and validated. The only raw HTML/CSS/JS is the explicitly selected advanced source. The preview iframe uses **`sandbox="allow-scripts"` without `allow-same-origin`**, giving it an opaque origin. Its CSP blocks API/network fetches, forms, and base changes. Media/fonts use in-document data URLs. Supported external media frames are restricted to YouTube's privacy embed host and Spotify. Builder CSP also constrains source loading.

The parent accepts only bounded text error reports from the current iframe's WindowProxy and null origin. Messages cannot mutate projects, trigger API calls, or reveal credentials. The sandbox disallows top navigation and popups. The exported website is intentionally unrestricted source owned by its author; preview navigation/network restrictions are documented and do not add callbacks or hidden restrictions to exports.

The iframe is a browser isolation boundary, not an operating-system resource quota. User-authored infinite loops can still make a tab unresponsive. Close/reopen the tab and reset source if necessary. Deploy a separate origin for untrusted public previews if adding public sharing later. There is no public sharing endpoint in this application.

## Import trust boundary

The ZIP is untrusted. Entries must have safe relative paths with no dot segments, hidden files, drive prefixes, backslashes, nulls, or duplicates. Streaming decompression checks both advertised and actual lengths, total bytes, per-entry bytes, and file count. A validated versioned project manifest determines which asset files may be restored. Magic bytes, extension, size, and MIME must match. Imports never execute archive HTML/JS/server files in the builder origin, and always get a fresh project ID.

## Authentication and data minimization

Discord is the only identity provider; there is no password database. Scopes are `identify` only. Random OAuth state is signed in a short-lived HttpOnly cookie and checked before token exchange. Access/refresh tokens are not persisted. Renewed authorization updates the existing display name and a validated optional Discord avatar hash in the account CAS mutation. The authenticated response constructs an allowlisted Discord CDN URL; no separate image bytes are stored. Existing sessions without this optional field use a neutral fallback. Sessions have fixed expiry, cryptographic random tokens, hashes in MongoDB, and CSRF tokens. Account identifiers come from sessions rather than input. API responses do not expose another account's data. Production rejects HTTP APP_URLs and missing/short secrets.

Cloud workspaces expire on reads and on worker scans. Generation tokens stop stale clients from recreating expired workspaces. CAS revision checks preserve conflicting cloud content. Local copies are never deleted by cloud APIs. A deliberate user request is required to activate extended protection or transition in its final window; background `/me` requests do not do either.

No advertising, analytics, fingerprinting, mandatory branding, or external platform dependencies are embedded in base exports. Optional user-added remote links/embeds/code are documented. Hosting provider/Discord logs and operator backups are governed by their policies. See BACKUPS.md for deletion semantics.

Preview media is read per file from one IndexedDB snapshot. Component-scoped caches reuse data URLs only for matching asset hashes, sizes and MIME types. Native FileReader work is aborted when superseded; failed files retry independently without discarding readable media or changing cached original bytes. See [MEDIA_LOADING.md](MEDIA_LOADING.md).

## Private browser preview URLs

The private preview entrypoint authenticates the session and checks an account-bound, expiring grant before serving its no-store application shell. An authorized API check and matching IndexedDB permission precede local project/media reads. Only grant metadata is kept server-side; project bytes remain local unless independently opted into cloud saving. The viewer reuses the opaque-origin preview sandbox and rechecks access on focus, account changes and every 15 seconds. Offline access fails closed. Preview URLs are excluded from service-worker navigation fallback and proxied to the API in development. See [PRIVATE_PREVIEW.md](PRIVATE_PREVIEW.md).

## Automatic saving and revisions

Local content and its pending sync entry commit together in IndexedDB v2. Local revisions count persisted meaningful content changes, excluding device/cloud metadata and timestamps. Stable, sorted content serialization is shared by browser and API. The outbox records a mutation ID, target revision/hash, retry state, and renewable cross-tab lease. Requests time out in 30 seconds; leases expire after 45 seconds and renew between requests. Network failures back off up to 60 seconds, reconnect/focus wakes the queue, and page exit releases owned leases where the browser permits. A crashed page may leave a lease until expiry. Session/network failures retry; permanent request errors and conflicting writes have explicit recovery controls. Quota overflow stays local, and eligible files are reconsidered automatically when space is available.

Server writes compare meaningful content before revision checks and keep a bounded receipt history for save retries. Duplicate or unchanged saves never advance the server revision or retention clock. Acknowledgements merge cloud metadata into the current local version without replacing newer content. Cloud pulls reject stale revisions and commit configuration with a local-content guard before independently hydrating files. The project response includes a fresh, authorized asset manifest, so downloads never depend on an older dashboard asset list. Downloaded size/checksum must match before IndexedDB caching. Cache commits recheck workspace generation, current manifest/hash, local replacement and deletion tombstones in one transaction. Dirty/newer local drafts still receive their missing files. Missing cache rows survive reload and retry on the signed-in five-second asset reconciliation cycle; each request has a 30-second timeout. Opening clean configuration retains pending file-upload jobs. File-only writes also enqueue eligible uploads. Last acknowledged file hashes prevent automatic restoration of deliberately deleted cloud copies; explicit Sync file remains available. Jobs are filtered by workspace generation, and logout releases this tab’s leases without deleting projects or blobs. Removing cloud linkage records a device-only opt-out marker so stale editor state cannot silently recreate a deleted cloud project.

Production builds generate a monotonic, time-based build number (with a local counter for same-second builds), commit identifier, and timestamp in `build-info.json`; the compiled UI displays that build. This application build is separate from local and cloud project revisions. Waiting service-worker updates offer Save & update, which flushes the active editor before activation.

## Export and navigation boundaries

`packages/shared/src/deployment.ts` is the target registry for labels, descriptions, deployment files and empty-asset directory preservation. The dialog derives its file summary from that same registry. `createExportFiles` separates website runtime assembly from Project Backup serialization. Website paths do not expose storage UUIDs; known asset paths in custom source are remapped. The exporter does not scrub user-authored page content. Backups use the versioned project schema and original asset paths so existing validated imports still work; local/cloud transport metadata is stripped.

The editor has one active category. Panel content and mode derive from it; there is no independent workspace category to conflict with property selection. Customize, Appearance & effects, and Project management share one grouped vertical navigation and settings search. Mobile Preview/Categories/Edit switches the visible surface, while the category determines the active inspector. Disclosure preferences live in IndexedDB; the explicit returning-guest preference lives in localStorage. Project history and save state are independent of navigation.

The global header resolves the session before presenting its state-dependent actions. Navigation flushes the active draft, refreshes the dashboard list, and preserves browser history. Local/cloud-linked duplicate cards are suppressed only when the matching cloud account and project are present. Cached cloud opening requires the same workspace generation and falls back on offline/network/server failures, never on an explicit authorization rejection. Dashboard thumbnails reuse the saved renderer with an empty iframe sandbox (scripts disabled). Cloud-only previews make authenticated reads and keep generated media URLs in memory; cached projects reuse local media. See [UX_REFINEMENT.md](UX_REFINEMENT.md).

## Typed projects and static pages

Legacy schema version 1 remains unchanged and defaults to Portfolio. New typed projects and explicit expansion use schema version 2, protecting them from older clients that cannot retain new fields. `projects.ts` owns type/storage policy, page projection, safe filenames, expansion, duplication, and managed-link cleanup. Pages share the existing project document, assets, history, outbox, and export pipeline. The API rejects dropped type/page fields and unsupported reverse conversions without deleting cloud data.

`components.ts` centralizes purpose support, names, groups, defaults, properties, and rendering. Full-page components and legacy profile sections use the same renderer and validators. Shared navigation/footer are project-level instances; pages hold their own sections and metadata. Preview page messages are accepted only from the actual opaque-origin iframe, with the editor channel checked where applicable, and resolve only against the authorized project page list. Exports use normal HTML links and contain no preview bridge.

Showcase is local-only. Client opt-in, outbox creation, automatic reconciliation, direct project/file sync, project PUT, and asset POST all enforce that policy. Existing cloud documents and files remain readable; no type migration deletes or detaches them. Portfolio and From Scratch use existing quotas and retention unchanged. Asset references span pages, page metadata, hero backgrounds, and the shared logo. See [PURPOSE_BUILDERS.md](PURPOSE_BUILDERS.md) for migration and runtime verification.
