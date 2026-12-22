import { supportsCloud } from '../../../packages/shared/src/projects';
import { projectContent } from '../../../packages/shared/src/project-content';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { applyAssetTombstones, removeAssetReferences } from '../../../packages/shared/src/assets';
import { type LocalProject, type AssetMeta, newId } from '../../../packages/shared/src/schema';
export type AssetStatus = 'local' | 'synced' | 'pending' | 'failed' | 'missing';
export type LocalAsset = {
  key: string;
  projectId: string;
  meta: AssetMeta;
  blob?: Blob;
  hash?: string;
  cloudHash?: string;
  syncEnabled?: boolean;
  status: AssetStatus;
  readError?: string;
};
// Blob objects are runtime handles only. Version 3 persists plain bytes, while
// accepting legacy Blob rows until their original contents can be read safely.
type StoredAsset = Omit<LocalAsset, 'blob' | 'readError'> & { bytes?: ArrayBuffer; blob?: Blob };
export type SyncJob = {
  projectId: string;
  mutationId: string;
  localRevision: number;
  hash: string;
  status: 'pending' | 'syncing' | 'retry' | 'blocked' | 'conflict';
  attempts: number;
  nextAt: number;
  error?: string;
  leaseOwner?: string;
  leaseUntil?: number;
  deleteAssetIds?: string[];
};
export const storageChanged = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('project-storage'));
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('openfolio-local-projects');
      channel.postMessage('changed');
      channel.close();
    }
  }
};
interface Database extends DBSchema {
  outbox: { key: string; value: SyncJob };
  projects: { key: string; value: LocalProject };
  assets: { key: string; value: StoredAsset; indexes: { project: string } };
  preferences: { key: string; value: unknown };
}
// Mobile browsers may terminate an idle connection. Never retain a closed handle
// or a rejected opening promise for the lifetime of the page.
let connection: Promise<IDBPDatabase<Database>> | undefined;
async function database() {
  if (!connection) {
    const opening = openDB<Database>('openfolio', 3, {
      upgrade(db, oldVersion) {
        if (oldVersion < 2) db.createObjectStore('outbox', { keyPath: 'projectId' });
        if (oldVersion >= 1) return;
        db.createObjectStore('projects', { keyPath: 'id' });
        const assets = db.createObjectStore('assets', { keyPath: 'key' });
        assets.createIndex('project', 'projectId');
        db.createObjectStore('preferences');
      },
      blocked() {
        if (typeof window !== 'undefined')
          window.dispatchEvent(new Event('project-storage-blocked'));
      },
      blocking() {
        if (connection === opening) connection = undefined;
        void opening.then((db) => db.close());
      },
      terminated() {
        if (connection === opening) connection = undefined;
      },
    });
    connection = opening;
    void opening.catch(() => {
      if (connection === opening) connection = undefined;
    });
  }
  return connection;
}
// A connection can become close-pending before its close event is delivered.
// Retry only closed-connection failures, without replaying an active transaction.
async function withDatabase<T>(
  operation: (db: IDBPDatabase<Database>) => T | Promise<T>,
): Promise<T> {
  const observed = (value: T) => {
    // A failed request and its transaction reject separately. Observe completion
    // immediately; callers still await tx.done and receive the original failure.
    if (value && typeof value === 'object' && 'done' in value && value.done instanceof Promise)
      void value.done.catch(() => undefined);
    return value;
  };
  const db = await database();
  try {
    return observed(await operation(db));
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'InvalidStateError') throw error;
    if (connection && (await connection) === db) connection = undefined;
    db.close();
    return observed(await operation(await database()));
  }
}
export const listProjects = async () =>
  (await withDatabase((db) => db.getAll('projects'))).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
