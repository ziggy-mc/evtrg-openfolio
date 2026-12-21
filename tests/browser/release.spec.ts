import { createGuest, selectCategory } from './ux-helpers';
import { test, expect, type Page } from '@playwright/test';
import { mkdir, readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { cloudFixture } from './cloud-fixture';
import {
  deploymentTargetIds,
  exportContents,
  vercelConfiguration,
  type DeploymentTargetId,
} from '../../packages/shared/src/deployment';
test.use({ trace: 'off' });
const run = promisify(execFile);
const category = (page: import('@playwright/test').Page, name: string) => ({
  click: () => selectCategory(page, name),
});
async function guest(page: import('@playwright/test').Page, url = '/') {
  await createGuest(page, url);
}
async function website(page: Page, target: DeploymentTargetId = 'none', name?: string) {
  await page.getByRole('button', { name: 'Export Website', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(page.getByLabel('Deployment platform')).toHaveValue('none');
  await page.getByLabel('Deployment platform').selectOption(target);
  if (name) await page.getByLabel('ZIP filename').fill(name);
  await expect(dialog.locator('.export-contents li')).toHaveText(exportContents(target));
  const wait = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export Website', exact: true }).click();
  const download = await wait;
  return {
    files: unzipSync(await readFile((await download.path())!)),
    filename: download.suggestedFilename(),
  };
}
async function backup(page: Page) {
  await page.getByRole('button', { name: 'Download Project Backup', exact: true }).click();
  await expect(page.getByLabel('Deployment platform')).toHaveCount(0);
  const wait = page.waitForEvent('download');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Download Project Backup', exact: true })
    .click();
  const download = await wait;
  return {
    path: (await download.path())!,
    files: unzipSync(await readFile((await download.path())!)),
  };
}
async function extract(files: Record<string, Uint8Array>, directory: string) {
  await mkdir(directory, { recursive: true });
  for (const [name, data] of Object.entries(files)) {
    const destination = path.join(directory, name);
    if (name.endsWith('/')) {
      await mkdir(destination, { recursive: true });
      continue;
    }
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, data);
  }
}
async function serve(directory: string) {
  const server = createServer(async (req, res) => {
    try {
      const name = new URL(req.url!, 'http://localhost').pathname;
      const data = await readFile(path.join(directory, name === '/' ? 'index.html' : name));
      const extension = path.extname(name);
      res.setHeader(
        'Content-Type',
        (
          {
            '.css': 'text/css',
            '.js': 'text/javascript',
            '.png': 'image/png',
            '.svg': 'image/svg+xml',
          } as Record<string, string>
        )[extension] || 'text/html',
      );
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
}
async function close(server: Server) {
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

test('guest exports each deployment target, runs the exact Vercel command and restores a separate Project Backup', async ({
  page,
  context,
}) => {
  test.setTimeout(120000);
  await guest(page);
  await page.getByLabel('Display name', { exact: true }).fill('Release Guest');
  await page
    .getByLabel('Upload Profile picture', { exact: true })
    .setInputFiles('tests/fixtures/square.png');
  await category(page, 'Background').click();
  await page.getByLabel('Background type', { exact: true }).selectOption('image');
  await page
    .getByLabel('Upload Background file', { exact: true })
    .setInputFiles('tests/fixtures/animated.gif');
  await category(page, 'Metadata & embeds').click();
  await page.getByLabel('Website title', { exact: true }).fill('Release Portfolio');
  await page
    .getByLabel('Website description', { exact: true })
    .fill('A static website ready for its own host.');
  await page
    .getByLabel('Public deployment URL', { exact: true })
    .fill('https://example.org/portfolio/');
  await category(page, 'Source code').click();
  await page.locator('.cm-content').fill('<p id="release-marker">Ready to deploy</p>');
  await page.getByRole('button', { name: 'JS', exact: true }).click();
  await page.locator('.cm-content').fill('document.documentElement.dataset.release="working";');
  const before = await backup(page);
  const original = strFromU8(before.files['project.json']);
  const project = JSON.parse(original);
  const configNames = new Set(deploymentTargetIds.flatMap((id) => exportContents(id).slice(4)));
  for (const target of deploymentTargetIds) {
    const { files, filename } = await website(page, target, `Release / ${target}.zip.zip`);
    expect(filename).toBe(`release-${target.toLowerCase()}.zip`);
    expect(files['project.json']).toBeUndefined();
    expect(files['backup.json']).toBeUndefined();
    expect(files['index.html']).toBeDefined();
    for (const file of configNames)
      expect(!!files[file], `${target}: ${file}`).toBe(exportContents(target).includes(file));
    const text = Object.values(files).map(strFromU8).join('\n');
    expect(text).not.toContain(project.id);
    for (const asset of project.assets) expect(text).not.toContain(asset.id);
    expect(strFromU8(files['index.html'])).toContain('Release Portfolio');
    expect(Object.keys(files).some((name) => name.endsWith('.gif'))).toBe(true);
    const dir = `work/phase4/export-${target}`;
    await extract(files, dir);
    if (target === 'vercel') {
      const config = JSON.parse(strFromU8(files['vercel.json']));
      expect(config).toEqual(vercelConfiguration);
      await run('/bin/sh', ['-c', config.buildCommand], { cwd: path.resolve(dir) });
      const root = path.resolve(dir, 'public');
      for (const name of ['index.html', 'css/style.css', 'js/script.js', 'assets/favicon.png'])
        expect((await readFile(path.join(root, name))).length).toBeGreaterThan(0);
      const hosted = await serve(root);
      try {
        const standalone = await context.newPage();
        const callbacks: string[] = [];
        standalone.on('request', (r) => {
          if (r.url().includes('/api/')) callbacks.push(r.url());
        });
        await standalone.goto(hosted.url);
        await expect(standalone.locator('#release-marker')).toHaveText('Ready to deploy');
        await expect(standalone.locator('html')).toHaveAttribute('data-release', 'working');
        await expect(standalone.locator('.avatar-crop img')).toHaveJSProperty('naturalWidth', 256);
        await expect(standalone.locator('.background img')).toHaveJSProperty('naturalWidth', 256);
        expect(await standalone.title()).toBe('Release Portfolio');
        expect(callbacks).toEqual([]);
        await standalone.close();
      } finally {
        await close(hosted.server);
      }
    }
  }
  const after = await backup(page);
  expect(strFromU8(after.files['project.json'])).toBe(original);
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await page.getByLabel('Import backup', { exact: true }).setInputFiles(after.path);
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('Release Guest');
  await category(page, 'Metadata & embeds').click();
  await expect(page.getByLabel('Website title', { exact: true })).toHaveValue('Release Portfolio');
  await category(page, 'Source code').click();
  await page.getByRole('button', { name: 'JS', exact: true }).click();
  await expect(page.locator('.cm-content')).toHaveText(
    'document.documentElement.dataset.release="working";',
  );
});

test('asset-free website survives ZIP extraction, Git checkout and Vercel copying', async ({
  page,
}) => {
  await guest(page);
  await category(page, 'Metadata & embeds').click();
  await expect(page.getByLabel('Favicon source', { exact: true })).toBeVisible();
  await page.getByLabel('Favicon source', { exact: true }).selectOption('none');
  const { files } = await website(page, 'vercel');
  expect(files['assets/']).toBeDefined();
  expect(Object.keys(files).filter((n) => n.startsWith('assets/') && n !== 'assets/')).toEqual([
    'assets/.gitkeep',
  ]);
  const directory = await mkdtemp(path.resolve('work/phase4/empty-vercel-'));
  try {
    await extract(files, directory);
    await run('git', ['init', '--quiet'], { cwd: directory });
    await run('git', ['add', '.'], { cwd: directory });
    await run(
      'git',
      [
        '-c',
        'user.name=Release Test',
        '-c',
        'user.email=release-test@example.invalid',
        'commit',
        '--no-gpg-sign',
        '--quiet',
        '-m',
        'Export fixture',
      ],
      { cwd: directory },
    );
    const tracked = await run('git', ['ls-files'], { cwd: directory });
    expect(tracked.stdout).toContain('assets/.gitkeep');
    const checkout = path.join(directory, 'checkout');
    const archived = await run('git', ['archive', '--format=zip', 'HEAD'], {
      cwd: directory,
      encoding: 'buffer',
    });
    await extract(unzipSync(archived.stdout), checkout);
    await run('/bin/sh', ['-c', vercelConfiguration.buildCommand], { cwd: checkout });
    expect((await readFile(path.join(checkout, 'public/index.html'))).length).toBeGreaterThan(0);
    await run('/bin/sh', ['-c', vercelConfiguration.buildCommand], { cwd: directory });
    expect((await readFile(path.join(directory, 'public/index.html'))).length).toBeGreaterThan(0);
    const hosted = await serve(path.join(directory, 'public'));
    try {
      await page.goto(hosted.url);
      await expect(page.locator('.name')).toHaveText('Alex Morgan');
    } finally {
      await close(hosted.server);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('one navigation preserves the project, covers every category, search and mobile back behavior', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await guest(page);
  await page.getByLabel('Display name', { exact: true }).fill('Kept while navigating');
  expect(await page.locator('.workspace-navigation').count()).toBe(0);
  await expect(page.getByRole('navigation', { name: 'Editor workspace' })).toHaveCount(0);
  const names = [
    'Overview',
    'Profile',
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
  ];
  for (const name of names) {
    await category(page, name).click();
    await expect(
      page
        .getByRole('navigation', { name: 'Editor categories', includeHidden: true })
        .getByRole('button', { name, exact: true, includeHidden: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page
        .getByRole('navigation', { name: 'Editor categories', includeHidden: true })
        .locator('button[aria-pressed=true]'),
    ).toHaveCount(1);
    if (name === 'Sections')
      await expect(page.getByRole('heading', { name: 'Your canvas' })).toBeVisible();
    if (name === 'Assets')
      await expect(page.getByLabel('Search assets', { exact: true })).toBeVisible();
    if (name === 'Source code') await expect(page.locator('.cm-content')).toBeVisible();
    if (name === 'Website settings')
      await expect(page.getByLabel('Enable entrance screen', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await page.getByRole('button', { name: 'Categories', exact: true }).click();
  await page.getByLabel('Search settings').fill('blur');
  await page.getByRole('button', { name: 'Glass blur layout', exact: true }).click();
  await expect(
    page
      .getByRole('navigation', { name: 'Editor categories', includeHidden: true })
      .getByRole('button', { name: 'Layout', exact: true, includeHidden: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Glass blur', { exact: true })).toBeFocused();
  await page
    .getByRole('group', { name: 'Editor view' })
    .getByRole('button', { name: 'Preview', exact: true })
    .click();
  await page
    .getByRole('group', { name: 'Editor view' })
    .getByRole('button', { name: 'Edit Layout', exact: true })
    .click();
  await expect(page.getByLabel('Glass blur', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '← All categories', exact: true }).click();
  await category(page, 'Overview').click();
  await expect(page.getByRole('heading', { name: 'Your canvas' })).toBeVisible();
  await category(page, 'Profile').click();
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue(
    'Kept while navigating',
  );
  await page.screenshot({ path: 'work/phase4/editor-mobile.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'work/phase4/editor-desktop.png' });
});

let fixture: Awaited<ReturnType<typeof cloudFixture>>;
test.beforeAll(async () => {
  fixture = await cloudFixture(3402);
});
test.afterAll(async () => {
  await fixture?.close();
});
test('cloud export contains the latest local edits while cloud delivery is temporarily failing', async ({
  browser,
}) => {
  const context = await browser.newContext();
  try {
    await context.addCookies([await fixture.session('phase4-release')]);
    const page = await context.newPage();
    await guest(page, fixture.origin);
    await page.getByRole('button', { name: 'Enable cloud saving' }).click();
    await expect(page.locator('.studio-header .save-status summary')).toContainText(
      'Saved to cloud',
    );
    await page.route('**/api/projects/**', (route) =>
      route.request().method() === 'PUT' ? route.abort() : route.continue(),
    );
    await page.getByLabel('Display name', { exact: true }).fill('Newest pending cloud edit');
    const exported = await website(page);
    expect(strFromU8(exported.files['index.html'])).toContain('Newest pending cloud edit');
    expect(exported.files['project.json']).toBeUndefined();
    const saved = await backup(page);
    const project = JSON.parse(strFromU8(saved.files['project.json']));
    expect(project.config.profile.name).toBe('Newest pending cloud edit');
    expect(project.cloud).toBeUndefined();
    expect(project.localRevision).toBeUndefined();
    expect(project.retention).toBeUndefined();
  } finally {
    await context.close();
  }
});
