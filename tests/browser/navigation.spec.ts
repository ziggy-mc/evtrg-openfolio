import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cloudFixture } from './cloud-fixture';
import { selectCategory } from './ux-helpers';
test.use({ trace: 'off' });
let fixture: Awaited<ReturnType<typeof cloudFixture>>;
test.beforeAll(async () => {
  fixture = await cloudFixture(3420);
});
test.afterAll(async () => {
  await fixture?.close();
});

test('new visitor onboarding becomes a remembered guest session with direct sign-in', async ({
  page,
}) => {
  await page.goto(fixture.origin);
  const header = page.locator('.global-navigation');
  await expect(header.getByRole('link', { name: 'Start Building', exact: true })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Dashboard', exact: true })).toHaveCount(0);
  await header.getByRole('link', { name: 'Start Building', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Stay Local', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bring It Along', exact: true })).toBeVisible();
  await expect(page.locator('.retention-note')).toContainText('7 days');
  await page.getByRole('button', { name: 'Continue as Guest', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.reload();
  await expect(header.getByRole('link', { name: 'Sign In', exact: true })).toHaveAttribute(
    'href',
    '/api/auth/discord',
  );
  await expect(header.getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Start Building', exact: true })).toHaveCount(0);
  await page.route('**/api/auth/discord', (route) =>
    route.fulfill({ contentType: 'text/plain', body: 'Discord authorization entry point' }),
  );
  await header.getByRole('link', { name: 'Sign In', exact: true }).click();
  await expect(page).toHaveURL(/\/api\/auth\/discord$/);
});

test('authenticated header waits for the session, displays the Discord avatar and supports keyboard account actions', async ({
  page,
  context,
}) => {
  await context.addCookies([await fixture.session('887766')]);
  await fixture.store.mutate('887766', (a) => {
    a.name = 'Casey';
    a.avatar = '1234567890abcdef1234567890abcdef';
  });
  await page.route('https://cdn.discordapp.com/**', async (route) =>
    route.fulfill({ contentType: 'image/png', body: await readFile('tests/fixtures/square.png') }),
  );
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/me', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(fixture.origin);
  const header = page.locator('.global-navigation');
  await expect(header.getByRole('status', { name: 'Checking session' })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Start Building', exact: true })).toHaveCount(0);
  release();
  const account = header.getByRole('button', { name: 'Account menu for Casey' });
  // A native disclosure summary has the button role in Chromium.
  await expect(header.locator('.account-avatar img')).toHaveJSProperty('naturalWidth', 256);
  await header.locator('.account-avatar img').dispatchEvent('error');
  await expect(header.locator('.account-avatar img')).toHaveCount(0);
  await expect(header.locator('.account-avatar svg')).toBeVisible();
  const summary = header.locator('.account-menu > summary');
  await summary.focus();
  await summary.press('ArrowDown');
  await expect(header.getByRole('menuitem', { name: 'Account Settings' })).toBeFocused();
  await header.getByRole('menuitem', { name: 'Account Settings' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await header.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await summary.click();
  await header.getByRole('menuitem', { name: 'Log Out' }).click();
  await expect(header.getByRole('link', { name: 'Sign In', exact: true })).toBeVisible();
  await expect(header.locator('.account-menu')).toHaveCount(0);
  void account;
});

for (const width of [1440, 768, 390])
  test(`editor disclosure, navigation and dashboard work at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await page.goto(`${fixture.origin}/signin`);
    await page.getByRole('button', { name: 'Continue as Guest', exact: true }).click();
    await page.getByRole('button', { name: 'Create a website', exact: true }).first().click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Create project', exact: true })
      .click();
    await selectCategory(page, 'Profile');
    await expect(page.getByLabel('Display name', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Pronouns', { exact: true })).not.toBeVisible();
    await page.getByLabel('Display name', { exact: true }).fill(`Draft ${width}`);
    await page.getByText('Additional profile information', { exact: true }).click();
    await page.getByLabel('Pronouns', { exact: true }).fill('they/them');
    for (const label of [
      'Overview',
      'Background',
      'Social links',
      'Buttons',
      'Layout',
      'Typography',
      'Animations',
      'Effects',
      'Footer',
      'Sections',
      'Assets',
      'Website settings',
      'Metadata & embeds',
      'Source code',
      'Profile',
    ])
      await selectCategory(page, label);
    await expect(page.getByLabel('Pronouns', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Display name', { exact: true })).toHaveValue(`Draft ${width}`);
    await selectCategory(page, 'Background');
    await expect(page.getByLabel('Background type', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Background blur', { exact: true })).not.toBeVisible();
    await page.getByText('Background effects', { exact: true }).click();
    await expect(page.getByLabel('Background blur', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
    await expect(page.locator('.project-thumbnail iframe')).toHaveAttribute(
      'srcdoc',
      new RegExp(`Draft ${width}`),
    );
    await expect(
      page.locator('.project-tile').getByRole('button', { name: 'Open Editor', exact: true }),
    ).toBeVisible();
    await page.locator('.project-tile .action-menu > summary').click();
    await expect(
      page.getByRole('menuitem', { name: 'Export Website My new space', exact: true }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Open Editor', exact: true }).click();
    if (width <= 1100) {
      await page.locator('.project-actions-menu > summary').click();
      await page.getByRole('menuitem', { name: 'Documentation', exact: true }).click();
    } else await page.getByRole('link', { name: 'Docs', exact: true }).click();
    await expect(page).toHaveURL(/\/docs$/);
    await page.goBack();
    await page.reload();
    await selectCategory(page, 'Profile');
    await expect(page.getByLabel('Display name', { exact: true })).toHaveValue(`Draft ${width}`);
    await expect(page.getByLabel('Pronouns', { exact: true })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Editor categories' });
    if (!(await nav.isVisible()))
      await page.getByRole('button', { name: 'Categories', exact: true }).click();
    expect(await nav.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: `work/ux-final-${width}.png` });
  });

test('cloud navigation keeps one project card, opens cached work offline and preserves edits across viewports', async ({
  browser,
}) => {
  test.setTimeout(90000);
  const owner = await browser.newContext();
  const remote = await browser.newContext();
  try {
    const cookie = await fixture.session('998877');
    await fixture.store.mutate('998877', (a) => {
      a.name = 'Morgan';
      a.avatar = 'abcdef1234567890abcdef1234567890';
    });
    for (const context of [owner, remote]) {
      await context.addCookies([cookie]);
      await context.route('https://cdn.discordapp.com/**', async (route) =>
        route.fulfill({
          contentType: 'image/png',
          body: await readFile('tests/fixtures/square.png'),
        }),
      );
    }
    const first = await owner.newPage();
    await first.goto(`${fixture.origin}/dashboard`);
    await first.getByRole('button', { name: 'Create a website', exact: true }).click();
    await first
      .getByRole('dialog')
      .getByRole('button', { name: 'Create project', exact: true })
      .click();
    // Creation is asynchronous: wait until its name field has left the dialog,
    // then edit the project header rather than the still-closing creation form.
    await expect(first.locator('.project-creation-dialog')).toBeHidden();
    await first
      .locator('.studio-header')
      .getByLabel('Project name', { exact: true })
      .fill('Cloud notes');
    await expect(
      first.locator('.studio-header').getByLabel('Project name', { exact: true }),
    ).toHaveValue('Cloud notes');
    await first.getByLabel('Display name', { exact: true }).fill('Across devices');
    await first
      .getByLabel('Upload Profile picture', { exact: true })
      .setInputFiles('tests/fixtures/square.png');
    await first.getByRole('button', { name: 'Enable cloud saving' }).click();
    await expect(first.locator('.studio-header .save-status summary')).toContainText(
      'Saved to cloud',
    );
    const page = await remote.newPage();
    await page.goto(`${fixture.origin}/dashboard`);
    const cloudOpen = page.getByRole('button', {
      name: /^Open Editor · cloud project Cloud notes$/,
    });
    await expect(page.locator('.cloud-project')).toHaveCount(1);
    await expect(page.locator('.project-tile')).toHaveCount(0);
    await expect(page.locator('.remote-thumbnail iframe')).toHaveAttribute(
      'srcdoc',
      /Across devices/,
    );
    await cloudOpen.click();
    await selectCategory(page, 'Profile');
    await expect(
      page.frameLocator('iframe[title="Your website live preview"]').locator('img.avatar'),
    ).toHaveJSProperty('naturalWidth', 256);
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 960 });
      await selectCategory(page, 'Profile');
      await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('Across devices');
      await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
      await expect(page.locator('.project-tile')).toHaveCount(0);
      await expect(page.locator('.cloud-project')).toHaveCount(1);
      await expect(page.locator('.cloud-project')).toContainText('available on this device');
      await page.locator('.storage-summary > summary').click();
      await expect(page.locator('.storage-summary')).toContainText('remaining');
      await page.locator('.storage-summary > summary').click();
      await page.screenshot({ path: `work/ux-cloud-${width}.png` });
      const avatar = page.locator('.account-menu > summary');
      await avatar.click();
      await page.screenshot({ path: `work/ux-account-menu-${width}.png` });
      await page.getByRole('menuitem', { name: 'Account Settings', exact: true }).click();
      await expect(page).toHaveURL(/\/account$/);
      await page.screenshot({ path: `work/ux-account-${width}.png` });
      await page
        .locator('.global-navigation')
        .getByRole('link', { name: 'Dashboard', exact: true })
        .click();
      await cloudOpen.click();
      await selectCategory(page, 'Profile');
    }
    await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
    await remote.setOffline(true);
    await cloudOpen.click();
    await selectCategory(page, 'Profile');
    await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('Across devices');
    await page.getByLabel('Display name', { exact: true }).fill('Offline draft retained');
    await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
    await cloudOpen.click();
    await selectCategory(page, 'Profile');
    await expect(page.getByLabel('Display name', { exact: true })).toHaveValue(
      'Offline draft retained',
    );
    await remote.setOffline(false);
    await expect(
      page.locator('.studio-header .save-status summary, .compact-save-status'),
    ).toContainText('Saved to cloud', { timeout: 20000 });
    await page.locator('.project-actions-menu > summary').click();
    await page.getByRole('menuitem', { name: 'Log Out', exact: true }).click();
    await expect(
      page.locator('.global-navigation').getByRole('link', { name: 'Sign In', exact: true }),
    ).toBeVisible();
    await expect(page.locator('.project-tile')).toHaveCount(1);
  } finally {
    await owner.close();
    await remote.close();
  }
});
