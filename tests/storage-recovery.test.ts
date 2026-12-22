import 'fake-indexeddb/auto';
import { forceCloseDatabase } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { newProject } from '../packages/shared/src/schema';

afterEach(() => vi.restoreAllMocks());

it('reopens a database terminated while a tab was suspended, preserving projects and pending saves', async () => {
  vi.resetModules();
  let connection: IDBDatabase | undefined;
  const open = indexedDB.open.bind(indexedDB);
  vi.spyOn(indexedDB, 'open').mockImplementation((...args) => {
    const request = open(...args);
    request.addEventListener('success', () => {
      connection = request.result;
    });
    return request;
  });
  const storage = await import('../apps/web/src/storage');
  const project = await storage.saveProject({
    ...newProject(),
    cloud: { generation: crypto.randomUUID(), revision: 0, hash: '' },
  });
  const queued = await storage.getSyncJob(project.id);
  // fake-indexeddb's declaration incorrectly types this as the constructor.
  forceCloseDatabase(connection as unknown as Parameters<typeof forceCloseDatabase>[0]);
  expect((await storage.getProject(project.id))?.localHash).toBe(project.localHash);
  expect((await storage.getSyncJob(project.id))?.mutationId).toBe(queued?.mutationId);
  await storage.saveProject({
    ...project,
    title: 'Edited after resuming',
    updatedAt: new Date().toISOString(),
  });
  expect((await storage.getProject(project.id))?.title).toBe('Edited after resuming');
  connection?.close();
});

it('allows a later operation to retry a temporary database opening failure', async () => {
  vi.resetModules();
  vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
    throw new DOMException('Temporarily unavailable', 'UnknownError');
  });
  const storage = await import('../apps/web/src/storage');
  await expect(storage.listProjects()).rejects.toThrow('Temporarily unavailable');
  expect(await storage.listProjects()).toBeInstanceOf(Array);
});

it('does not cache a rejected asynchronous opening promise', async () => {
  vi.resetModules();
  const open = indexedDB.open.bind(indexedDB);
  const name = `failed-open-${crypto.randomUUID()}`;
  const existing = await new Promise<IDBDatabase>((resolve) => {
    const request = open(name, 2);
    request.onsuccess = () => resolve(request.result);
  });
  existing.close();
  vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => open(name, 1));
  const storage = await import('../apps/web/src/storage');
  await expect(storage.listProjects()).rejects.toMatchObject({ name: 'VersionError' });
  expect(await storage.listProjects()).toBeInstanceOf(Array);
  indexedDB.deleteDatabase(name);
});
