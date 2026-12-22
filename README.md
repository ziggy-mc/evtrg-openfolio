# Openfolio

**Build it. Download it. Own it.** A free, local-first website builder for personal profiles, link pages, portfolios, and landing pages. Accounts, cloud storage, and the default footer are optional. Exported sites are plain HTML, CSS, and JavaScript and work independently of this application.

See [the cloud asset synchronization fix and verification report](docs/CLOUD_ASSET_SYNC.md) for cross-device byte retrieval, automatic recovery, account isolation and backend restart tests.

See [the Phase 4 release report](docs/PHASE4.md) for clean website exports, deployment targets, Project Backups, unified navigation, and production verification. [Phase 3 notes](docs/PHASE3.md) cover automatic cloud saving and retention-safe revisions. [Phase 2 notes](docs/PHASE2.md) cover startup and environment configuration.

The public header and builder both have a visible **Dashboard** shortcut. **Open private preview** creates an account-protected URL for this browser’s latest saved draft after explicit permission. It reads local media without publishing the site or enabling cloud saving. Other accounts receive an access error. See [private preview usage and access rules](docs/PRIVATE_PREVIEW.md).

## Quick start

Requires Node.js **22 or newer** and npm. MongoDB and Discord are only needed for optional cloud features.

```sh
npm ci
npm run setup
npm run dev
```

Open **http://localhost:3000**. Choose **Start Building → Continue as Guest**, then **Create a website**. With no MongoDB URI or Discord credentials, the complete local editor, templates, imports, and exports work normally. Setup writes a private, ignored `.env`; you can also copy `.env.example`. Never commit secrets.

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm start
```

Run `npm run doctor` to check configuration, ports, MongoDB connectivity, and asset-directory access without exposing secrets.

The built application and API are served together on port **3001**. In development Vite uses `DEV_PORT` (default 3000) and proxies `/api` to the API `PORT` (default 3001). Root and optional workspace environment files are loaded consistently; see PHASE2.md for precedence. Unavailable MongoDB disables cloud operations while the guest studio keeps running. `APP_URL` is the browser-facing origin, including its port. `BACKEND_URL`, if set, controls the development proxy only. Production uses a same-origin reverse proxy, so browser requests never need cross-origin cookies or CORS.

## What is included

- Original responsive public website, templates, documentation, guest/sign-in page, dashboard, account and storage settings.
- Unlimited local projects, duplication, renaming, deletion, debounced IndexedDB autosave, persistent-storage requests, and offline production application caching.
- Dark studio with one searchable Customize / Manage navigation, inline media selection/cropping, direct preview selection, incremental preview updates, mobile panel navigation, undo/redo, draggable and keyboard-reorderable sections, profile/banners, media backgrounds, card/typography controls, animations, customizable or removable footer, and click-to-enter screen.
- Text, links/social presets, images, buttons, dividers, galleries, portfolios, skills, contact information, YouTube/Spotify embeds, custom cards, and user-controlled audio players.
- Lazy-loaded syntax-highlighted HTML/CSS/JavaScript editor, parser diagnostics, runtime errors in the preview, and undo/reset controls.
- One renderer for sandboxed previews and standalone exports; desktop/laptop/tablet/mobile/custom preview dimensions and fullscreen mode.
- Client-side ZIP generation and validated backup imports with stable asset IDs, relative exported paths, optional Node server, cross-platform scripts, Dockerfile, and PM2 configuration.
- Optional Discord `identify` authentication, expiring MongoDB sessions, explicit cloud consent, cross-device retrieval, optimistic revisions, local conflict copies, hybrid asset synchronization and missing-file placeholders.
- Atomic per-account cloud quotas, private filesystem assets, normal and extended retention, stale-client generation protection, account deletion, and a resumable cleanup worker.

## Choose what to build

**Create a website** opens an explicit creation dialog with a project name and three starting points:

| Type         | Editing experience                                                                                                     | Storage                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Portfolio    | Personal profile, social links, skills, experience, projects, galleries, music, and personal effects                   | Local or optional cloud |
| Showcase     | Heroes, features, products, galleries, about/team/FAQ/testimonials/contact, shared navigation/footer, and static pages | **Local only**          |
| From Scratch | A genuinely blank page with the combined component library and multi-page tools                                        | Local or optional cloud |

Showcase displays a storage disclaimer, and cloud writes are blocked in both the UI and API. Its customization, backup, import, export, and deployment tools remain available. Existing cloud copies are preserved. Documentation actions open onboarding or the dashboard and never create projects automatically.

All types export readable vanilla HTML/CSS/JavaScript. Multi-page sites contain real HTML files and work independently on ordinary static hosts, Vercel, Render, Node/PM2, and Docker. Shared navigation/footer and page-specific metadata stay editable. Existing version-1 projects/backups remain supported as Portfolio; new typed projects use version 2 so older editors cannot silently strip their pages.

See [purpose-specific builders, architecture, and verification](docs/PURPOSE_BUILDERS.md).

## Navigation and everyday editing

Start Building offers **Stay Local** and **Bring It Along**, with the same creative tools. Returning guests see Dashboard and direct Discord Sign In; signed-in users get an avatar menu for Account Settings and Log Out. The guest choice is a local browser preference. Navigation saves the active local draft before leaving the editor.

Editor categories use grouped vertical navigation on desktop and a Categories list on tablet/phone. Advanced settings expand when needed, and settings search opens the relevant control. Dashboard cards show actual saved previews, storage status, and a prominent Open Editor action, with export, backup, and management actions in a compact menu. Cached cloud projects remain available during temporary network failures.

See the [UI refinement and verification report](docs/UX_REFINEMENT.md) for the reviewed journeys and remaining limitations.

## Discord and MongoDB

1. Run MongoDB 7 or newer locally, on a private network, or using the included Compose configuration. A single server suffices; transactions and a replica set are not needed because quota and revision updates share one atomic account document.
2. Set `MONGODB_URI` and `MONGODB_DATABASE`. The application creates its session TTL and retention indexes at startup. Protect MongoDB with authentication and network isolation when it is outside the Compose private network. Do not expose port 27017 publicly.
3. Create an application at the [Discord Developer Portal](https://discord.com/developers/applications). Under OAuth2, add the exact `DISCORD_CALLBACK_URL`, e.g. `https://builder.example.com/api/auth/discord/callback`. Copy the client ID and secret into `.env`.
4. Set `APP_URL=https://builder.example.com`, set `NODE_ENV=production`, and generate a unique `SESSION_SECRET` of at least 32 characters (`npm run setup` does this). Run behind HTTPS. Set `TRUST_PROXY` to the exact trusted proxy hop count; normally 1 for a single local reverse proxy.

