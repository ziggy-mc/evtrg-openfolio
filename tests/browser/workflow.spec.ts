import { test, expect } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEtEAAAAASUVORK5CYII=',
  'base64',
);
test('guest edits, persists, exports local media, imports, and works offline', async ({
  page,
  context,
}) => {
  const transmissions: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/') && !['GET', 'HEAD'].includes(r.method()))
      transmissions.push(r.url());
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Build it/ })).toBeVisible();
  await expect(
    page
      .frameLocator('iframe[title="Example personal website"]')
      .getByRole('heading', { name: 'Alex Morgan' }),
  ).toBeVisible();
  await page.screenshot({ path: 'work/home-desktop.png', fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'Continue as Guest' }).click();
  await expect(page.getByLabel('Display name')).toBeVisible();
  await page.getByLabel('Display name').fill('River Test');
  await page.getByLabel('Biography', { exact: true }).fill('An independently hosted home.');
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Display name')).toHaveValue('River Test');
  await page.getByRole('button', { name: 'assets', exact: true }).click();
  await page
    .locator('.upload-zone input')
    .setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText('Stored on this device', { exact: true })).toBeVisible();
  await page.getByLabel('Profile picture', { exact: true }).selectOption({ label: 'portrait.png' });
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page.getByText('Footer · free to remove', { exact: true }).click();
  await page.getByLabel('Show footer', { exact: true }).uncheck();
  await expect(
    page
      .frameLocator('iframe[title="Your website live preview"]')
      .getByRole('heading', { name: 'River Test' }),
  ).toBeVisible();
  await page.screenshot({
    path: 'work/editor-desktop.png',
    fullPage: true,
    animations: 'disabled',
  });
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export ZIP' }).click();
  const download = await waiting;
  await mkdir('work', { recursive: true });
  await download.saveAs('work/browser-backup.zip');
  const files = unzipSync(await readFile('work/browser-backup.zip'));
  const html = strFromU8(files['index.html']);
  expect(html).toContain('River Test');
  expect(html).not.toContain('Made with');
  expect(html).not.toContain('blob:');
  expect(Object.keys(files).some((n) => n.startsWith('assets/'))).toBe(true);
  expect(files['server.js']).toBeDefined();
  await page.getByRole('button', { name: 'Back to projects' }).click();
  await page.locator('input[accept=".zip"]').setInputFiles('work/browser-backup.zip');
  await expect(page.getByLabel('Project name')).toHaveValue('My new space (imported)');
  await expect(page.getByLabel('Display name')).toHaveValue('River Test');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel('Display name')).toHaveValue('River Test');
  await page.getByLabel('Display name').fill('Offline River');
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible();
  const offlineDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export ZIP' }).click();
  await offlineDownload;
  expect(transmissions).toEqual([]);
});
test('mobile editor uses separate panels and custom source is sandboxed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(
    page
      .frameLocator('iframe[title="Example personal website"]')
      .getByRole('heading', { name: 'Alex Morgan' }),
  ).toBeVisible();
  await page.screenshot({ path: 'work/home-mobile.png', fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'Continue as Guest' }).click();
  await expect(page.getByRole('button', { name: 'Properties', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Properties', exact: true }).click();
  await page.getByLabel('Display name').fill('Mobile Maker');
  await expect(page.getByLabel('Display name')).toBeVisible();
  await page.getByRole('button', { name: 'Sections & files' }).click();
  await page.getByRole('button', { name: 'Add a section' }).click();
  await page.locator('.block-picker').getByRole('button', { name: 'skills', exact: true }).click();
  await expect(page.getByLabel('Heading / label')).toBeVisible();
  await page.getByLabel('Heading / label').fill('My skills');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await page.getByLabel('Label', { exact: true }).fill('Creative coding');
  await page.getByRole('button', { name: 'Sections & files' }).click();
  await page.getByRole('button', { name: 'source', exact: true }).click();
  await page.getByRole('button', { name: 'JS', exact: true }).click();
  await page.locator('.cm-content').fill('parent.document.body.dataset.escaped = "yes";');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.locator('.preview-error')).toContainText(
    /Blocked|cross-origin|Permission denied/i,
  );
  expect(await page.locator('body').getAttribute('data-escaped')).toBeNull();
  await expect(page.locator('iframe[title="Your website live preview"]')).toHaveAttribute(
    'sandbox',
    'allow-scripts',
  );
  await page.screenshot({ path: 'work/editor-mobile.png', fullPage: true, animations: 'disabled' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(overflow).toBe(false);
});
