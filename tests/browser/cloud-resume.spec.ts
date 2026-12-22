import { expect, test as base, devices, type Page } from '@playwright/test';
import { rm, writeFile } from 'node:fs/promises';
import { cloudFixture } from './cloud-fixture';
import { createGuest } from './ux-helpers';

const test = base.extend({
  context: async ({ context, browserName, playwright }, use, info) => {
    if (browserName !== 'webkit') return use(context);
    // Headless WPE's ephemeral store rejects every IndexedDB Blob, even without
    // the app. A persistent profile exercises actual Safari file persistence.
    const profile = info.outputPath('safari-profile');
    const persistent = await playwright.webkit.launchPersistentContext(profile, {
      ...devices['iPhone 13'],
      headless: true,
    });
    try {
      await use(persistent);
    } finally {
      await persistent.close();
      await rm(profile, { recursive: true, force: true });
    }
  },
});

test.use({ trace: 'off' });
let fixture: Awaited<ReturnType<typeof cloudFixture>>;
test.beforeAll(async () => {
  fixture = await cloudFixture(3432);
});
test.afterAll(async () => {
  await fixture?.close();
});

async function enableCloud(page: Page) {
  const menu = page.locator('.project-actions-menu > summary');
  if (await menu.count()) await menu.click();
  await page.getByLabel('Enable cloud saving', { exact: true }).click();
  await expect(
    page.locator('.project-title .compact-save-status, .project-title .save-status summary'),
  ).toContainText('Saved to cloud', {
    timeout: 20000,
  });
}
async function resume(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
}
async function localState(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('openfolio', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const read = <T>(store: string) =>
        new Promise<T[]>((resolve, reject) => {
          const request = db.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      return {
        jobs: await read<{ mutationId: string }>('outbox'),
        files: (await read<{ blob?: Blob; status: string }>('assets')).map((f) => ({
          bytes: f.blob?.size,
          status: f.status,
        })),
      };
    } finally {
      db.close();
    }
  });
}
async function holdReceipt(page: Page, method: string) {
  await page.evaluate((method) => {
    const state = { received: false, mutations: [] as string[], count: 0, release: () => {} };
    Object.assign(window, { heldSave: state });
    const original = window.fetch.bind(window);
    window.fetch = async (input, options) => {
      const url = String(input);
      if (
        options?.method !== method ||
        !url.startsWith(method === 'PUT' ? '/api/projects/' : '/api/assets/')
      )
        return original(input, options);
      state.count++;
      if (method === 'PUT') state.mutations.push(JSON.parse(String(options.body)).mutationId);
      const hold = state.count === 1;
      const response = await original(input, options);
      if (!hold) return response;
      state.received = true;
      // The server persisted the save, but the suspended client never gets its receipt.
      // Deliberately ignore cancellation to exercise late-response fencing as well.
      return new Promise<Response>((resolve) => {
        state.release = () => resolve(response);
      });
    };
  }, method);
}
const held = (page: Page) =>
  page.evaluate(() => {
    const state = (
      window as unknown as { heldSave: { received: boolean; mutations: string[]; count: number } }
    ).heldSave;
    return { received: state.received, mutations: state.mutations, count: state.count };
  });