Only `identify` is requested. No email, guilds, friends, connections, or messages are requested. Access/refresh tokens are never stored. The authorized name and avatar reference refresh on renewed authentication; the browser displays the CDN image without storing a separate image copy. A neutral avatar is used when unavailable. Token revocation is attempted immediately after retrieving the Discord identity. OAuth uses a signed, HttpOnly, short-lived state cookie; sessions use cryptographically random tokens with only hashes in MongoDB. Production session cookies are Secure, HttpOnly, SameSite=Lax, and `__Host-` prefixed. State-changing requests require both the configured Origin and a per-session CSRF token. Session lifetime is fixed, not extended by polling.

## Local and cloud storage

All guest project creation, editing, uploads, previews, backup imports, and exports happen in the browser. Guest media is never transmitted to the backend. Project documents, blobs, asset status, and preferences are stored in IndexedDB. Project thumbnail cards derive from the saved document, so previews remain available offline without another stored image copy.

Browser storage is **not a backup**. Clearing browser data, private browsing, eviction, device loss, or changing the site origin may remove or hide projects. The dashboard explains this. Download regular ZIP backups. The production service worker precaches the application and lazy editor chunks after a successful first online load; wait for caching before going offline. Development mode has no offline guarantee.

Cloud storage is opt-in even after signing in. Choose **Enable cloud saving** once in a project, accept the retention notice, and choose which files may synchronize in the Assets workspace. Ordinary edits and eligible uploads then sync automatically from a durable local queue, including after reconnecting or refreshing. “Allow cloud sync” controls each file, and “Sync new files to cloud” controls new uploads. Disabling sync preserves existing cloud copies until explicitly removed in storage settings. Existing local projects are never silently uploaded. Defaults:

