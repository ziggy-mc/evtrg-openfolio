import { test, expect, type Page, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
import { cloudFixture } from './cloud-fixture';
import { createGuest } from './ux-helpers';

test.use({ trace: 'off', hasTouch: true, viewport: { width: 390, height: 844 } });
let fixture: Awaited<ReturnType<typeof cloudFixture>>;
test.beforeAll(async () => {
  fixture = await cloudFixture(3431);
});
test.afterAll(async () => {
  await fixture?.close();
});

async function tap(_page: Page, target: Locator) {
  // A real touch gesture, with actionability/scroll settling before it starts.
  await target.tap();
}
async function action(page: Page, name: string) {
  await tap(page, page.locator('.project-actions-menu > summary'));
  await tap(page, page.getByRole('menuitem', { name, exact: true }));
  await expect(page.locator('.project-actions-menu[open]')).toHaveCount(0);
}
async function preview(page: Page) {
  await expect(page.locator('.studio')).toBeVisible();
  await tap(
    page,
    page
      .getByRole('group', { name: 'Editor view' })
      .getByRole('button', { name: 'Preview', exact: true }),
  );
}
async function safariFocusHandoff(page: Page) {
  // Desktop WebKit focuses buttons on tap; iOS Safari may move focus back to
  // the page instead. Reproduce that handoff during a real touch gesture,
  // before the compatibility click is delivered. Do not synthesize a click.
  await page.addInitScript(() => {
    document.addEventListener(
      'mousedown',
      (event) => {
        if ((event.target as Element).closest?.('.project-actions-menu [role="menuitem"]'))
          document.getElementById('editor-main')?.focus();
      },
      true,
    );
  });
}
for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`touch menu actions survive Safari focus handoff at ${viewport.width}x${viewport.height}`, async ({
    page,
    context,
  }, info) => {
    test.setTimeout(90000);
    await page.setViewportSize(viewport);
    await safariFocusHandoff(page);
    const user = `touch-menu-${viewport.width}`;
    await context.addCookies([await fixture.session(user)]);
    await createGuest(page, fixture.origin);
    await page.getByLabel('Display name', { exact: true }).fill('Touch menu draft');
    await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('Touch menu draft');
    await preview(page);
    const frame = page.frameLocator('iframe[title="Your website live preview"]');
    await expect(
      frame.getByRole('heading', { name: 'Touch menu draft', exact: true }),
    ).toBeVisible();
    await action(page, 'Undo');
    await expect(frame.getByRole('heading', { name: 'Alex Morgan', exact: true })).toBeVisible();
    await action(page, 'Redo');
    await expect(
      frame.getByRole('heading', { name: 'Touch menu draft', exact: true }),
    ).toBeVisible();
    await action(page, 'Project information');
    await expect(
      page.getByRole('dialog', { name: 'Project information', exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath('project-information-after-tap.png') });
    await tap(page, page.getByLabel('Close project information'));
    await action(page, 'Download Project Backup');
    const downloaded = page.waitForEvent('download');
    await tap(
      page,
      page
        .getByRole('dialog')
        .getByRole('button', { name: 'Download Project Backup', exact: true }),
    );
    const files = unzipSync(await readFile((await (await downloaded).path())!));
    expect(strFromU8(files['project.json'])).toContain('Touch menu draft');
    await expect(page.getByRole('dialog')).toBeHidden();
    await action(page, 'Open private preview');
    await tap(page, page.getByRole('button', { name: 'Allow local preview', exact: true }));
    const opened = context.waitForEvent('page');
    await tap(page, page.getByRole('link', { name: 'Open preview in new tab' }));
    const privatePreview = await opened;
    await expect(
      privatePreview
        .frameLocator('iframe')
        .getByRole('heading', { name: 'Touch menu draft', exact: true }),
    ).toBeVisible();
    await privatePreview.close();
    await tap(page, page.getByLabel('Close private preview'));
    await action(page, 'Enable cloud saving');
    await expect(page.locator('.compact-save-status')).toContainText('Saved to cloud', {
      timeout: 20000,
    });
    for (const [name, path] of [
      ['Home', '/'],
      ['Documentation', '/docs'],
      ['Account Settings', '/account'],
    ]) {
      await action(page, name);
      await expect(page).toHaveURL(fixture.origin + path);
      await page.goBack();
      await preview(page);
    }
    await action(page, 'Log Out');
    await expect(page.locator('.dashboard')).toBeVisible();
    await expect(page.locator('.project-tile')).toHaveCount(1);
    expect((await context.request.get(fixture.origin + '/api/me')).status()).toBe(401);
    expect((await fixture.store.accounts.findOne({ _id: user }))?.projects).toHaveLength(1);
  });
}

test('touch expansion reaches its confirmation and runs once', async ({ page }) => {
  await safariFocusHandoff(page);
  await createGuest(page, fixture.origin);
  await page.getByLabel('Display name', { exact: true }).fill('Preserved during expansion');
  await preview(page);
  let confirmations = 0;
  page.on('dialog', async (dialog) => {
    expect(dialog.message()).toContain('Expand to From Scratch?');
    confirmations++;
    if (confirmations === 1) await dialog.dismiss();
    else await dialog.accept();
  });
  await action(page, 'Expand builder');
  expect(confirmations).toBe(1);
  await expect(page.locator('.project-type-label')).toHaveText('Portfolio');
  await action(page, 'Expand builder');
  expect(confirmations).toBe(2);
  await expect(page.locator('.project-type-label')).toHaveText('From Scratch');
  await preview(page);
  await expect(
    page
      .frameLocator('iframe')
      .getByRole('heading', { name: 'Preserved during expansion', exact: true }),
  ).toBeVisible();
});

test('keyboard navigation skips disabled actions and dismisses on Escape, Tab and outside taps', async ({
  page,
}) => {
  await createGuest(page, fixture.origin);
  await preview(page);
  const summary = page.locator('.project-actions-menu > summary');
  const menu = page.locator('.project-actions-menu');
  await summary.focus();
  await summary.press('Home');
  await expect(page.getByRole('menuitem', { name: 'Expand builder', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(
    page.getByRole('menuitem', { name: 'Open private preview', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(
    page.getByRole('menuitem', { name: 'Download Project Backup', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).not.toHaveAttribute('open', '');
  await expect(summary).toBeFocused();
  await summary.press('End');
  await expect(page.getByRole('menuitem', { name: 'Sign In', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(menu).not.toHaveAttribute('open', '');
  await tap(page, summary);
  await tap(page, page.getByLabel('Project name', { exact: true }));
  await expect(menu).not.toHaveAttribute('open', '');
});
