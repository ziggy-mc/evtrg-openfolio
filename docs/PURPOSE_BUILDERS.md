# Purpose-specific website builders

OpenFolio remains a free, account-optional, local-first builder developed under Even Trigger. The application keeps its MIT license. Exported user content and uploaded media do not automatically receive that license. No AI generation, advertising, subscriptions, or mandatory attribution were added.

## Implementation plan and precedence

The update was organized around the existing editor, IndexedDB store, synchronization queue, renderer, and ZIP exporter:

1. Introduce typed projects and static pages without rewriting legacy documents.
2. Require explicit project creation through a named, three-choice dialog. Documentation actions navigate only.
3. Enforce the requested Showcase storage exception in the UI, local queue, client sync functions, project API, and asset API.
4. Centralize component definitions/defaults/rendering and reuse the current editor shell, history, uploads, design controls, and preview sandbox.
5. Add page management, shared navigation/footer, purpose-filtered libraries, and explicit expansion to From Scratch.
6. Export readable static pages and adapt every deployment package to include all HTML files.
7. Verify migrations, storage restrictions, components, independent exports, responsive UI, and existing workflows before release.

The additional storage rules take precedence over the attached brief's original statement that every project type has the same cloud capability:

| Project type | Local editing and storage | Optional cloud sync | Export, backup, import, self-hosting |
| ------------ | ------------------------- | ------------------- | ------------------------------------ |
| Portfolio    | Yes                       | Yes                 | All supported                        |
| Showcase     | Yes                       | **Unavailable**     | All supported                        |
| From Scratch | Yes                       | Yes                 | All supported                        |

Selecting Showcase displays this exact notice:

> Showcase websites are stored locally on your device. Cloud synchronization is unavailable for this project type due to its potentially larger media storage requirements. You can still export, back up, and self-host your website without restrictions.

No cloud records are deleted or converted by this policy. Existing cloud copies remain readable. Upload attempts for a Showcase document or an already stored Showcase project's assets return `PROJECT_LOCAL_ONLY`. Local drafts and original bytes remain intact. Portfolio and From Scratch retain the existing three-project/10 MB account quotas, seven-day inactivity expiry, 21-day Extended Retention, and 14-day cooldown.

## Creation and documentation actions

Create a website and template-selection actions open a keyboard-accessible modal with distinct Portfolio, Showcase, and From Scratch previews, concise descriptions, storage availability, and a project name. Cancel/Escape creates nothing. Saving a new project requires the explicit **Create project** action.

Documentation pages now show **Start Building** for new visitors or **Open Dashboard** for returning guests and authenticated users. They never create a project. Existing session-aware navigation, avatar menus, direct guest sign-in, browser history, dashboard access, and local draft saving remain available.

## Purpose-specific tools

**Portfolio** keeps personal profile cards, avatar/banner cropping, names, biography, pronouns, personal information, social links, buttons, skills, project cards, galleries, status/badges, music, and personalized footers. It adds Experience and Education components and explicit avatar glow/border controls. Existing personal effects, card positioning/transparency/tilt, entrance screens, typography, and source editing remain available. Showcase-only features do not appear in its library.

**Showcase** starts with a full-page introduction and shared website navigation. Its editor prioritizes Components, Pages, Navigation, Background, Layout, Typography, Footer, Assets, Metadata, and Source. It does not repeat the old Overview/Sections paths or expose personal-profile-only categories.

**From Scratch** starts with a blank page: no visible profile, navigation, footer, or preinserted components. Its searchable library combines the Portfolio and Showcase components. It supports pages, shared site elements, personal design tools, custom source, and optional cloud synchronization.

Portfolio and Showcase can explicitly expand to From Scratch. The confirmation explains the layout implications and storage behavior. Content, files, design settings, custom source, and existing cloud links are preserved. No reverse conversion silently drops components.

## Shared component system

`packages/shared/src/components.ts` contains component types, display names, supported project types, searchable groups, editable properties, default factories, responsive/validation information, and the shared rendering implementation. `schema.ts` validates component configuration; the same renderer produces editor previews, protected private previews, thumbnails, and standalone exports.

| Library              | Components and behavior                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| Personal             | Profile, personal projects, skills, experience, education, uploaded music                        |
| Showcase             | Hero, feature grid, project/product presentation, about, team, FAQ, testimonials, call to action |
| Content and links    | Text, images, responsive galleries, buttons, social links, contact links, supported embeds       |
| Layout and structure | Cards, columns, dividers, spacing, shared website navigation and footer                          |

Heroes support heading, description, image, background image, centered/split/image-left layouts, alignment, and two configurable action buttons. Feature/product cards support images, icons, links, descriptions, and technology tags. Items can be added, removed, duplicated, and reordered. Galleries support responsive columns, captions, aspect ratios, ordering, and accessible enlargement dialogs.

Team members use ordinary user-supplied names, roles, descriptions, images, and links. FAQ uses native expandable details/summary controls. Testimonials start without fabricated quotes. Contact components provide email/phone/external-page links and explicitly do not pretend to send messages. Music playback starts through visible player controls, with optional looping and volume.

Advanced item/button appearance uses the existing designer. The library is searchable and grouped instead of listing every component at once. Shared layout, background, typography, and asset controls use their existing implementations.

## Pages and navigation