| Setting                                | Default             | Environment variable      |
| -------------------------------------- | ------------------- | ------------------------- |
| Cloud projects per account             | 3                   | `CLOUD_PROJECT_LIMIT`     |
| Shared asset bytes per account         | 10,485,760 (10 MiB) | `CLOUD_ASSET_BYTES`       |
| Configuration/source bytes per project | 1,048,576           | `CLOUD_PROJECT_BYTES`     |
| Normal retention                       | 7 days              | `RETENTION_DAYS`          |
| Extended protection                    | 21 days             | `EXTENDED_RETENTION_DAYS` |
| Cooldown after protection              | 14 days             | `RETENTION_COOLDOWN_DAYS` |

Files are saved locally first. Files that do not fit remain local, with a one-time notification and persistent status indicators. Each file is uploaded whole or kept local; the configuration can sync while oversized or opted-out files remain on the device. Removing a cloud file never removes its local copy. Free quota can be used by manually syncing a local file. The server verifies file signatures, extensions, ownership, actual byte counts, and aggregate quota independently of client assertions. SVG/HTML and executable uploads are deliberately excluded. Cloud uploads are bounded buffers (default maximum 10 MiB); file delivery streams from disk.

Projects pulled on another device keep every media reference. Permanent project-asset deletion clears references and records a tombstone, and late network responses cannot restore its local blob. Other projects keep their own copies. Local-only media appears as unavailable with an explanation and a re-upload control. Opening a cloud project loads its latest authorized configuration and retrieves checksum-verified files using the project’s fresh asset manifest. Missing downloads retry automatically while signed in; export tries retrieval again before requiring acknowledgement of any unavailable files. The server verifies actual bytes, and recoverable missing/corrupt files are restored from an authorized original cache. Deliberately removed cloud files are not automatically re-uploaded. Unsent local edits based on the current cloud revision stay in the editor. Genuine divergences preserve a separate local recovery copy before opening the cloud version; ordinary opens do not create copies. Revision conflicts never overwrite newer cloud content. Pending work, bounded retries, and tab leases live in IndexedDB; credentials stay in the session. Save details show local/cloud revisions, pending work, local-only/missing files, quota, and the application build. On mobile, open Project actions → Project information for these details. An unavailable or expired cloud workspace does not prevent local editing or exports.

Cloud saving resumes when a suspended tab becomes visible, returns from the browser cache, or reconnects. Interrupted requests release their leases and retry with fresh session details; an idle database connection is reopened without clearing projects or queued changes. A wall-clock watchdog also recovers after desktop sleep without a browser lifecycle event. An expired login shows a sign-in action while retaining local changes, which resume saving after signing back into the same workspace. Revision conflicts still require explicit reconciliation.

Cloud saves use server revisions and workspace generation IDs. Expiry rotates the generation; a stale client cannot recreate deleted content. After expiry, deliberately create a new local copy and authorize saving it to the new workspace. No automatic cloud resurrection occurs.

First-open preview media reads recover automatically from transient file-read errors while preserving readable images and original files. See [media loading and recovery verification](docs/MEDIA_LOADING.md).

The dedicated mobile editor, landscape layout, preview sizing fixes and visual testing results are documented in [mobile editor verification](docs/MOBILE_EDITOR.md). Local preview buttons open web links in separate tabs; see [preview link behavior](docs/PREVIEW_LINKS.md).

## Retention

The server clock is authoritative. All stored timestamps are UTC; the UI displays local time and exact expiration/eligibility dates.

- Meaningful content, layout, code, section, project, or asset changes reset normal expiry to seven days later.
- Ordinary sign-ins, views, downloads, previews, polling, and unchanged autosaves do not reset it. Timestamp-only autosaves do not count.
- Extended Retention fixes protection at exactly 21 days after activation. Edits and early sign-ins do not restart it.
- A deliberate login or dashboard return during the final 72 hours schedules expiry **seven days after the existing protection ends**, once. Repeated returns do not extend it again.
- Without that return, data expires at the end of protection. Reactivation is allowed exactly 35 days after the previous activation (21 + 14), even if individual projects were removed. Cooldown metadata lives on the server.
- Reads expire workspaces before returning data. Asset URLs require a valid session and live workspace, so expired files are inaccessible before disk cleanup runs.
- Expiry clears active cloud projects/assets and rotates the workspace generation. Local data and downloaded backups are untouched. Minimal identity/cooldown metadata remains until account deletion.

