import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { selectCategory } from './ux-helpers';

// This suite saves explicit screenshots; disabling traces avoids Playwright's
// trace ZIP streaming race when manual mobile contexts close after downloads.
test.use({ trace: 'off' });

const sizes = [
  [320, 568],
  [375, 667],
  [390, 844],
  [430, 932],
  [844, 390],
  [932, 430],
  [768, 1024],
  [1024, 768],
  [1440, 900],
];
const types = ['Portfolio', 'Showcase', 'From Scratch'] as const;
async function create(page: Page, type: (typeof types)[number]) {
  await page.goto('/signin');
  await page.getByRole('button', { name: 'Continue as Guest', exact: true }).click();
  await page.getByRole('button', { name: 'Create a website', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: new RegExp('^' + type) }).check();
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page.locator('.studio')).toBeVisible();
}
async function preview(page: Page) {
  const { width, height } = page.viewportSize()!;
  const compact = width <= 1100 || height <= 600;
  await expect(page.locator('.studio')).toHaveAttribute('data-compact', String(compact));
  if (compact)
    await page
      .getByRole('group', { name: 'Editor view' })
      .getByRole('button', { name: 'Preview', exact: true })
      .click();
  await expect(page.locator('.preview-area')).toBeVisible();
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const panel = page
    .locator(
      '.studio > .studio-left:visible, .studio > .studio-right:visible, .studio > .category-navigation:visible, .studio > .preview-area:visible',
    )
    .first();
  if (!(await panel.getAttribute('class'))?.includes('preview-area'))
    expect(await panel.evaluate((n) => n.scrollWidth <= n.clientWidth + 1)).toBe(true);
  const rect = await panel.boundingBox();
  const viewport = page.viewportSize()!;
  expect(rect!.x).toBeGreaterThanOrEqual(0);
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(rect!.y + rect!.height).toBeLessThanOrEqual(viewport.height + 1);
}
async function openActions(page: Page, name: string) {
  if (await page.locator('.project-actions-menu > summary').isVisible()) {
    await page.locator('.project-actions-menu > summary').click();
    await page.getByRole('menuitem', { name, exact: true }).click();
  } else await page.getByRole('button', { name, exact: true }).click();
}
async function snapshot(page: Page, name: string, outputPath: (name: string) => string) {
  await page.screenshot({ path: outputPath(`${name}.png`) });
}
for (const type of types)
  for (const [width, height] of sizes) {
    test(`${type} editor at ${width}x${height}: preview, edit, navigation and export`, async ({
      browser,
      baseURL,
    }, info) => {
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height },
        isMobile: width < 1101,
        hasTouch: width < 1101,
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      try {
        await create(page, type);
        const title = `${type} mobile check`;
        await page.getByLabel('Project name', { exact: true }).fill(title);
        await selectCategory(page, type === 'Portfolio' ? 'Profile' : 'Pages');
        const field = page.getByLabel(type === 'Portfolio' ? 'Display name' : 'Page name', {
          exact: true,
        });
        await field.fill('State survives rotation');
        await noOverflow(page);
        await snapshot(page, 'edit', (name) => info.outputPath(name));
        await preview(page);
        const compact = width <= 1100 || height <= 600;
        if (compact) {
          await expect(page.locator('.studio-left')).toBeHidden();
          await expect(page.locator('.studio-right')).toBeHidden();
          await expect(page.locator('.category-navigation')).toBeHidden();
          await expect(page.locator('.studio-header')).toHaveCSS('flex-wrap', 'nowrap');
          const header = (await page.locator('.studio-header').boundingBox())!;
          expect(header.height).toBeLessThanOrEqual(61);
          expect(
            (await page.getByLabel('Project name', { exact: true }).boundingBox())!.height,
          ).toBeGreaterThanOrEqual(44);
          for (const label of ['Dashboard', 'Export Website']) {
            const box = (await page
              .getByRole('button', { name: label, exact: true })
              .boundingBox())!;
            expect(box.height).toBeGreaterThanOrEqual(44);
            expect(box.width).toBeGreaterThanOrEqual(44);
          }
        }
        const canvas = (await page.locator('.preview-scroll').boundingBox())!;
        expect(canvas.height).toBeGreaterThan(height * 0.5);
        const scale = await page
          .locator('.preview-frame iframe')
          .evaluate((n) => new DOMMatrix(getComputedStyle(n).transform).a);
        expect(scale).toBeGreaterThanOrEqual(0.75);
        await noOverflow(page);
        await snapshot(page, 'preview', (name) => info.outputPath(name));
        if (compact) {
          await page.getByRole('button', { name: 'Categories', exact: true }).click();
          await expect(page.locator('.preview-area')).toBeHidden();
          await expect(page.locator('.studio-left')).toBeHidden();
          await expect(page.locator('.studio-right')).toBeHidden();
          await expect(page.getByLabel('Search settings')).toBeVisible();
          await noOverflow(page);
          await snapshot(page, 'categories', (name) => info.outputPath(name));
          await page.getByRole('button', { name: /^Edit / }).click();
          await expect(field).toHaveValue('State survives rotation');
          await preview(page);
          await page.getByLabel('Fullscreen preview', { exact: true }).click();
          await expect(page.locator('.studio-header')).toBeHidden();
          await expect(page.locator('.mobile-studio-tabs')).toBeHidden();
          expect((await page.locator('.preview-scroll').boundingBox())!.height).toBeGreaterThan(
            height - 60,
          );
          await page.getByLabel('Exit fullscreen preview', { exact: true }).click();
          await expect(page.getByLabel('Project name', { exact: true })).toHaveValue(title);
        }
        await page.getByRole('button', { name: 'Export Website', exact: true }).click();
        const dialog = page.getByRole('dialog');
        const download = page.waitForEvent('download');
        await dialog.getByRole('button', { name: 'Export Website', exact: true }).click();
        const files = unzipSync(await readFile((await (await download).path())!));
        expect(files['index.html']).toBeDefined();
        expect(files['css/style.css']).toBeDefined();
        await expect(dialog).toBeHidden();
        if (width === 320) {
          await openActions(page, 'Project information');
          await expect(page.getByRole('dialog')).toContainText(type);
          await page.getByLabel('Close project information').click();
          await openActions(page, 'Open private preview');
          await expect(page.getByRole('dialog')).toContainText('Sign in');
          await page.getByLabel('Close private preview').click();
          await openActions(page, 'Download Project Backup');
          const backup = page.waitForEvent('download');
          await page
            .getByRole('dialog')
            .getByRole('button', { name: 'Download Project Backup', exact: true })
            .click();
          expect(
            unzipSync(await readFile((await (await backup).path())!))['project.json'],
          ).toBeDefined();
        }
        await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
        await expect(page.locator('.dashboard')).toBeVisible();
        await expect(page.locator('.project-tile')).toContainText(title);
      } finally {
        await context.close();
      }
    });
  }

