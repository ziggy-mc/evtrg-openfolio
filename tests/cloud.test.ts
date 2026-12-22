import 'fake-indexeddb/auto';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { newProject, newId } from '../packages/shared/src/schema';
import {
  saveProject,
  saveAsset,
  getAssets,
  getProject,
  getSyncJob,
  listProjects,
  deleteProject,
  setPreference,
  fingerprint,
} from '../apps/web/src/storage';
import { syncAsset, syncProject, pullProject, type Account } from '../apps/web/src/cloud';
const account = (): Account => ({
  name: 'Test',
  csrf: 'test',
  generation: newId(),
  consent: true,
  active: true,
  usedBytes: 10,
  limits: { projects: 3, assetBytes: 10, projectBytes: 1048576 },
  retention: { expiresAt: Date.now() + 86400000 },
  projects: [],
  assets: [],
});
beforeEach(async () => {
  for (const p of await listProjects()) await deleteProject(p.id);
  await setPreference('quota-notice', false);
});
afterEach(() => {
  vi.restoreAllMocks();
});
it('keeps over-quota files local, notifies once, and can sync them when quota is freed', async () => {
  const p = newProject();
  const blob = new Blob(['12345']);
  const meta = { id: newId(), name: 'a.png', mime: 'image/png', size: blob.size };
  p.assets = [meta];
  await saveProject(p);
  await saveAsset({
    key: `${p.id}:${meta.id}`,
    projectId: p.id,
    meta,
    blob,
    status: 'local',
    hash: await fingerprint(blob),
  });
  const a = account();
  const remote = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({
        id: meta.id,
        hash: await fingerprint(blob),
        size: blob.size,
        generation: a.generation,
        ready: true,
      }),
      { status: 201 },
    ),
  );
  await expect(syncAsset(p.id, meta.id, a)).rejects.toThrow('Your cloud storage is full');
  expect(await syncAsset(p.id, meta.id, a)).toBe(false);
  expect(remote).not.toHaveBeenCalled();
  expect((await getAssets(p.id))[0].blob?.size).toBe(5);
  a.usedBytes = 0;
  expect(await syncAsset(p.id, meta.id, a)).toBe(true);
  expect(remote).toHaveBeenCalledOnce();
  expect((await getAssets(p.id))[0].status).toBe('synced');
});
it('does not claim a replacement matches the previous cloud copy', async () => {
  const p = newProject();
  const blob = new Blob(['changed']);
  const meta = { id: newId(), name: 'a.png', mime: 'image/png', size: blob.size };
  await saveProject(p);
  await saveAsset({
    key: `${p.id}:${meta.id}`,
    projectId: p.id,
    meta,
    blob,
    status: 'local',
    hash: await fingerprint(blob),
  });
  const a = account();
  a.assets = [{ ...meta, hash: 'previous-hash', ready: true, projectId: p.id }];
  const remote = vi.spyOn(globalThis, 'fetch');
  await expect(syncProject(p, a)).rejects.toThrow('older cloud file');
  expect(remote).not.toHaveBeenCalled();
  expect((await getAssets(p.id))[0].status).toBe('local');
});
it('preserves local work before pulling cloud revisions and records missing local-only assets', async () => {
  const p = newProject();
  p.config.profile.name = 'Local work';
  const meta = { id: newId(), name: 'only-on-first-device.png', mime: 'image/png', size: 50 };
  p.assets = [meta];
  await saveProject(p);
  const incoming = structuredClone(p);
  incoming.config.profile.name = 'Other device';
  const a = account();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({
        document: incoming,
        revision: 2,
        hash: 'cloud-hash',
        generation: a.generation,
      }),
      { status: 200 },
    ),
  );
  const pulled = await pullProject(p.id, a);
  expect(pulled.config.profile.name).toBe('Other device');
  expect((await getProject(p.id))?.assets[0].id).toBe(meta.id);
  const all = await listProjects();
  expect(all).toHaveLength(2);
  expect(all.some((p) => p.config.profile.name === 'Local work')).toBe(true);
  expect((await getAssets(p.id))[0].status).toBe('missing');
});