The built-in worker runs every 15 minutes by default. `npm run worker` can run it separately; set `CLEANUP_IN_API=false` in that configuration. Interrupted deletions leave inaccessible old-generation files for an idempotent orphan scan. Unreferenced temporary/pending files are collected after a one-hour grace period. Run `npm run admin -- cleanup` manually if needed.

## Export Website and Download Project Backup

**Export Website** creates deployable HTML/CSS/JavaScript and runtime assets. It contains no project.json, account/cloud/revision/retention state, editor document, or builder asset-storage metadata. Public asset paths use ordinary export filenames. Titles, favicon, Open Graph/Twitter tags, custom source, animations, images, video, and fonts remain part of the website. A visual-only export omits unused uploads; advanced-source projects retain available files that custom code might reference.

Every website export uses the same dialog, with a clean editable ZIP filename, deployment platform (default **None**), explanation, and live included-file summary. Choosing a platform does not change the project or its revisions.

| Platform                    | Files added to the static website                                                             |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| None                        | None: index.html, css/, js/, assets/ only                                                     |
| Vercel                      | vercel.json with the exact vanilla static build command                                       |
| Render                      | render.yaml for a static-site Blueprint                                                       |
| Self-hosted (Node.js + PM2) | server.js, package.json, ecosystem.config.cjs, Windows/Linux/macOS startup scripts, README.md |
| Docker                      | server.js, package.json, Dockerfile, .dockerignore, README.md                                 |

The root has no enclosing project directory. Runtime directories are explicit ZIP entries. Asset-free Vercel, Render and Docker exports include an empty assets/.gitkeep so Git preserves the folder required by their build instructions. None exports contain no deployment helpers. See [deployment instructions](docs/DEPLOYMENT.md#deploy-an-exported-website) for each option.

**Download Project Backup** is separate and available in the editor, local dashboard, and cloud project actions for guests and signed-in users. It contains project.json, original available assets, a backup format manifest, and restore instructions. Device/cloud transport state is omitted. Importing a Project Backup creates a new local project and restores editable configuration and custom source; website-only exports cannot be reimported. Older combined website/project archives remain compatible.

Both actions flush the latest local edits and work without cloud success. Missing required files need explicit acknowledgement; backups retain missing media references. Browser storage is not a backup, so keep regular Project Backups privately.

Website settings control the entrance screen and save information. Metadata & embeds provides profile-based title/description/social-image defaults, overrides, theme color, final public URL, card type, and automatic/custom/disabled favicons. Set the final deployment URL for absolute crawler image URLs. Image favicons export as static PNGs without altering original animations; missing sources use a generated SVG fallback.

Backgrounds support Cover (default), Contain, and Stretch, with Fixed or Scroll behavior. Preview and export share the same renderer. Optional links, YouTube/Spotify embeds, and dependencies deliberately added in custom code still need their services.

Imports validate schema versions, paths, duplicate entries, file signatures, and compressed/decompressed limits: 128 MiB aggregate, 100 MiB per file, 500 entries, and 16 MiB for project.json. Keep backups within these limits for reimport. Schema version 1 remains supported. New typed projects and multi-page backups use project schema version 2 and require this updated builder; the ZIP backup format remains compatible with existing imports.

## Deployment and operations

See [deployment](docs/DEPLOYMENT.md), [architecture/security](docs/ARCHITECTURE.md), and [backup/deletion](docs/BACKUPS.md). PM2, Docker Compose, Nginx, Apache, Cloudflare Tunnel, health checks, and maintenance commands are documented there.

Branding defaults are centralized in `packages/shared/src/branding.ts`; `APP_NAME` can override the instance title/header. Change the central object for the default generated footer and public copy.

## Verification and external requirements

`npm test` includes retention boundary tests, actual ephemeral MongoDB integration tests, rendering/schema checks, and archive safety tests. MongoDB Memory Server downloads a test-only MongoDB binary on first run. `npm run test:e2e` checks the production build in headless Chromium, including local persistence, media export/reimport, offline editing, mobile panels, and custom-code isolation. Set `CHROMIUM_PATH` to an installed Chromium binary; without it Playwright uses its installed browser (`npx playwright install chromium`). Run `npm run build` before the browser suite.

A real Discord application, MongoDB, operator-selected public domain, and HTTPS are external deployment configuration. No production credentials are included. Discord’s live authorization requires those credentials; automated tests cover the local OAuth security boundary. This is a self-hosted service supplied **as-is and as available**, without an uptime or service-level guarantee.
