import 'fake-indexeddb/auto';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { newProject, newId } from '../packages/shared/src/schema';
import {
  saveProject,
  saveAsset,
  getAssets,
  getProject,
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
