import { createGuest, selectCategory, openProjectMenu, reveal } from './ux-helpers';
import { test, expect, type Page } from '@playwright/test';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { cloudFixture } from './cloud-fixture';
// These journeys manage multiple browser contexts explicitly. Assertions and screenshots provide diagnostics.
test.use({ trace: 'off' });
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEtEAAAAASUVORK5CYII=',
  'base64',
);
const workspace = (page: Page, name: string) => category(page, name);
const category = (page: import('@playwright/test').Page, name: string) => ({
  click: () => selectCategory(page, name),
});
const upload = (page: Page, label: string, name = 'square.png') =>
  page
    .getByLabel(`Upload ${label}`, { exact: true })
    .setInputFiles({ name, mimeType: 'image/png', buffer: png });
async function guest(page: import('@playwright/test').Page, url = '/') {
  await createGuest(page, url);
}
async function exportFiles(page: Page, filename: string, target = 'none') {
  await page.getByRole('button', { name: 'Export Website', exact: true }).click();
  await page.getByLabel('ZIP filename').fill(filename);
  await page.getByLabel('Deployment platform').selectOption(target);
  const waiting = page.waitForEvent('download');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Export Website', exact: true })
    .click();
  const download = await waiting;
  return unzipSync(await readFile((await download.path())!));
}

test('latest metadata, custom source and favicon survive standalone export and backup reimport', async ({
  page,
  context,
}) => {
  await guest(page);
  await page.getByLabel('Display name', { exact: true }).fill('Phase Three Guest');
  await upload(page, 'Profile picture');
  await category(page, 'Background').click();
  await page.getByLabel('Background type', { exact: true }).selectOption('image');
  await page.getByLabel('Existing Background file').selectOption({ label: 'square.png' });
  await page.getByLabel('Background sizing', { exact: true }).selectOption('cover');
  await workspace(page, 'Source code').click();
  await page.locator('.cm-content').fill('<p id="portable-marker">Independent export</p>');
  await page.getByRole('button', { name: 'JS', exact: true }).click();
  await page.locator('.cm-content').fill('document.documentElement.dataset.portable="yes";');
  await workspace(page, 'Metadata & embeds').click();
  await page
    .getByLabel('Public deployment URL', { exact: true })
    .fill('https://example.org/river/');
  await page.getByLabel('Website title', { exact: true }).fill('The latest title');
  await page
    .getByLabel('Website description', { exact: true })
    .fill('A portable profile with static social metadata.');
  const files = await exportFiles(page, 'phase3-latest', 'selfHosted');
  expect(files['project.json']).toBeUndefined();
  expect(strFromU8(files['index.html'])).toContain('<title>The latest title</title>');
  expect(strFromU8(files['index.html'])).toContain('https://example.org/river/assets/');
  expect(files['assets/favicon.png'].slice(1, 4)).toEqual(new Uint8Array([80, 78, 71]));
  expect(strFromU8(files['js/script.js'])).toContain('dataset.portable');
  await mkdir('work/phase3-export', { recursive: true });
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('/')) {
      await mkdir(path.resolve('work/phase3-export', name), { recursive: true });
      continue;
    }
    const target = path.resolve('work/phase3-export', name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, data);
  }
  let server: ChildProcess | undefined;
  try {
    server = spawn(process.execPath, ['server.js'], {
      cwd: path.resolve('work/phase3-export'),
      env: { ...process.env, PORT: '3498' },
      stdio: 'ignore',
    });
    await expect
      .poll(async () =>
        fetch('http://127.0.0.1:3498')
          .then((r) => r.status)
          .catch(() => 0),
      )
      .toBe(200);
    const standalone = await context.newPage();
    const apiCalls: string[] = [];
    standalone.on('request', (r) => {
      if (r.url().includes('/api/')) apiCalls.push(r.url());
    });
    await standalone.goto('http://127.0.0.1:3498');
    await expect(standalone.locator('#portable-marker')).toHaveText('Independent export');
    await expect(standalone.locator('html')).toHaveAttribute('data-portable', 'yes');
    expect(await standalone.title()).toBe('The latest title');
    expect(apiCalls).toEqual([]);
    await standalone.close();
  } finally {
    server?.kill();
  }
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await openProjectMenu(page);
  await page.getByRole('menuitem', { name: /Download Project Backup My new space/ }).click();
  const backupDownload = page.waitForEvent('download');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Download Project Backup', exact: true })
    .click();
  const backup = await backupDownload;
  const backupPath = (await backup.path())!;
  const content = unzipSync(await readFile(backupPath));
  expect(content['backup.json']).toBeDefined();
  expect(content['index.html']).toBeUndefined();
  await page.getByLabel('Import backup', { exact: true }).setInputFiles(backupPath);
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('Phase Three Guest');
  await workspace(page, 'Metadata & embeds').click();
  await expect(page.getByLabel('Website title', { exact: true })).toHaveValue('The latest title');
});