export const getProject = async (id: string) => withDatabase((db) => db.get('projects', id));
export const saveProject = async (
  input: LocalProject,
  options: { remote?: boolean; expectedHash?: string | null; enableCloud?: boolean } = {},
) => {
  if (options.enableCloud && !supportsCloud(input))
    throw new Error('Showcase projects cannot enable cloud synchronization.');
  const hash = await fingerprint(new Blob([projectContent(input)]));
  if (options.enableCloud) await getAssets(input.id);
  const tx = await withDatabase((db) =>
    db.transaction(['projects', 'outbox', 'assets'], 'readwrite'),
  );
  const old = await tx.objectStore('projects').get(input.id);
  if (
    options.remote &&
    old &&
    ((options.expectedHash !== undefined && (old.localHash || null) !== options.expectedHash) ||
      (old.cloud?.generation === input.cloud?.generation &&
        (old.cloud?.revision || 0) > (input.cloud?.revision || 0)))
  ) {
    await tx.done;
    return old;
  }
  if (!options.remote && old && old.updatedAt > input.updatedAt) {
    await tx.done;
    return old;
  }
  const same = old?.localHash === hash;
  const cloud =
    old?.cloudDisabled && !options.remote && !options.enableCloud
      ? undefined
      : !options.remote &&
          !options.enableCloud &&
          old?.cloud &&
          (!input.cloud || old.cloud.revision >= input.cloud.revision)
        ? old.cloud
        : input.cloud;
  const next: LocalProject = {
    ...input,
    cloud,
    cloudDisabled:
      options.enableCloud || options.remote ? false : old?.cloudDisabled || input.cloudDisabled,
    localHash: hash,
    localRevision: same ? old.localRevision : (old?.localRevision || 0) + 1,
  };
  if (options.remote && cloud)
    next.cloud = {
      ...cloud,
      contentHash: cloud.contentHash || hash,
      syncedLocalRevision:
        !cloud.contentHash || cloud.contentHash === hash ? next.localRevision : undefined,
    };
  await tx.objectStore('projects').put(next);
  // An explicit new cloud opt-in may follow expiry, detachment or an account change.
  // Old receipts cannot suppress uploads into the newly authorized workspace.
  if (options.enableCloud && next.cloud) {
    for (const file of await tx.objectStore('assets').index('project').getAll(input.id)) {
      // Keep an unreadable legacy entry intact for recovery; never re-put its
      // native handle, which can fail the entire project transaction in Safari.
      if (file.blob) continue;
      await tx
        .objectStore('assets')
        .put({ ...file, cloudHash: undefined, status: file.bytes ? 'local' : 'missing' });
    }
  }
  if (!supportsCloud(next)) await tx.objectStore('outbox').delete(input.id);
  else if (next.cloud && hash !== next.cloud.contentHash) {
    const previous = await tx.objectStore('outbox').get(input.id);
    if (!previous || previous.hash !== hash)
      await tx.objectStore('outbox').put({
        projectId: input.id,
        mutationId: newId(),
        hash,
        localRevision: next.localRevision || 1,
        status: 'pending',
        attempts: 0,
        nextAt: 0,
        leaseOwner: previous?.leaseOwner,
        leaseUntil: previous?.leaseUntil,
        deleteAssetIds: previous?.deleteAssetIds,
      });
  } else if (!next.cloud) await tx.objectStore('outbox').delete(input.id);
  else if (options.remote) {
    const pending = await tx.objectStore('outbox').get(input.id);
    if (!pending) await tx.objectStore('outbox').delete(input.id);
    else
      await tx.objectStore('outbox').put({
        ...pending,
        hash,
        localRevision: next.localRevision || 1,
        mutationId: pending.hash === hash ? pending.mutationId : newId(),
        status: 'pending',
        nextAt: 0,
      });
  }
  await tx.done;
  storageChanged();
  return next;
};
export const listSyncJobs = async () => withDatabase((db) => db.getAll('outbox'));
export const getSyncJob = async (id: string) => withDatabase((db) => db.get('outbox', id));
export async function retrySync(id: string) {
  const tx = await withDatabase((db) => db.transaction('outbox', 'readwrite'));
  const job = await tx.store.get(id);
  if (job) await tx.store.put({ ...job, status: 'pending', nextAt: 0, error: undefined });
  await tx.done;
  storageChanged();
}
export async function claimSync(id: string, owner: string) {
  const tx = await withDatabase((db) => db.transaction('outbox', 'readwrite'));
  const job = await tx.store.get(id);
  const now = Date.now();
  if (
    !job ||
    job.nextAt > now ||
    (job.leaseUntil || 0) > now ||
    job.status === 'blocked' ||
    job.status === 'conflict'
  ) {
    await tx.done;
    return;
  }
  const next: SyncJob = { ...job, status: 'syncing', leaseOwner: owner, leaseUntil: now + 45000 };
  await tx.store.put(next);
  await tx.done;
  storageChanged();
  return next;
}
export async function finishSync(
  job: SyncJob,
  error?: { message: string; status: SyncJob['status'] },
) {
  const tx = await withDatabase((db) => db.transaction('outbox', 'readwrite'));
  const current = await tx.store.get(job.projectId);
  if (current && current.leaseOwner === job.leaseOwner) {
    if (current.mutationId === job.mutationId && !error) await tx.store.delete(job.projectId);
    else
      await tx.store.put({
        ...current,
        leaseOwner: undefined,
        leaseUntil: 0,
        status: current.mutationId !== job.mutationId ? 'pending' : error?.status || 'pending',
        error: error?.message,
        attempts: (current.attempts || 0) + 1,
        nextAt:
          current.mutationId !== job.mutationId
            ? 0
            : Date.now() + Math.min(60000, 1000 * 2 ** Math.min(current.attempts, 6)),
      });
  }
  await tx.done;
  storageChanged();
}
function localAsset(row: StoredAsset, blob?: Blob, readError?: string): LocalAsset {
  const { bytes: _bytes, blob: _blob, ...metadata } = row;
  return { ...metadata, blob, readError };
}
async function storedAsset(asset: LocalAsset): Promise<StoredAsset> {
  const { blob, readError: _readError, ...metadata } = asset;
  if (!blob) return metadata;
  const bytes = await readBlobBytes(blob);
  if (bytes.byteLength !== blob.size)
    throw new Error(
      'Could not read the complete file before saving. The existing saved copy has not been changed.',
    );
  return { ...metadata, bytes, hash: asset.hash || (await fingerprint(new Blob([bytes]))) };
}
async function readAsset(row: StoredAsset): Promise<LocalAsset | undefined> {
  if (row.bytes) return localAsset(row, new Blob([row.bytes], { type: row.meta.mime }));
  if (!row.blob) return localAsset(row);
  let bytes: ArrayBuffer, hash: string;
  try {
    bytes = await readBlobBytes(row.blob);
    hash = await fingerprint(new Blob([bytes]));
    const expected = row.hash || row.meta.hash;
    if (bytes.byteLength !== row.blob.size || (expected && expected !== hash))
      throw new Error('Saved file integrity check failed');
  } catch {
    // Keep the only original entry. A subsequent read or an authenticated cloud
    // download may recover it; a failed read must not erase recoverable bytes.
    return localAsset(
      row,
      undefined,
      'This device could not read the saved file. Its storage entry has been kept. A cloud copy or the original file can restore it.',
    );
  }
  let current = row;
  try {
    const tx = await withDatabase((db) => db.transaction('assets', 'readwrite'));
    const latest = await tx.store.get(row.key);
    if (!latest) {
      await tx.done;
      return;
    }
    if (
      !latest.bytes &&
      latest.blob &&
      (latest.hash || latest.meta.hash) === (row.hash || row.meta.hash)
    ) {
      const { blob: _blob, ...metadata } = latest;
      current = { ...metadata, bytes, hash };
      await tx.store.put(current);
    } else current = latest;
    await tx.done;
  } catch {
    // Migration is best effort (e.g. a full device). Readable originals remain
    // available for previews and backups even if their rewrite cannot commit.
    return localAsset(row, new Blob([bytes], { type: row.meta.mime }));
  }
  if (current.bytes)
    return localAsset(current, new Blob([current.bytes], { type: current.meta.mime }));
  return readAsset(current);
}
export async function getAssets(id: string) {
  const rows = await withDatabase((db) => db.getAllFromIndex('assets', 'project', id));
  const result: LocalAsset[] = [];
  // Bound concurrent legacy file reads on memory-constrained phones.
  for (const row of rows) {
    const asset = await readAsset(row);
    if (asset) result.push(asset);
  }
  return result;
}
export function hasAssetBytes(
  file: LocalAsset | undefined,
  meta: AssetMeta,
): file is LocalAsset & { blob: Blob } {
  return !!file?.blob && file.meta.id === meta.id && (!meta.hash || file.hash === meta.hash);
}
export const saveAsset = async (a: LocalAsset) => {
  const stored = await storedAsset(a);
  const tx = await withDatabase((db) => db.transaction('assets', 'readwrite'));
  const previous = await tx.store.get(stored.key);
  if (!stored.bytes && (previous?.bytes || previous?.blob)) {
    await tx.done;
    throw new Error(
      'The saved file has been retained. Restore readable file data before replacing this entry.',
    );
  }
  await tx.store.put(stored);
  await tx.done;
  if (a.blob && a.syncEnabled !== false && (a.status === 'local' || a.status === 'failed')) {
    const project = await getProject(a.projectId);
    if (project?.cloud) await queueProject(a.projectId);
  }
  storageChanged();
};
// Recheck the current project and cache row in one transaction after network I/O.
export async function cacheCloudAsset(
  asset: LocalAsset,
  generation: string,
  previousHash?: string,
) {
  const stored = await storedAsset(asset);
  const tx = await withDatabase((db) => db.transaction(['projects', 'assets'], 'readwrite'));
  const project = await tx.objectStore('projects').get(asset.projectId);
  const current = await tx.objectStore('assets').get(asset.key);
  if (
    project?.cloud?.generation === generation &&
    !project.deletedAssetIds?.includes(asset.meta.id) &&
    project.assets.some((m) => m.id === asset.meta.id && m.hash === asset.meta.hash) &&
    (!(current?.bytes || current?.blob) || current.hash === previousHash) &&
    // A failed download is not permission to drop the last local byte record.
    (stored.bytes || !(current?.bytes || current?.blob))
  ) {
    await tx.objectStore('assets').put({
      ...stored,
      syncEnabled: current?.syncEnabled ?? asset.syncEnabled,
      cloudHash:
        asset.status === 'synced'
          ? asset.hash
          : current?.cloudHash || (current?.status === 'synced' ? current.hash : undefined),
    });
  }
  await tx.done;
  storageChanged();
}
export const getAsset = async (projectId: string, id: string) => {
  const row = await withDatabase((db) => db.get('assets', `${projectId}:${id}`));
  return row ? readAsset(row) : undefined;
};
export const removeAsset = async (projectId: string, id: string) => {
  await withDatabase((db) => db.delete('assets', `${projectId}:${id}`));
};
export const preference = async <T>(key: string, fallback: T): Promise<T> =>
  ((await withDatabase((db) => db.get('preferences', key))) as T | undefined) ?? fallback;
