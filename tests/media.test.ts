import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newId, newProject } from '../packages/shared/src/schema';
import {
  saveProject,
  saveAsset,
  getAssets,
  deleteProjectAsset,
  loadPreviewAssets,
  fingerprint,
  type PreviewAssetCache,
} from '../apps/web/src/storage';
let mode: 'normal' | 'fail' | 'hang' | 'abort' = 'normal',
  reads: number,
  aborts: number;
class Reader {
  result: string | null = null;
  error: DOMException | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  readAsDataURL(blob: Blob) {
    reads++;
    if (mode === 'hang') return;
    queueMicrotask(async () => {
      if (mode === 'abort') {
        this.onabort?.();
        return;
      }
      if (mode === 'fail' && blob.size === 7) {
        this.error = new DOMException('Temporarily unreadable', 'NotReadableError');
        this.onerror?.();
        return;
      }
      this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
      this.onload?.();
    });
  }
  abort() {
    aborts++;
    this.onabort?.();
  }
}
beforeEach(() => {
  reads = aborts = 0;
  mode = 'normal';
  vi.stubGlobal('FileReader', Reader);
});
afterEach(() => vi.unstubAllGlobals());
async function stored() {
  const p = newProject();
  const files = await Promise.all(
    ['blocked', 'good'].map(async (value) => {
      const blob = new Blob([value], { type: 'image/png' }),
        hash = await fingerprint(blob);
      const meta = { id: newId(), name: `${value}.png`, mime: blob.type, size: blob.size, hash };
      return {
        key: `${p.id}:${meta.id}`,
        projectId: p.id,
        meta,
        blob,
        hash,
        status: 'local' as const,
      };
    }),
  );
  p.assets = files.map((f) => f.meta);
  await saveProject(p);
  for (const file of files) await saveAsset(file);
  return { p, files };
}
it('isolates an unreadable Blob and retries it without losing good media or changing original bytes', async () => {
  const { p, files } = await stored(),
    cache: PreviewAssetCache = new Map();
  mode = 'fail';
  const first = await loadPreviewAssets(p, { cache });
  expect(first.unreadable.map((m) => m.name)).toEqual(['blocked.png']);
  expect(first.urls[files[1].meta.id]).toContain('base64,Z29vZA==');
  expect(first.urls[files[0].meta.id]).toBeUndefined();
  mode = 'normal';
  const next = await loadPreviewAssets(p, { cache });
  expect(next.unreadable).toEqual([]);
  expect(Object.keys(next.urls)).toHaveLength(2);
  expect(reads).toBe(3); // The already readable file was not read again.
  const originals = await getAssets(p.id);
  expect(await originals.find((f) => f.meta.id === files[0].meta.id)!.blob!.text()).toBe('blocked');
});
it('aborts native readers when an effect is superseded without reporting a file error', async () => {
  const { p } = await stored(),
    controller = new AbortController();
  mode = 'hang';
  const pending = loadPreviewAssets(p, { signal: controller.signal });
  await vi.waitFor(() => expect(reads).toBe(1));
  const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  controller.abort();
  await rejected;
  expect(aborts).toBe(1);
});
it('invalidates cached URLs after replacement and never restores deleted or orphan media', async () => {
  const { p, files } = await stored(),
    cache: PreviewAssetCache = new Map();
  await loadPreviewAssets(p, { cache });
  const file = files[0],
    blob = new Blob(['replacement'], { type: 'image/png' }),
    hash = await fingerprint(blob);
  const meta = { ...file.meta, hash, size: blob.size };
  await saveAsset({ ...file, blob, meta, hash });
  p.assets[0] = meta;
  const replaced = await loadPreviewAssets(p, { cache });
  expect(replaced.urls[meta.id]).toContain(Buffer.from('replacement').toString('base64'));
  expect(reads).toBe(3);
  const deleted = await deleteProjectAsset(p, meta.id);
  const current = await loadPreviewAssets(deleted, { cache });
  expect(current.urls[meta.id]).toBeUndefined();
  expect(cache.has(meta.id)).toBe(false);
});
it('settles a native abort event as a per-file read failure instead of hanging the whole batch', async () => {
  const { p } = await stored();
  mode = 'abort';
  const result = await loadPreviewAssets(p);
  expect(result.unreadable).toHaveLength(2);
  expect(result.urls).toEqual({});
});
