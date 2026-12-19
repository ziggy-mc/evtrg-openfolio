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
  const remote = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 201 }));
  const a = account();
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
  release(new Response(JSON.stringify({ ok: true }), { status: 201 }));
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
  const remote = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) =>
      String(input).includes('/assets/')
        ? response
        : new Response(
            JSON.stringify({ document: p, revision: 2, hash: 'new', generation: a.generation }),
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
