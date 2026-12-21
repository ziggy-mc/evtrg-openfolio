# Navigation and UI refinement

OpenFolio now provides consistent session-aware navigation, a quieter editor, and a dashboard organized around opening and managing websites. Local creation and every existing customization feature remain available without an account.

## Navigation and onboarding

- New visitors see Start Building and public links. Start Building opens two equally capable choices: **Stay Local** and **Bring It Along**.
- Continue as Guest remembers the choice in this browser. Returning guests see Dashboard and a Sign In link directly to Discord authorization. Existing local projects also establish the returning-guest state.
- Signed-in users see Dashboard and an avatar menu containing Account Settings and Log Out. A stable session-loading placeholder prevents the header briefly showing the wrong actions.
- The editor separates its compact global header (Home, account/sign-in, Docs) from project controls (Dashboard, save status, private preview, backup, export).
- Internal navigation flushes the active local draft. Browser back/forward refresh the project list without dropping unsaved edits. Already signed-in users and returning guests bypass repeated onboarding.
- Onboarding explains local storage and standalone exports, optional 10 MB/three-project cloud storage, automatic synchronization, and deletion after seven days of editing inactivity unless Extended Retention applies. Actual instance limits still come from server configuration.

Discord identity handling requests only the existing `identify` scope. The account keeps the authorized avatar hash alongside the existing identifier and display name; the browser references Discord's CDN directly with no referrer. The application does not save separate avatar image bytes. Renewed authentication updates the name and reference atomically. Session refreshes on focus/reconnect retrieve the latest authorized account information without retaining provider credentials. Missing or failed images use a neutral icon.

## Editor organization

The desktop editor has a persistent vertical sidebar, live preview, and one active inspector. It no longer requires horizontal category scrolling.

| Group                | Categories                                                               |
| -------------------- | ------------------------------------------------------------------------ |
| Customize            | Overview, Profile, Background, Social links, Buttons, Layout, Typography |
| Appearance & effects | Animations, Effects, Footer                                              |
| Project management   | Sections, Assets, Website settings, Metadata & embeds, Source code       |

Groups can collapse. The selected category has an icon, readable label, and explicit selected state. On tablet and phone widths, Categories opens a vertical list; All categories returns from the inspector. Preview and Edit remain available in the bottom navigation, with export and backup in the project toolbar.

Profile picture, display name, and biography appear first. Additional profile information, picture/banner cropping, background effects, advanced card appearance, and animation timing use descriptive disclosures. Existing controls and ranges remain available. Expanded preferences persist across category changes and reloads; panel scroll positions survive category switches. Settings search opens the relevant category and advanced section and focuses the matching control.

## Dashboard and interaction consistency

Project cards show the saved website using the existing renderer and actual available media. Thumbnail iframes disable scripts and remain outside the keyboard sequence. They do not execute custom code or create another stored image copy. Cached cloud projects use their local document and files; cloud-only previews use authorized read-only requests and do not import the project into local storage.

Cards prioritize Open Editor and place Rename, Duplicate, Export Website, Download Project Backup, and Delete in a compact menu. Local and cloud storage, last-edited dates, and device availability are explicit. A cloud-linked project appears once while its account is available. Storage/quota information is compact, with retention and account storage management still accessible.

The existing dark palette is preserved. Menus, fields, buttons, disclosure headings, focus states, and touch targets are consistent. Menus support arrow keys, Home/End, Escape, and outside dismissal. Action labels include their visible text; skip links reach focusable main content. Reduced-motion preferences are respected.

## Additional issues found and fixed

