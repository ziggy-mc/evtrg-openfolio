import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';
import request from 'supertest';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm, access, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createApp } from '../apps/api/src/app';
import { loadConfig } from '../apps/api/src/config';
import { Store, type Account } from '../apps/api/src/store';
import { newProject, newId, type Project } from '../packages/shared/src/schema';
import { DAY } from '../packages/shared/src/retention';
let mongo: MongoMemoryServer,
  client: MongoClient,
  store: Store,
  app: ReturnType<typeof createApp>,
  directory: string;
let account: Account, cookie: string, csrf: string;
const origin = 'http://localhost:3000';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEtEAAAAASUVORK5CYII=',
  'base64',
);
const put = (p: Project, revision = 0, generation = account.generation) =>
  request(app)
    .put(`/api/projects/${p.id}`)
    .set('Cookie', cookie)
    .set('Origin', origin)
    .set('x-csrf-token', csrf)
    .send({ document: p, revision, generation });
const upload = (id: string, projectId: string, bytes = png) =>
  request(app)
    .post(`/api/assets/${id}`)
    .set('Cookie', cookie)
    .set('Origin', origin)
    .set('x-csrf-token', csrf)
    .set('x-workspace-generation', account.generation)
    .set('x-project-id', projectId)
    .set('x-file-name', 'image.png')
    .set('Content-Type', 'application/octet-stream')
    .send(bytes);
