import { supportsCloud } from '../../../packages/shared/src/projects';
import {
  type Project,
  type LocalProject,
  projectSchema,
} from '../../../packages/shared/src/schema';
import { projectContent } from '../../../packages/shared/src/project-content';
import { applyAssetTombstones } from '../../../packages/shared/src/assets';
import { type Retention } from '../../../packages/shared/src/retention';
import {
  getAssets,
  getAsset,
  cacheCloudAsset,
  saveProject,
  getProject,
  cloneProject,
  preference,
  setPreference,
  fingerprint,
  updateAssetStatus,
  mergeCloudRevision,
  readBlobBytes,
} from './storage';
export type Account = {
  name: string;
  avatarUrl?: string;
  csrf: string;
  generation: string;
  consent: boolean;
  retention: Retention;
  active: boolean;
  usedBytes: number;
  limits: { projects: number; assetBytes: number; projectBytes: number };
  projects: { id: string; title: string; revision: number; updatedAt: string }[];
  assets: {
    id: string;
    name: string;
    mime: string;
    size: number;
    ready: boolean;
    projectId: string;
    hash: string;
  }[];
};
export type ServerConfig = {
  cloudStatus?: string;
  cloud: boolean;
  discord: boolean;
  limits: { projects: number; assetBytes: number; projectBytes: number };
  retention: { normalDays: number; vacationDays: number; cooldownDays: number };
  branding: { name: string };
};
export class CloudError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
// Allow 32 KiB/s plus connection/receipt overhead, bounded to five minutes.
// Larger original GIFs/media need more time than small configuration requests.
export function transferTimeout(bytes: number) {
  return Math.min(300000, 30000 + Math.ceil(bytes / 32768) * 1000);
}
function requestSignal(signal?: AbortSignal | null, milliseconds = 30000) {
  const timeout = AbortSignal.timeout(milliseconds);
  if (!signal) return timeout;
  // Compose cancellation without requiring AbortSignal.any on older Safari.
  const controller = new AbortController();
  const abort = () => {
    controller.abort(signal.aborted ? signal.reason : timeout.reason);
    signal.removeEventListener('abort', abort);
    timeout.removeEventListener('abort', abort);
  };
  if (signal.aborted) abort();
  else {
    signal.addEventListener('abort', abort, { once: true });
    timeout.addEventListener('abort', abort, { once: true });
  }
  return controller.signal;
}
async function responseError(response: Response) {
  const data = await response.json().catch(() => undefined);
  const oversized = response.status === 413;
  return new CloudError(
    typeof data?.error?.code === 'string'
      ? data.error.code
      : oversized
        ? 'FILE_TOO_LARGE'
        : 'REQUEST_FAILED',
    typeof data?.error?.message === 'string'
      ? data.error.message
      : oversized
        ? 'The server or proxy refused this file because of its upload size limit. Your original file is saved locally. Check the server and proxy upload limits before retrying.'
        : `Cloud request failed (HTTP ${response.status}). Your local files are safe.`,
    response.status,
  );
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
  account?: Account,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && typeof options.body === 'string')
    headers.set('Content-Type', 'application/json');
  if (account) {
    headers.set('x-csrf-token', account.csrf);
    headers.set('x-workspace-generation', account.generation);
  }
  const r = await fetch(`/api${path}`, {
    ...options,
    signal: requestSignal(options.signal),
    headers,
    credentials: 'same-origin',
  });
  if (!r.ok) throw await responseError(r);
  const data = await r.json();
  options.signal?.throwIfAborted();
  return data;
}
export async function syncProject(
  p: LocalProject,
  a: Account,
  mutationId?: string,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (!supportsCloud(p))
    throw new CloudError(
      'PROJECT_LOCAL_ONLY',
      'Showcase projects are stored locally. Cloud copies are unchanged.',
      403,
    );
  if (p.cloud && p.cloud.generation !== a.generation)
    throw new CloudError(
      'WORKSPACE_EXPIRED',
      'This project belongs to another cloud workspace. Local files are safe.',
      410,
    );
  const files = await getAssets(p.id);
  if (
    files.some(
      (local) =>
        local.blob &&
        local.syncEnabled !== false &&
        a.assets.some((remote) => remote.id === local.meta.id && remote.hash !== local.hash),
    )
  )
    throw new Error(
      'A local file replaces an older cloud file. Remove its previous cloud copy in Account & storage, then synchronize again. Your local file is safe.',
    );
  const result = await api<{
    revision: number;
    hash: string;
    generation: string;
    contentHash?: string;
  }>(
    `/projects/${p.id}`,
    {
      method: 'PUT',
      signal,
      body: JSON.stringify({
        document: projectSchema.parse(p),
        mutationId,
        revision: p.cloud?.revision || 0,
        generation: p.cloud?.generation || a.generation,
      }),
    },
    a,
  );
  const contentHash = await fingerprint(new Blob([projectContent(p)]));
  signal?.throwIfAborted();
  if (result.contentHash && result.contentHash !== contentHash)
    throw new CloudError(
      'REVISION_CONFLICT',
      'A newer cloud revision exists. Your local work is preserved. Open the cloud project to reconcile both versions.',
      409,
    );
  return mergeCloudRevision(p, { ...result, contentHash });
}
export async function syncAsset(projectId: string, id: string, a: Account, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const project = await getProject(projectId);
  if (project && !supportsCloud(project))
    throw new CloudError('PROJECT_LOCAL_ONLY', 'Showcase files stay on this device.', 403);
  if (project?.cloud && project.cloud.generation !== a.generation)
    throw new CloudError(
      'WORKSPACE_EXPIRED',
      'This project belongs to another cloud workspace. Local files are safe.',
      410,
    );
  const local = (await getAssets(projectId)).find((x) => x.meta.id === id);
  if (!local?.blob)
    throw new Error('This file is unavailable on this device. Re-upload it before syncing.');
  if (local.syncEnabled === false) return false;
  const hash = local.hash || (await fingerprint(local.blob));
  if (local.blob.size > a.limits.assetBytes - a.usedBytes && !a.assets.some((x) => x.id === id)) {
    await updateAssetStatus(projectId, id, hash, 'local');
    if (!(await preference('quota-notice', false))) {
      await setPreference('quota-notice', true);
      throw new Error(
        'Your cloud storage is full. You can continue uploading and using files, but additional assets will only be stored on this device. These files will not automatically appear when accessing your project on another device.',
      );
    }
    return false;
  }
  signal?.throwIfAborted();
  if (!(await updateAssetStatus(projectId, id, hash, 'pending'))) return false;
  try {
    // Send a byte snapshot instead of handing fetch a persisted native Blob
    // handle. GIF frames and original bytes are preserved without conversion.
    const bytes = await readBlobBytes(local.blob, signal);
    signal?.throwIfAborted();
    const r = await fetch(`/api/assets/${id}`, {
      method: 'POST',
      credentials: 'same-origin',
      signal: requestSignal(signal, transferTimeout(local.blob.size)),
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-csrf-token': a.csrf,
        'x-file-name': encodeURIComponent(local.meta.name),
        'x-project-id': projectId,
        'x-workspace-generation': a.generation,
      },
      body: bytes,
    });
    if (!r.ok) throw await responseError(r);
    const receipt = await r.json();
    signal?.throwIfAborted();
    if (
      receipt.id !== id ||
      receipt.hash !== hash ||
      receipt.size !== local.blob.size ||
      receipt.generation !== a.generation ||
      receipt.ready !== true
    )
      throw new CloudError(
        'INVALID_ASSET_RECEIPT',
        'The server did not confirm this file was persisted. It will retry automatically.',
        502,
      );
    return updateAssetStatus(projectId, id, hash, 'synced');
  } catch (error) {
    if (signal?.aborted) throw error;
    await updateAssetStatus(
      projectId,
      id,
      hash,
      error instanceof CloudError && error.code === 'ASSET_QUOTA' ? 'local' : 'failed',
    );
    if (error instanceof Error && error.name === 'TimeoutError')
      throw new CloudError(
        'UPLOAD_TIMEOUT',
        `Uploading ${local.meta.name} timed out. Your original file is saved locally; cloud saving will retry when the connection is available.`,
        408,
      );
    if (error instanceof TypeError)
      throw new CloudError(
        'UPLOAD_NETWORK',
        `Could not upload ${local.meta.name}: ${error.message}. Check your connection and server upload limits. Your original file is saved locally; cloud saving will retry.`,
        0,
      );
    throw error;
  }
}
type ProjectResponse = {
  document: Project;
  revision: number;
  hash: string;
  generation: string;
  assets: Account['assets'];
};

