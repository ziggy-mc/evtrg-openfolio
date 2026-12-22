import { createGuest, selectCategory } from './ux-helpers';
import { test, expect, type Page } from '@playwright/test';
import { readFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { unzipSync, strFromU8 } from 'fflate';
import { cloudFixture } from './cloud-fixture';

test.use({ trace: 'off' });
const category = (page: import('@playwright/test').Page, name: string) => ({
  click: () => selectCategory(page, name),
});
const digest = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
async function cached(p: Page) {
  return p.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('openfolio');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const rows = await new Promise<
      {
        meta: { id: string; name: string };
        blob?: Blob;
        bytes?: ArrayBuffer;
        status: string;
        hash?: string;
      }[]
    >((resolve) => {
      const r = db.transaction('assets').objectStore('assets').getAll();
      r.onsuccess = () => resolve(r.result);
    });
    db.close();
    return Promise.all(
      rows.map(async (a) => ({
        id: a.meta.id,
        name: a.meta.name,
        size: a.bytes?.byteLength ?? a.blob?.size ?? 0,
        status: a.status,
        hash:
          a.bytes || a.blob
            ? Array.from(
                new Uint8Array(
                  await crypto.subtle.digest('SHA-256', a.bytes || (await a.blob!.arrayBuffer())),
                ),
              )
                .map((v) => v.toString(16).padStart(2, '0'))
                .join('')
            : undefined,
      })),
    );
  });
}
async function exported(p: Page) {
  await p.getByRole('button', { name: 'Export Website', exact: true }).click();
  const waiting = p.waitForEvent('download');
  await p.getByRole('dialog').getByRole('button', { name: 'Export Website', exact: true }).click();
  return unzipSync(await readFile((await (await waiting).path())!));
}
let fixture: Awaited<ReturnType<typeof cloudFixture>>;
test.beforeAll(async () => {
  fixture = await cloudFixture(3412, true);
});
test.afterAll(async () => {
  await fixture?.close();
});

