import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { animatedGif } from './gif-fixture';
import { newProject, newId } from '../packages/shared/src/schema';
import { syncAsset, hydrateAssets, transferTimeout, type Account } from '../apps/web/src/cloud';
import {
  deleteProject,
  fingerprint,
  getAssets,
  listProjects,
  saveAsset,
  saveProject,
} from '../apps/web/src/storage';

beforeEach(async () => {
  for (const project of await listProjects()) await deleteProject(project.id);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function gifTransfer(local = true) {
  const blob = new Blob([await animatedGif()], { type: 'image/gif' });
  const hash = await fingerprint(blob);
  const meta = { id: newId(), name: 'animation.gif', mime: 'image/gif', size: blob.size, hash };
  const generation = newId();
  const project = await saveProject({
    ...newProject(),
    assets: [meta],
    cloud: { generation, revision: 1, hash: '' },
  });
  if (local)
    await saveAsset({
      key: `${project.id}:${meta.id}`,
      projectId: project.id,
      meta,
      blob,
      hash,
      status: 'local',
    });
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
  const receipt = () =>
    new Response(JSON.stringify({ id: meta.id, hash, size: blob.size, generation, ready: true }));
  return { blob, hash, meta, project, account, receipt };
}
function clock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((milliseconds) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), milliseconds);
    return controller.signal;
  });
}
function delayedFetch(response: () => Response, milliseconds?: number) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, options) => {
    return new Promise<Response>((resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(options.signal!.reason), {
        once: true,
      });
      if (milliseconds !== undefined) setTimeout(() => resolve(response()), milliseconds);
    });
  });
}

it('allows a larger animated GIF to finish uploading on a slow connection past 30 seconds', async () => {
  const { blob, meta, project, account, receipt } = await gifTransfer();
  clock();
  const send = delayedFetch(receipt, 45000);
  const saving = syncAsset(project.id, meta.id, account).then(
    (value) => ({ value }),
    (error) => ({ error }),
  );
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  await vi.advanceTimersByTimeAsync(45000);
  expect(await saving).toEqual({ value: true });
  expect((await getAssets(project.id))[0].status).toBe('synced');
  expect(send.mock.calls[0][1]!.body).toBeInstanceOf(ArrayBuffer);
  expect(send.mock.calls[0][1]!.body).toEqual(await blob.arrayBuffer());
});

it('recovers the exact GIF after a browser reports Load failed', async () => {
  const { blob, meta, project, account, receipt } = await gifTransfer();
  const send = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValueOnce(new TypeError('Load failed'))
    .mockResolvedValueOnce(receipt());
  await expect(syncAsset(project.id, meta.id, account)).rejects.toMatchObject({
    code: 'UPLOAD_NETWORK',
    status: 0,
    message: expect.stringContaining('animation.gif: Load failed'),
  });
  expect((await getAssets(project.id))[0].status).toBe('failed');
  expect(await syncAsset(project.id, meta.id, account)).toBe(true);
  expect(send.mock.calls[0][1]!.body).toEqual(send.mock.calls[1][1]!.body);
  expect((await getAssets(project.id))[0].blob?.size).toBe(blob.size);
  expect((await getAssets(project.id))[0].status).toBe('synced');
});

it('also allows larger GIF downloads past 30 seconds while preserving their original bytes', async () => {
  const { blob, hash, meta, project, account } = await gifTransfer(false);
  clock();
  const receive = delayedFetch(() => new Response(blob), 45000);
  const downloading = hydrateAssets(project, account, [
    { ...meta, projectId: project.id, ready: true, hash },
  ]);
  await vi.waitFor(() => expect(receive).toHaveBeenCalledOnce());
  await vi.advanceTimersByTimeAsync(45000);
  await downloading;
  const cached = (await getAssets(project.id))[0];
  expect(cached.status).toBe('synced');
  expect(await cached.blob!.arrayBuffer()).toEqual(await blob.arrayBuffer());
});

it('keeps stalled uploads bounded and leaves the GIF available for a later retry', async () => {
  const { blob, meta, project, account, receipt } = await gifTransfer();
  clock();
  const send = delayedFetch(receipt);
  const saving = syncAsset(project.id, meta.id, account).catch((error) => error);
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  await vi.advanceTimersByTimeAsync(transferTimeout(blob.size));
  expect(await saving).toMatchObject({ code: 'UPLOAD_TIMEOUT', status: 408 });
  expect((await getAssets(project.id))[0].status).toBe('failed');
  expect((await getAssets(project.id))[0].blob?.size).toBe(blob.size);
  expect(transferTimeout(100 * 1024 * 1024)).toBeLessThanOrEqual(300000);
});

it('still cancels a long GIF upload immediately when the owning tab/session stops', async () => {
  const { blob, meta, project, account, receipt } = await gifTransfer();
  clock();
  const send = delayedFetch(receipt, 45000);
  const controller = new AbortController();
  const saving = syncAsset(project.id, meta.id, account, controller.signal).catch((error) => error);
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  controller.abort();
  expect(await saving).toMatchObject({ name: 'AbortError' });
  expect(send.mock.calls[0][1]!.signal?.aborted).toBe(true);
  expect((await getAssets(project.id))[0].blob?.size).toBe(blob.size);
});