// Cache hydration is independent of configuration reconciliation and the upload outbox.
// A missing row is durable retry state, including after a refresh or sign-in.
const hydrationRuns = new Map<string, Promise<void>>();
export function hydrateAssets(
  p: LocalProject,
  a: Account,
  manifest?: Account['assets'],
  signal?: AbortSignal,
  onDownload?: (bytes: number) => void,
) {
  // A background run owns its cancellation. It must not join or cancel a project
  // opened independently, nor join work abandoned before the tab was suspended.
  if (signal) return hydrateProjectAssets(p, a, manifest, signal, onDownload);
  const key = JSON.stringify([p.id, a.generation, p.assets]);
  const running = hydrationRuns.get(key);
  if (running) return running;
  const work = hydrateProjectAssets(p, a, manifest).finally(() => hydrationRuns.delete(key));
  hydrationRuns.set(key, work);
  return work;
}
async function hydrateProjectAssets(
  p: LocalProject,
  a: Account,
  manifest?: Account['assets'],
  signal?: AbortSignal,
  onDownload?: (bytes: number) => void,
) {
  signal?.throwIfAborted();
  if (p.cloud?.generation !== a.generation) return;
  if (!manifest) {
    const data = await api<ProjectResponse>(`/projects/${p.id}`, { signal }, a);
    if (data.generation !== a.generation)
      throw new CloudError('WORKSPACE_EXPIRED', 'Cloud workspace changed.', 410);
    manifest = data.assets || [];
  }
  for (const meta of p.assets) {
    signal?.throwIfAborted();
    if (p.deletedAssetIds?.includes(meta.id)) continue;
    const old = await getAsset(p.id, meta.id);
    const remote = manifest.find(
      (x) => x.id === meta.id && x.ready && (!meta.hash || x.hash === meta.hash),
    );
    let blob = old?.blob;
    const cachedHash = blob ? await fingerprint(blob) : undefined;
    if ((meta.hash && cachedHash !== meta.hash) || (remote && cachedHash !== remote.hash))
      blob = undefined;
    if (!blob && remote) {
      onDownload?.(remote.size);
      try {
        const r = await fetch(`/api/assets/${meta.id}`, {
          credentials: 'same-origin',
          signal: requestSignal(signal, transferTimeout(remote.size)),
          headers: { 'x-workspace-generation': a.generation },
        });
        if (!r.ok) throw new Error('Asset download failed');
        const downloaded = await r.blob();
        if (downloaded.size !== remote.size || (await fingerprint(downloaded)) !== remote.hash)
          throw new Error('Asset integrity check failed');
        blob = new Blob([downloaded], { type: remote.mime });
      } catch (error) {
        if (signal?.aborted) throw error;
        // Keep an honest placeholder. The signed-in sync service retries without replacing edits.
      } finally {
        onDownload?.(0);
      }
    }
    signal?.throwIfAborted();
    await cacheCloudAsset(
      {
        key: `${p.id}:${meta.id}`,
        projectId: p.id,
        meta,
        blob,
        syncEnabled: old?.syncEnabled ?? true,
        hash: blob ? await fingerprint(blob) : undefined,
        status: blob ? (remote ? 'synced' : 'local') : 'missing',
      },
      a.generation,
      old?.hash,
    );
  }
}