async function releaseReceipt(page: Page) {
  await page.evaluate(() =>
    (window as unknown as { heldSave: { release: () => void } }).heldSave.release(),
  );
}
async function waitForReceipt(page: Page) {
  try {
    await expect.poll(async () => (await held(page)).received, { timeout: 15000 }).toBe(true);
  } catch (error) {
    const path = test.info().outputPath('cloud-recovery-state.json');
    await writeFile(
      path,
      JSON.stringify(
        {
          held: await held(page),
          local: await localState(page),
          screen: await page.locator('body').innerText(),
        },
        null,
        2,
      ),
    );
    await test.info().attach('cloud-recovery-state', {
      contentType: 'application/json',
      path,
    });
    throw error;
  }
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`cloud projects and media recover after suspension at ${viewport.width}px`, async ({
    page,
    context,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize(viewport);
    const user = `resume-${viewport.width}`;
    await context.addCookies([await fixture.session(user)]);
    await page.addInitScript(() => {
      const original = indexedDB.open.bind(indexedDB);
      indexedDB.open = (...args) => {
        const request = original(...args);
        if (args[0] === 'openfolio')
          request.addEventListener('success', () => {
            const target = window as unknown as { idleDatabase?: IDBDatabase };
            target.idleDatabase ??= request.result;
          });
        return request;
      };
    });
    await createGuest(page, fixture.origin);
    await enableCloud(page);
    const revision = (await fixture.store.accounts.findOne({ _id: user }))!.projects[0].revision;
    await holdReceipt(page, 'PUT');
    // A closed connection without a close event also occurs while browser storage shuts down.
    await page.evaluate(() =>
      (window as unknown as { idleDatabase: IDBDatabase }).idleDatabase.close(),
    );
    await page.getByLabel('Display name', { exact: true }).fill('Saved after an idle tab');
    await waitForReceipt(page);
    await resume(page);
    await expect.poll(async () => (await localState(page)).jobs).toHaveLength(0);
    await expect(
      page.locator('.project-title .compact-save-status, .project-title .save-status summary'),
    ).toContainText('Saved to cloud');
    const retry = await held(page);
    expect(retry.mutations).toHaveLength(2);
    expect(retry.mutations[0]).toBe(retry.mutations[1]);
    let cloud = (await fixture.store.accounts.findOne({ _id: user }))!.projects[0];
    expect(cloud.revision).toBe(revision + 1);
    expect(cloud.document.config.profile.name).toBe('Saved after an idle tab');
    await releaseReceipt(page);

    await holdReceipt(page, 'POST');
    await page.getByLabel('Upload Profile picture', { exact: true }).setInputFiles({
      name: 'resumed.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEtEAAAAASUVORK5CYII=',
        'base64',
      ),
    });
    await waitForReceipt(page);
    await resume(page);
    await expect
      .poll(async () => (await localState(page)).files)
      .toEqual([{ bytes: 68, status: 'synced' }]);
    await expect.poll(async () => (await localState(page)).jobs).toHaveLength(0);
    expect((await held(page)).count).toBe(1); // Recover the persisted upload from the fresh manifest.
    await releaseReceipt(page);
    await page.getByLabel('Display name', { exact: true }).fill('Later edits still save');
    await expect
      .poll(async () => {
        cloud = (await fixture.store.accounts.findOne({ _id: user }))!.projects[0];
        return cloud.document.config.profile.name;
      })
      .toBe('Later edits still save');
    await expect(
      page.locator('.project-title .compact-save-status, .project-title .save-status summary'),
    ).toContainText('Saved to cloud');
  });
}

test('an expired mobile login preserves changes and saves them after signing in again', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const user = 'resume-expired-login';
  await context.addCookies([await fixture.session(user)]);
  await createGuest(page, fixture.origin);
  await enableCloud(page);
  await fixture.store.sessions.updateMany({ userId: user }, { $set: { expiresAt: new Date(0) } });
  await page.getByLabel('Display name', { exact: true }).fill('Local edit while signed out');
  await expect(
    page.locator('.project-title .compact-save-status, .project-title .save-status summary'),
  ).toContainText('Sign in to resume cloud saving');
  await expect.poll(async () => (await localState(page)).jobs.length).toBe(1);
  await page.locator('.project-actions-menu > summary').click();
  await page.getByRole('menuitem', { name: 'Project information', exact: true }).click();
  await expect(
    page.getByRole('dialog').getByRole('link', { name: 'Sign in to resume cloud saving' }),
  ).toHaveAttribute('href', '/api/auth/discord');
  await page.getByLabel('Close project information').click();
  expect(
    (await fixture.store.accounts.findOne({ _id: user }))!.projects[0].document.config.profile.name,
  ).not.toBe('Local edit while signed out');
  await context.addCookies([await fixture.session(user)]);
  await resume(page);
  await expect
    .poll(
      async () =>
        (await fixture.store.accounts.findOne({ _id: user }))!.projects[0].document.config.profile
          .name,
    )
    .toBe('Local edit while signed out');
  await expect(
    page.locator('.project-title .compact-save-status, .project-title .save-status summary'),
  ).toContainText('Saved to cloud');
  expect((await localState(page)).jobs).toHaveLength(0);
});

