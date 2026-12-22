import { createGuest, selectCategory, openProjectMenu } from './ux-helpers';
import { test, expect } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEtEAAAAASUVORK5CYII=',
  'base64',
);
const category = (page: import('@playwright/test').Page, name: string) => ({
  click: () => selectCategory(page, name),
});
async function create(page: import('@playwright/test').Page) {
  await createGuest(page);
}
async function exportSite(page: import('@playwright/test').Page, name?: string) {
  await page.getByRole('button', { name: 'Export Website', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  if (name) await page.getByLabel('ZIP filename').fill(name);
  const waiting = page.waitForEvent('download');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Export Website', exact: true })
    .click();
  return waiting;
}
async function clickPreview(page: import('@playwright/test').Page, selector: string) {
  await page.locator('.preview-mode').getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(
    page.frameLocator('iframe[title="Your website live preview"]').locator('html'),
  ).toHaveClass(/editor-interactive/);
  // Playwright's locator coordinates omit CSS scaling on iframe ancestors. Map fresh
  // element coordinates through the iframe bounds, just as a physical pointer does.
  const element = page.locator('iframe[title="Your website live preview"]');
  const frame = await element.elementHandle().then((h) => h!.contentFrame());
  await frame!.locator(selector).scrollIntoViewIfNeeded();
  const outer = (await element.boundingBox())!;
  const inner = await frame!.locator(selector).evaluate((node) => {
    const r = node.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, width: innerWidth, height: innerHeight };
  });
  await page.mouse.click(
    outer.x + (inner.x * outer.width) / inner.width,
    outer.y + (inner.y * outer.height) / inner.height,
  );
}
test('guest edits, exports local media with a custom filename, reimports, and works offline', async ({
  page,
  context,
}) => {
  const transmissions: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/') && !['GET', 'HEAD'].includes(r.method()))
      transmissions.push(r.url());
  });
  await create(page);
  await page.getByLabel('Display name', { exact: true }).fill('River Test');
  await page.getByLabel('Biography', { exact: true }).fill('An independently hosted home.');
  await page
    .getByLabel('Upload Profile picture', { exact: true })
    .setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: png });
  const frame = page.frameLocator('iframe[title="Your website live preview"]');
  await expect(frame.locator('.avatar-crop img')).toHaveAttribute('src', /^data:/);
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('River Test');
  await category(page, 'Footer').click();
  await page.getByLabel('Show footer', { exact: true }).uncheck();
  const download = await exportSite(page, 'My / Personal Portfolio.zip.zip');
  expect(download.suggestedFilename()).toBe('my-personal-portfolio.zip');
  await mkdir('work', { recursive: true });
  await download.saveAs('work/browser-backup.zip');
  const files = unzipSync(await readFile('work/browser-backup.zip'));
  const html = strFromU8(files['index.html']);
  expect(html).toContain('River Test');
  expect(html).not.toContain('Eventriggers');
  expect(html).not.toContain('blob:');
  expect(html).not.toContain('preview-select');
  expect(Object.keys(files).some((n) => n.startsWith('assets/'))).toBe(true);
  expect(files['server.js']).toBeUndefined();
  expect(files['project.json']).toBeUndefined();
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await openProjectMenu(page);
  await page
    .getByRole('menuitem', { name: 'Download Project Backup My new space', exact: true })
    .click();
  const backupWait = page.waitForEvent('download');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Download Project Backup', exact: true })
    .click();
  const backup = await backupWait;
  await backup.saveAs('work/browser-project-backup.zip');
  await page.locator('input[accept=".zip"]').setInputFiles('work/browser-project-backup.zip');
  await expect(page.getByLabel('Project name')).toHaveValue('My new space (imported)');
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('River Test');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('River Test');
  await page.getByLabel('Display name', { exact: true }).fill('Offline River');
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible();
  await exportSite(page);
  expect(transmissions).toEqual([]);
});
test('all categories remain accessible and visual edits preserve the preview document', async ({
  page,
}) => {
  await create(page);
  for (const name of [
    'Overview',
    'Profile',
    'Background',
    'Social links',
    'Buttons',
    'Layout',
    'Typography',
    'Animations',
    'Effects',
    'Assets',
    'Footer',
    'Advanced code',
    'Profile',
  ]) {
    await category(page, name).click();
    if (!['Assets', 'Advanced code'].includes(name))
      await expect(page.locator('.context-heading h2')).toHaveText(name);
  }
  const frame = page.frames().find((f) => f.name() === '' && f.parentFrame())!;
  await frame.waitForSelector('.name');
  await frame.evaluate(() => {
    window.name = 'preview-stays-mounted';
  });
  await page.getByLabel('Display name', { exact: true }).fill('No reload needed');
  await expect(
    page
      .frameLocator('iframe[title="Your website live preview"]')
      .getByRole('heading', { name: 'No reload needed' }),
  ).toBeVisible();
  expect(await frame.evaluate(() => window.name)).toBe('preview-stays-mounted');
  await clickPreview(page, '.footer');
  await expect(page.locator('.context-heading h2')).toHaveText('Footer');
  await category(page, 'Profile').click();
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('No reload needed');
  await page.screenshot({
    path: 'work/phase2-editor-desktop.png',
    fullPage: true,
    animations: 'disabled',
  });
});
test('inline uploads auto-apply, replacements and permanent deletion survive refresh', async ({
  page,
}) => {
  await create(page);
  await page
    .getByLabel('Upload Profile picture', { exact: true })
    .setInputFiles({ name: 'first.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByLabel('Existing Profile picture')).not.toHaveValue('');
  await page
    .getByLabel('Upload Profile picture', { exact: true })
    .setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByLabel('Existing Profile picture').locator('option:checked')).toHaveText(
    'second.png',
  );
  await category(page, 'Background').click();
  await page.getByLabel('Background type', { exact: true }).selectOption('image');
  await page
    .getByLabel('Upload Background file', { exact: true })
    .setInputFiles({ name: 'wallpaper.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByLabel('Existing Background file').locator('option:checked')).toHaveText(
    'wallpaper.png',
  );
  await page
    .getByLabel('Upload Background file', { exact: true })
    .setInputFiles({ name: 'wallpaper-2.png', mimeType: 'image/png', buffer: png });
  await category(page, 'Assets').click();
  page.on('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Permanently delete second.png', exact: true }).click();
  await expect(page.locator('.editor-asset').filter({ hasText: 'second.png' })).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Permanently delete wallpaper-2.png', exact: true })
    .click();
  await expect(page.locator('.editor-asset').filter({ hasText: 'wallpaper-2.png' })).toHaveCount(0);
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible();
  await page.reload();
  await category(page, 'Profile').click();
  await expect(page.getByLabel('Existing Profile picture')).toHaveValue('');
  await category(page, 'Background').click();
  await expect(page.getByLabel('Background type', { exact: true })).toHaveValue('solid');
  await page.getByRole('button', { name: 'Download Project Backup', exact: true }).click();
  const backupWait = page.waitForEvent('download');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Download Project Backup', exact: true })
    .click();
  const download = await backupWait;
  await download.saveAs('work/deleted-assets.zip');
  const files = unzipSync(await readFile('work/deleted-assets.zip'));
  const p = JSON.parse(strFromU8(files['project.json']));
  expect(p.assets.map((a: { name: string }) => a.name)).not.toContain('second.png');
  expect(p.assets.map((a: { name: string }) => a.name)).not.toContain('wallpaper-2.png');
  expect(p.config.profile.avatar).toBeUndefined();
  expect(p.deletedAssetIds).toHaveLength(2);
});
test('buttons, style controls, empty numeric drafts, viewport fit and replay work', async ({
  page,
}) => {
  await create(page);
  await category(page, 'Buttons').click();
  await page
    .locator('.properties')
    .getByRole('button', { name: 'Add Button', exact: true })
    .click();
  await page.getByLabel('Heading / label', { exact: true }).fill('My portfolio');
  await page.getByLabel('Destination URL', { exact: true }).fill('https://example.com/portfolio');
  await page.getByText('Button style & behavior', { exact: true }).click();
  await page.getByRole('button', { name: 'Solid', exact: true }).click();
  const radius = page.getByLabel('Button radius', { exact: true });
  await radius.fill('');
  await expect(radius).toHaveValue('');
  await radius.fill('42');
  await radius.press('Enter');
  await expect(radius).toHaveValue('42');
  await page.getByLabel('Button hover effect', { exact: true }).selectOption('none');
  await expect(
    page
      .frameLocator('iframe[title="Your website live preview"]')
      .locator('a[aria-label="My portfolio"]'),
  ).toHaveClass(/hover-none/);
  await clickPreview(page, 'a[aria-label="My portfolio"]');
  await expect(
    page
      .frameLocator('iframe[title="Your website live preview"]')
      .locator('a[aria-label="My portfolio"]'),
  ).toHaveCSS('transform', 'none');

  await page.getByRole('button', { name: 'Duplicate section', exact: true }).click();
  await expect(page.locator('.section-list .section-row')).toHaveCount(4);
  await page.getByRole('button', { name: 'Delete section', exact: true }).click();
  await expect(page.locator('.section-list .section-row')).toHaveCount(3);
  const width = page.getByLabel('Custom preview width', { exact: true });
  await width.fill('');
  await expect(width).toHaveValue('');
  await width.fill('2400');
  await width.press('Enter');
  await expect(width).toHaveValue('2400');
  const height = page.getByLabel('Custom preview height', { exact: true });
  await height.fill('900');
  await height.blur();
  await page.getByRole('button', { name: 'Swap width and height' }).click();
  await expect(width).toHaveValue('900');
  await expect(height).toHaveValue('2400');
  await height.fill('240');
  await height.blur();
  await width.fill('300');
  await width.press('Enter');
  await page.getByRole('button', { name: 'Swap width and height' }).click();
  await expect(width).toHaveValue('280');
  await expect(height).toHaveValue('300');

  await page.getByRole('button', { name: 'Ultrawide preview' }).click();
  await expect(width).toHaveValue('3440');
  await expect(page.locator('iframe[title="Your website live preview"]')).toHaveCSS(
    'width',
    '3440px',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await category(page, 'Animations').click();
  await page.getByRole('button', { name: 'blur', exact: true }).click();
  await page.getByRole('button', { name: 'Replay animations' }).click();
  await category(page, 'Effects').click();
  await page.getByLabel('Particle preset', { exact: true }).selectOption('stars');
  await page.getByLabel('Interactive 3D card tilt', { exact: true }).check();
});
test('mobile panels and source remain isolated; backend outages do not block guests', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/**', (route) => route.abort());
  await page.goto('/');
  await page.screenshot({
    path: 'work/phase2-home-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Start Building', exact: true }).first().click();
  await page.getByRole('button', { name: 'Continue as Guest', exact: true }).click();
  await page.getByRole('button', { name: 'Create a website', exact: true }).first().click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Create project', exact: true })
    .click();
  await category(page, 'Profile').click();
  await page.getByLabel('Display name', { exact: true }).fill('Mobile Maker');
  await category(page, 'Advanced code').click();
  await page.getByRole('button', { name: 'JS', exact: true }).click();
  await page.locator('.cm-content').fill('parent.document.body.dataset.escaped = "yes";');
  await page.getByRole('button', { name: 'Preview', exact: true }).last().click();
  await expect(page.locator('.preview-error')).toContainText(
    /Blocked|cross-origin|Permission denied/i,
  );
  expect(await page.locator('body').getAttribute('data-escaped')).toBeNull();
  await expect(page.locator('iframe[title="Your website live preview"]')).toHaveAttribute(
    'sandbox',
    'allow-scripts',
  );
  await category(page, 'Profile').click();
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('Mobile Maker');
  await page.screenshot({
    path: 'work/phase2-editor-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('template previews are accurate and the light website stays separate from the dark studio', async ({
  page,
}) => {
  await page.goto('/templates');
  const tiles = page.locator('.template-tile');
  await expect(tiles).toHaveCount(10);
  for (let i = 0; i < 10; i++) {
    await tiles.nth(i).scrollIntoViewIfNeeded();
    const frame = tiles.nth(i).locator('iframe');
    await expect(frame.contentFrame().getByRole('heading', { level: 1 })).toBeVisible();
  }
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: 'work/phase2-templates-desktop.png', animations: 'disabled' });
  await page.getByRole('button', { name: /Quiet morning/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Create project', exact: true })
    .click();
  await expect(page.getByLabel('Display name', { exact: true })).toBeVisible();
  await expect(page.locator('.studio')).toHaveCSS('background-color', 'rgb(9, 9, 11)');
  await expect(
    page.frameLocator('iframe[title="Your website live preview"]').locator('html'),
  ).toHaveCSS('background-color', 'rgb(250, 250, 250)');
});

test('larger local images export through compression workers without a server dependency', async ({
  page,
}) => {
  await create(page);
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 300;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(300, 300);
    let seed = 123;
    for (let i = 0; i < image.data.length; i += 4) {
      for (let j = 0; j < 3; j++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        image.data[i + j] = seed >>> 24;
      }
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const bytes = Buffer.from(encoded, 'base64');
  expect(bytes.length).toBeGreaterThan(160000);
  await page
    .getByLabel('Upload Profile picture', { exact: true })
    .setInputFiles({ name: 'large-image.png', mimeType: 'image/png', buffer: bytes });
  await expect(page.getByLabel('Existing Profile picture').locator('option:checked')).toHaveText(
    'large-image.png',
  );
  const download = await exportSite(page);
  await download.saveAs('work/large-export.zip');
  const files = unzipSync(await readFile('work/large-export.zip'));
  const image = Object.entries(files).find(([name]) => /^assets\/asset-\d+\.png$/.test(name))!;
  expect(Buffer.from(image[1]).equals(bytes)).toBe(true);
});
