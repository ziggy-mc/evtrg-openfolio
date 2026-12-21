import { createGuest, selectCategory } from './ux-helpers';
import { test, expect, type Page } from '@playwright/test';
import { cloudFixture } from './cloud-fixture';
test.use({ trace: 'off' });
let fixture: Awaited<ReturnType<typeof cloudFixture>>;
test.beforeAll(async () => {
  fixture = await cloudFixture(3417);
});
test.afterAll(async () => {
  await fixture?.close();
});
const category = (page: import('@playwright/test').Page, name: string) => ({
  click: () => selectCategory(page, name),
});
async function seed(page: Page, cloud = false) {
  await createGuest(page, fixture.origin);
  await page
    .getByLabel('Upload Profile picture', { exact: true })
    .setInputFiles('tests/fixtures/square.png');
  await category(page, 'Background').click();
  await page.getByLabel('Background type', { exact: true }).selectOption('image');
  await page
    .getByLabel('Upload Background file', { exact: true })
    .setInputFiles('tests/fixtures/animated.gif');
  await expect(
    page.frameLocator('iframe[title="Your website live preview"]').locator('img.avatar'),
  ).toHaveJSProperty('naturalWidth', 256);
  if (cloud) {
    await page.getByRole('button', { name: 'Enable cloud saving' }).click();
    await expect(page.locator('.studio-header .save-status summary')).toContainText(
      'Saved to cloud',
    );
  }
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
}
// Reproduce the browser's native error event while a just-opened IndexedDB Blob is
// temporarily unreadable. Other files stay readable, and no bytes/records are changed.
function blockFirstNativeRead() {
  const NativeReader = window.FileReader;
  let until = 0;
  window.FileReader = class extends NativeReader {
    readAsDataURL(blob: Blob) {
      if (blob.size === 9307) {
        if (!until) until = Date.now() + 1800;
        if (Date.now() < until) {
          queueMicrotask(() => this.dispatchEvent(new ProgressEvent('error')));
          return;
        }
      }
      super.readAsDataURL(blob);
    }
  };
}
async function transientFirstRead(page: Page) {
  await page.evaluate(blockFirstNativeRead);
}
for (const cloud of [false, true])
  test(`${cloud ? 'fresh cloud' : 'saved local'} project recovers first-read failures without a refresh and keeps healthy media visible`, async ({
    browser,
  }) => {
    const user = `media-first-read-${cloud}`,
      owner = await browser.newContext(),
      fresh = await browser.newContext();
    try {
      const cookie = cloud ? await fixture.session(user) : undefined;
      if (cookie) {
        await owner.addCookies([cookie]);
        await fresh.addCookies([cookie]);
      }
      const page = await owner.newPage();
      await seed(page, cloud);
      const target = cloud ? await fresh.newPage() : page;
      if (cloud) await target.goto(`${fixture.origin}/dashboard`);
      await transientFirstRead(target);
      await target
        .getByRole('button', {
          name: cloud ? /^Open Editor · cloud project / : 'Open Editor My new space preview',
          exact: true,
        })
        .click();
      // Measure file recovery after the lazy editor has mounted, not during bundle startup.
      await expect(target.locator('.studio')).toBeVisible();
      const frame = target.frameLocator('iframe[title="Your website live preview"]');
      await expect(frame.locator('.background img')).toHaveJSProperty('naturalWidth', 256, {
        timeout: 1500,
      });
      await expect(frame.locator('img.avatar')).toHaveJSProperty('naturalWidth', 256, {
        timeout: 8000,
      });
      await expect(
        target.locator('.notification').filter({ hasText: 'Could not read local file' }),
      ).toHaveCount(0);
      await category(target, 'Assets').click();
      for (const img of await target.locator('.editor-asset img').all())
        await expect(img).toHaveJSProperty('naturalWidth', 256);
    } finally {
      await owner.close();
      await fresh.close();
    }
  });

test('private preview also retries its first media read without discarding authorization or healthy images', async ({
  browser,
}) => {
  const context = await browser.newContext();
  try {
    await context.addCookies([await fixture.session('private-media-first-read')]);
    const page = await context.newPage();
    await seed(page);
    await page
      .getByRole('button', { name: 'Open Editor My new space preview', exact: true })
      .click();
    await page.getByRole('button', { name: 'Open private preview', exact: true }).click();
    await page.getByRole('button', { name: 'Allow local preview', exact: true }).click();
    await context.addInitScript(blockFirstNativeRead);
    const opened = page.waitForEvent('popup');
    await page.getByRole('link', { name: 'Open preview in new tab' }).click();
    const preview = await opened,
      frame = preview.frameLocator('iframe[title="Your private website preview"]');
    await expect(frame.locator('.background img')).toHaveJSProperty('naturalWidth', 256, {
      timeout: 1500,
    });
    await expect(frame.locator('img.avatar')).toHaveJSProperty('naturalWidth', 256, {
      timeout: 8000,
    });
    await expect(preview.getByRole('alert')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
