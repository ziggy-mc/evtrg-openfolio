import { createGuest } from './ux-helpers';
import { test, expect, type Page } from '@playwright/test';
import { cloudFixture } from './cloud-fixture';
test.use({ trace: 'off' });
let fixture: Awaited<ReturnType<typeof cloudFixture>>;
test.beforeAll(async () => {
  fixture = await cloudFixture(3415);
});
test.afterAll(async () => {
  await fixture?.close();
});
async function openPrivate(page: Page) {
  const menu = page.locator('.project-actions-menu > summary');
  if (await menu.isVisible()) {
    await menu.click();
    await page.getByRole('menuitem', { name: 'Open private preview', exact: true }).click();
  } else await page.getByRole('button', { name: 'Open private preview', exact: true }).click();
  await page.getByRole('button', { name: 'Allow local preview', exact: true }).click();
  const waiting = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Open preview in new tab' }).click();
  return waiting;
}
test('Dashboard stays visible on public pages and in the builder on desktop and mobile', async ({
  page,
}) => {
  await createGuest(page);
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/features');
    const dashboard = page
      .locator('.site-header')
      .getByRole('link', { name: 'Dashboard', exact: true });
    await expect(dashboard).toBeVisible();
    await dashboard.click();
    await expect(page).toHaveURL(/\/dashboard$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await createGuest(page);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.getByRole('button', { name: 'Dashboard', exact: true })).toBeVisible();
    const compact = width <= 1100;
    if (compact) await page.locator('.project-actions-menu > summary').click();
    for (const name of ['Open private preview', 'Download Project Backup']) {
      const action = page.getByRole(compact ? 'menuitem' : 'button', { name, exact: true });
      await expect(action).toBeVisible();
      const bounds = (await action.boundingBox())!;
      expect(bounds.x, `${name} at ${width}px`).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width, `${name} at ${width}px`).toBeLessThanOrEqual(width);
    }
    if (compact) await page.keyboard.press('Escape');
    for (const name of ['Dashboard', 'Export Website']) {
      const bounds = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(bounds.x, `${name} at ${width}px`).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width, `${name} at ${width}px`).toBeLessThanOrEqual(width);
    }
    if (width === 320) await page.screenshot({ path: 'work/private-preview-mobile-builder.png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await page.getByRole('button', { name: 'Open private preview', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Sign in to use a private preview');
  await page.getByRole('button', { name: 'Close private preview' }).click();
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('private URL renders latest local bytes, denies copied links, updates, revokes and clears after logout', async ({
  browser,
}) => {
  test.setTimeout(150000);
  const user = 'private-preview-owner',
    cookie = await fixture.session(user);
  const owner = await browser.newContext(),
    guest = await browser.newContext(),
    other = await browser.newContext(),
    freshOwner = await browser.newContext();
  try {
    await owner.addCookies([cookie]);
    await other.addCookies([await fixture.session('private-preview-other')]);
    await freshOwner.addCookies([await fixture.session(user)]);
    const editor = await owner.newPage();
    await createGuest(editor, fixture.origin);
    await editor
      .getByLabel('Upload Profile picture', { exact: true })
      .setInputFiles('tests/fixtures/square.png');
    await editor.getByLabel('Display name', { exact: true }).fill('Latest private local draft');
    const preview = await openPrivate(editor),
      url = preview.url();
    await expect(preview).toHaveURL(/\/preview\/[0-9a-f-]+$/);
    const frame = preview.frameLocator('iframe[title="Your private website preview"]');
    await expect(frame.getByRole('heading', { name: 'Latest private local draft' })).toBeVisible();
    await expect(frame.locator('img.avatar')).toHaveJSProperty('naturalWidth', 256);
    await expect(preview.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts');
    const account = (await fixture.store.accounts.findOne({ _id: user }))!;
    expect(account.projects).toEqual([]);
    expect(account.assets).toEqual([]);
    const unauthenticated = await guest.newPage(),
      wrongAccount = await other.newPage(),
      withoutLocalPermission = await freshOwner.newPage();
    expect((await unauthenticated.goto(url))!.status()).toBe(401);
    await expect(
      unauthenticated.getByRole('heading', { name: 'Private preview unavailable' }),
    ).toBeVisible();
    expect((await wrongAccount.goto(url))!.status()).toBe(403);
    expect((await withoutLocalPermission.goto(url))!.status()).toBe(200);
    await expect(withoutLocalPermission.getByRole('alert')).toContainText(
      'This browser has not allowed',
    );
    await expect(withoutLocalPermission.locator('iframe')).toHaveCount(0);
    await editor.getByRole('button', { name: 'Close private preview' }).click();
    await editor
      .getByLabel('Display name', { exact: true })
      .fill('Local edit appears in separate tab');
    await expect(
      frame.getByRole('heading', { name: 'Local edit appears in separate tab' }),
    ).toBeVisible();
    await editor.getByRole('button', { name: 'Open private preview', exact: true }).click();
    await editor.getByRole('button', { name: 'Revoke preview access', exact: true }).click();
    await expect(preview.locator('iframe')).toHaveCount(0);
    await expect(preview.getByRole('alert')).toContainText('unavailable');
    expect((await owner.request.get(url)).status()).toBe(403);
    // Create a new grant, then log out of the account in the editor tab.
    await editor.getByRole('button', { name: 'Allow local preview', exact: true }).click();
    const opened = editor.waitForEvent('popup');
    await editor.getByRole('link', { name: 'Open preview in new tab' }).click();
    const active = await opened;
    await expect(active.locator('iframe')).toBeVisible();
    await editor.goto(`${fixture.origin}/account`);
    await editor.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(active.locator('iframe')).toHaveCount(0);
    expect((await owner.request.get(active.url())).status()).toBe(401);
    await owner.addCookies([await fixture.session(user)]);
    await active.reload();
    await expect(
      active
        .frameLocator('iframe')
        .getByRole('heading', { name: 'Local edit appears in separate tab' }),
    ).toBeVisible();
    await owner.setOffline(true);
    await expect(active.locator('iframe')).toHaveCount(0);
    await owner.setOffline(false);
    await expect(active.locator('iframe')).toBeVisible();
    expect(await fixture.store.previews.countDocuments({ owner: user })).toBe(1);
  } finally {
    await owner.close();
    await guest.close();
    await other.close();
    await freshOwner.close();
  }
});

test('mobile project menu preserves cloud saving, local preview permission and account logout', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const user = 'mobile-project-menu';
  try {
    await context.addCookies([await fixture.session(user)]);
    const page = await context.newPage();
    await createGuest(page, fixture.origin);
    await page.locator('.project-actions-menu > summary').click();
    await page.getByRole('menuitem', { name: 'Enable cloud saving', exact: true }).click();
    await page.getByLabel('Display name', { exact: true }).fill('Mobile cloud draft');
    await page
      .getByLabel('Upload Profile picture', { exact: true })
      .setInputFiles('tests/fixtures/square.png');
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: user }))?.assets.filter((a) => a.ready)
            .length,
        { timeout: 20000 },
      )
      .toBe(1);
    await expect(page.locator('.compact-save-status')).toContainText('Saved to cloud');
    await page.locator('.project-actions-menu > summary').click();
    await page.getByRole('menuitem', { name: 'Project information', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('Cloud files:');
    await page.getByLabel('Close project information').click();
    const popup = await openPrivate(page);
    const frame = popup.frameLocator('iframe[title="Your private website preview"]');
    await expect(frame.getByRole('heading', { name: 'Mobile cloud draft' })).toBeVisible();
    await expect(frame.locator('img.avatar')).toHaveJSProperty('naturalWidth', 256);
    await page.getByLabel('Close private preview').click();
    await page.locator('.project-actions-menu > summary').click();
    await expect(
      page.getByRole('menuitem', { name: 'Account Settings', exact: true }),
    ).toBeVisible();
    await page.getByRole('menuitem', { name: 'Log Out', exact: true }).click();
    await expect(page.locator('.dashboard')).toBeVisible();
    await expect(page.locator('.project-tile')).toHaveCount(1);
    await expect(popup.locator('iframe')).toHaveCount(0);
    expect((await context.request.get(popup.url())).status()).toBe(401);
  } finally {
    await context.close();
  }
});
