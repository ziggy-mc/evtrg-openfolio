import 'fake-indexeddb/auto';
import { it, expect, vi, afterEach } from 'vitest';
import { openDB } from 'idb';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { newProject, newId } from '../packages/shared/src/schema';
afterEach(() => vi.unstubAllGlobals());

it('upgrades a version 2 project without dropping its files, preferences or pending cloud work', async () => {
  const bytes = await readFile('tests/fixtures/animated.gif');
  const hash = createHash('sha256').update(bytes).digest('hex');
  const meta = { id: newId(), name: 'legacy.gif', mime: 'image/gif', size: bytes.length, hash };
  const project = {
    ...newProject(),
    assets: [meta],
    cloud: { revision: 4, generation: newId(), hash: 'acknowledged' },
  };
  const job = {
    projectId: project.id,
    mutationId: newId(),
    localRevision: 5,
    hash: 'pending',
    status: 'retry',
    attempts: 3,
    nextAt: 0,
    error: 'Error preparing Blob/File data to be stored in object store',
  };
  const old = await openDB('openfolio', 2, {
    upgrade(db) {
      db.createObjectStore('projects', { keyPath: 'id' });
      const assets = db.createObjectStore('assets', { keyPath: 'key' });
      assets.createIndex('project', 'projectId');
      db.createObjectStore('outbox', { keyPath: 'projectId' });
      db.createObjectStore('preferences');
    },
  });
  const key = `${project.id}:${meta.id}`;
  await old.put('projects', project);
  await old.put('assets', {
    key,
    projectId: project.id,
    meta,
    hash,
    blob: new Blob([bytes], { type: meta.mime }),
    cloudHash: hash,
    status: 'failed',
    syncEnabled: true,
  });
  await old.put('outbox', job);
  await old.put('preferences', true, 'remembered');
  vi.stubGlobal('window', new EventTarget());
  const blocked = vi.fn();
  window.addEventListener('project-storage-blocked', blocked);
  const storage = await import('../apps/web/src/storage');
  const opening = storage.getProject(project.id);
  await vi.waitFor(() => expect(blocked).toHaveBeenCalledOnce());
  old.close();
  expect(await opening).toEqual(project);
  expect(await storage.getSyncJob(project.id)).toEqual(job);
  expect(await storage.preference('remembered', false)).toBe(true);
  const asset = await storage.getAsset(project.id, meta.id);
  expect(asset?.hash).toBe(hash);
  expect(asset?.cloudHash).toBe(hash);
  expect(asset?.status).toBe('failed');
  expect(await asset!.blob!.arrayBuffer()).toEqual(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  );
  const current = await openDB('openfolio');
  try {
    expect(current.version).toBe(3);
    expect((await current.get('assets', key)).blob).toBeUndefined();
    expect(new Uint8Array((await current.get('assets', key)).bytes)).toEqual(new Uint8Array(bytes));
  } finally {
    current.close();
  }
});