it('honors file synchronization opt-out without sending bytes', async () => {
  const p = newProject();
  const blob = new Blob(['private']);
  const meta = { id: newId(), name: 'private.png', mime: 'image/png', size: blob.size };
  await saveProject(p);
  await saveAsset({
    key: `${p.id}:${meta.id}`,
    projectId: p.id,
    meta,
    blob,
    status: 'local',
    syncEnabled: false,
  });
  const remote = vi.spyOn(globalThis, 'fetch');
  expect(await syncAsset(p.id, meta.id, account())).toBe(false);
  expect(remote).not.toHaveBeenCalled();
  expect((await getAssets(p.id))[0].blob?.size).toBe(blob.size);
});

it('keeps a newer local-only replacement unavailable on another device instead of serving the older cloud bytes', async () => {
  const p = newProject();
  const oldBlob = new Blob(['old']);
  const expected = await fingerprint(new Blob(['new']));
  const meta = { id: newId(), name: 'replaced.png', mime: 'image/png', size: 3, hash: expected };
  p.assets = [meta];
  const a = account();
  a.assets = [{ ...meta, hash: await fingerprint(oldBlob), ready: true, projectId: p.id }];
  const remote = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(
      new Response(
        JSON.stringify({ document: p, revision: 1, hash: 'doc', generation: a.generation }),
        { status: 200 },
      ),
    );
  await pullProject(p.id, a);
  expect(remote).toHaveBeenCalledOnce();
  expect((await getAssets(p.id))[0].status).toBe('missing');
  expect((await getAssets(p.id))[0].blob).toBeUndefined();
});

it('does not resurrect permanently deleted asset references when downloading an older cloud copy', async () => {
  const local = newProject();
  const id = newId();
  local.deletedAssetIds = [id];
  await saveProject(local);
  const cloud = structuredClone(local);
  cloud.deletedAssetIds = [];
  cloud.assets = [{ id, name: 'old.png', mime: 'image/png', size: 5 }];
  cloud.config.profile.avatar = id;
  const a = account();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({ document: cloud, revision: 3, hash: 'old', generation: a.generation }),
      { status: 200 },
    ),
  );
  const downloaded = await pullProject(local.id, a);
  expect(downloaded.assets).toEqual([]);
  expect(downloaded.config.profile.avatar).toBeUndefined();
  expect(downloaded.deletedAssetIds).toContain(id);
  expect(await getSyncJob(local.id)).toBeDefined();
  expect(await getAssets(local.id)).toEqual([]);
});

it('ignores an upload response arriving after permanent local deletion', async () => {
  const p = newProject();
  const blob = new Blob(['late']);
  const meta = { id: newId(), name: 'late.png', mime: 'image/png', size: blob.size };
  p.assets = [meta];
  await saveProject(p);
  await saveAsset({
    key: `${p.id}:${meta.id}`,
    projectId: p.id,
    meta,
    blob,
    status: 'local',
    hash: await fingerprint(blob),
  });
  let release: (value: Response) => void = () => {};
  const response = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const remote = vi.spyOn(globalThis, 'fetch').mockReturnValue(response);
  const a = account();
  a.usedBytes = 0;
  const pending = syncAsset(p.id, meta.id, a);
  await vi.waitFor(() => expect(remote).toHaveBeenCalledOnce());
  const { deleteProjectAsset } = await import('../apps/web/src/storage');
  await deleteProjectAsset(p, meta.id);
  release(
    new Response(
      JSON.stringify({
        id: meta.id,
        hash: await fingerprint(blob),
        size: blob.size,
        generation: a.generation,
        ready: true,
      }),
      { status: 201 },
    ),
  );
  expect(await pending).toBe(false);
  expect(await getAssets(p.id)).toEqual([]);
  expect((await getProject(p.id))?.assets).toEqual([]);
});