test('fresh profiles retrieve every media byte despite a stale dashboard, survive process restart and isolate account switches', async ({
  browser,
}) => {
  test.setTimeout(180000);
  const user = 'asset-transfer',
    cookie = await fixture.session(user);
  const first = await browser.newContext(),
    second = await browser.newContext();
  const third = await browser.newContext();
  try {
    await first.addCookies([cookie]);
    await second.addCookies([cookie]);
    const a = await first.newPage(),
      b = await second.newPage();
    await createGuest(a, fixture.origin);
    await a.getByLabel('Display name', { exact: true }).fill('Asset transfer');
    await a.getByRole('button', { name: 'Enable cloud saving' }).click();
    await expect
      .poll(async () => (await fixture.store.accounts.findOne({ _id: user }))?.projects.length)
      .toBe(1);
    // B has an account snapshot from BEFORE A uploads anything and no local project/cache.
    await b.goto(`${fixture.origin}/dashboard`);
    expect(await cached(b)).toEqual([]);
    const png = await readFile('tests/fixtures/square.png'),
      gif = await readFile('tests/fixtures/animated.gif');
    const video = await readFile('tests/fixtures/background.webm'),
      font = await readFile('tests/fixtures/sync-test.ttf');
    const audio = Buffer.alloc(2044);
    audio.write('RIFF');
    audio.writeUInt32LE(2036, 4);
    audio.write('WAVEfmt ', 8);
    audio.writeUInt32LE(16, 16);
    audio.writeUInt16LE(1, 20);
    audio.writeUInt16LE(1, 22);
    audio.writeUInt32LE(8000, 24);
    audio.writeUInt32LE(16000, 28);
    audio.writeUInt16LE(2, 32);
    audio.writeUInt16LE(16, 34);
    audio.write('data', 36);
    audio.writeUInt32LE(2000, 40);
    const files = [
      ['avatar.png', png],
      ['background.png', png],
      ['animation.gif', gif],
      ['movie.webm', video],
      ['sound.wav', audio],
      ['font.ttf', font],
      ['favicon.png', png],
      ['social.png', png],
    ] as const;
    await a
      .getByLabel('Upload Profile picture', { exact: true })
      .setInputFiles({ name: files[0][0], mimeType: 'image/png', buffer: png });
    await category(a, 'Assets').click();
    for (const [name, buffer] of files.slice(1)) {
      await a
        .locator('.upload-zone input[type=file]')
        .setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
      await expect(
        a.locator('.editor-asset').filter({ has: a.getByText(name, { exact: true }) }),
      ).toBeVisible();
    }
    await category(a, 'Background').click();
    await a.getByLabel('Background type', { exact: true }).selectOption('image');
    await a.getByLabel('Existing Background file').selectOption({ label: 'background.png' });
    await category(a, 'Metadata & embeds').click();
    await a.getByLabel('Existing Social preview image').selectOption({ label: 'social.png' });
    await a.getByLabel('Favicon source', { exact: true }).selectOption('custom');
    await a.getByLabel('Existing Custom favicon').selectOption({ label: 'favicon.png' });
    await category(a, 'Source code').click();
    await a
      .locator('.cm-content')
      .fill('<!-- All runtime media travel with this advanced-source project. -->');
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: user }))?.assets.filter((f) => f.ready)
            .length,
      )
      .toBe(files.length);
    await expect(a.locator('.studio-header .save-status summary')).toContainText('Saved to cloud');
    const downloaded: string[] = [];
    b.on('response', (r) => {
      if (
        r.url().includes('/api/assets/') &&
        r.status() === 200 &&
        r.request().headers()['x-openfolio-thumbnail'] !== '1'
      )
        downloaded.push(r.url());
    });
    await b.getByRole('button', { name: /^Open Editor · cloud project / }).click();
    await expect(b.getByLabel('Display name', { exact: true })).toHaveValue('Asset transfer');
    await expect
      .poll(async () => (await cached(b)).filter((f) => f.size).length)
      .toBe(files.length);
    expect(downloaded).toHaveLength(files.length);
    for (const [name, bytes] of files)
      expect((await cached(b)).find((f) => f.name === name)).toMatchObject({
        size: bytes.length,
        hash: digest(bytes),
        status: 'synced',
      });
    const frame = b.frameLocator('iframe[title="Your website live preview"]');
    await expect(frame.locator('.background img')).toHaveJSProperty('naturalWidth', 256);
    await expect(frame.locator('img.avatar')).toHaveJSProperty('naturalWidth', 256);
    await category(b, 'Assets').click();
    await expect(b.locator('.editor-asset')).toHaveCount(files.length);
    for (const img of await b.locator('.editor-asset img').all())
      await expect(img).toHaveJSProperty('naturalWidth', 256);
    const zip = await exported(b),
      hashes = Object.values(zip).map(digest);
    for (const [, bytes] of files) expect(hashes).toContain(digest(bytes));
    expect(zip['project.json']).toBeUndefined();
    expect(zip['assets/favicon.png']).toBeDefined();
    for (const name of ['index.html', 'css/style.css', 'js/script.js']) {
      expect(strFromU8(zip[name])).not.toContain('/api/assets/');
      expect(strFromU8(zip[name])).not.toContain('blob:');
    }
    await category(b, 'Background').click();
    await b.getByLabel('Existing Background file').selectOption({ label: 'animation.gif' });
    await expect(frame.locator('.background img')).toHaveJSProperty('naturalWidth', 256);
    await expect(b.locator('.studio-header .save-status summary')).toContainText('Saved to cloud');
    const project = (await fixture.store.accounts.findOne({ _id: user }))!.projects[0].document;
    await fixture.restart(); // Terminates the API process, then reconnects to the same MongoDB and disk directory.
    await third.addCookies([await fixture.session(user)]);
    const c = await third.newPage();
    await c.goto(`${fixture.origin}/dashboard`);
    expect(await cached(c)).toEqual([]);
    await c.getByRole('button', { name: /^Open Editor · cloud project / }).click();
    await expect
      .poll(async () => (await cached(c)).filter((f) => f.size).length)
      .toBe(files.length);
    await c.goto(`${fixture.origin}/account`);
    await c.getByRole('button', { name: 'Sign out', exact: true }).click();
    expect((await cached(c)).filter((f) => f.size)).toHaveLength(files.length);
    const other = await fixture.session('other-asset-account');
    await third.addCookies([other]);
    await c.goto(`${fixture.origin}/builder/${project.id}`);
    await c
      .getByLabel('Display name', { exact: true })
      .fill('Local while another account is signed in');
    await expect(c.locator('.studio-header .save-status summary')).toContainText('Saved locally');
    expect(
      (await fixture.store.accounts.findOne({ _id: 'other-asset-account' }))!.projects,
    ).toEqual([]);
    const denied = await third.request.get(`${fixture.origin}/api/assets/${project.assets[0].id}`);
    expect(denied.status()).toBe(404);
    await third.addCookies([await fixture.session(user)]);
    await c.reload();
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: user }))!.projects[0].document.config.profile
            .name,
        { timeout: 20000 },
      )
      .toBe('Local while another account is signed in');
    expect((await cached(c)).filter((f) => f.size)).toHaveLength(files.length);
    await expect(c.locator('.studio-header .save-status summary')).toContainText('Saved to cloud');
    // Removing only the cloud copy keeps local bytes but must survive ordinary later edits.
    c.on('dialog', (d) => void d.accept());
    await c.goto(`${fixture.origin}/account`);
    await c.getByRole('button', { name: 'Remove cloud avatar.png', exact: true }).click();
    await expect
      .poll(async () => (await fixture.store.accounts.findOne({ _id: user }))!.assets.length)
      .toBe(files.length - 1);
    await c.goto(`${fixture.origin}/builder/${project.id}`);
    await c.getByLabel('Display name', { exact: true }).fill('Cloud deletion stays deleted');
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: user }))!.projects[0].document.config.profile
            .name,
        { timeout: 20000 },
      )
      .toBe('Cloud deletion stays deleted');
    expect(
      (await fixture.store.accounts.findOne({ _id: user }))!.assets.some(
        (f) => f.name === 'avatar.png',
      ),
    ).toBe(false);
    expect((await cached(c)).find((f) => f.name === 'avatar.png')?.size).toBe(png.length);
  } finally {
    await first.close();
    await second.close();
    await third.close();
  }
});