beforeAll(async () => {
  directory = await mkdtemp(path.resolve('work/api-test-'));
  mongo = await MongoMemoryServer.create({
    binary: { version: '7.0.14', downloadDir: path.resolve('work/mongodb') },
  });
  client = new MongoClient(mongo.getUri());
  await client.connect();
  const config = loadConfig({
    ASSET_DIRECTORY: directory,
    SESSION_SECRET: 'test-secret-32-characters-long-enough',
    DISCORD_CLIENT_ID: 'test-client',
    DISCORD_CLIENT_SECRET: 'test-secret',
    CLOUD_ASSET_BYTES: String(png.length * 2),
  });
  store = new Store(client.db('test'), config);
  await store.init();
  app = createApp(config, store);
});
afterAll(async () => {
  await client?.close();
  await mongo?.stop();
  if (directory) await rm(directory, { recursive: true, force: true });
});
beforeEach(async () => {
  await store.previews.deleteMany({});
  await store.accounts.deleteMany({});
  await store.sessions.deleteMany({});
  account = await store.account('123', 'Test Person');
  account = await store.mutate(account._id, (a) => {
    a.consent = true;
  });
  const raw = randomBytes(32).toString('hex');
  csrf = randomBytes(32).toString('hex');
  cookie = `openfolio_session=${raw}`;
  await store.sessions.insertOne({
    _id: createHash('sha256').update(raw).digest('hex'),
    userId: account._id,
    csrf,
    expiresAt: new Date(Date.now() + DAY),
  });
});
describe('real MongoDB cloud API', () => {
  it('requests only Discord identify and rejects unverified OAuth state', async () => {
    const login = await request(app).get('/api/auth/discord');
    expect(login.status).toBe(302);
    const u = new URL(login.headers.location);
    expect(u.searchParams.get('scope')).toBe('identify');
    expect(u.searchParams.get('state')).toHaveLength(64);
    const callback = await request(app).get('/api/auth/discord/callback?code=fake&state=wrong');
    expect(callback.status).toBe(400);
    expect(callback.body.error.code).toBe('OAUTH_STATE');
  });
  it('exchanges verified OAuth state for a hashed session and discards/revokes the provider token', async () => {
    const login = await request(app).get('/api/auth/discord');
    const state = new URL(login.headers.location).searchParams.get('state');
    const stateCookie = login.headers['set-cookie'][0].split(';')[0];
    const provider = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const u = String(input);
      if (u.endsWith('/oauth2/token'))
        return new Response(
          JSON.stringify({ access_token: 'temporary-access', refresh_token: 'temporary-refresh' }),
          { status: 200 },
        );
      if (u.endsWith('/users/@me'))
        return new Response(JSON.stringify({ id: '789', username: 'OAuth Person' }), {
          status: 200,
        });
      if (u.endsWith('/token/revoke')) return new Response('', { status: 200 });
      throw new Error('Unexpected provider call');
    });
    try {
      const callback = await request(app)
        .get(`/api/auth/discord/callback?code=single-use-code&state=${state}`)
        .set('Cookie', stateCookie);
      expect(callback.status).toBe(302);
      expect(callback.headers.location).toBe('/dashboard');
      const setCookies = callback.headers['set-cookie'] as unknown as string[];
      expect(setCookies.join(';')).toContain('HttpOnly');
      const raw = setCookies
        .find((c) => c.startsWith('openfolio_session='))!
        .split(';')[0]
        .split('=')[1];
      const stored = await store.sessions.findOne({ userId: '789' });
      expect(stored?._id).toBe(createHash('sha256').update(raw).digest('hex'));
      const record = await store.accounts.findOne({ _id: '789' });
      expect(JSON.stringify(record)).not.toMatch(/temporary-access|temporary-refresh/);
      expect(provider.mock.calls.some(([u]) => String(u).endsWith('/token/revoke'))).toBe(true);
    } finally {
      provider.mockRestore();
    }
  });

  it('requires authentication, origin, CSRF and explicit consent', async () => {
    const p = newProject();
    expect((await request(app).get('/api/me')).status).toBe(401);
    expect(
      (await request(app).put(`/api/projects/${p.id}`).set('Cookie', cookie).send({})).status,
    ).toBe(403);
    await store.mutate(account._id, (a) => {
      a.consent = false;
    });
    expect((await put(p)).status).toBe(403);
  });
  it('does not extend retention for account reads, deliberate dashboard returns, or unchanged autosaves', async () => {
    const p = newProject();
    expect((await put(p)).status).toBe(200);
    const before = (await store.accounts.findOne({ _id: account._id }))!.retention.expiresAt;
    p.updatedAt = new Date(Date.now() + 5000).toISOString();
    const save = await put(p, 1);
    expect(save.body.revision).toBe(1);
    expect(
      (
        await request(app)
          .post('/api/return')
          .set('Cookie', cookie)
          .set('Origin', origin)
          .set('x-csrf-token', csrf)
      ).status,
    ).toBe(200);
    await request(app).get('/api/me').set('Cookie', cookie);
    expect((await store.accounts.findOne({ _id: account._id }))!.retention.expiresAt).toBe(before);
  });
  it('atomically limits cloud projects under concurrent requests', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => put(newProject())));
    expect(results.filter((r) => r.status === 200)).toHaveLength(3);
    expect(results.filter((r) => r.status === 409)).toHaveLength(3);
    expect((await store.accounts.findOne({ _id: account._id }))!.projects).toHaveLength(3);
  });
  it('rejects simultaneous conflicting revisions and preserves the accepted content', async () => {
    const p = newProject();
    await put(p);
    const left = structuredClone(p),
      right = structuredClone(p);
    left.config.profile.name = 'left';
    right.config.profile.name = 'right';
    const results = await Promise.all([put(left, 1), put(right, 1)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const saved = await request(app).get(`/api/projects/${p.id}`).set('Cookie', cookie);
    expect(['left', 'right']).toContain(saved.body.document.config.profile.name);
    expect(saved.body.revision).toBe(2);
  });
  it('atomically enforces aggregate file quota during simultaneous uploads', async () => {
    const p = newProject();
    await put(p);
    const ids = [newId(), newId(), newId(), newId()];
    const results = await Promise.all(ids.map((id) => upload(id, p.id)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(2);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
    const a = (await store.accounts.findOne({ _id: account._id }))!;
    expect(a.assets.reduce((n, x) => n + x.size, 0)).toBe(png.length * 2);
  });
  it('verifies signatures and prevents cross-account file access', async () => {
    const p = newProject();
    await put(p);
    expect((await upload(newId(), p.id, Buffer.from('<script>alert(1)</script>'))).status).toBe(
      415,
    );
    const id = newId();
    expect((await upload(id, p.id)).status).toBe(201);
    expect((await request(app).get(`/api/assets/${id}`)).status).toBe(401);
    await store.sessions.updateMany({}, { $set: { userId: '456' } });
    await store.account('456', 'Other');
    expect((await request(app).get(`/api/assets/${id}`).set('Cookie', cookie)).status).toBe(404);
  });
  it('blocks expired assets immediately and rejects stale recreation after cleanup', async () => {
    const p = newProject();
    await put(p);
    const id = newId();
    await upload(id, p.id);
    await store.mutate(account._id, (a) => {
      a.retention.expiresAt = Date.now() - 1;
    });
    expect((await request(app).get(`/api/assets/${id}`).set('Cookie', cookie)).status).toBe(404);
    expect((await put(p, 1)).status).toBe(410);
    const a = (await store.accounts.findOne({ _id: account._id }))!;
    expect(a.projects).toEqual([]);
    expect(a.assets).toEqual([]);
    expect(a.generation).not.toBe(account.generation);
    await expect(access(store.path(account._id, account.generation, id))).rejects.toThrow();
  });
  it('meaningful changes reset normal expiry but cannot restart vacation protection', async () => {
    const p = newProject();
    await put(p);
    await store.mutate(account._id, (a) => {
      a.retention.expiresAt = Date.now() + DAY;
    });
    p.config.profile.name = 'New name';
    await put(p, 1);
    let a = (await store.accounts.findOne({ _id: account._id }))!;
    expect(a.retention.expiresAt).toBeGreaterThan(Date.now() + 6.9 * DAY);
    await request(app)
      .post('/api/vacation')
      .set('Cookie', cookie)
      .set('Origin', origin)
      .set('x-csrf-token', csrf);
    a = (await store.accounts.findOne({ _id: account._id }))!;
    p.config.profile.name = 'Another name';
    await put(p, 2);
    expect((await store.accounts.findOne({ _id: account._id }))!.retention).toEqual(a.retention);
    expect(
      (
        await request(app)
          .post('/api/vacation')
          .set('Cookie', cookie)
          .set('Origin', origin)
          .set('x-csrf-token', csrf)
      ).status,
    ).toBe(409);
  });
  it('keeps shared files when a duplicated cloud project still references them', async () => {
    const p = newProject();
    const id = newId();
    p.assets = [{ id, name: 'image.png', mime: 'image/png', size: png.length }];
    await put(p);
    await upload(id, p.id);
    const duplicate = { ...structuredClone(p), id: newId() };
    await put(duplicate);
    const result = await request(app)
      .delete(`/api/projects/${p.id}`)
      .set('Cookie', cookie)
      .set('Origin', origin)
      .set('x-csrf-token', csrf)
      .set('x-workspace-generation', account.generation)
      .set('x-project-revision', '1');
    expect(result.status).toBe(200);
    expect((await request(app).get(`/api/assets/${id}`).set('Cookie', cookie)).status).toBe(200);
    expect((await store.accounts.findOne({ _id: account._id }))!.assets[0].projectId).toBe(
      duplicate.id,
    );
  });
  it('protects cloud files shared by another project during project-scoped deletion', async () => {
    const p = newProject();
    const id = newId();
    p.assets = [{ id, name: 'image.png', mime: 'image/png', size: png.length }];
    await put(p);
    await upload(id, p.id);
    const duplicate = { ...structuredClone(p), id: newId() };
    await put(duplicate);
    const r = await request(app)
      .delete(`/api/assets/${id}?projectId=${p.id}`)
      .set('Cookie', cookie)
      .set('Origin', origin)
      .set('x-csrf-token', csrf)
      .set('x-workspace-generation', account.generation);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('ASSET_SHARED');
    expect((await request(app).get(`/api/assets/${id}`).set('Cookie', cookie)).status).toBe(200);
  });
  it('deletes cloud content and all sessions on account deletion', async () => {
    const p = newProject();
    await put(p);
    const id = newId();
    await upload(id, p.id);
    expect(
      (
        await request(app)
          .delete('/api/account')
          .set('Cookie', cookie)
          .set('Origin', origin)
          .set('x-csrf-token', csrf)
      ).status,
    ).toBe(200);
    expect(await store.accounts.countDocuments()).toBe(0);
    expect(await store.sessions.countDocuments()).toBe(0);
    await expect(access(store.path(account._id, account.generation, id))).rejects.toThrow();
  });
  it('reclaims a crashed upload reservation even when no final file exists', async () => {
    const p = newProject();
    await put(p);
    const id = newId();
    await store.mutate(account._id, (a) => {
      a.assets.push({
        id,
        name: 'image.png',
        mime: 'image/png',
        size: png.length,
        hash: 'pending',
        ready: false,
        createdAt: Date.now() - 7200000,
        projectId: p.id,
      });
    });
    await store.cleanup();
    expect((await store.accounts.findOne({ _id: account._id }))!.assets).toEqual([]);
    expect((await store.accounts.findOne({ _id: account._id }))!.projects).toHaveLength(1);
  });
  it('orphan cleanup is idempotent and removes crash remnants after the grace period', async () => {
    const oldGeneration = randomUUID();
    const dir = path.dirname(store.path(account._id, oldGeneration, newId()));
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, newId());
    await writeFile(file, png);
    await store.cleanup(Date.now() + 2 * 3600000);
    await expect(access(file)).rejects.toThrow();
    await store.cleanup(Date.now() + 2 * 3600000);
  });
});

it('acknowledges duplicate saves before revision checks without advancing revision or retention', async () => {
  const p = newProject();
  const id = newId();
  const send = (doc: Project, revision: number, mutationId: string) =>
    request(app)
      .put(`/api/projects/${p.id}`)
      .set('Cookie', cookie)
      .set('Origin', origin)
      .set('x-csrf-token', csrf)
      .send({ document: doc, revision, generation: account.generation, mutationId });
  const first = await send(p, 0, id);
  expect(first.status).toBe(200);
  const expiry = (await store.accounts.findOne({ _id: account._id }))!.retention.expiresAt;
  const duplicate = await send({ ...p, updatedAt: new Date().toISOString() }, 0, id);
  expect(duplicate.status).toBe(200);
  expect(duplicate.body.revision).toBe(1);
  const unchanged = await send(p, 0, newId());
  expect(unchanged.status).toBe(200);
  expect(unchanged.body.revision).toBe(1);
  expect((await store.accounts.findOne({ _id: account._id }))!.retention.expiresAt).toBe(expiry);
  const changed = { ...p, title: 'Meaningful second edit' };
  expect((await send(changed, 1, newId())).body.revision).toBe(2);
  expect((await send(p, 0, id)).body.revision).toBe(2);
  expect((await send(changed, 2, id)).status).toBe(409);
});

it('reports persisted asset receipts and repairs missing filesystem bytes without changing stable IDs', async () => {
  const p = newProject(),
    id = newId();
  p.assets = [{ id, name: 'image.png', mime: 'image/png', size: png.length }];
  await put(p);
  const uploaded = await upload(id, p.id);
  expect(uploaded.status).toBe(201);
  expect(uploaded.body).toMatchObject({
    id,
    size: png.length,
    generation: account.generation,
    ready: true,
  });
  expect(uploaded.body.hash).toBe(createHash('sha256').update(png).digest('hex'));
  const stored = (await store.accounts.findOne({ _id: account._id }))!.assets[0];
  await rm(store.path(account._id, account.generation, stored.fileId!));
  const missing = await request(app).get(`/api/projects/${p.id}`).set('Cookie', cookie);
  expect(missing.body.assets[0].ready).toBe(false);
  expect((await request(app).get(`/api/assets/${id}`).set('Cookie', cookie)).status).toBe(404);
  expect((await upload(id, p.id)).status).toBe(201);
  const downloaded = await request(app).get(`/api/assets/${id}`).set('Cookie', cookie);
  expect(downloaded.body).toEqual(png);
  const repaired = (await store.accounts.findOne({ _id: account._id }))!.assets[0];
  await writeFile(
    store.path(account._id, account.generation, repaired.fileId!),
    Buffer.alloc(png.length),
  );
  expect(
    (await request(app).get(`/api/projects/${p.id}`).set('Cookie', cookie)).body.assets[0].ready,
  ).toBe(false);
  expect((await upload(id, p.id)).status).toBe(201);
  expect((await request(app).get(`/api/assets/${id}`).set('Cookie', cookie)).body).toEqual(png);
});

it('rejects downloads bound to another workspace even with a valid session', async () => {
  const p = newProject(),
    id = newId();
  await put(p);
  await upload(id, p.id);
  expect(
    (
      await request(app)
        .get(`/api/assets/${id}`)
        .set('Cookie', cookie)
        .set('x-workspace-generation', newId())
    ).status,
  ).toBe(410);
  expect(
    (
      await request(app)
        .get(`/api/projects/${p.id}`)
        .set('Cookie', cookie)
        .set('x-workspace-generation', newId())
    ).status,
  ).toBe(410);
});

it('retries abandoned matching reservations but never replaces an active upload', async () => {
  const p = newProject(),
    id = newId();
  await put(p);
  await upload(id, p.id);
  await store.mutate(account._id, (a) => {
    a.assets[0].ready = false;
  });
  expect((await upload(id, p.id)).status).toBe(503);
  await store.mutate(account._id, (a) => {
    a.assets[0].createdAt = Date.now() - 61000;
  });
  expect((await upload(id, p.id)).status).toBe(201);
  expect((await request(app).get(`/api/assets/${id}`).set('Cookie', cookie)).body).toEqual(png);
});

it('authorizes private local previews without uploading project contents and rejects other accounts', async () => {
  const projectId = newId();
  const before = (await store.accounts.findOne({ _id: account._id }))!;
  const grant = await request(app)
    .post('/api/previews')
    .set('Cookie', cookie)
    .set('Origin', origin)
    .set('x-csrf-token', csrf)
    .send({ projectId });
  expect(grant.status).toBe(201);
  expect(grant.body).toMatchObject({ projectId });
  const record = await store.previews.findOne({ _id: grant.body.id });
  expect(Object.keys(record!).sort()).toEqual(['_id', 'expiresAt', 'owner', 'projectId']);
  const after = (await store.accounts.findOne({ _id: account._id }))!;
  expect(after).toEqual(before);
  const page = await request(app).get(`/preview/${grant.body.id}`).set('Cookie', cookie);
  expect(page.status).toBe(200);
  expect(page.headers['cache-control']).toBe('no-store');
  expect(
    (await request(app).get(`/preview/${grant.body.id}/invalid`).set('Cookie', cookie)).status,
  ).toBe(404);
  expect((await request(app).get(`/preview/${grant.body.id}`)).status).toBe(401);
  const raw = randomBytes(32).toString('hex');
  await store.account('987', 'Other account');
  await store.sessions.insertOne({
    _id: createHash('sha256').update(raw).digest('hex'),
    userId: '987',
    csrf: 'other-csrf',
    expiresAt: new Date(Date.now() + DAY),
  });
  const otherCookie = `openfolio_session=${raw}`;
  expect(
    (await request(app).get(`/preview/${grant.body.id}`).set('Cookie', otherCookie)).status,
  ).toBe(403);
  expect(
    (await request(app).get(`/api/previews/${grant.body.id}`).set('Cookie', otherCookie)).status,
  ).toBe(403);
  expect(
    (await request(app).post('/api/previews').set('Cookie', cookie).send({ projectId })).status,
  ).toBe(403);
  const renewed = await request(app)
    .post('/api/previews')
    .set('Cookie', cookie)
    .set('Origin', origin)
    .set('x-csrf-token', csrf)
    .send({ projectId, previewId: grant.body.id });
  expect(renewed.body.id).toBe(grant.body.id);
  const revoke = await request(app)
    .delete(`/api/previews/${grant.body.id}`)
    .set('Cookie', cookie)
    .set('Origin', origin)
    .set('x-csrf-token', csrf);
  expect(revoke.status).toBe(200);
  expect((await request(app).get(`/preview/${grant.body.id}`).set('Cookie', cookie)).status).toBe(
    403,
  );
});

it('denies expired private grants and erases preview permissions with account deletion', async () => {
  const id = newId();
  await store.previews.insertOne({
    _id: id,
    owner: account._id,
    projectId: newId(),
    expiresAt: new Date(Date.now() - 1000),
  });
  expect((await request(app).get(`/api/previews/${id}`).set('Cookie', cookie)).status).toBe(403);
  await store.previews.updateOne({ _id: id }, { $set: { expiresAt: new Date(Date.now() + DAY) } });
  const deletion = await request(app)
    .delete('/api/account')
    .set('Cookie', cookie)
    .set('Origin', origin)
    .set('x-csrf-token', csrf);
  expect(deletion.status).toBe(200);
  expect(await store.previews.findOne({ _id: id })).toBeNull();
});

it('renews only the authorized Discord avatar reference and display name without retaining OAuth credentials or image bytes', async () => {
  let profile = { id: '45678', username: 'First name', avatar: '1234567890abcdef1234567890abcdef' };
  const provider = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/oauth2/token'))
      return new Response(JSON.stringify({ access_token: 'ephemeral-avatar-token' }));
    if (url.endsWith('/users/@me')) return new Response(JSON.stringify(profile));
    if (url.endsWith('/token/revoke')) return new Response('', { status: 200 });
    throw new Error('Unexpected provider request');
  });
  const login = async () => {
    const start = await request(app).get('/api/auth/discord');
    const state = new URL(start.headers.location).searchParams.get('state');
    const returned = await request(app)
      .get(`/api/auth/discord/callback?code=fixture&state=${state}`)
      .set('Cookie', start.headers['set-cookie'][0].split(';')[0]);
    expect(returned.status).toBe(302);
    const sessionCookie = (returned.headers['set-cookie'] as unknown as string[])
      .find((v: string) => v.startsWith('openfolio_session='))!
      .split(';')[0];
    return request(app).get('/api/me').set('Cookie', sessionCookie);
  };
  try {
    const first = await login();
    expect(first.body.avatarUrl).toBe(
      `https://cdn.discordapp.com/avatars/45678/${profile.avatar}.png?size=80`,
    );
    profile = {
      ...profile,
      username: 'Renewed name',
      avatar: 'a_abcdef1234567890abcdef1234567890',
    };
    const next = await login();
    expect(next.body.name).toBe('Renewed name');
    expect(next.body.avatarUrl).toContain(`${profile.avatar}.gif`);
    const saved = (await store.accounts.findOne({ _id: '45678' }))!;
    expect(saved.assets).toEqual([]);
    expect(saved.projects).toEqual([]);
    expect(JSON.stringify(saved)).not.toContain('ephemeral-avatar-token');
    expect(provider.mock.calls.every(([url]) => !String(url).includes('cdn.discordapp.com'))).toBe(
      true,
    );
  } finally {
    provider.mockRestore();
  }
});