it('ignores an older cloud response after a newer acknowledgement was saved locally', async () => {
  const p = newProject();
  const a = account();
  await saveProject({ ...p, cloud: { revision: 3, generation: a.generation, hash: 'new' } });
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({
        document: { ...p, title: 'Stale response' },
        revision: 2,
        hash: 'old',
        generation: a.generation,
      }),
      { status: 200 },
    ),
  );
  expect((await pullProject(p.id, a)).title).toBe(p.title);
  expect((await getProject(p.id))?.cloud?.revision).toBe(3);
  expect(await listProjects()).toHaveLength(1);
});

it('keeps a local edit typed while remote media is downloading', async () => {
  const p = newProject(),
    a = account();
  const blob = new Blob(['image']);
  const meta = {
    id: newId(),
    name: 'remote.png',
    mime: 'image/png',
    size: blob.size,
    hash: await fingerprint(blob),
  };
  p.assets = [meta];
  const initial = await saveProject({
    ...p,
    cloud: { revision: 1, generation: a.generation, hash: 'old' },
  });
  a.assets = [{ ...meta, hash: meta.hash, ready: true, projectId: p.id }];
  let release: (value: Response) => void = () => {};
  const response = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const remote = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
    String(input).includes('/assets/')
      ? response
      : new Response(
          JSON.stringify({
            document: p,
            revision: 2,
            hash: 'new',
            generation: a.generation,
            assets: a.assets,
          }),
          { status: 200 },
        ),
  );
  const pending = pullProject(p.id, a);
  await vi.waitFor(() => expect(remote).toHaveBeenCalledTimes(2));
  await saveProject({
    ...initial,
    title: 'Typed while downloading',
    updatedAt: new Date().toISOString(),
  });
  release(new Response(blob));
  expect((await pending).title).toBe('Typed while downloading');
  expect((await getProject(p.id))?.title).toBe('Typed while downloading');
});

it('retrieves bytes from the fresh project manifest even when the dashboard asset list is stale', async () => {
  const p = newProject(),
    a = account(),
    blob = new Blob(['fresh cloud bytes']);
  const meta = {
    id: newId(),
    name: 'fresh.png',
    mime: 'image/png',
    size: blob.size,
    hash: await fingerprint(blob),
  };
  p.assets = [meta];
  const remote = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    String(url).includes('/assets/')
      ? new Response(blob)
      : new Response(
          JSON.stringify({
            document: p,
            revision: 1,
            hash: 'doc',
            generation: a.generation,
            assets: [{ ...meta, ready: true, projectId: p.id }],
          }),
        ),
  );
  await pullProject(p.id, a);
  expect(remote).toHaveBeenCalledTimes(2);
  expect(await (await getAssets(p.id))[0].blob?.text()).toBe('fresh cloud bytes');
  expect((await getAssets(p.id))[0].status).toBe('synced');
});

it('rejects corrupt download bytes and retries hydration without replacing a dirty local draft', async () => {
  const p = newProject(),
    a = account(),
    blob = new Blob(['correct']);
  const meta = {
    id: newId(),
    name: 'retry.png',
    mime: 'image/png',
    size: blob.size,
    hash: await fingerprint(blob),
  };
  p.assets = [meta];
  let broken = true;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    String(url).includes('/assets/')
      ? new Response(broken ? 'corrupt' : blob)
      : new Response(
          JSON.stringify({
            document: p,
            revision: 1,
            hash: 'doc',
            generation: a.generation,
            assets: [{ ...meta, ready: true, projectId: p.id }],
          }),
        ),
  );
  await pullProject(p.id, a);
  expect((await getAssets(p.id))[0].blob).toBeUndefined();
  expect((await getAssets(p.id))[0].status).toBe('missing');
  await saveProject({
    ...(await getProject(p.id))!,
    title: 'Unsent draft',
    updatedAt: new Date().toISOString(),
  });
  broken = false;
  expect((await pullProject(p.id, a)).title).toBe('Unsent draft');
  expect(await (await getAssets(p.id))[0].blob?.text()).toBe('correct');
  expect(await getSyncJob(p.id)).toBeDefined();
});