export const setPreference = async (key: string, value: unknown) => {
  await withDatabase((db) => db.put('preferences', value, key));
};
export async function deleteProject(id: string) {
  const tx = await withDatabase((db) =>
    db.transaction(['projects', 'assets', 'outbox'], 'readwrite'),
  );
  const keys = await tx.objectStore('assets').index('project').getAllKeys(id);
  await tx.objectStore('outbox').delete(id);
  await tx.objectStore('projects').delete(id);
  for (const key of keys) await tx.objectStore('assets').delete(key);
  await tx.done;
}
export async function cloneProject(project: LocalProject, title = `${project.title} copy`) {
  const p: LocalProject = {
    ...structuredClone(project),
    id: newId(),
    title: title.trim().slice(0, 100) || 'Untitled space',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    cloud: undefined,
    cloudDisabled: undefined,
    localRevision: undefined,
    localHash: undefined,
  };
  const assets = await getAssets(project.id);
  await saveProject(p);
  for (const a of assets.filter(
    (a) =>
      project.assets.some((m) => m.id === a.meta.id) &&
      !project.deletedAssetIds?.includes(a.meta.id),
  ))
    await saveAsset({
      ...a,
      key: `${p.id}:${a.meta.id}`,
      projectId: p.id,
      status: a.blob ? 'local' : 'missing',
    });
  return p;
}
export async function requestPersistence() {
  if (navigator.storage?.persist) return navigator.storage.persist();
  return false;
}
export type PreviewAssetCache = Map<
  string,
  { hash: string; size: number; mime: string; url: string }