test('a larger GIF survives Load failed and a slow upload receipt without losing its lease or animation', async ({
  page,
  context,
}) => {
  test.setTimeout(120000);
  const { animatedGif } = await import('../gif-fixture');
  const { createHash } = await import('node:crypto');
  const bytes = await animatedGif();
  const expectedHash = createHash('sha256').update(bytes).digest('hex');
  const user = 'gif-network-recovery';
  await page.setViewportSize({ width: 390, height: 844 });
  await context.addCookies([await fixture.session(user)]);
  await createGuest(page, fixture.origin);
  await enableCloud(page);
  let attempts = 0;
  let uploadStarted = 0;
  let persisted = false;
  await page.route('**/api/assets/*', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    attempts++;
    if (attempts === 1) return route.abort('failed');
    expect(route.request().postDataBuffer()).toEqual(bytes);
    uploadStarted = Date.now();
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    persisted = true;
    // Real elapsed time: exceeds both the old 30-second request deadline and
    // 45-second lease, so a lost upload cannot be hidden by merely raising one.
    await new Promise((resolve) => setTimeout(resolve, 55000));
    await route.fulfill({ response });
  });
  await page
    .getByLabel('Upload Profile picture', { exact: true })
    .setInputFiles({ name: 'large-animation.gif', mimeType: 'image/gif', buffer: bytes });
  await expect.poll(() => persisted, { timeout: 20000 }).toBe(true);
  await expect.poll(() => Date.now() - uploadStarted, { timeout: 55000 }).toBeGreaterThan(47000);
  const lease = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('openfolio');
      request.onsuccess = () => resolve(request.result);
    });
    try {
      const jobs = await new Promise<
        { status: string; leaseUntil?: number; leaseOwner?: string }[]
      >((resolve) => {
        const request = db.transaction('outbox').objectStore('outbox').getAll();
        request.onsuccess = () => resolve(request.result);
      });
      return jobs[0];
    } finally {
      db.close();
    }
  });
  expect(lease.status).toBe('syncing');
  expect(lease.leaseOwner).toBeTruthy();
  expect(lease.leaseUntil).toBeGreaterThan(Date.now());
  await expect.poll(async () => (await localState(page)).jobs, { timeout: 20000 }).toHaveLength(0);
  expect(attempts).toBe(2);
  expect((await localState(page)).files).toEqual([{ bytes: bytes.length, status: 'synced' }]);
  const account = (await fixture.store.accounts.findOne({ _id: user }))!;
  expect(account.assets).toHaveLength(1);
  expect(account.assets[0]).toMatchObject({
    mime: 'image/gif',
    size: bytes.length,
    hash: expectedHash,
    ready: true,
  });
  const downloaded = await context.request.get(
    `${fixture.origin}/api/assets/${account.assets[0].id}`,
  );
  expect(downloaded.headers()['content-type']).toContain('image/gif');
  expect(await downloaded.body()).toEqual(bytes);
  await page
    .getByRole('group', { name: 'Editor view' })
    .getByRole('button', { name: 'Preview', exact: true })
    .click();
  await expect
    .poll(async () =>
      page
        .frameLocator('iframe[title="Your website live preview"]')
        .locator('.avatar')
        .evaluate(
          (image) =>
            (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0,
        ),
    )
    .toBe(true);
});
