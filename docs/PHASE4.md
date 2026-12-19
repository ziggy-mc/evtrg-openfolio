# Phase 4 — final export and deployment refinement

Website exports and editable backups are separate. The editor uses one Customize / Manage navigation. The existing local save, automatic cloud queue, Discord/session boundaries, quotas, retention state machine, cleanup, and preview sandbox were retained.

## Export behavior

Export Website is available in the editor, local dashboard and cloud projects. The common dialog has an editable project-based filename, a deployment platform defaulting to None, a description, and an included-file summary generated from the deployment registry.

| Target                      | Deployment additions                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| None                        | None; index.html, css/, js/, assets/ only                                                                   |
| Vercel                      | vercel.json with the exact requested framework-null configuration                                           |
| Render                      | render.yaml for a static site using supported Blueprint fields                                              |
| Self-hosted (Node.js + PM2) | server.js, package.json, ecosystem.config.cjs, start-windows.bat, start-linux.sh, start-macos.sh, README.md |
| Docker                      | server.js, package.json, Dockerfile, .dockerignore, README.md                                               |

The archive has no enclosing directory. Runtime directories are explicit ZIP entries. Asset-free Vercel, Render and Docker exports include assets/.gitkeep because Git does not retain empty directories and their build commands require assets/. No unselected provider's files are included.

Regular website ZIPs contain no project.json, backup manifest, project/cloud/account/revision/retention state, editor document, or storage metadata. Generated asset paths no longer expose internal asset IDs. Runtime metadata, favicon, social image, fonts, custom source, animation/effect settings and media remain. Known asset paths in custom source are remapped. Visual-only exports omit unused uploads; advanced-source exports conservatively retain available files custom code might use. User-authored content remains the user's content; this is not a content-redaction service.

Download Project Backup is a distinct editor/dashboard/cloud action for guests and signed-in users. It includes the versioned editable project, original available assets, backup-format information and restore instructions. Cloud/device transport state is stripped. Backups reimport into a new local project. Website-only ZIPs are not reimportable; earlier combined archives remain supported. Both actions flush current local edits and work while cloud delivery is unavailable. Missing files require explicit acknowledgement.

## Navigation

The redundant Sections / Assets / Source code / Website settings bar was removed. Customize includes Overview, Profile, Background, Social links, Buttons, Layout, Typography, Animations, Effects and Footer. Manage includes Sections, Assets, Website settings, Metadata & embeds and Source code.

A single active category determines the content and panel mode; workspace state can no longer disagree with property selection. General Website settings now contains the existing entrance-screen controls and save information; Metadata & embeds retains its specific controls. Search opens the relevant category and focuses its control. Desktop keeps the component list available, while mobile uses one Preview/Edit view switch. Selecting a component opens its controls, and the Sections action returns to component management. Project history, unsaved state and pending cloud work are preserved. The removed bar gives the preview another 40 pixels of vertical space.

## Verification

Validation passed: 107 unit/API tests, 17 Chromium workflows, type checking, lint, formatting, the production build, and the production dependency audit (zero reported vulnerabilities).

- Unit/API regressions cover the original cloud/session/quota/asset/retention/cleanup behavior, plus target-specific file sets, absence of internal export identifiers/state, exact Vercel JSON, explicit runtime directories, backup reimport, unchanged revisions during export and provider switching, missing files, advanced-source asset references, metadata and favicon fallback.
- Chromium workflows cover guest uploads and customization; all five export targets; latest local edits from a cloud-linked project with failed cloud delivery; separate backup download and reimport; every consolidated category; search/focus; desktop/mobile layouts and back behavior; offline recovery; shared assets, quotas, deletion and replacements; standalone source execution; and the preview sandbox.
- Vercel's exact `mkdir -p public && cp -r index.html css js assets public/` command was executed against extracted website ZIPs. The generated public/ site loaded its title, images, animated background, favicon, custom HTML and JavaScript without builder API calls. Asset-free export verification also covers Git retaining the required asset directory. A ZIP downloaded through visible Cloud Chrome independently passed the same copy command.
- Render's generated Blueprint was checked against current official [Blueprint documentation](https://render.com/docs/blueprint-spec), [static-site documentation](https://render.com/docs/static-sites), and [JSON schema](https://render.com/schema/render.yaml.json). Schema validation passed. No unsupported static-site start command or invented config format was used.
- The Docker export was built from its extracted files, started using Node.js 22, and served the generated website and CSS byte ranges. Container inspection confirmed the unprivileged node user.
- The repository's production PM2 configuration started both API and cleanup worker against a real temporary MongoDB. Both processes were online, cloud health passed, production shell CSP/nonce behavior was present, and an expired test workspace was cleaned up. The isolated PM2 daemon/database were then removed.
- Actual development startup honored a temporary root PORT=3311 and frontend/proxy port 3002; API, frontend and proxy returned 200 while MongoDB was unavailable. Doctor and startup output did not expose the fixture secret. The temporary configuration was removed.
- The release was checked with type checking, lint, formatting, the complete production build, automated regressions and the production dependency audit. Desktop/mobile screenshots and the visible export/backup dialogs were inspected. The favicon/card selects received explicit labels after an exact-control lookup exposed an inconsistent label association.

The production build is generated from the existing Vite/TypeScript commands; no development server or debugger is included in the production page. Deployment registry additions require one target definition, without changing the export dialog or scattering provider checks through the application.

## Remaining operator setup

The repository and generated sites are ready for the documented deployment steps; this task does not provision a live public host. The builder operator still supplies the domain, HTTPS reverse proxy, unique session secret, writable private asset storage, MongoDB, Discord application credentials and matching OAuth callback. Live Discord consent and actual Vercel/Render account deployment were not performed without those credentials/accounts. OAuth state/callback/token-discard boundaries and cloud behavior remain covered by provider fixtures and real temporary MongoDB.

Windows and macOS startup scripts were retained and checked, but were not executed on those operating systems. Mobile checks use Chromium viewport emulation rather than physical iOS/Android devices. Browser storage is not a backup; continue downloading Project Backups. User-added embeds and remote custom-code dependencies still require their chosen services. The three-project/10 MiB defaults and seven/21/14-day retention policies remain unchanged.
