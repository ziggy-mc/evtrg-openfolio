import 'fake-indexeddb/auto';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { openDB } from 'idb';
import { newProject, newId } from '../packages/shared/src/schema';
import { syncAsset, hydrateAssets, type Account } from '../apps/web/src/cloud';
import {
  saveProject,
  saveAsset,
  getAsset,
  getAssets,
  listProjects,
  deleteProject,
  fingerprint,
  updateAssetStatus,
  cacheCloudAsset,
  deleteProjectAsset,
} from '../apps/web/src/storage';

beforeEach(async () => {
  for (const p of await listProjects()) await deleteProject(p.id);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function file(legacy = false, type = 'image/gif') {
  const bytes = await readFile('tests/fixtures/animated.gif');
  const blob = new Blob([bytes], { type });
  const hash = await fingerprint(blob);
  const meta = { id: newId(), name: 'original.gif', mime: 'image/gif', size: blob.size, hash };
  const generation = newId();
  const project = await saveProject({
    ...newProject(),
    assets: [meta],
    cloud: { revision: 1, hash: '', generation },
  });
  const asset = {
    key: `${project.id}:${meta.id}`,
    projectId: project.id,
    meta,
    blob,
    hash,
    status: 'local' as const,
    syncEnabled: true,
  };
  if (legacy) {
    const db = await openDB('openfolio');
    try {
      await db.put('assets', asset);
    } finally {
      db.close();
    }
  } else await saveAsset(asset);
  const account: Account = {
    name: 'Test',
    csrf: 'test',
    generation,
    consent: true,
    active: true,
    usedBytes: 0,
    limits: { projects: 3, assetBytes: 10485760, projectBytes: 1048576 },
    retention: { expiresAt: Date.now() + 86400000 },
    projects: [],
    assets: [],
  };
  return { bytes, blob, hash, meta, project, asset, account };
}
async function raw(key: string) {
  const db = await openDB('openfolio');
  try {
    return await db.get('assets', key);
  } finally {
    db.close();
  }
}
function rejectBlobWrites() {
  const put = IDBObjectStore.prototype.put;
  return vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (this.name === 'assets' && value?.blob instanceof Blob)
      throw new DOMException(
        'Error preparing Blob/File data to be stored in object store',
        'UnknownError',
      );
    return key === undefined ? put.call(this, value) : put.call(this, value, key);
  });
}

it('persists GIF bytes and metadata updates without writing native Blob handles', async () => {
  rejectBlobWrites();
  const { bytes, blob, asset, project, meta, hash } = await file();
  await updateAssetStatus(project.id, meta.id, hash, 'pending');
  await updateAssetStatus(project.id, meta.id, hash, 'synced');
  const stored = await raw(asset.key);
  expect(stored.blob).toBeUndefined();
  expect(new Uint8Array(stored.bytes)).toEqual(new Uint8Array(bytes));
  expect(stored.cloudHash).toBe(hash);
  expect(stored.status).toBe('synced');
  expect(await (await getAsset(project.id, meta.id))!.blob!.arrayBuffer()).toEqual(
    await blob.arrayBuffer(),
  );
});

it('migrates a readable existing GIF before cloud sync re-writes its status in Safari', async () => {
  const { bytes, meta, asset, project, hash, account } = await file(true);
  const writes = rejectBlobWrites();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({
        id: meta.id,
        hash,
        size: bytes.length,
        generation: account.generation,
        ready: true,
      }),
    ),
  );
  expect(await syncAsset(project.id, meta.id, account)).toBe(true);
  expect(writes.mock.calls.every(([value]) => !(value?.blob instanceof Blob))).toBe(true);
  const stored = await raw(asset.key);
  expect(stored.blob).toBeUndefined();
  expect(stored.meta).toEqual(meta);
  expect(stored.syncEnabled).toBe(true);
  expect(stored.cloudHash).toBe(hash);
  expect(new Uint8Array(stored.bytes)).toEqual(new Uint8Array(bytes));
});

it('uses FileReader when a legacy Safari Blob rejects arrayBuffer with NotFoundError', async () => {
  const { asset, blob, meta, project } = await file(true, 'application/legacy-handle');
  const native = Blob.prototype.arrayBuffer;
  vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(function (this: Blob) {
    if (this.type === 'application/legacy-handle')
      return Promise.reject(new DOMException('The object can not be found here.', 'NotFoundError'));
    return native.call(this);
  });
  vi.stubGlobal(
    'FileReader',
    class {
      result?: ArrayBuffer;
      onload?: () => void;
      readAsArrayBuffer(value: Blob) {
        void native.call(value).then((bytes) => {
          this.result = bytes;
          this.onload?.();
        });
      }
    },
  );
  const recovered = await getAsset(project.id, meta.id);
  expect(recovered?.readError).toBeUndefined();
  expect(await recovered!.blob!.arrayBuffer()).toEqual(await native.call(blob));
  expect((await raw(asset.key)).blob).toBeUndefined();
});