Showcase and From Scratch support up to 30 pages and 2,000 components across the project, within the existing configuration-size limits. The page manager supports naming, duplication, deletion, ordering, page content, and page-specific metadata. Exactly one page exports as `index.html`; other safe, unique filenames are generated from page names.

Duplicating a page gives its components/items fresh identities and remaps self-references. Deleting a page keeps original media, removes managed links to that page, and supports Undo/Redo. Deleting Home explicitly promotes another page to `index.html` after confirmation.

Shared navigation supports website name/logo, page and section targets, external URLs, link ordering, sticky positioning, background color/transparency, and an accessible mobile menu. Shared footer settings include optional attribution, appearance, website/organization name, copyright, contact details, social links, and up to six link columns.

Pages have their own title, description, social image, and optional public URL. Secondary-page titles/canonical URLs derive sensible defaults from the site. Editor and protected private previews can switch pages; preview links resolve against the current page list. Standalone websites use ordinary HTML links and readable section anchors, without an OpenFolio backend or client router.

## Source, exports, and deployment

Website export formats HTML, CSS, and JavaScript for reading in an ordinary editor. Source includes concise comments for page content, navigation, profile sections, responsive styling, interactions, and custom additions. Unsupported/incomplete custom syntax is preserved rather than silently discarded. The source editor explains each language's role beside the existing syntax feedback.

Website ZIPs contain runtime files rather than project/account/cloud metadata. Separate Project Backups retain editable configuration, original available files, pages, and custom source. Branding can be edited or removed completely.

| Target      | Single-page and multi-page behavior                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| None        | HTML pages plus shared CSS, JavaScript, and referenced assets                                                                                     |
| Vercel      | Existing single-page command preserved; multi-page command copies `*.html` and runtime directories into `public/`                                 |
| Render      | Static Blueprint plus the requested `vercel.json`; both configurations include every page, and Render ignores the unrelated Vercel file           |
| Self-hosted | Dependency-free Node server, package file, PM2 configuration, Windows/macOS/Linux launchers, and instructions; every HTML page is served directly |
| Docker      | Unprivileged Node container; multi-page Dockerfile copies every HTML file along with CSS, JS, and assets                                          |

Provider configuration was checked against the current [Render Blueprint specification](https://render.com/docs/blueprint-spec) and [Vercel project configuration documentation](https://vercel.com/docs/project-configuration). The exports do not depend on either provider.

## Migration and data preservation

Version-1 projects remain supported and are treated as Portfolio when they have no declared type. Reading/importing them does not reset their layout, original files, custom source, or meaningful content hash.

New typed projects and explicit From Scratch expansion use project schema version 2. Older builders reject that version instead of silently stripping pages. This release reads both versions; update the web application and API together. Existing version-1 backups continue to import.

The API additionally rejects saves that remove an existing project type or page structure and rejects unsupported reverse type conversions. This preserves cloud content if a stale client submits an incomplete document. Asset references/deletion checks include every page, page metadata, hero backgrounds, and the shared logo. Multi-page cloud pulls hydrate the same validated asset manifest as single-page projects.

## UX review and verification

Rendered screens were reviewed in fresh local Chromium sessions at desktop, tablet, and phone sizes. Creation, Showcase component/page controls, Portfolio expansion, mixed From Scratch projects, protected multi-page previews, and exported mobile navigation/FAQ/gallery interactions were exercised. Existing navigation and media-loading tests remain in the suite.

Issues found and resolved included duplicate paths to the same full-page controls, empty starter sections, inaccessible select labels, shared layout values not reaching full-page sections, stale preview page lists, page-deletion aliases affecting history, outdated clients being able to omit page data, and missing platform arrow glyphs (default arrows now use inline SVG).

Deployment verification covered 25 combinations: Portfolio single-page, Showcase single/multi-page, and From Scratch single/multi-page, each exported for None, Vercel, Render, Node/PM2, and Docker. Provider copy commands were executed locally; Node exports and real Docker containers served their pages and runtime assets. PM2 also served an exported multi-page site using its supplied ecosystem structure and an isolated test daemon. Docker testing exhausted the workspace once; test images/unused build cache were removed and the final container case passed on retry.

Final checks passed:

| Check                                                             | Result                                                                                             |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `npm test`                                                        | 149 tests passed across 11 files                                                                   |
| `CHROMIUM_PATH=/usr/bin/chromium npx playwright test --workers=2` | All 37 workflows passed                                                                            |
| New-builder suite after final product-action refinements          | All 7 workflows passed again                                                                       |
| `npm run typecheck`                                               | Passed                                                                                             |
| `npm run lint`                                                    | Passed                                                                                             |
| `npm run format:check`                                            | Passed                                                                                             |
| `npm run build`                                                   | Web, API, and PWA production build passed                                                          |
| Deployment matrix                                                 | 25 type/page/target combinations checked; real Node/Docker execution and separate PM2 verification |
| Visual inspection                                                 | Desktop, 768 px tablet, and 390 px phone creation/editor/export screens reviewed                   |

The production build retains non-blocking dependency annotation/mixed-import warnings and reports the optional source formatter's large lazy-loaded chunk. Export formatting is cached for offline use by the existing PWA. No build errors remain.

Remaining external boundaries: live Discord consent and real public Vercel/Render account deployments were not performed. Provider build commands/configurations and independent serving were tested locally. No Windows or macOS desktop was available to execute their launchers; their existing scripts are retained. Full new-format projects/backups require this updated builder; legacy projects/backups remain supported.