test('rotation, hidden measurements, wide panning, custom dimensions and saved zoom', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await create(page, 'Portfolio');
  await preview(page);
  const frame = page.locator('.preview-frame iframe');
  await expect(frame).toHaveCSS('width', '390px');
  for (const viewport of [
    { width: 844, height: 390 },
    { width: 375, height: 667 },
    { width: 1440, height: 900 },
    { width: 1440, height: 500 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await preview(page);
    await expect
      .poll(() => frame.evaluate((n) => new DOMMatrix(getComputedStyle(n).transform).a))
      .toBeGreaterThanOrEqual(0.75);
    await noOverflow(page);
    await selectCategory(page, 'Profile');
    await preview(page);
    await expect
      .poll(() => frame.evaluate((n) => new DOMMatrix(getComputedStyle(n).transform).a))
      .toBeGreaterThanOrEqual(0.75);
  }
  await page.getByLabel('Preview device', { exact: true }).selectOption('Desktop');
  await expect(frame).toHaveCSS('width', '1920px');
  await expect
    .poll(() => frame.evaluate((n) => new DOMMatrix(getComputedStyle(n).transform).a))
    .toBe(0.75);
  expect(await page.locator('.preview-scroll').evaluate((n) => n.scrollWidth > n.clientWidth)).toBe(
    true,
  );
  await noOverflow(page);
  await page.getByLabel('Fit preview to width').click();
  await expect
    .poll(() => frame.evaluate((n) => new DOMMatrix(getComputedStyle(n).transform).a))
    .toBeLessThan(0.3);
  await page.getByLabel('Preview device', { exact: true }).selectOption('Custom');
  await page.getByLabel('Custom preview width').fill('500');
  await page.getByLabel('Custom preview width').press('Enter');
  await page.getByLabel('Custom preview height').fill('1200');
  await page.getByLabel('Custom preview height').press('Enter');
  await page.getByLabel('Zoom in', { exact: true }).click();
  const scale = await frame.evaluate((n) => n.style.transform);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.reload();
  await preview(page);
  await expect(frame).toHaveCSS('width', '500px');
  await expect(frame).toHaveCSS('height', '1200px');
  await expect.poll(() => frame.evaluate((n) => n.style.transform)).toBe(scale);
  await page.setViewportSize({ width: 932, height: 430 });
  await expect.poll(() => frame.evaluate((n) => n.style.transform)).toBe(scale);
  await noOverflow(page);
});

test('a reduced browser viewport keeps focused controls and navigation above its edge', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await create(page, 'Portfolio');
  await selectCategory(page, 'Profile');
  const name = page.getByLabel('Display name', { exact: true });
  await name.fill('Keyboard draft');
  await page.setViewportSize({ width: 390, height: 390 });
  await name.focus();
  await name.scrollIntoViewIfNeeded();
  await expect
    .poll(() => page.locator('.studio').evaluate((n) => n.getBoundingClientRect().height))
    .toBe(390);
  const bounds = (await name.boundingBox())!;
  const navigation = (await page.locator('.mobile-studio-tabs').boundingBox())!;
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(navigation.y + 1);
  await noOverflow(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(name).toHaveValue('Keyboard draft');
  await preview(page);
  expect((await page.locator('.preview-scroll').boundingBox())!.height).toBeGreaterThan(600);
});