it('does not mark an upload synchronized without a matching persisted-byte receipt', async () => {
  const p = newProject(),
    a = account(),
    blob = new Blob(['data']);
  a.usedBytes = 0;
  const meta = { id: newId(), name: 'receipt.png', mime: 'image/png', size: 4 };
  p.assets = [meta];
  await saveProject(p);
  await saveAsset({
    key: `${p.id}:${meta.id}`,
    projectId: p.id,
    meta,
    blob,
    hash: await fingerprint(blob),
    status: 'local',
  });
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ ok: true }), { status: 201 }),
  );
  await expect(syncAsset(p.id, meta.id, a)).rejects.toThrow('did not confirm');
  expect((await getAssets(p.id))[0].status).toBe('failed');
});

it('retains an asset-only outbox job when opening an already acknowledged configuration', async () => {
  const p = newProject(),
    a = account(),
    blob = new Blob(['data']);
  const meta = { id: newId(), name: 'pending.png', mime: 'image/png', size: 4 };
  p.assets = [meta];
  const hash = await fingerprint(
    new Blob([(await import('../packages/shared/src/project-content')).projectContent(p)]),
  );
  await saveProject(
    { ...p, cloud: { revision: 1, generation: a.generation, hash: 'doc', contentHash: hash } },
    { remote: true },
  );
  await saveAsset({
    key: `${p.id}:${meta.id}`,
    projectId: p.id,
    meta,
    blob,
    hash: await fingerprint(blob),
    status: 'local',
  });
  expect(await getSyncJob(p.id)).toBeDefined();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({
        document: p,
        revision: 1,
        hash: 'doc',
        generation: a.generation,
        assets: [],
      }),
    ),
  );
  await pullProject(p.id, a);
  expect(await getSyncJob(p.id)).toBeDefined();
  expect((await getAssets(p.id))[0].blob?.size).toBe(4);
});

it('never resurrects a file deleted while its download is in flight', async () => {
  const p = newProject(),
    a = account(),
    blob = new Blob(['data']);
  const meta = {
    id: newId(),
    name: 'late-download.png',
    mime: 'image/png',
    size: 4,
    hash: await fingerprint(blob),
  };
  p.assets = [meta];
  let release: (r: Response) => void = () => {};
  const response = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const remote = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    String(url).includes('/assets/')
      ? response
      : new Response(
          JSON.stringify({
            document: p,
            revision: 1,
            hash: 'doc',
            generation: a.generation,
            assets: [{ ...meta, ready: true, projectId: p.id }],
          }),
        ),
  );
  const pending = pullProject(p.id, a);
  await vi.waitFor(() => expect(remote).toHaveBeenCalledTimes(2));
  const { deleteProjectAsset } = await import('../apps/web/src/storage');
  await deleteProjectAsset((await getProject(p.id))!, meta.id);
  release(new Response(blob));
  await pending;
  expect(await getAssets(p.id)).toEqual([]);
  expect((await getProject(p.id))?.deletedAssetIds).toContain(meta.id);
});

it('requires a new explicit cloud opt-in to reuse original bytes after workspace expiry', async () => {
  const p = newProject(),
    a = account(),
    blob = new Blob(['original']);
  const hash = await fingerprint(blob);
  const meta = { id: newId(), name: 'original.png', mime: 'image/png', size: blob.size, hash };
  p.assets = [meta];
  await saveProject({ ...p, cloud: { generation: a.generation, revision: 1, hash: 'old' } });
  await saveAsset({
    key: `${p.id}:${meta.id}`,
    projectId: p.id,
    meta,
    blob,
    hash,
    cloudHash: hash,
    status: 'synced',
  });
  const changed = { ...a, generation: newId() };
  const remote = vi.spyOn(globalThis, 'fetch');
  await expect(syncAsset(p.id, meta.id, changed)).rejects.toThrow('another cloud workspace');
  expect(remote).not.toHaveBeenCalled();
  await saveProject(
    { ...p, cloud: { generation: changed.generation, revision: 0, hash: '' } },
    { enableCloud: true },
  );
  const local = (await getAssets(p.id))[0];
  expect(await local.blob?.text()).toBe('original');
  expect(local.cloudHash).toBeUndefined();
  expect(local.status).toBe('local');
  expect(await getSyncJob(p.id)).toBeDefined();
});