let fixture: Awaited<ReturnType<typeof cloudFixture>>;
test.beforeAll(async () => {
  fixture = await cloudFixture();
});
test.afterAll(async () => {
  await fixture?.close();
});
test('automatic cloud saves cross profiles, survive offline refresh, and reconcile divergent work', async ({
  browser,
}) => {
  test.setTimeout(120000);
  const cookie = await fixture.session('sync-journey');
  const first = await browser.newContext(),
    second = await browser.newContext();
  try {
    await first.addCookies([cookie]);
    await second.addCookies([cookie]);
    const page = await first.newPage();
    await guest(page, fixture.origin);
    await page.getByRole('button', { name: 'Enable cloud saving' }).click();
    await expect(page.locator('.studio-header .save-status summary')).toContainText(
      'Saved to cloud',
    );
    await page.getByLabel('Display name', { exact: true }).fill('Cloud version one');
    await upload(page, 'Profile picture');
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: 'sync-journey' }))?.assets.filter(
            (a) => a.ready,
          ).length,
      )
      .toBe(1);
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: 'sync-journey' }))?.projects[0].document
            .config.profile.avatar,
      )
      .toBeTruthy();
    const remote = await second.newPage();
    await remote.goto(`${fixture.origin}/dashboard`);
    await remote.getByRole('button', { name: /^Open Editor · cloud project / }).click();
    await expect(remote.getByLabel('Display name', { exact: true })).toHaveValue(
      'Cloud version one',
    );
    await expect(remote.locator('.asset-selector img').first()).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await first.setOffline(true);
    await page.getByLabel('Display name', { exact: true }).fill('Offline draft restored');
    await expect(page.locator('.studio-header .save-status summary')).toContainText(
      'Saved locally',
    );
    await page.reload();
    await expect(page.getByLabel('Display name', { exact: true })).toHaveValue(
      'Offline draft restored',
    );
    await expect(page.locator('.studio-header .save-status summary')).toContainText('Offline');
    await first.setOffline(false);
    await expect(page.locator('.studio-header .save-status summary')).toContainText(
      'Saved to cloud',
      { timeout: 20000 },
    );
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: 'sync-journey' }))?.projects[0].document
            .config.profile.name,
      )
      .toBe('Offline draft restored');
    const revision = (await fixture.store.accounts.findOne({ _id: 'sync-journey' }))!.projects[0]
      .revision;
    await page.reload();
    await expect(page.getByLabel('Display name', { exact: true })).toHaveValue(
      'Offline draft restored',
    );
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await expect(page.locator('.cloud-project')).toHaveCount(1);
    await expect(page.locator('.project-tile')).toHaveCount(0);
    await page.getByRole('button', { name: /^Open Editor · cloud project / }).click();
    await expect(page.getByLabel('Display name', { exact: true })).toHaveValue(
      'Offline draft restored',
    );
    expect(
      (await fixture.store.accounts.findOne({ _id: 'sync-journey' }))!.projects[0].revision,
    ).toBe(revision);
    // Other profile pulls latest, then both make independent edits.
    await remote.getByRole('button', { name: 'Dashboard' }).click();
    await remote.getByRole('button', { name: /^Open Editor · cloud project / }).click();
    await expect(remote.getByLabel('Display name', { exact: true })).toHaveValue(
      'Offline draft restored',
    );
    await first.setOffline(true);
    await page.getByLabel('Display name', { exact: true }).fill('Local conflict draft');
    await expect(page.locator('.studio-header .save-status summary')).toContainText(
      'Saved locally',
    );
    await remote.getByLabel('Display name', { exact: true }).fill('Other device final');
    await expect(remote.locator('.studio-header .save-status summary')).toContainText(
      'Saved to cloud',
    );
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: 'sync-journey' }))?.projects[0].document
            .config.profile.name,
      )
      .toBe('Other device final');
    await first.setOffline(false);
    await expect(page.locator('.studio-header .save-status summary')).toContainText(
      'Cloud conflict',
      { timeout: 20000 },
    );
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await page.getByRole('button', { name: /^Open Editor · cloud project / }).click();
    await expect(page.getByLabel('Display name', { exact: true })).toHaveValue(
      'Other device final',
    );
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await expect(page.locator('.project-tile')).toHaveCount(1);
    expect((await fixture.store.accounts.findOne({ _id: 'sync-journey' }))!.projects).toHaveLength(
      1,
    );
  } finally {
    await first.close();
    await second.close();
  }
});

