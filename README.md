# Openfolio

**Build it. Download it. Own it.** A free, local-first website builder for personal profiles, link pages, portfolios, and landing pages. Accounts, cloud storage, and the default footer are optional. Exported sites are plain HTML, CSS, and JavaScript and work independently of this application.

See [the Phase 3 release report](docs/PHASE3.md) for automatic cloud saving, exports, metadata, mobile fixes, tested journeys, and verification limits. [Phase 2 notes](docs/PHASE2.md) cover startup and environment configuration.

## Quick start

Requires Node.js **22 or newer** and npm. MongoDB and Discord are only needed for optional cloud features.

```sh
npm ci
npm run setup
npm run dev
```

Open **http://localhost:3000**. Choose **Continue as Guest**. With no MongoDB URI or Discord credentials, the complete local editor, templates, imports, and exports work normally. Setup writes a private, ignored `.env`; you can also copy `.env.example`. Never commit secrets.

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
- Dark studio with persistent searchable categories, inline media selection/cropping, direct preview selection, incremental preview updates, mobile panel navigation, undo/redo, draggable and keyboard-reorderable sections, profile/banners, media backgrounds, card/typography controls, animations, customizable or removable footer, and click-to-enter screen.
- Text, links/social presets, images, buttons, dividers, galleries, portfolios, skills, contact information, YouTube/Spotify embeds, custom cards, and user-controlled audio players.
- Lazy-loaded syntax-highlighted HTML/CSS/JavaScript editor, parser diagnostics, runtime errors in the preview, and undo/reset controls.
- One renderer for sandboxed previews and standalone exports; desktop/laptop/tablet/mobile/custom preview dimensions and fullscreen mode.
- Client-side ZIP generation and validated backup imports with stable asset IDs, relative exported paths, optional Node server, cross-platform scripts, Dockerfile, and PM2 configuration.
- Optional Discord `identify` authentication, expiring MongoDB sessions, explicit cloud consent, cross-device retrieval, optimistic revisions, local conflict copies, hybrid asset synchronization and missing-file placeholders.
- Atomic per-account cloud quotas, private filesystem assets, normal and extended retention, stale-client generation protection, account deletion, and a resumable cleanup worker.

## Discord and MongoDB