test('retries failed uploads and downloads automatically, warns before incomplete export, preserves the real 10 MB quota and tombstones', async ({
  browser,
}) => {
  test.setTimeout(180000);
  const user = 'asset-retry',
    cookie = await fixture.session(user);
  const first = await browser.newContext(),
    second = await browser.newContext();
  try {
    await first.addCookies([cookie]);
    await second.addCookies([cookie]);
    const a = await first.newPage(),
      b = await second.newPage();
    let failedUpload = false,
      lostReceipt = false;
    await a.route('**/api/assets/*', async (route) => {
      if (route.request().method() === 'POST' && !failedUpload) {
        failedUpload = true;
        await route.fulfill({
          status: 503,
          json: { error: { code: 'TEMPORARY', message: 'Temporary storage failure' } },
        });
      } else if (route.request().method() === 'POST' && !lostReceipt) {
        lostReceipt = true;
        expect((await route.fetch()).status()).toBe(201);
        await route.fulfill({
          status: 503,
          json: {
            error: { code: 'LOST_RECEIPT', message: 'Upload persisted but its response was lost' },
          },
        });
      } else await route.continue();
    });
    await createGuest(a, fixture.origin);
    await a.getByRole('button', { name: 'Enable cloud saving' }).click();
    await a
      .getByLabel('Upload Profile picture', { exact: true })
      .setInputFiles('tests/fixtures/square.png');
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: user }))?.assets.filter((f) => f.ready)
            .length,
        { timeout: 20000 },
      )
      .toBe(1);
    expect(failedUpload).toBe(true);
    await expect(a.locator('.studio-header .save-status summary')).toContainText('Saved to cloud');
    expect(lostReceipt).toBe(true);
    expect((await cached(a))[0].status).toBe('synced');
    let failDownloads = true;
    await b.route('**/api/assets/*', async (route) => {
      if (failDownloads && route.request().method() === 'GET')
        await route.fulfill({ status: 503, body: 'temporary failure' });
      else await route.continue();
    });
    await b.goto(`${fixture.origin}/dashboard`);
    await b.getByRole('button', { name: /^Open Editor · cloud project / }).click();
    await category(b, 'Assets').click();
    await expect(b.locator('.editor-asset')).toContainText('Unavailable on this device');
    await b.getByRole('button', { name: 'Export Website', exact: true }).click();
    await expect(b.getByRole('dialog')).toContainText('square.png');
    await expect(
      b.getByRole('dialog').getByRole('button', { name: 'Export Website', exact: true }),
    ).toBeDisabled();
    await b.getByRole('button', { name: 'Cancel', exact: true }).click();
    failDownloads = false;
    await expect
      .poll(async () => (await cached(b)).filter((f) => f.size).length, { timeout: 20000 })
      .toBe(1);
    await expect(b.locator('.editor-asset')).toContainText('Synced to cloud');
    // An externally missing server file is repaired automatically by A's original local blob.
    let account = (await fixture.store.accounts.findOne({ _id: user }))!;
    await rm(fixture.store.path(user, account.generation, account.assets[0].fileId!));
    await expect
      .poll(
        async () => {
          const r = await first.request.get(`${fixture.origin}/api/assets/${account.assets[0].id}`);
          return r.status();
        },
        { timeout: 20000 },
      )
      .toBe(200);
    // A valid PNG larger than the actual per-account quota stays local, with its full bytes intact.
    const image = await readFile('tests/fixtures/square.png');
    const huge = Buffer.concat([image, Buffer.alloc(10485761 - image.length)]);
    await category(a, 'Background').click();
    await a.getByLabel('Background type', { exact: true }).selectOption('image');
    await a
      .getByLabel('Upload Background file', { exact: true })
      .setInputFiles({ name: 'over-ten-megabytes.png', mimeType: 'image/png', buffer: huge });
    await expect(a.locator('.notification')).toContainText('cloud storage is full');
    await expect
      .poll(async () => (await cached(a)).find((f) => f.name === 'over-ten-megabytes.png')?.size)
      .toBe(10485761);
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: user }))?.projects[0].document.assets.length,
      )
      .toBe(2);
    account = (await fixture.store.accounts.findOne({ _id: user }))!;
    expect(account.assets).toHaveLength(1);
    await b.getByRole('button', { name: 'Dashboard' }).click();
    await b.getByRole('button', { name: /^Open Editor · cloud project / }).click();
    await category(b, 'Assets').click();
    await expect(
      b.locator('.editor-asset').filter({ hasText: 'over-ten-megabytes.png' }),
    ).toContainText('Unavailable on this device');
    const removed = account.assets[0].id;
    b.on('dialog', (d) => void d.accept());
    await b.getByRole('button', { name: 'Permanently delete square.png' }).click();
    await expect
      .poll(
        async () =>
          (await fixture.store.accounts.findOne({ _id: user }))!.projects[0].document
            .deletedAssetIds,
        // A deletion may wait for an in-flight upload/retry before the outbox can sync it.
        { timeout: 20000 },
      )
      .toContain(removed);
    await b.reload();
    await expect(b.locator('.editor-asset').filter({ hasText: 'square.png' })).toHaveCount(0);
    expect((await cached(b)).some((f) => f.id === removed)).toBe(false);
    await fixture.store.mutate(user, (current) => {
      current.retention.expiresAt = Date.now() - 1;
    });
    await fixture.store.expire(user);
    await a.reload();
    await expect(a.locator('.studio-header .save-status summary')).toContainText('Saved locally');
    account = (await fixture.store.accounts.findOne({ _id: user }))!;
    expect(account.projects).toEqual([]);
    expect(account.assets).toEqual([]);
    expect((await cached(a)).some((f) => f.size === huge.length)).toBe(true);
  } finally {
    await first.close();
    await second.close();
  }
});