>;
export async function loadPreviewAssets(
  p: LocalProject,
  { signal, cache = new Map() }: { signal?: AbortSignal; cache?: PreviewAssetCache } = {},
) {
  const assets = await getAssets(p.id);
  const urls: Record<string, string> = {},
    unreadable: AssetMeta[] = p.assets.filter((meta) => {
      const file = assets.find((a) => a.meta.id === meta.id);
      return file?.readError || (file?.blob && !hasAssetBytes(file, meta));
    });
  const files = assets.filter(
    (a) => p.assets.some((m) => hasAssetBytes(a, m)) && !p.deletedAssetIds?.includes(a.meta.id),
  );
  for (const id of cache.keys()) if (!files.some((a) => a.meta.id === id)) cache.delete(id);
  for (const file of files) {
    signal?.throwIfAborted();
    const hash = file.hash || file.meta.hash,
      cached = cache.get(file.meta.id),
      blob = file.blob!;
    if (hash && cached?.hash === hash && cached.size === blob.size && cached.mime === blob.type) {
      urls[file.meta.id] = cached.url;
      continue;
    }
    cache.delete(file.meta.id);
    try {
      const url = await blobDataUrl(blob, signal);
      signal?.throwIfAborted();
      urls[file.meta.id] = url;
      if (hash) cache.set(file.meta.id, { hash, size: blob.size, mime: blob.type, url });
    } catch (error) {
      if (signal?.aborted) throw error;
      // A transient error in one native Blob must not discard other readable media.
      unreadable.push(file.meta);
    }
  }
  return { assets, urls, unreadable };
}
export async function previewAssets(p: LocalProject) {
  return (await loadPreviewAssets(p)).urls;
}
export function blobDataUrl(blob: Blob, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const reader = new FileReader();
    const cleanup = () => signal?.removeEventListener('abort', abort);
    const abort = () => {
      reader.abort();
      cleanup();
      reject(signal?.reason || new DOMException('Media read cancelled', 'AbortError'));
    };
    reader.onload = () => {
      cleanup();
      resolve(String(reader.result));
    };
    reader.onerror = () => {
      cleanup();
      reject(reader.error || new Error('Could not read local file'));
    };
    reader.onabort = () => {
      cleanup();
      reject(signal?.reason || new DOMException('Media read cancelled', 'AbortError'));
    };
    signal?.addEventListener('abort', abort, { once: true });
    try {
      reader.readAsDataURL(blob);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

export async function fingerprint(blob: Blob) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await readBlobBytes(blob))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}
export async function readBlobBytes(blob: Blob, signal?: AbortSignal): Promise<ArrayBuffer> {
  signal?.throwIfAborted();
  try {
    const bytes = await blob.arrayBuffer();
    signal?.throwIfAborted();
    return bytes;
  } catch (error) {
    if (signal?.aborted || typeof FileReader === 'undefined') throw error;
    // Some Safari Blob handles fail arrayBuffer() while FileReader can still
    // recover the bytes. Both failures leave the saved entry untouched.
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      const cleanup = () => signal?.removeEventListener('abort', abort);
      const abort = () => {
        reader.abort();
        cleanup();
        reject(signal?.reason || new DOMException('File read cancelled', 'AbortError'));
      };
      reader.onload = () => {
        cleanup();
        if (reader.result instanceof ArrayBuffer) resolve(reader.result);
        else reject(new Error('Could not read file bytes'));
      };
      reader.onerror = () => {
        cleanup();
        reject(reader.error || error);
      };
      reader.onabort = () => {
        cleanup();
        reject(signal?.reason || new DOMException('File read cancelled', 'AbortError'));
      };
      signal?.addEventListener('abort', abort, { once: true });
      try {
        reader.readAsArrayBuffer(blob);
      } catch (failure) {
        cleanup();
        reject(failure);
      }
    });
  }
}

