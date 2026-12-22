import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newProject } from '../packages/shared/src/schema';
import { startAutoSync } from '../apps/web/src/sync';
import { deleteProject, getSyncJob, listProjects, saveProject } from '../apps/web/src/storage';
import type { Account } from '../apps/web/src/cloud';

let stop: (() => void) | undefined;
beforeEach(async () => {
  for (const project of await listProjects()) await deleteProject(project.id);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setInterval }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  vi.stubGlobal('navigator', { onLine: true });
});
afterEach(() => {
  stop?.();
  stop = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const account = (): Account => ({
  name: 'Test',
  csrf: 'fresh',
  generation: crypto.randomUUID(),
  consent: true,
  active: true,
  usedBytes: 0,
  limits: { projects: 3, assetBytes: 1024, projectBytes: 1048576 },
  retention: { expiresAt: Date.now() + 86400000 },
  projects: [],
  assets: [],
});
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

it('resumes cloud saving without waiting for a suspended request or changing its durable mutation ID', async () => {
  const a = account();
  const project = await saveProject({
    ...newProject(),
    cloud: { revision: 0, hash: '', generation: a.generation },
  });
  const mutations: string[] = [];
  let release!: (response: Response) => void;
  let abandonedSignal: AbortSignal | null | undefined;
  const receipt = {
    revision: 1,
    hash: 'persisted',
    contentHash: project.localHash,
    generation: a.generation,
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    if (url === '/api/me') return response(a);
    mutations.push(JSON.parse(String(options?.body)).mutationId);
    if (mutations.length === 1) {
      abandonedSignal = options?.signal;
      return new Promise<Response>((resolve) => {
        release = resolve;
      });
    }
    return response(receipt);
  });
  const synced = vi.fn();
  stop = startAutoSync(a.generation, synced);
  await vi.waitFor(() => expect(mutations).toHaveLength(1));
  window.dispatchEvent(new Event('pagehide'));
  window.dispatchEvent(new Event('pageshow'));
  await vi.waitFor(async () => expect(await getSyncJob(project.id)).toBeUndefined());
  expect(abandonedSignal?.aborted).toBe(true);
  expect(mutations).toHaveLength(2);
  expect(mutations[1]).toBe(mutations[0]);
  const before = synced.mock.calls.length;
  release(response(receipt));
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(synced.mock.calls.length).toBe(before);
});

it('recovers after desktop sleep even when no lifecycle event was delivered', async () => {
  const a = account();
  const project = await saveProject({
    ...newProject(),
    cloud: { revision: 0, hash: '', generation: a.generation },
  });
  let heartbeat!: () => void;
  vi.spyOn(window, 'setInterval').mockImplementation((callback) => {
    heartbeat = callback as () => void;
    return 123 as unknown as ReturnType<typeof setInterval>;
  });
  let puts = 0;
  let abandonedSignal: AbortSignal | null | undefined;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    if (url === '/api/me') return response(a);
    if (++puts === 1) {
      abandonedSignal = options?.signal;
      return new Promise<Response>(() => {});
    }
    return response({
      revision: 1,
      hash: 'persisted',
      contentHash: project.localHash,
      generation: a.generation,
    });
  });
  stop = startAutoSync(a.generation, () => {});
  await vi.waitFor(() => expect(puts).toBe(1));
  const resumedAt = Date.now() + 3600000;
  vi.spyOn(Date, 'now').mockReturnValue(resumedAt);
  heartbeat();
  await vi.waitFor(async () => expect(await getSyncJob(project.id)).toBeUndefined());
  expect(abandonedSignal?.aborted).toBe(true);
  expect(puts).toBe(2);
});

it('preserves the pending save when a login expires and resumes it after signing in', async () => {
  const a = account();
  const project = await saveProject({
    ...newProject(),
    cloud: { revision: 0, hash: '', generation: a.generation },
  });
  const mutationId = (await getSyncJob(project.id))!.mutationId;
  let signedIn = false;
  const uploads: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    if (url === '/api/me')
      return signedIn
        ? response(a)
        : response({ error: { code: 'SESSION_EXPIRED', message: 'Session expired' } }, 401);
    uploads.push(JSON.parse(String(options?.body)).mutationId);
    return response({
      revision: 1,
      hash: 'persisted',
      contentHash: project.localHash,
      generation: a.generation,
    });
  });
  const authRequired = vi.fn();
  const issue = vi.fn();
  stop = startAutoSync(a.generation, () => {}, issue, authRequired);
  await vi.waitFor(() => expect(authRequired).toHaveBeenCalledOnce());
  expect(issue).toHaveBeenCalledWith(expect.stringContaining('Sign in again'));
  expect((await getSyncJob(project.id))?.mutationId).toBe(mutationId);
  expect(uploads).toHaveLength(0);
  stop();
  signedIn = true;
  stop = startAutoSync(a.generation, () => {});
  await vi.waitFor(async () => expect(await getSyncJob(project.id)).toBeUndefined());
  expect(uploads).toEqual([mutationId]);
});

it('refreshes credentials for a retry after a session token rotation', async () => {
  const a = account();
  const project = await saveProject({
    ...newProject(),
    cloud: { revision: 0, hash: '', generation: a.generation },
  });
  const tokens: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    if (url === '/api/me') return response({ ...a, csrf: tokens.length ? 'rotated' : 'old' });
    tokens.push(new Headers(options?.headers).get('x-csrf-token')!);
    if (tokens.length === 1)
      return response({ error: { code: 'CSRF', message: 'Security token expired' } }, 403);
    return response({
      revision: 1,
      hash: 'persisted',
      contentHash: project.localHash,
      generation: a.generation,
    });
  });
  stop = startAutoSync(a.generation, () => {});
  await vi.waitFor(async () => expect((await getSyncJob(project.id))?.status).toBe('retry'));
  window.dispatchEvent(new Event('focus'));
  await vi.waitFor(async () => expect(await getSyncJob(project.id)).toBeUndefined());
  expect(tokens).toEqual(['old', 'rotated']);
});

it('does not upload an old workspace after the session changes accounts or its workspace expires', async () => {
  const a = account();
  const project = await saveProject({
    ...newProject(),
    cloud: { revision: 0, hash: '', generation: a.generation },
  });
  const remote = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(response({ ...a, generation: crypto.randomUUID() }));
  stop = startAutoSync(a.generation, () => {});
  await vi.waitFor(async () => expect((await getSyncJob(project.id))?.status).toBe('blocked'));
  window.dispatchEvent(new Event('pageshow'));
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(remote.mock.calls.every(([url]) => url === '/api/me')).toBe(true);
  expect((await getSyncJob(project.id))?.status).toBe('blocked');
});