test('mobile navigation, search, metadata, dialogs and numeric dimensions remain usable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await guest(page);
  await page.getByRole('button', { name: 'Categories', exact: true }).click();
  await page.getByLabel('Search settings').fill('blur');
  await page.getByRole('button', { name: 'Glass blur layout', exact: true }).click();
  await expect(page.getByLabel('Glass blur', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Glass blur', { exact: true })).toBeFocused();
  for (const name of [
    'Profile',
    'Background',
    'Social links',
    'Buttons',
    'Layout',
    'Typography',
    'Animations',
    'Effects',
    'Footer',
  ]) {
    await category(page, name).click();
    await expect(page.locator('.context-heading h2')).toHaveText(name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await workspace(page, 'Assets').click();
  await expect(page.getByLabel('Search assets', { exact: true })).toBeVisible();
  await workspace(page, 'Source code').click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await workspace(page, 'Metadata & embeds').click();
  await page.getByLabel('Website title', { exact: true }).fill('Mobile metadata');
  await page.getByRole('button', { name: 'Preview', exact: true }).last().click();
  if (await page.getByLabel('Preview settings', { exact: true }).isVisible())
    await page.getByLabel('Preview settings', { exact: true }).click();
  await page.getByLabel('Custom preview width').fill('390');
  await page.getByLabel('Custom preview width').press('Enter');
  await page.getByLabel('Custom preview height').fill('1200');
  await page.getByLabel('Custom preview height').press('Enter');
  await page.getByRole('button', { name: 'Swap width and height' }).click();
  await expect(page.getByLabel('Custom preview width')).toHaveValue('1200');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('.mobile-studio-tabs')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Export Website', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(
    await page.getByRole('dialog').evaluate((n) => n.getBoundingClientRect().right <= innerWidth),
  ).toBe(true);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.screenshot({ path: 'work/phase3-mobile-landscape.png' });
});

test('public pages fit narrow phones and tablet widths', async ({ page }) => {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    for (const route of [
      '/',
      '/templates',
      '/features',
      '/signin',
      '/dashboard',
      '/account',
      '/docs',
      '/docs/import-export',
      '/faq',
      '/privacy',
      '/availability',
    ]) {
      await page.goto(route);
      await expect(page.locator('main').first()).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${route} at ${width}px`,
      ).toBe(true);
    }
  }
});

test('square GIF and video backgrounds cover tall mobile pages through scrolling and rotation', async ({
  page,
}) => {
  await guest(page);
  await page
    .getByLabel('Biography', { exact: true })
    .fill(
      Array.from({ length: 24 }, (_, i) => `Line ${i + 1}: a taller personal website.`).join('\n'),
    );
  await category(page, 'Background').click();
  await page.getByLabel('Background type', { exact: true }).selectOption('image');
  await page
    .getByLabel('Upload Background file', { exact: true })
    .setInputFiles('tests/fixtures/animated.gif');
  await page.getByLabel('Custom preview width').fill('390');
  await page.getByLabel('Custom preview width').press('Enter');
  await page.getByLabel('Custom preview height').fill('844');
  await page.getByLabel('Custom preview height').press('Enter');
  const frame = page.frameLocator('iframe[title="Your website live preview"]');
  await expect(frame.locator('.background img')).toHaveJSProperty('naturalWidth', 256);
  const coverage = () =>
    frame.locator('.background').evaluate((n) => {
      const r = n.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        height: innerHeight,
        overflow: document.documentElement.scrollWidth > innerWidth,
        tall: document.documentElement.scrollHeight > innerHeight,
      };
    });
  await frame.locator('body').evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  let bounds = await coverage();
  expect(bounds.top).toBeLessThanOrEqual(0);
  expect(bounds.bottom).toBeGreaterThanOrEqual(bounds.height);
  expect(bounds.tall).toBe(true);
  expect(bounds.overflow).toBe(false);
  for (const height of ['640', '844']) {
    await page.getByLabel('Custom preview height').fill(height);
    await page.getByLabel('Custom preview height').press('Enter');
    await expect
      .poll(async () => {
        const b = await coverage();
        return b.bottom >= b.height;
      })
      .toBe(true);
  }
  await page.getByRole('button', { name: 'Swap width and height' }).click();
  await expect
    .poll(async () => {
      const b = await coverage();
      return b.bottom >= b.height && !b.overflow;
    })
    .toBe(true);
  await page.getByLabel('Background sizing', { exact: true }).selectOption('contain');
  await expect(frame.locator('.background img')).toHaveCSS('object-fit', 'contain');
  await page.getByLabel('Background sizing', { exact: true }).selectOption('stretch');
  await expect(frame.locator('.background img')).toHaveCSS('object-fit', 'fill');
  await (
    await reveal(page.getByLabel('Background behavior', { exact: true }))
  ).selectOption('scroll');
  await expect(frame.locator('.background')).toHaveCSS('position', 'absolute');
  await expect
    .poll(() =>
      frame
        .locator('.background')
        .evaluate(
          (n) =>
            n.getBoundingClientRect().height >=
            document.querySelector('.stage')!.getBoundingClientRect().height,
        ),
    )
    .toBe(true);
  await category(page, 'Profile').click();
  await page.getByLabel('Existing Profile picture').selectOption({ label: 'animated.gif' });
  const files = await exportFiles(page, 'animated-favicon');
  expect(files['assets/favicon.png']).toBeDefined();
  expect(Object.keys(files).some((key) => key.endsWith('.gif'))).toBe(true);
  await category(page, 'Background').click();
  await page.getByLabel('Background type', { exact: true }).selectOption('video');
  await page
    .getByLabel('Upload Background file', { exact: true })
    .setInputFiles('tests/fixtures/background.webm');
  await (
    await reveal(page.getByLabel('Background behavior', { exact: true }))
  ).selectOption('fixed');
  await expect(frame.locator('.background video')).toHaveAttribute('playsinline', '');
  await expect
    .poll(() =>
      frame.locator('.background video').evaluate((n) => (n as HTMLVideoElement).readyState),
    )
    .toBeGreaterThan(1);
  bounds = await coverage();
  expect(bounds.top).toBeLessThanOrEqual(0);
  expect(bounds.bottom).toBeGreaterThanOrEqual(bounds.height);
  await page.screenshot({ path: 'work/phase3-background-video.png' });
});

test('asset quota fallback, missing files, shared copies and versioned replacements stay honest', async ({
  browser,
}) => {
  test.setTimeout(120000);
  const limit = fixture.store.config.maxAssetBytes;
  fixture.store.config.maxAssetBytes = png.length;
  const first = await browser.newContext(),
    second = await browser.newContext();
  try {
    const cookie = await fixture.session('asset-journey');
    await first.addCookies([cookie]);
    await second.addCookies([cookie]);
    const page = await first.newPage();
    await guest(page, fixture.origin);
    await page.getByRole('button', { name: 'Enable cloud saving' }).click();
    await expect(page.locator('.studio-header .save-status summary')).toContainText(
      'Saved to cloud',
    );
    await upload(page, 'Profile picture', 'cloud-one.png');
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: 'asset-journey' }))?.assets.filter(
            (a) => a.ready,
          ).length,
      )
      .toBe(1);
    await category(page, 'Background').click();
    await page.getByLabel('Background type', { exact: true }).selectOption('image');
    await upload(page, 'Background file', 'local-two.png');
    await expect(page.locator('.notification')).toContainText('cloud storage is full');
    await expect(page.locator('.notification')).toHaveClass(/notice-warning/);
    await expect(page.locator('.studio-header .save-status summary')).toContainText(
      'Saved to cloud',
    );
    let account = (await fixture.store.accounts.findOne({ _id: 'asset-journey' }))!;
    expect(account.assets).toHaveLength(1);
    expect(account.projects[0].document.assets).toHaveLength(2);
    const originalId = account.projects[0].document.id,
      sharedId = account.projects[0].document.config.profile.avatar!;
    const remote = await second.newPage();
    await remote.goto(`${fixture.origin}/dashboard`);
    await remote.getByRole('button', { name: /^Open Editor · cloud project / }).click();
    await workspace(remote, 'Assets').click();
    await expect(
      remote.locator('.editor-asset').filter({ hasText: 'local-two.png' }),
    ).toContainText('Unavailable on this device');
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await page.locator('.cloud-project .action-menu').first().locator('summary').click();
    await page
      .locator('.cloud-project')
      .first()
      .getByRole('menuitem', { name: 'Duplicate', exact: true })
      .click();
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: 'asset-journey' }))?.projects.length,
      )
      .toBe(2);
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await page
      .locator('.cloud-project')
      .first()
      .getByRole('button', { name: /^Open Editor · cloud project / })
      .click();
    await workspace(page, 'Assets').click();
    page.on('dialog', (dialog) => void dialog.accept());
    await page
      .locator('.editor-asset')
      .filter({ hasText: 'cloud-one.png' })
      .getByRole('button', { name: 'Remove cloud copy', exact: true })
      .click();
    await expect(page.locator('.notification')).toContainText(
      /another cloud project|other cloud projects|shared/i,
    );
    expect(
      (await fixture.store.accounts.findOne({ _id: 'asset-journey' }))!.assets.some(
        (a) => a.id === sharedId,
      ),
    ).toBe(true);
    await page
      .locator('.editor-asset')
      .filter({ hasText: 'cloud-one.png' })
      .locator('input[type=file]')
      .setInputFiles('tests/fixtures/square.png');
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: 'asset-journey' }))?.projects.find(
            (p) => p.document.id === originalId,
          )?.document.config.profile.avatar,
      )
      .not.toBe(sharedId);
    account = (await fixture.store.accounts.findOne({ _id: 'asset-journey' }))!;
    expect(
      account.projects.find((p) => p.document.id !== originalId)!.document.config.profile.avatar,
    ).toBe(sharedId);
    expect(account.assets).toHaveLength(1);
    await expect(page.locator('.editor-asset').filter({ hasText: 'square.png' })).toContainText(
      'Stored on this device',
    );
    const files = await exportFiles(page, 'quota-local-export');
    expect(
      Object.keys(files).filter(
        (k) => k.startsWith('assets/') && !k.endsWith('/') && !k.includes('favicon.'),
      ),
    ).toHaveLength(2);
    // Delete the last cloud reference offline; its durable removal resumes after refresh.
    await remote.getByRole('button', { name: 'Dashboard' }).click();
    await expect(remote.locator('.cloud-project')).toHaveCount(2);
    await remote
      .locator('.cloud-project')
      .last()
      .getByRole('button', { name: /^Open Editor · cloud project / })
      .click();
    await workspace(remote, 'Assets').click();
    await remote.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await second.setOffline(true);
    remote.on('dialog', (dialog) => void dialog.accept());
    await remote
      .locator('.editor-asset')
      .filter({ hasText: 'cloud-one.png' })
      .getByRole('button', { name: 'Permanently delete cloud-one.png' })
      .click();
    await expect(remote.locator('.editor-asset').filter({ hasText: 'cloud-one.png' })).toHaveCount(
      0,
    );
    await expect(remote.locator('.studio-header .save-status summary')).toContainText(
      'Saved locally',
    );
    await remote.reload();
    await second.setOffline(false);
    await expect
      .poll(
        async () => (await fixture.store.accounts.findOne({ _id: 'asset-journey' }))?.assets.length,
        { timeout: 20000 },
      )
      .toBe(0);
    await page
      .locator('.editor-asset')
      .filter({ hasText: 'local-two.png' })
      .getByRole('button', { name: 'Sync file', exact: true })
      .click();
    await expect
      .poll(
        async () => (await fixture.store.accounts.findOne({ _id: 'asset-journey' }))?.assets.length,
      )
      .toBe(1);
  } finally {
    fixture.store.config.maxAssetBytes = limit;
    await first.close();
    await second.close();
  }
});