it('rejects forged Showcase project writes without changing or deleting existing cloud projects', async () => {
  const { createTypedProject } = await import('../packages/shared/src/projects');
  const legacy = newProject('Existing cloud');
  expect((await put(legacy)).status).toBe(200);
  const before = await store.accounts.findOne({ _id: account._id });
  const showcase = createTypedProject('Local showcase', 'showcase');
  expect((await put(showcase)).status).toBe(403);
  const converted = { ...legacy, config: { ...legacy.config, projectType: 'showcase' as const } };
  const blocked = await put(converted, 1);
  expect(blocked.body.error.code).toBe('PROJECT_LOCAL_ONLY');
  const after = await store.accounts.findOne({ _id: account._id });
  expect(after!.projects).toEqual(before!.projects);
  expect(after!.assets).toEqual(before!.assets);
  expect((await request(app).get(`/api/projects/${legacy.id}`).set('Cookie', cookie)).status).toBe(
    200,
  );
});
it('preserves an existing Showcase cloud copy for retrieval but denies new asset bytes', async () => {
  const { createTypedProject } = await import('../packages/shared/src/projects');
  const p = createTypedProject('Previously saved', 'showcase');
  await store.mutate(account._id, (a) => {
    a.active = true;
    a.projects.push({ document: p, revision: 1, hash: 'existing' });
  });
  const result = await upload(newId(), p.id);
  expect(result.status).toBe(403);
  expect(result.body.error.code).toBe('PROJECT_LOCAL_ONLY');
  expect(
    (await request(app).get(`/api/projects/${p.id}`).set('Cookie', cookie)).body.document,
  ).toEqual(p);
  expect((await store.accounts.findOne({ _id: account._id }))!.assets).toEqual([]);
});
it('synchronizes a multi-page From Scratch document without changing account limits', async () => {
  const { createTypedProject } = await import('../packages/shared/src/projects');
  const p = createTypedProject('Mixed site', 'scratch');
  p.config.pages!.push({
    id: newId(),
    name: 'About',
    slug: 'about',
    sections: [],
    metadata: { title: 'About me' },
  });
  const result = await put(p);
  expect(result.status).toBe(200);
  const saved = await request(app).get(`/api/projects/${p.id}`).set('Cookie', cookie);
  expect(saved.body.document.config.pages).toEqual(p.config.pages);
  const me = await request(app).get('/api/me').set('Cookie', cookie);
  expect(me.body.limits.projects).toBe(3);
  expect(me.body.retention.expiresAt).toBeGreaterThan(Date.now() + 6 * DAY);
});

it('prevents an older editor from silently stripping typed project pages', async () => {
  const { createTypedProject } = await import('../packages/shared/src/projects');
  const p = createTypedProject('Modern project', 'scratch');
  p.config.pages!.push({ id: newId(), name: 'About', slug: 'about', sections: [] });
  expect((await put(p)).status).toBe(200);
  const old = structuredClone(p);
  delete old.config.projectType;
  delete old.config.pages;
  const rejected = await put(old, 1);
  expect(rejected.status).toBe(409);
  expect(rejected.body.error.code).toBe('CLIENT_OUTDATED');
  const saved = await request(app).get(`/api/projects/${p.id}`).set('Cookie', cookie);
  expect(saved.body.document).toEqual(p);
});