export async function deleteProjectAsset(project: LocalProject, id: string, removeCloud = false) {
  const next = removeAssetReferences(project, id);
  next.updatedAt = new Date().toISOString();
  next.localHash = await fingerprint(new Blob([projectContent(next)]));
  const tx = await withDatabase((db) =>
    db.transaction(['projects', 'assets', 'outbox'], 'readwrite'),
  );
  const old = await tx.objectStore('projects').get(project.id);
  next.cloud = old?.cloudDisabled ? undefined : old?.cloud || next.cloud;
  next.cloudDisabled = old?.cloudDisabled || next.cloudDisabled;
  next.localRevision = (old?.localRevision || 0) + (old?.localHash === next.localHash ? 0 : 1);
  await tx.objectStore('projects').put(next);
  await tx.objectStore('assets').delete(`${project.id}:${id}`);
  if (next.cloud && supportsCloud(next)) {
    const previous = await tx.objectStore('outbox').get(project.id);
    await tx.objectStore('outbox').put({
      projectId: next.id,
      mutationId: newId(),
      localRevision: next.localRevision,
      hash: next.localHash,
      status: 'pending',
      attempts: 0,
      nextAt: 0,
      leaseOwner: previous?.leaseOwner,
      leaseUntil: previous?.leaseUntil,
      deleteAssetIds: [
        ...new Set([...(previous?.deleteAssetIds || []), ...(removeCloud ? [id] : [])]),
      ],
    });
  }
  await tx.done;
  storageChanged();
  return next;
}

