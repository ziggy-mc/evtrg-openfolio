# Mobile editor reliability and usability

Openfolio now uses a dedicated touch workspace for windows up to 1100 CSS pixels wide, and for windows up to 600 pixels high. This applies equally to Portfolio, Showcase and From Scratch. Larger desktop windows keep their category navigation, preview and inspector together.

## Causes and fixes

- Desktop inspector selectors were more specific than the mobile hide rules. The inspector remained visible below Preview and competed for its flex height. Every workspace now has an explicit `hidden` state, with a scoped CSS rule that cannot be overridden by desktop display selectors. Hidden panels remain mounted to preserve their controls, iframe and editing state, but leave the layout and keyboard navigation.
- The old fit calculation used both width and height, accepted hidden container measurements, and assumed a fixed padding amount. A crowded or temporarily hidden workspace could force 2% zoom. Preview now measures its visible scroll container and actual computed padding. Automatic sizing uses width, with a comfortable 75% minimum and panning for wider devices. The explicit **Fit width** action can fit a deliberately selected larger viewport. Height never reduces zoom.
- Preview canvas height follows the available workspace by default, allowing the website itself to scroll. **Use exact canvas height** preserves fixed custom dimensions when needed. Custom size, fixed-height mode, fit mode and manual zoom survive reload. Preferences are read before they can be overwritten by an initial render.
- Separate global and project headers, wrapping project actions and permanent advanced preview controls consumed most of a phone screen. The touch header is one 60px row: Dashboard, project name and save status, Export, and Project actions. The menu retains private preview, backup, undo/redo, project information, builder expansion, eligible cloud saving, documentation and account navigation/logout.
- The compact preview toolbar contains a device selector, Fit width, settings and fullscreen. Page selection, interaction mode, exact dimensions, swap, zoom and replay are available in Preview settings. Settings and action menus scroll within the available viewport.
- Short, wide windows use a 56px header and a side rail for Preview / Categories / Edit. Portrait navigation occupies a reserved grid row, instead of floating over the controls. Fullscreen gives the entire editor workspace to the preview and provides an exit button and Escape handling.
- Dynamic viewport units, `visualViewport` resize/scroll events, safe-area insets and `viewport-fit=cover` account for changing browser chrome, cutouts and reduced keyboard space. Text inputs use 16px type to avoid iOS focus zoom. The main touch controls have at least 44px targets. Each customization panel has one outer scrolling region.

The public footer and new project default footer use **Eventriggers' Openfolio**. The developer brand is **Eventrigger**. Previously customized or saved project footer content is preserved.

## Visual and functional checks

The production application was started and inspected with Chromium browser-based mobile emulation, including touch contexts. Screenshots were captured for Preview, Categories and Edit across all nine required sizes and all three project types. Real iOS or Android hardware was unavailable; these checks do not claim hardware Safari validation.

Measurements compare baseline commit `66c36e5` with this change. The table records the Portfolio default preview canvas (the usable scrolling workspace below its toolbar). Short landscape windows use the side rail. Values are CSS pixels; zoom is rounded.

| Viewport   | Before: canvas height / zoom | After: canvas height / zoom |
| ---------- | ---------------------------- | --------------------------- |
| 320 × 568  | 40 / 2%                      | 404 / 78%                   |
| 375 × 667  | 85 / 2%                      | 503 / 92%                   |
| 390 × 844  | 174 / 13%                    | 680 / 96%                   |
| 430 × 932  | 218 / 19%                    | 768 / 100%                  |
| 844 × 390  | 40 / 2%                      | 286 / 100%                  |
| 932 × 430  | 40 / 2%                      | 326 / 100%                  |
| 768 × 1024 | 40 / 2%                      | 860 / 100%                  |
| 1024 × 768 | 528 / 47%                    | 604 / 100%                  |
| 1440 × 900 | 660 / 78%                    | 620 / 98%                   |

For every size and project type, the browser suite checks a readable preview, category access, editable controls, state preservation across views, export ZIP contents, Dashboard access, panel bounds and unintended horizontal overflow. Compact layouts also check exclusive workspace visibility, header size, touch target size and fullscreen entry/exit. At the narrowest size, each builder exercises project information, private-preview access and a real Project Backup download.

Additional coverage rotates through portrait, landscape and desktop sizes, revisits hidden Preview, pans a wide device, explicitly fits its width, reloads custom dimensions and manual zoom, and reduces/restores the browser viewport with a focused field. Authenticated mobile coverage enables cloud saving, synchronizes an uploaded image, opens a permitted local private preview, and signs out through the compact project menu. The existing cloud conflict, asset recovery, import/export, backup, deployment, privacy and customization workflows remain in the regression suite.

Original overhaul validation passed: **149 unit tests across 11 files and all 67 browser workflows**, plus type checking, lint, formatting and the production build. The browser run includes the 27 combinations of builder type and required viewport size.

Run the checks with:

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
CHROMIUM_PATH=/usr/bin/chromium npx playwright test --workers=2
```

The viewport workflow is in [mobile-editor.spec.ts](../tests/browser/mobile-editor.spec.ts); screenshots are saved under `test-results/` for each size and builder. Representative before/after screenshots are included below.

| Portrait before                                                       | Portrait after                                                      |
| --------------------------------------------------------------------- | ------------------------------------------------------------------- |
| ![320 by 568 editor before](images/mobile-editor/portrait-before.png) | ![320 by 568 editor after](images/mobile-editor/portrait-after.png) |

![844 by 390 editor before](images/mobile-editor/landscape-before.png)

![844 by 390 editor after](images/mobile-editor/landscape-after.png)

## Safari touch menu reliability

Action menus keep an in-progress pointer gesture active through Safari's focus handoff. A blur to the page during a tap no longer hides the action before its click arrives. Completed actions, outside taps, Escape and keyboard focus leaving the menu still dismiss it. Arrow-key navigation skips disabled actions.

The editor preview also retries its ready announcement until the parent acknowledges it, with a bounded retry window. This covers frames that load before React installs its message listener, so edits and undo/redo update the canvas in WebKit without refreshing the project.

The touch regression checks use actual taps in portrait and landscape, including an explicit focus handoff before the compatibility click. They exercise project information, backup ZIP downloads, private preview permission/opening, undo/redo, cloud saving, Home, Documentation, Account Settings, logout and builder expansion confirmation/cancellation. WebKit runs use iPhone emulation on Linux; they do not claim testing on physical iOS hardware.

Run the focused suite in Chromium, or optionally install WebKit for Safari-engine coverage:

```sh
npx playwright test tests/browser/action-menu.spec.ts --workers=1
npx playwright install --with-deps webkit
npx playwright test --config=playwright.webkit.config.ts --workers=1
```

Safari menu follow-up validation passed: **157 unit tests, 77 Chromium browser workflows and 4 WebKit touch/keyboard workflows**, plus type checking, lint, formatting and the production build.