1. Run MongoDB 7 or newer locally, on a private network, or using the included Compose configuration. A single server suffices; transactions and a replica set are not needed because quota and revision updates share one atomic account document.
2. Set `MONGODB_URI` and `MONGODB_DATABASE`. The application creates its session TTL and retention indexes at startup. Protect MongoDB with authentication and network isolation when it is outside the Compose private network. Do not expose port 27017 publicly.
3. Create an application at the [Discord Developer Portal](https://discord.com/developers/applications). Under OAuth2, add the exact `DISCORD_CALLBACK_URL`, e.g. `https://builder.example.com/api/auth/discord/callback`. Copy the client ID and secret into `.env`.
4. Set `APP_URL=https://builder.example.com`, set `NODE_ENV=production`, and generate a unique `SESSION_SECRET` of at least 32 characters (`npm run setup` does this). Run behind HTTPS. Set `TRUST_PROXY` to the exact trusted proxy hop count; normally 1 for a single local reverse proxy.

Only `identify` is requested. No email, guilds, friends, connections, or messages are requested. Access/refresh tokens are never stored. Token revocation is attempted immediately after retrieving the Discord identity. OAuth uses a signed, HttpOnly, short-lived state cookie; sessions use cryptographically random tokens with only hashes in MongoDB. Production session cookies are Secure, HttpOnly, SameSite=Lax, and `__Host-` prefixed. State-changing requests require both the configured Origin and a per-session CSRF token. Session lifetime is fixed, not extended by polling.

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

Projects pulled on another device keep every media reference. Permanent project-asset deletion clears references and records a tombstone, and late network responses cannot restore its local blob. Other projects keep their own copies. Local-only media appears as unavailable with an explanation and a re-upload control. Opening a cloud project loads its latest authorized configuration and available assets directly. Unsent local edits based on the current cloud revision stay in the editor. Genuine divergences preserve a separate local recovery copy before opening the cloud version; ordinary opens do not create copies. Revision conflicts never overwrite newer cloud content. Pending work, bounded retries, and tab leases live in IndexedDB; credentials stay in the session. The compact save status shows local/cloud revisions, pending work, local-only/missing files, quota, and the application build. An unavailable or expired cloud workspace does not prevent local editing or exports.

Cloud saves use server revisions and workspace generation IDs. Expiry rotates the generation; a stale client cannot recreate deleted content. After expiry, deliberately create a new local copy and authorize saving it to the new workspace. No automatic cloud resurrection occurs.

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

## Export and self-hosting

The **Export website** ZIP includes `index.html`, `css/style.css`, `js/script.js`, every available asset under `assets/`, `project.json`, a dependency-free `server.js`, `package.json`, `ecosystem.config.cjs`, Linux/macOS/Windows startup scripts, a Dockerfile, and instructions.

**Download backup** creates a separate editable archive containing project settings, custom source, and original available assets. It is reimportable but intentionally has no ready-to-host HTML. Both export modes flush current local edits and work without cloud success. Missing files require an explicit acknowledgement.

Website settings provide profile-based title/description/social-image defaults, overrides, a social-card preview, theme color, public deployment URL, card type, and automatic/custom/disabled favicons. Exports write static Open Graph/Twitter tags into the head and derive a static PNG favicon from uploaded image sources while preserving original media. Set the final public deployment URL for absolute social-image URLs; relative images cannot reliably be discovered by external crawlers.

Backgrounds support **Cover**, **Contain**, and **Stretch**, plus **Fixed** or **Scroll** behavior. Cover is the default. Contain intentionally exposes the selected base color around media. Preview and export share the same sizing and event-driven viewport measurements.

Upload the static files to GitHub Pages, Nginx, Apache, or any ordinary static host. No Node.js, PM2, framework, account, or builder server is required. The optional Node server defaults to **127.0.0.1:3000**. Set `PORT` to change its port; set `HOST=0.0.0.0` deliberately to expose it. Use HTTPS and a reverse proxy publicly. Linux/macOS: `sh start-linux.sh` / `sh start-macos.sh`; Windows: double-click `start-windows.bat`. All scripts check for Node.js 22+.

Missing assets are identified before export; users must explicitly accept an incomplete archive. References stay in `project.json`. Importing an archive creates a new local project and restores all available assets. Imports reject unknown schema versions, unsafe or duplicate paths, excessive file counts, signature mismatches, and excessive compressed/decompressed sizes (128 MiB aggregate, 100 MiB per file, 500 entries). Streaming decompression input limits transient allocations. Individual project.json files are limited to 16 MiB. Standalone exports may exceed the import size budget; keep media within 128 MiB total when you need a reimportable backup. A future schema migration belongs in `migrateProject`; version 1 is currently the only supported version.

The generated base site has no analytics, mandatory branding, API URLs, blob URLs, or platform callbacks. YouTube/Spotify embeds, social destinations, and remote dependencies deliberately added in custom code still depend on those third parties. Do not add a remote dependency if you need a completely offline site.

## Deployment and operations

See [deployment](docs/DEPLOYMENT.md), [architecture/security](docs/ARCHITECTURE.md), and [backup/deletion](docs/BACKUPS.md). PM2, Docker Compose, Nginx, Apache, Cloudflare Tunnel, health checks, and maintenance commands are documented there.

Branding defaults are centralized in `packages/shared/src/branding.ts`; `APP_NAME` can override the instance title/header. Change the central object for the default generated footer and public copy.

## Verification and external requirements

`npm test` includes retention boundary tests, actual ephemeral MongoDB integration tests, rendering/schema checks, and archive safety tests. MongoDB Memory Server downloads a test-only MongoDB binary on first run. `npm run test:e2e` checks the production build in headless Chromium, including local persistence, media export/reimport, offline editing, mobile panels, and custom-code isolation. Set `CHROMIUM_PATH` to an installed Chromium binary; without it Playwright uses its installed browser (`npx playwright install chromium`). Run `npm run build` before the browser suite.

A real Discord application, MongoDB, operator-selected public domain, and HTTPS are external deployment configuration. No production credentials are included. Discord’s live authorization requires those credentials; automated tests cover the local OAuth security boundary. This is a self-hosted service supplied **as-is and as available**, without an uptime or service-level guarantee.