it('keeps unreadable legacy entries on failed hydration and recovers them from a verified cloud copy', async () => {
  const { bytes, asset, meta, project, hash, account } = await file(
    true,
    'application/unreadable-handle',
  );
  const native = Blob.prototype.arrayBuffer;
  vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(function (this: Blob) {
    if (this.type === 'application/unreadable-handle')
      return Promise.reject(new DOMException('The object can not be found here.', 'NotFoundError'));
    return native.call(this);
  });
  expect((await getAsset(project.id, meta.id))?.readError).toContain('storage entry has been kept');
  await cacheCloudAsset({ ...asset, blob: undefined, status: 'missing' }, account.generation, hash);
  expect((await raw(asset.key)).blob).toBeInstanceOf(Blob);
  expect((await getAsset(project.id, meta.id))?.blob).toBeUndefined();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(bytes));
  await hydrateAssets(project, account, [{ ...meta, ready: true, projectId: project.id, hash }]);
  const recovered = (await getAssets(project.id))[0];
  expect(recovered.readError).toBeUndefined();
  expect(recovered.status).toBe('synced');
  expect(await recovered.blob!.arrayBuffer()).toEqual(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  );
  expect((await raw(asset.key)).blob).toBeUndefined();
});

it('does not resurrect a file deleted while its legacy bytes are being read', async () => {
  const { asset, project, meta } = await file(true, 'application/delayed-handle');
  const native = Blob.prototype.arrayBuffer;
  let release!: () => void;
  vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(function (this: Blob) {
    if (this.type !== 'application/delayed-handle') return native.call(this);
    return new Promise<ArrayBuffer>((resolve) => {
      release = () => {
        void native.call(this).then(resolve);
      };
    });
  });
  const reading = getAsset(project.id, meta.id);
  await vi.waitFor(() => expect(release).toBeTypeOf('function'));
  await deleteProjectAsset(project, meta.id);
  release();
  expect(await reading).toBeUndefined();
  expect(await raw(asset.key)).toBeUndefined();
});

it('retains a legacy original and settles an aborted migration without an unhandled transaction rejection', async () => {
  const { asset, project, meta, blob } = await file(true);
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    const request = key === undefined ? put.call(this, value) : put.call(this, value, key);
    if (this.name === 'assets' && value?.bytes) this.transaction.abort();
    return request;
  });
  const readable = await getAsset(project.id, meta.id);
  expect(await readable!.blob!.arrayBuffer()).toEqual(await blob.arrayBuffer());
  expect((await raw(asset.key)).blob).toBeInstanceOf(Blob);
  expect((await raw(asset.key)).bytes).toBeUndefined();
});

it('does not replace saved data with a missing placeholder through a preference update', async () => {
  const { asset, project, meta, blob } = await file();
  await expect(
    saveAsset({ ...asset, blob: undefined, status: 'missing', syncEnabled: false }),
  ).rejects.toThrow('saved file has been retained');
  expect(await (await getAsset(project.id, meta.id))!.blob!.arrayBuffer()).toEqual(
    await blob.arrayBuffer(),
  );
});

it('does not overwrite a replacement arriving while legacy file bytes are being read', async () => {
  const { asset, project, meta } = await file(true, 'application/delayed-replacement');
  const native = Blob.prototype.arrayBuffer;
  let release!: () => void;
  vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(function (this: Blob) {
    if (this.type !== 'application/delayed-replacement') return native.call(this);
    return new Promise<ArrayBuffer>((resolve) => {
      release = () => {
        void native.call(this).then(resolve);
      };
    });
  });
  const reading = getAsset(project.id, meta.id);
  await vi.waitFor(() => expect(release).toBeTypeOf('function'));
  const replacement = new Blob(['newer replacement'], { type: 'image/gif' });
  const hash = await fingerprint(replacement);
  await saveAsset({
    ...asset,
    meta: { ...meta, hash, size: replacement.size },
    blob: replacement,
    hash,
  });
  release();
  const result = await reading;
  expect(await result!.blob!.text()).toBe('newer replacement');
  expect(result!.hash).toBe(hash);
  expect((await raw(asset.key)).hash).toBe(hash);
});

it('retains older bytes after a failed download without treating them as the current file', async () => {
  const { hasAssetBytes } = await import('../apps/web/src/storage');
  const { createExportFiles } = await import('../apps/web/src/archive');
  const { asset, project, meta, blob, account, hash } = await file();
  const newer = new Blob(['new verified bytes'], { type: 'image/gif' });
  const nextMeta = { ...meta, size: newer.size, hash: await fingerprint(newer) };
  const current = await saveProject({
    ...project,
    assets: [nextMeta],
    updatedAt: new Date().toISOString(),
  });
  const remote = { ...nextMeta, ready: true, projectId: project.id };
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(new Response(newer));
  await hydrateAssets(current, account, [remote]);
  const retained = await getAsset(project.id, meta.id);
  expect(await retained!.blob!.arrayBuffer()).toEqual(await blob.arrayBuffer());
  expect(hasAssetBytes(retained, nextMeta)).toBe(false);
  await expect(createExportFiles(current, { kind: 'backup' })).rejects.toThrow(
    'Missing on this device',
  );
  expect((await raw(asset.key)).hash).toBe(hash);
  await hydrateAssets(current, account, [remote]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(hasAssetBytes(await getAsset(project.id, meta.id), nextMeta)).toBe(true);
});
