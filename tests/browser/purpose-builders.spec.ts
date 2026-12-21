import { test, expect, type Page } from '@playwright/test';
import { readFile, mkdir, writeFile, rm, mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { cloudFixture } from './cloud-fixture';
import { selectCategory } from './ux-helpers';
import { showcaseDisclaimer } from '../../packages/shared/src/projects';
import { deploymentTargetIds, type DeploymentTargetId } from '../../packages/shared/src/deployment';
const run = promisify(execFile);
test.use({ trace: 'off' });
let fixture: Awaited<ReturnType<typeof cloudFixture>>;
test.beforeAll(async () => {
  fixture = await cloudFixture(3425);
});
test.afterAll(async () => {
  await fixture?.close();
});
async function count(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('openfolio');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const n = await new Promise<number>((resolve) => {
      const r = db.transaction('projects').objectStore('projects').count();
      r.onsuccess = () => resolve(r.result);
    });
    db.close();
    return n;
  });
}
async function create(page: Page, type: 'Portfolio' | 'Showcase' | 'From Scratch', title: string) {
  await page.goto(`${fixture.origin}/signin`);
  await page.locator('.signin-options,.dashboard').first().waitFor();
  if (await page.locator('.signin-options').isVisible())
    await page.getByRole('button', { name: 'Continue as Guest', exact: true }).click();
  await page.getByRole('button', { name: 'Create a website', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: new RegExp('^' + type) }).check();
  if (type === 'Showcase') await expect(dialog).toContainText(showcaseDisclaimer);
  await dialog.getByLabel('Project name', { exact: true }).fill(title);
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page.locator('.studio')).toBeVisible();
}
async function add(page: Page, name: string) {
  await selectCategory(page, 'Components');
  await page.getByRole('button', { name: 'Add component', exact: true }).click();
  await page.getByLabel('Search components', { exact: true }).fill(name);
  await page
    .locator('.component-options')
    .getByRole('button', { name: new RegExp('^' + name) })
    .click();
}
async function pageAdd(page: Page, name: string) {
  await selectCategory(page, 'Pages');
  await page.getByLabel('New page name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Add page', exact: true }).click();
  await expect(page.getByLabel('Page name', { exact: true })).toHaveValue(name);
}
async function website(page: Page, target: DeploymentTargetId) {
  await page.getByRole('button', { name: 'Export Website', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Deployment platform').selectOption(target);
  const downloaded = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export Website', exact: true }).click();
  return unzipSync(await readFile((await (await downloaded).path())!));
}
async function extracted(files: Record<string, Uint8Array>) {
  const dir = await mkdtemp(path.resolve('work/purpose-export-'));
  for (const [name, data] of Object.entries(files)) {
    const target = path.join(dir, name);
    if (name.endsWith('/')) await mkdir(target, { recursive: true });
    else {
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, data);
    }
  }
  return dir;
}
async function serve(root: string) {
  const server = createServer(async (req, res) => {
    try {
      const name = new URL(req.url!, 'http://localhost').pathname;
      const data = await readFile(path.join(root, name === '/' ? 'index.html' : name));
      res.setHeader(
        'Content-Type',
        (
          {
            '.html': 'text/html',
            '.js': 'text/javascript',
            '.css': 'text/css',
            '.png': 'image/png',
          } as Record<string, string>
        )[path.extname(name === '/' ? 'index.html' : name)] || 'application/octet-stream',
      );
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
test('documentation actions and cancelled creation never save an unexpected project', async ({
  page,
  context,
}) => {
  for (const route of ['/docs', '/privacy', '/availability', '/faq', '/features']) {
    await page.goto(fixture.origin + route);
    await expect(page.getByRole('button', { name: 'Continue as Guest', exact: true })).toHaveCount(
      0,
    );
    expect(await count(page)).toBe(0);
  }
  await page
    .locator('.document')
    .getByRole('button', { name: 'Start Building', exact: true })
    .click();
  await expect(page).toHaveURL(/\/signin$/);
  expect(await count(page)).toBe(0);
  await page.getByRole('button', { name: 'Continue as Guest', exact: true }).click();
  await page.getByRole('button', { name: 'Create a website', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel project creation' }).click();
  expect(await count(page)).toBe(0);
  await page.goto(fixture.origin + '/docs');
  await page.getByRole('button', { name: 'Open Dashboard', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(await count(page)).toBe(0);
  await context.addCookies([await fixture.session('purpose-docs')]);
  await page.goto(fixture.origin + '/docs');
  await page.getByRole('button', { name: 'Open Dashboard', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(await count(page)).toBe(0);
});
test('Portfolio keeps personal tools, excludes showcase components, and expands without losing work', async ({
  page,
}) => {
  await create(page, 'Portfolio', 'My portfolio');
  await selectCategory(page, 'Profile');
  await page.getByLabel('Display name', { exact: true }).fill('Personal identity');
  await page
    .getByLabel('Upload Profile picture', { exact: true })
    .setInputFiles('tests/fixtures/square.png');
  await selectCategory(page, 'Components');
  await page.getByRole('button', { name: 'Add component', exact: true }).click();
  await page.getByLabel('Search components', { exact: true }).fill('Team');
  await expect(page.locator('.component-options button')).toHaveCount(0);
  await page.getByLabel('Search components', { exact: true }).fill('Experience');
  await page
    .locator('.component-options')
    .getByRole('button', { name: /^Experience/ })
    .click();
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await page.getByLabel('Item 1 title', { exact: true }).fill('Developer');
  await page.getByLabel('Item 1 role or dates', { exact: true }).fill('2025 – present');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Expand builder', exact: true }).click();
  await expect(page.locator('.project-type-label')).toContainText('From Scratch');
  await expect(
    page
      .frameLocator('iframe[title="Your website live preview"]')
      .getByText('Personal identity', { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .frameLocator('iframe[title="Your website live preview"]')
      .getByText('Developer', { exact: true }),
  ).toBeVisible();
  await selectCategory(page, 'Pages');
  await expect(page.locator('.page-list')).toContainText('Home');
  await page.screenshot({ path: 'work/purpose-builders/portfolio-expanded.png' });
});
test('Showcase builds a real local-only multi-page site and independently runs every deployment export', async ({
  page,
  context,
}) => {
  test.setTimeout(180000);
  await context.addCookies([await fixture.session('purpose-showcase')]);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await create(page, 'Showcase', 'Community project');
  await expect(page.getByRole('button', { name: 'Enable cloud saving' })).toHaveCount(0);
  await selectCategory(page, 'Components');
  await page
    .locator('.site-component-list')
    .getByRole('button', { name: /^Community project Hero/ })
    .click();
  await page.getByLabel('Component heading', { exact: true }).fill('Built together');
  await page
    .getByLabel('Upload Component image or media', { exact: true })
    .setInputFiles('tests/fixtures/square.png');
  await add(page, 'Feature grid');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await page.getByLabel('Item 1 title', { exact: true }).fill('A useful feature');
  await page.getByLabel('Item 1 description', { exact: true }).fill('A clear explanation.');
  await add(page, 'Image gallery');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await page.getByLabel('Item 1 title', { exact: true }).fill('Community artwork');
  await page
    .getByLabel('Upload Item 1 image', { exact: true })
    .setInputFiles('tests/fixtures/square.png');
  await add(page, 'FAQ');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await page.getByLabel('Item 1 title', { exact: true }).fill('Where can I learn more?');
  await page.getByLabel('Item 1 description', { exact: true }).fill('Visit our About page.');
  await add(page, 'Project or product');
  await page.getByLabel('Component heading', { exact: true }).fill('Current release');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await page.getByLabel('Item 1 title', { exact: true }).fill('Release 1');
  await page
    .getByRole('button', { name: 'Add download or documentation link', exact: true })
    .click();
  await page.getByLabel('Action link 1 label', { exact: true }).fill('Download');
  await page
    .getByLabel('Action link 1 URL', { exact: true })
    .fill('https://example.org/download.zip');
  await pageAdd(page, 'About');
  await add(page, 'About');
  await page.getByLabel('Component heading', { exact: true }).fill('Our story');
  await selectCategory(page, 'Pages');
  await page.getByText('Page metadata', { exact: true }).click();
  await page.getByLabel('Page title', { exact: true }).fill('About our community');
  await pageAdd(page, 'Contact');
  await add(page, 'Contact');
  await page.getByLabel('Component heading', { exact: true }).fill('Say hello');
  await page
    .getByLabel('Component destination URL', { exact: true })
    .fill('mailto:hello@example.org');
  await selectCategory(page, 'Navigation');
  await page.getByRole('button', { name: 'Add link', exact: true }).click();
  await page.locator('.links-editor details').last().locator('summary').click();
  await page.getByLabel('Link 2 label', { exact: true }).fill('About');
  await page.getByLabel('Link 2 page', { exact: true }).selectOption({ label: 'About' });
  await selectCategory(page, 'Footer');
  await page.getByLabel('Footer attribution', { exact: true }).fill('Our community website');
  await page.getByRole('button', { name: 'Add footer columns', exact: true }).click();
  await page.getByLabel('Copyright', { exact: true }).fill('© Our community');
  await page.getByLabel('Preview page', { exact: true }).selectOption({ label: 'Home' });
  const aboutLink = page
    .frameLocator('iframe[title="Your website live preview"]')
    .getByRole('navigation', { name: 'Website navigation' })
    .getByRole('link', { name: 'About', exact: true });
  await expect(aboutLink).toHaveAttribute('href', 'about.html');
  await aboutLink.focus();
  await aboutLink.press('Enter');
  await expect(
    page
      .frameLocator('iframe[title="Your website live preview"]')
      .getByRole('heading', { name: 'Our story', exact: true }),
  ).toBeVisible();
  await selectCategory(page, 'Assets');
  await expect(page.getByLabel('Sync new files to cloud')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sync file' })).toHaveCount(0);
  await expect(page.locator('.editor-asset')).toHaveCount(2);
  expect(
    (await fixture.store.accounts.findOne({ _id: 'purpose-showcase' }))!.projects,
  ).toHaveLength(0);
  await page.screenshot({ path: 'work/purpose-builders/showcase-desktop.png' });
  for (const target of deploymentTargetIds) {
    const files = await website(page, target);
    expect(files['about.html']).toBeDefined();
    expect(files['contact.html']).toBeDefined();
    const dir = await extracted(files);
    let hosted: Awaited<ReturnType<typeof serve>> | undefined;
    try {
      if (target === 'vercel' || target === 'render') {
        const command = JSON.parse(strFromU8(files['vercel.json'])).buildCommand;
        await run('/bin/sh', ['-c', command], { cwd: dir });
        hosted = await serve(path.join(dir, 'public'));
      } else hosted = await serve(dir);
      const site = await context.newPage();
      await site.goto(hosted.url);
      await expect(
        site.getByRole('heading', { name: 'Built together', exact: true }),
      ).toBeVisible();
      await expect(site.getByRole('link', { name: 'Download', exact: true })).toHaveAttribute(
        'href',
        'https://example.org/download.zip',
      );
      await site
        .getByRole('navigation', { name: 'Website navigation' })
        .getByRole('link', { name: 'About', exact: true })
        .click();
      await expect(site).toHaveURL(/\/about.html$/);
      await expect(site).toHaveTitle('About our community');
      await expect(site.getByRole('heading', { name: 'Our story', exact: true })).toBeVisible();
      await site.goto(hosted.url + '/contact.html');
      await expect(
        site.getByRole('link', { name: 'hello@example.org', exact: true }),
      ).toHaveAttribute('href', 'mailto:hello@example.org');
      if (target === 'none') {
        await site.setViewportSize({ width: 390, height: 844 });
        await site.goto(hosted.url);
        await site.getByRole('button', { name: 'Menu', exact: true }).click();
        await expect(site.getByRole('navigation', { name: 'Website navigation' })).toBeVisible();
        await site.getByText('Where can I learn more?', { exact: true }).click();
        await expect(site.getByText('Visit our About page.', { exact: true })).toBeVisible();
        await site.getByRole('button', { name: 'Enlarge Community artwork', exact: true }).click();
        await expect(site.getByRole('dialog')).toBeVisible();
        await site.keyboard.press('Escape');
        await site.screenshot({ path: 'work/purpose-builders/showcase-export-mobile.png' });
      }
      await site.close();
    } finally {
      await hosted?.close();
      await rm(dir, { recursive: true, force: true });
    }
  }
});
for (const width of [768, 390])
  test(`Showcase creation and components stay usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await create(page, 'Showcase', 'Mobile showcase');
    await add(page, 'Team');
    await page.getByRole('button', { name: 'Add item', exact: true }).click();
    await page.getByLabel('Item 1 title', { exact: true }).fill('A real member');
    await page.getByRole('button', { name: 'Add member link', exact: true }).click();
    await page.getByLabel('Member link 1 label', { exact: true }).fill('Website');
    await page.getByLabel('Member link 1 URL', { exact: true }).fill('https://example.org');
    await selectCategory(page, 'Pages');
    await page.getByLabel('New page name', { exact: true }).fill('Gallery');
    await page.getByRole('button', { name: 'Add page', exact: true }).click();
    await add(page, 'Image gallery');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: `work/purpose-builders/showcase-editor-${width}.png` });
  });
test('From Scratch starts blank, mixes personal and showcase components, and syncs all pages across devices', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(90000);
  const cookie = await fixture.session('purpose-scratch');
  await context.addCookies([cookie]);
  await create(page, 'From Scratch', 'Mixed website');
  const frame = page.frameLocator('iframe[title="Your website live preview"]');
  await expect(frame.locator('.site-section')).toHaveCount(0);
  await expect(frame.locator('.website-header,.website-footer,.profile-card')).toHaveCount(0);
  await add(page, 'Personal profile');
  await page.getByRole('button', { name: 'Customize personal profile', exact: true }).click();
  await page.getByLabel('Display name', { exact: true }).fill('A combined identity');
  await page
    .getByLabel('Upload Profile picture', { exact: true })
    .setInputFiles('tests/fixtures/square.png');
  await add(page, 'Hero');
  await page.getByLabel('Component heading', { exact: true }).fill('Something worth sharing');
  await pageAdd(page, 'About');
  await add(page, 'About');
  await page.getByLabel('Component heading', { exact: true }).fill('A second page');
  await page.getByRole('button', { name: 'Enable cloud saving', exact: true }).click();
  await expect(page.locator('.studio-header .save-status summary')).toContainText('Saved to cloud');
  await page.getByRole('button', { name: 'Open private preview', exact: true }).click();
  await page.getByRole('button', { name: 'Allow local preview', exact: true }).click();
  const opened = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Open preview in new tab' }).click();
  const privatePage = await opened;
  await privatePage
    .getByLabel('Private preview page', { exact: true })
    .selectOption({ label: 'About' });
  await expect(
    privatePage
      .frameLocator('iframe[title="Your private website preview"]')
      .getByRole('heading', { name: 'A second page', exact: true }),
  ).toBeVisible();
  await privatePage.close();
  await page.getByRole('button', { name: 'Close private preview' }).click();
  const remote = await browser.newContext();
  try {
    await remote.addCookies([cookie]);
    const other = await remote.newPage();
    await other.goto(fixture.origin + '/dashboard');
    await other.getByRole('button', { name: /^Open Editor · cloud project / }).click();
    await selectCategory(other, 'Pages');
    await expect(other.locator('.page-list')).toContainText('About');
    await other.getByLabel('Preview page', { exact: true }).selectOption({ label: 'About' });
    await expect(
      other
        .frameLocator('iframe[title="Your website live preview"]')
        .getByRole('heading', { name: 'A second page', exact: true }),
    ).toBeVisible();
    await other.getByLabel('Preview page', { exact: true }).selectOption({ label: 'Home' });
    await expect(
      other.frameLocator('iframe[title="Your website live preview"]').locator('img.avatar'),
    ).toHaveJSProperty('naturalWidth', 256);
    await other.screenshot({ path: 'work/purpose-builders/scratch-cloud.png' });
  } finally {
    await remote.close();
  }
});

test('page duplication, renaming, removal and history preserve the remaining content', async ({
  page,
}) => {
  await create(page, 'From Scratch', 'Page operations');
  await pageAdd(page, 'About');
  await add(page, 'About');
  await page.getByLabel('Component heading', { exact: true }).fill('Keep this story');
  await selectCategory(page, 'Pages');
  await page.locator('.page-list .action-menu').last().locator('summary').click();
  await page.getByRole('menuitem', { name: 'Duplicate page', exact: true }).click();
  await expect(page.locator('.page-list>div')).toHaveCount(3);
  await page.getByLabel('Page name', { exact: true }).fill('Story copy');
  await page.locator('.page-list .action-menu').last().locator('summary').click();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('menuitem', { name: 'Delete page', exact: true }).click();
  await expect(page.locator('.page-list>div')).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.page-list>div')).toHaveCount(3);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.locator('.page-list>div')).toHaveCount(2);
  await page.getByLabel('Preview page', { exact: true }).selectOption({ label: 'About' });
  await expect(
    page
      .frameLocator('iframe[title="Your website live preview"]')
      .getByRole('heading', { name: 'Keep this story', exact: true }),
  ).toBeVisible();
});
