# Dashboard access and private browser previews

**Dashboard** is a visible button in the public header on desktop and mobile, and a labeled button in the builder header. Builder navigation saves the latest draft before returning. On narrow screens the header actions wrap, and the Dashboard touch target remains at least 44 pixels tall.

## Open a project outside the editor

1. Sign in, open a local or cloud-linked project, then choose **Open private preview** in the builder header.
2. Choose **Allow local preview**. This saves the current draft and asks the server for an account-bound permission record.
3. Open **Open preview in new tab**, or select the displayed private URL. The full-window preview reads the latest configuration and actual media from this browser’s IndexedDB, using the existing renderer in an opaque-origin sandbox. Saved edits update the separate tab automatically.
4. Reopen the same dialog to **Revoke preview access**. Permission otherwise expires after the configured session duration (`SESSION_DAYS`, seven days by default). You can authorize it again.

This works without enabling cloud saving. Preview permission never uploads the project configuration, source, thumbnails or media, consumes no cloud asset quota, and does not extend cloud workspace retention. The server stores only a random preview ID, owning account ID, local project ID and expiry in `privatePreviews`. Up to 30 active permissions per account are supported; existing valid permissions are reused. Expired records have a MongoDB TTL index, and deleting an account deletes its permissions.

## Access rules

- `/preview/:id` checks the server session and the permission owner before serving the application. Signed-out requests return **401**; another account, a revoked grant or an expired grant returns **403**. Error pages reveal no project contents. Preview HTML and permission responses use `Cache-Control: no-store`.
- The preview then checks `/api/previews/:id` before reading local project data. An IndexedDB permission must also match that URL and project. Even the same account in a fresh browser receives an error until a preview is explicitly allowed in that browser; local files are not present there automatically.
- The link is not a public site or a sharing mechanism. Sending it to someone signed into another account returns an error. Export Website remains the route for hosting a public website.
- Authentication is rechecked on focus, account-change notifications and every 15 seconds. Logout/revocation in another application tab removes the rendered page. Offline detection also clears it; a network connection is required to verify access. Remote session revocation is detected on the next check. Already viewed/downloaded data cannot be recalled from a person's browser.
- The project runs in `sandbox="allow-scripts"` without same-origin privileges, matching the editor’s preview isolation. Custom code cannot read the builder’s IndexedDB, sessions or application DOM. Existing preview limits on forms, network access and popups remain in place.
- The service worker excludes `/preview` from navigation fallback. Development proxies preview routes to the API as well as `/api`, so authentication is enforced in both development and production. Invalid preview routes do not fall through to a public application shell.
- Local project deletion leaves the URL unavailable; it does not upload or reconstruct a project. Cloud expiry never removes local files. A cloud-linked project cannot be newly authorized under a different account without an explicit local detachment.

## Verification

The new browser journeys cover Dashboard access at 320, 390, 768, 1024 and 1440 pixels; builder actions stay inside the viewport. A real session in isolated test MongoDB authorizes a local-only project, and its latest draft and image render at the private URL without any cloud project/asset records. Other accounts and signed-out contexts receive HTTP errors; a fresh context with the same account lacks local permission and cannot render the site. Cross-tab edits, revocation, logout, sign-in restoration and offline/online transitions are exercised.

API regressions cover permission metadata only, CSRF, ownership, no-store responses, reuse, expiry, revocation and account deletion. Existing export and sync workflows additionally caught two timing races: concurrent project hydration now shares one in-flight cache operation, and switching source-code tabs remounts its CodeMirror document so HTML cannot carry into JavaScript.

Tests use ordinary application sessions seeded only in test MongoDB. Live Discord authorization and physical mobile devices require the operator’s credentials/hardware and were not exercised.

Validation: `npm test` passed **119 tests**, and `CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e -- --workers=2` passed **21 browser workflows**. Build, TypeScript checks, lint and formatting passed. The production dependency audit reported zero vulnerabilities.
