# Phase 2: experience and reliability

## Local development: observed root causes

The initial npm workspace command ran the API with `apps/api` as its working directory. `dotenv/config` therefore read that directory's `.env`, while Vite read the repository-root `.env`. A root configuration selecting `PORT=3311` and the corresponding proxy target was reproduced: the API answered on the unintended default port 3001, nothing listened on 3311, and Vite's `/api/config` returned 500. Relative filesystem/static-build paths also depended on that working directory.

A configured but unreachable MongoDB caused the old API's top-level connection to reject before HTTP startup. `concurrently -k` then stopped the frontend too. The original shutdown callback also depended on a database connection existing.

The new shared environment loader discovers the repository root, handles documented root/workspace files, resolves asset/static paths against that root, and preserves process-environment precedence. The dev supervisor explicitly uses development mode, configurable distinct ports, and a proxy derived from the API `PORT` unless `BACKEND_URL` is supplied. The API starts the guest-compatible HTTP shell immediately; cloud failure reports an unavailable status and retries every 30 seconds. Successful reconnection enables cloud operations. Production builds explicitly use production mode independently of a development `.env`.

Verified by actually running `npm run dev` with a root `.env`, port 3311, and intentionally unreachable local MongoDB: API configuration 200, Vite proxy 200, frontend 200, cloud status unavailable. `npm run doctor` also ran and identified occupied ports, database unavailability, missing Discord variable names, and writable storage without printing the test secret.

## Configuration locations

For the API, worker, maintenance tools, and development supervisor, precedence from lowest to highest is:

1. Root `.env`, `.env.MODE`, `.env.local`, `.env.MODE.local`.
2. Corresponding files under `apps/api` (API) or `apps/web` (Vite).
3. Existing process environment variables.

`npm run dev` explicitly selects development. `npm run build` explicitly selects production. The API's normal startup selects `NODE_ENV` from the process or base configuration before loading its mode-specific files. Keep shared settings in the root file; workspace overrides are optional. Restart the development command after editing environment files. `.env.example` documents supported names. Secrets have no `VITE_` prefix and are never embedded in client configuration.

`DEV_PORT` defaults to 3000; API `PORT` defaults to 3001. They must differ. `BACKEND_URL` is an optional Vite proxy override, not a browser API base URL. The frontend continues to use same-origin `/api` calls, so development needs no permissive CORS setup. `DEV_APP_URL` and `DEV_DISCORD_CALLBACK_URL` let local OAuth URLs differ from production settings. Browse the configured application hostname consistently, and register the exact callback in Discord. Production still requires HTTPS and a strong session secret.

## Application and editor

The application uses centralized near-black, charcoal, gray, white, and lavender tokens. Success indicators alone may use green. Existing saved websites retain their own colors and fonts; the application stylesheet never enters exported documents.

Persistent, searchable categories lead to profile, backgrounds, social links, buttons, card layouts, typography, animations, effects, media, footer, and source editing. Desktop panels scroll independently. Mobile retains category navigation and bottom panel tabs. Property-group expansion, panel scroll, source-language selection, and project data survive category changes. Save/export and undo/redo remain accessible, with save status and unsaved-change protection. Shortcuts include Ctrl/Cmd+S, Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z, Ctrl/Cmd+Y, and Ctrl/Cmd+D for a selected section.

Inline asset selectors accept file drops, file pickers, and existing assets, display previews/status/errors, and apply new files directly. Avatar cropping is nondestructive: position and zoom remain editable and export as CSS. Asset-library search and permanent deletion work locally. Deletion clears every avatar, banner, background, font, section, and gallery reference in the same transaction that removes the blob. Tombstones and transactional response handlers prevent stale cloud responses from recreating it. Other local projects retain independent copies. Optional cloud deletion refuses to remove copies referenced by another cloud project.

Buttons and social links support individual colors, alpha, border, size, spacing, alignment, icons/icon-only presentation, hover/entrance effects, glow, shadow, and new-tab behavior. Presets and named reusable styles are stored on-device. Sections and links can be duplicated, reset, deleted, and reordered, with keyboard alternatives to dragging. The previous 50-item and 80-section limits have been raised to broad safety bounds; cloud document byte quotas remain authoritative.

Colors accept HEX, RGB, and RGBA with opacity, recent colors, and a project palette. Background gradients support multiple stops and direction. Typography adds weight, tracking, leading, shadows, gradient names, and uploaded fonts. Card controls include height, responsive width, positioning, padding, transparency, glass blur, borders, shadows, glow, and portfolio columns.

Animation/effect choices include fade, slide, scale, blur, float, pulse, rotation, shimmer, typing, stagger, gradient motion, text gradients, floating/falling particles, starfields, cursor glow, parallax, card tilt, and hover effects. Durations, delay, easing, intensity, speed, direction, and bounded particle counts are configurable. Reduced-motion preferences disable CSS motion and pointer effects. The shared renderer includes the same vanilla CSS/JavaScript in exports.

Ten editable, original templates have actual renderer-based previews: monochrome, glass, cyber neon, animated gradient, developer, creator, photography, social icons, clean light, and blank canvas. No third-party artwork is bundled; photography placeholders are intended for the author's own images.

## Preview and exports

The preview still uses `sandbox="allow-scripts"` without `allow-same-origin`. A bounded channel protocol checks the sending window, opaque origin, and project component identifiers. It supports direct element selection and editing outlines without exposing privileged APIs. Visual edits morph keyed elements and update CSS in the existing document, preserving scroll, media state, and custom-JavaScript initialization. Source edits deliberately refresh the isolated document so changed code can run. Replay restarts animations without reloading the application.

Numeric controls retain string drafts while focused, including empty values; Enter or blur commits and clamps them. Viewport controls include mobile/tablet/laptop/desktop/ultrawide, custom dimensions, swap, fit, zoom, and fullscreen. ZIP exports have an editable, sanitized filename and explicit missing-file confirmation. Portable HTML/CSS/JS, assets, fonts, backups, and all existing cross-platform server scripts remain included.

## Verification and external requirements

Automated tests cover environment precedence and named errors, actual MongoDB authentication/quota/revision/deletion/retention behavior, transactional asset deletion, shared files, tombstones, late upload responses, templates, colors, renderer portability, filenames, and archive validation. Browser checks exercise offline guests, every category, actual preview pointer selection, stable preview documents, inline replacements/deletion/refresh, buttons, cleared numeric fields, viewport sizing, effects, custom filenames, import/export, mobile panels, and sandbox isolation. Desktop/mobile screenshots are inspected during development. The generated Node server is checked independently of the builder.

Verification results: 84 unit/integration tests and seven Chromium workflows passed, together with linting, type checking, the production build, actual development/doctor checks, and independent exported-server checks. The production dependency audit reported no vulnerabilities.

No live Discord client ID/secret or operator MongoDB service was supplied. Discord's real consent/token exchange cannot be fully verified without those credentials; OAuth state/session/revocation paths are covered by automated provider-boundary tests, and cloud behavior uses a real ephemeral MongoDB. Production deployment still requires the operator's database, OAuth application, hostname, HTTPS, and filesystem permissions. Windows and macOS startup scripts were retained and inspected, but were not executed on those operating systems in this Linux environment.

Visual previews intentionally restrict navigation and arbitrary remote dependencies according to the existing sandbox/CSP. User-authored source changes refresh that document. A script with an infinite loop can still make its own browser tab unresponsive; browser isolation is not a CPU quota. Local storage and backup limitations, configurable cloud quotas, and the seven/21/14-day retention policies are unchanged. See README.md and BACKUPS.md before operating a public instance.
