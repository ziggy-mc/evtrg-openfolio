# Links in local previews

The builder opens in interactive **Preview** mode. Website link buttons open their web destinations in a separate tab, leaving the builder or authenticated private preview in place. Choose **Edit** to select elements on the canvas for customization.

This applies to Portfolio, Showcase and From Scratch, including links on every site page and buttons configured to use the current tab in an exported website. Links to the site's own pages and sections continue navigating inside the local preview. Website exports retain their configured link behavior.

The preview iframe keeps its `allow-scripts` sandbox. A shared navigation bridge forwards real link clicks to the containing application, which checks the iframe, preview channel, browser user activation and destination protocol before opening a tab with `noopener,noreferrer`. Site code is not granted popup or parent-page access. Relative site pages and fragments use local preview navigation; executable and file URLs are not forwarded to the tab opener. No preview bridge is included in exported websites.

Browser coverage runs with normal popup blocking enabled and uses real mouse clicks and touch taps at desktop and phone widths for all three project types, in both the builder and authenticated private preview. It also checks keyboard activation and middle clicks, and opens links on a second page in Showcase and From Scratch. It verifies that the destination opens, the preview stays at its original URL, the new tab has no opener, no referrer is sent, and the sandbox stays intact. Unit coverage checks URL validation, message/gesture boundaries and unchanged export settings.

Validation passed: **157 unit tests and 73 browser workflows**, plus type checking, lint, formatting and the production build.
