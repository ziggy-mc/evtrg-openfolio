import { expect, test, devices } from '@playwright/test';
import { readFile, rm } from 'node:fs/promises';
import { cloudFixture } from './cloud-fixture';
import { createGuest } from './ux-helpers';
import { newProject, newId } from '../../packages/shared/src/schema';
import { projectContent } from '../../packages/shared/src/project-content';
import { createHash } from 'node:crypto';

test.use({ trace: 'off', viewport: { width: 390, height: 844 } });
let fixture: Awaited<ReturnType<typeof cloudFixture>>;
test.beforeAll(async () => {
  fixture = await cloudFixture(3433);
});
test.afterAll(async () => {
  await fixture?.close();
});

test('a GIF saves, syncs and survives reload when native Blob persistence is unavailable', async ({
  page,
  context,
}) => {
  const gif = await readFile('tests/fixtures/animated.gif');
  const user = 'byte-storage-gif';
  await context.addCookies([await fixture.session(user)]);
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (
        this.name === 'assets' &&
        value &&
        typeof value === 'object' &&
        (value as { blob?: unknown }).blob instanceof Blob
      )
        throw new DOMException(
          'Error preparing Blob/File data to be stored in object store',
          'UnknownError',
        );
      return key === undefined ? put.call(this, value) : put.call(this, value, key);
    };
  });
  await createGuest(page, fixture.origin);
  await page
    .getByLabel('Upload Profile picture', { exact: true })
    .setInputFiles({ name: 'stored-animation.gif', mimeType: 'image/gif', buffer: gif });
  await expect(page.locator('.asset-drop img')).toBeVisible();
  await page.locator('.project-actions-menu > summary').click();
  await page.getByRole('menuitem', { name: 'Enable cloud saving', exact: true }).click();
  await expect(page.locator('.compact-save-status')).toContainText('Saved to cloud', {
    timeout: 20000,
  });
  await expect
    .poll(async () => (await fixture.store.accounts.findOne({ _id: user }))?.assets[0]?.ready)
    .toBe(true);
  await page.reload();
  await expect(page.locator('.studio')).toBeVisible();
  await page
    .getByRole('group', { name: 'Editor view' })
    .getByRole('button', { name: 'Preview', exact: true })
    .click();
  await expect
    .poll(() =>
      page
        .frameLocator('iframe')
        .locator('img.avatar')
        .evaluate(
          (image) =>
            (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0,
        ),
    )
    .toBe(true);
  const stored = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('openfolio');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const rows = await new Promise<{ bytes?: ArrayBuffer; blob?: Blob }[]>((resolve) => {
        const request = db.transaction('assets').objectStore('assets').getAll();
        request.onsuccess = () => resolve(request.result);
      });
      return rows.map((row) => ({
        bytes: row.bytes ? Array.from(new Uint8Array(row.bytes)) : [],
        legacyBlob: row.blob instanceof Blob,
      }));
    } finally {
      db.close();
    }
  });
  expect(stored).toEqual([{ bytes: Array.from(gif), legacyBlob: false }]);
});

test('an existing version 2 GIF migrates and syncs when Safari rejects re-saving its Blob', async ({
  context: regular,
  browserName,
  playwright,
}, info) => {
  // Creating the old native-Blob fixture requires a disk profile in Linux WPE.
  // The new-write regression above and all ordinary cloud tests use the normal
  // isolated contexts, where native Blob persistence is unavailable altogether.
  const profile = info.outputPath('legacy-profile');
  const legacy =
    browserName === 'webkit'
      ? await playwright.webkit.launchPersistentContext(profile, {
          ...devices['iPhone 13'],
          headless: true,
        })
      : undefined;
  const context = legacy || regular;
  try {
    const user = 'legacy-gif-storage';
    await context.addCookies([await fixture.session(user)]);
    const generation = (await fixture.store.accounts.findOne({ _id: user }))!.generation;
    const bytes = await readFile('tests/fixtures/animated.gif');
    const hash = createHash('sha256').update(bytes).digest('hex');
    const meta = {
      id: newId(),
      name: 'already-saved.gif',
      mime: 'image/gif',
      size: bytes.length,
      hash,
    };
    const project = {
      ...newProject(),
      assets: [meta],
      cloud: { generation, revision: 0, hash: '' },
      localRevision: 1,
      localHash: '',
    };
    project.config.profile.avatar = meta.id;
    project.localHash = createHash('sha256').update(projectContent(project)).digest('hex');
    const mutationId = newId();
    const page = await context.newPage();
    await page.route(`${fixture.origin}/legacy-seed`, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>Legacy storage fixture</title>' }),
    );
    await page.goto(`${fixture.origin}/legacy-seed`);
    await page.evaluate(
      async ({ project, meta, bytes, mutationId }) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('openfolio', 2);
          request.onupgradeneeded = () => {
            const db = request.result;
            db.createObjectStore('projects', { keyPath: 'id' });
            db.createObjectStore('assets', { keyPath: 'key' }).createIndex('project', 'projectId');
            db.createObjectStore('outbox', { keyPath: 'projectId' });
            db.createObjectStore('preferences');
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const tx = db.transaction(['projects', 'assets', 'outbox'], 'readwrite');
        tx.objectStore('projects').put(project);
        tx.objectStore('assets').put({
          key: `${project.id}:${meta.id}`,
          projectId: project.id,
          meta,
          blob: new Blob([new Uint8Array(bytes)], { type: 'image/gif' }),
          hash: meta.hash,
          status: 'failed',
          syncEnabled: true,
        });
        tx.objectStore('outbox').put({
          projectId: project.id,
          mutationId,
          hash: project.localHash,
          localRevision: 1,
          status: 'retry',
          attempts: 2,
          nextAt: 0,
          error: 'Error preparing Blob/File data to be stored in object store',
        });
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
        });
        db.close();
      },
      { project, meta, bytes: Array.from(bytes), mutationId },
    );
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === 'assets' && value?.blob instanceof Blob)
          throw new DOMException(
            'Error preparing Blob/File data to be stored in object store',
            'UnknownError',
          );
        return key === undefined ? put.call(this, value) : put.call(this, value, key);
      };
    });
    await page.goto(`${fixture.origin}/builder/${project.id}`);
    await expect(page.locator('.compact-save-status')).toContainText('Saved to cloud', {
      timeout: 20000,
    });
    const stored = (await fixture.store.accounts.findOne({ _id: user }))!;
    expect(stored.projects).toHaveLength(1);
    expect(stored.projects[0].document.id).toBe(project.id);
    expect(stored.assets).toHaveLength(1);
    expect(stored.assets[0]).toMatchObject({ id: meta.id, hash, mime: 'image/gif', ready: true });
    const response = await context.request.get(`${fixture.origin}/api/assets/${meta.id}`);
    expect(await response.body()).toEqual(bytes);
    await page.reload();
    await expect(page.getByLabel('Existing Profile picture')).toHaveValue(meta.id);
  } finally {
    if (legacy) {
      await legacy.close();
      await rm(profile, { recursive: true, force: true });
    }
  }
});