export async function pullProject(id: string, a: Account) {
  const data = await api<ProjectResponse>(`/projects/${id}`, {}, a);
  if (data.generation !== a.generation)
    throw new CloudError(
      'WORKSPACE_EXPIRED',
      'Cloud workspace changed. Your local files are safe.',
      410,
    );
  let incoming = projectSchema.parse(data.document);
  const remoteContentHash = await fingerprint(new Blob([projectContent(incoming)]));
  const existing = await getProject(id);
  // Never attach another account's response to this device's already-bound project.
  if (existing?.cloud && existing.cloud.generation !== a.generation)
    throw new CloudError(
      'WORKSPACE_EXPIRED',
      'This local project belongs to a different cloud workspace.',
      410,
    );
  incoming = applyAssetTombstones({
    ...incoming,
    deletedAssetIds: [
      ...new Set([...(incoming.deletedAssetIds || []), ...(existing?.deletedAssetIds || [])]),
    ],
  });
  const same = existing && projectContent(existing) === projectContent(incoming);
  const dirty =
    existing && (!existing.cloud?.contentHash || existing.localHash !== existing.cloud.contentHash);
  const keepDraft =
    existing?.cloud?.generation === data.generation &&
    (existing.cloud.revision > data.revision ||
      (dirty && existing.cloud.revision === data.revision && !same));
  let p: LocalProject;
  if (keepDraft) p = existing!;
  else {
    if (existing && !same && dirty)
      await cloneProject(existing, `${existing.title.slice(0, 70)} — before cloud download`);
    p = await saveProject(
      {
        ...incoming,
        cloud: {
          revision: data.revision,
          hash: data.hash,
          generation: data.generation,
          contentHash: remoteContentHash,
        },
      },
      { remote: true, expectedHash: existing?.localHash || null },
    );
  }
  await hydrateAssets(p, a, data.assets || []);
  return (await getProject(id)) || p;
}