| Problem                                                                    | Effect                                                        | Resolution                                                                                                                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| A cloud project and its cached local copy appeared as separate projects    | Users had two competing entry points for the same work        | Display one cloud card with device availability; retain separate recovery/local-only projects                                 |
| Opening a cached cloud project required a successful network read          | A temporary outage blocked locally available work             | Open the matching cached generation offline or after a network/server failure; authentication/conflict errors remain explicit |
| A temporary account request failure cleared a known signed-in state        | Navigation changed during brief outages                       | Clear the account on an authentication rejection, preserving it during transient failures                                     |
| Mobile category-list CSS also displayed the inspector                      | The selector felt like two screens combined                   | Show one mobile surface at a time and provide an explicit return to Categories                                                |
| Generic disclosure styles added extra markers and padding to action menus  | Menus looked inconsistent and oversized                       | Give action menus dedicated trigger and popup styling                                                                         |
| Empty local groups and a large empty project tile repeated the create task | Empty space competed with the primary action                  | Hide empty local groups when cloud projects exist; use one clear create action and a compact explanatory empty state          |
| Tablet view controls inherited phone-only layout rules                     | Controls lost their fixed placement and readable icon spacing | Apply the complete responsive layout through tablet widths                                                                    |
| Old accessible names differed from visible project actions                 | Voice and screen-reader navigation used unexpected labels     | Include the visible action text in the accessible name                                                                        |
| Some routes had no valid skip-link destination                             | Keyboard users could not bypass repeated navigation           | Supply focusable main landmarks on public, dashboard, account, and editor routes                                              |

## Verification

The application was built and run locally. Fresh Chromium sessions walked the new-visitor, returning-guest, local editor/dashboard, and authenticated cloud/account journeys. Rendered screenshots were manually reviewed at desktop, tablet, and phone widths, including onboarding, profile settings, category lists, local/cloud cards, and account navigation. The review resulted in the mobile, menu, and duplicate-action fixes above.

Automated checks cover session loading and avatar fallback/renewal, direct sign-in routing, remembered guest/disclosure preferences, all 15 editor categories, keyboard menus, saved drafts across navigation, actual thumbnails, cloud opening across devices, and cached offline editing. Existing cloud synchronization, first-open media retries, exports, deployment targets, backups, quota, retention, conflicts, and private-preview workflows remain in the regression suite.

Final checks passed on the completed changes, including the latest upstream footer edits:

| Check                                                             | Result                                                                                                |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                                               | Passed                                                                                                |
| `npm run lint`                                                    | Passed                                                                                                |
| `npm run format:check`                                            | Passed                                                                                                |
| `npm test`                                                        | 124 tests passed across 10 files                                                                      |
| `CHROMIUM_PATH=/usr/bin/chromium npx playwright test --workers=2` | All 30 workflows passed                                                                               |
| `npm run build`                                                   | Web, API, and PWA production build passed                                                             |
| Rendered visual review                                            | 1440 px desktop, 768 px tablet, 390 px phone; additional narrow/rotation checks in existing workflows |

The build retains non-blocking dependency annotation and mixed static/dynamic import warnings. No build errors occurred. Existing upstream footer attribution and source-link edits were incorporated without conflict.

## Boundaries and remaining limitations

- Live Discord consent was not completed with a real account. Tests exercise the real local OAuth/session boundary using mocked provider responses and normal test sessions. No production authentication bypass was added.
- The shared desktop browser exposed an older app build, while access to the rebuilt workspace was blocked by the preview sign-in/network controls. Visual review therefore used fresh workspace Chromium sessions against the actual rebuilt application, with their rendered screenshots inspected directly.
- Discord avatar changes become authoritative on renewed authentication. Existing sessions cannot fetch new Discord identity data without renewed authorization because provider tokens are deliberately discarded.
- Dashboard thumbnails are representative saved-document views with scripts disabled. Interactive/custom-script behavior belongs in the editor or authorized private preview, not a dashboard card.
- Opening a previously uncached cloud project requires a network connection. A cached project remains editable locally; a private preview URL continues to require a valid online session and browser permission.

No new public hosting service, cloud-storage backend, or export format was introduced. The previously clarified “Open Folder” journey is opening a saved cloud project; first-open media loading and cross-device asset hydration remain covered.