it('coalesces a project pull and automatic retry while media is already downloading', async () => {
  const p = newProject(),
    a = account(),
    blob = new Blob(['shared download']);
  const meta = {
    id: newId(),
    name: 'shared.png',
    mime: 'image/png',
    size: blob.size,
    hash: await fingerprint(blob),
  };
  p.assets = [meta];
  const local = await saveProject({
    ...p,
    cloud: { generation: a.generation, revision: 1, hash: 'doc' },
  });
  let release: (value: Response) => void = () => {};
  const response = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const remote = vi.spyOn(globalThis, 'fetch').mockReturnValue(response);
  const { hydrateAssets } = await import('../apps/web/src/cloud');
  const manifest = [{ ...meta, projectId: p.id, ready: true }];
  const first = hydrateAssets(local, a, manifest),
    second = hydrateAssets(local, a, manifest);
  await vi.waitFor(() => expect(remote).toHaveBeenCalledOnce());
  release(new Response(blob));
  await Promise.all([first, second]);
  expect(remote).toHaveBeenCalledOnce();
  expect(await (await getAssets(p.id))[0].blob?.text()).toBe('shared download');
});

it('rejects direct Showcase sync calls before any network request and preserves local bytes', async () => {
  const { createTypedProject } = await import('../packages/shared/src/projects');
  const p = createTypedProject('Local', 'showcase'),
    a = account();
  const meta = { id: newId(), name: 'local.png', mime: 'image/png', size: 5 };
  p.assets = [meta];
  await saveProject(p);
  await saveAsset({
    key: `${p.id}:${meta.id}`,
    projectId: p.id,
    meta,
    blob: new Blob(['bytes']),
    status: 'local',
  });
  const network = vi.spyOn(globalThis, 'fetch');
  await expect(syncProject(p, a)).rejects.toMatchObject({ code: 'PROJECT_LOCAL_ONLY' });
  await expect(syncAsset(p.id, meta.id, a)).rejects.toMatchObject({ code: 'PROJECT_LOCAL_ONLY' });
  expect(network).not.toHaveBeenCalled();
  expect(await (await getAssets(p.id))[0].blob!.text()).toBe('bytes');
});

it('reports a proxy HTML size rejection for a GIF without losing its HTTP status or original bytes', async () => {
  const { animatedGif } = await import('./gif-fixture');
  const blob = new Blob([await animatedGif(64)], { type: 'image/gif' });
  const hash = await fingerprint(blob);
  const meta = { id: newId(), name: 'animation.gif', mime: 'image/gif', size: blob.size, hash };
  const p = await saveProject({ ...newProject(), assets: [meta] });
  await saveAsset({
    key: `${p.id}:${meta.id}`,
    projectId: p.id,
    meta,
    blob,
    hash,
    status: 'local',
  });
  const a = account();
  a.usedBytes = 0;
  a.limits.assetBytes = blob.size;
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response('<html>413 Request Entity Too Large</html>', {
      status: 413,
      headers: { 'Content-Type': 'text/html' },
    }),
  );
  await expect(syncAsset(p.id, meta.id, a)).rejects.toMatchObject({
    code: 'FILE_TOO_LARGE',
    status: 413,
    message: expect.stringContaining('server or proxy'),
  });
  const cached = (await getAssets(p.id))[0];
  expect(cached.status).toBe('failed');
  expect(await cached.blob!.arrayBuffer()).toEqual(await blob.arrayBuffer());
});