// Update metadata only when the file still belongs to this project. A late network
// response must never recreate a deleted blob or mark a newer replacement as synced.
export async function updateAssetStatus(
  projectId: string,
  id: string,
  hash: string,
  status: AssetStatus,
) {
  // Normalize a legacy Blob outside the metadata transaction. Awaiting its I/O
  // inside the transaction would let Safari auto-close that transaction.
  await getAsset(projectId, id);
  const tx = await withDatabase((db) => db.transaction(['projects', 'assets'], 'readwrite'));
  const project = await tx.objectStore('projects').get(projectId);
  const current = await tx.objectStore('assets').get(`${projectId}:${id}`);
  if (
    !project ||
    !current ||
    ((status === 'pending' || status === 'synced') && current.syncEnabled === false) ||
    project.deletedAssetIds?.includes(id) ||
    !project.assets.some((a) => a.id === id) ||
    (current.hash && current.hash !== hash)
  ) {
    await tx.done;
    return false;
  }
  if (current.blob) {
    await tx.done;
    throw new Error(
      'This saved file could not be migrated to reliable device storage. Its original entry is retained; free device storage or restore the original file before retrying.',
    );
  }
  await tx
    .objectStore('assets')
    .put({ ...current, status, hash, cloudHash: status === 'synced' ? hash : current.cloudHash });
  await tx.done;
  storageChanged();
  return true;
}
export async function mergeCloudRevision(
  snapshot: LocalProject,
  cloud: NonNullable<LocalProject['cloud']>,
) {
  const tx = await withDatabase((db) => db.transaction('projects', 'readwrite'));
  const current = await tx.store.get(snapshot.id);
  if (!current) {
    await tx.done;
    return { ...snapshot, cloud };
  }
  if (snapshot.cloud && current.cloud?.generation !== cloud.generation) {
    await tx.done;
    return current;
  }
  const base = current;
  if (current.cloud && current.cloud.revision > cloud.revision) {
    await tx.done;
    return current;
  }
  const next = applyAssetTombstones({
    ...base,
    cloud: { ...cloud, syncedLocalRevision: snapshot.localRevision },
    deletedAssetIds: [
      ...new Set([...(current.deletedAssetIds || []), ...(snapshot.deletedAssetIds || [])]),
    ],
  });
  await tx.store.put(next);
  await tx.done;
  storageChanged();
  return next;
}

export async function detachCloud(id: string) {
  const tx = await withDatabase((db) => db.transaction(['projects', 'outbox'], 'readwrite'));
  const project = await tx.objectStore('projects').get(id);
  if (project)
    await tx.objectStore('projects').put({ ...project, cloud: undefined, cloudDisabled: true });
  await tx.objectStore('outbox').delete(id);
  await tx.done;
  storageChanged();
}

export async function queueProject(id: string) {
  const tx = await withDatabase((db) => db.transaction(['projects', 'outbox'], 'readwrite'));
  const p = await tx.objectStore('projects').get(id);
  if (p?.cloud && supportsCloud(p)) {
    const old = await tx.objectStore('outbox').get(id);
    await tx.objectStore('outbox').put({
      projectId: id,
      mutationId: newId(),
      hash: p.localHash || '',
      localRevision: p.localRevision || 0,
      status: 'pending',
      attempts: 0,
      nextAt: 0,
      leaseOwner: old?.leaseOwner,
      leaseUntil: old?.leaseUntil,
      deleteAssetIds: old?.deleteAssetIds,
    });
  }
  await tx.done;
  storageChanged();
}
export async function renewSync(job: SyncJob) {
  const tx = await withDatabase((db) => db.transaction('outbox', 'readwrite'));
  const current = await tx.store.get(job.projectId);
  const owned =
    !!current && current.leaseOwner === job.leaseOwner && (current.leaseUntil || 0) > Date.now();
  if (owned) await tx.store.put({ ...current, leaseUntil: Date.now() + 45000 });
  await tx.done;
  return owned;
}

export async function releaseSyncOwner(owner: string) {
  const tx = await withDatabase((db) => db.transaction('outbox', 'readwrite'));
  for (const job of await tx.store.getAll())
    if (job.leaseOwner === owner)
      await tx.store.put({
        ...job,
        leaseOwner: undefined,
        leaseUntil: 0,
        status: job.status === 'syncing' ? 'pending' : job.status,
      });
  await tx.done;
}
