import {
  type Project,
  type LocalProject,
  projectSchema,
} from '../../../packages/shared/src/schema';
import { applyAssetTombstones } from '../../../packages/shared/src/assets';
import { type Retention } from '../../../packages/shared/src/retention';
import {
  getAssets,
  saveAsset,
  saveProject,
  getProject,
  cloneProject,
  preference,
  setPreference,
  fingerprint,
  updateAssetStatus,
  mergeCloudRevision,
} from './storage';
export type Account = {
  name: string;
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
export async function api<T>(
  path: string,
  options: RequestInit = {},
  account?: Account,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && typeof options.body === 'string')
    headers.set('Content-Type', 'application/json');
  if (account) headers.set('x-csrf-token', account.csrf);
  const r = await fetch(`/api${path}`, { ...options, headers, credentials: 'same-origin' });
  if (!r.ok) {
    const data = await r
      .json()
      .catch(() => ({ error: { code: 'REQUEST_FAILED', message: 'Cloud request failed' } }));
    throw new CloudError(
      data.error?.code || 'REQUEST_FAILED',
      data.error?.message || 'Cloud request failed',
      r.status,
    );
  }
  return r.json();
}
export async function syncProject(p: LocalProject, a: Account) {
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
  const result = await api<{ revision: number; hash: string; generation: string }>(
    `/projects/${p.id}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        document: projectSchema.parse(p),
        revision: p.cloud?.revision || 0,
        generation: p.cloud?.generation || a.generation,
      }),
    },
    a,
  );
  return mergeCloudRevision(p, result);
}
export async function syncAsset(projectId: string, id: string, a: Account) {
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
  if (!(await updateAssetStatus(projectId, id, hash, 'pending'))) return false;
  try {
    const r = await fetch(`/api/assets/${id}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-csrf-token': a.csrf,
        'x-file-name': encodeURIComponent(local.meta.name),
        'x-project-id': projectId,
        'x-workspace-generation': a.generation,
      },
      body: local.blob,
    });
    if (!r.ok) {
      const error = await r.json();
      throw new CloudError(error.error.code, error.error.message, r.status);
    }
    return updateAssetStatus(projectId, id, hash, 'synced');
  } catch (error) {
    await updateAssetStatus(
      projectId,
      id,
      hash,
      error instanceof CloudError && error.code === 'ASSET_QUOTA' ? 'local' : 'failed',
    );
    throw error;
  }
}
export async function pullProject(id: string, a: Account) {
  const data = await api<{ document: Project; revision: number; hash: string; generation: string }>(
    `/projects/${id}`,
  );
  let incoming = projectSchema.parse(data.document);
  const existing = await getProject(id);
  incoming = applyAssetTombstones({
    ...incoming,
    deletedAssetIds: [
      ...new Set([...(incoming.deletedAssetIds || []), ...(existing?.deletedAssetIds || [])]),
    ],
  });
  // Pulling cannot overwrite a local version, including unsynchronized source edits.
  if (existing)
    await cloneProject(existing, `${existing.title.slice(0, 70)} — before cloud download`);
  const p: LocalProject = {
    ...incoming,
    cloud: { revision: data.revision, hash: data.hash, generation: data.generation },
  };
  const local = await getAssets(id);
  for (const meta of p.assets) {
    const old = local.find((x) => x.meta.id === meta.id);
    const remote = a.assets.find(
      (x) => x.id === meta.id && x.ready && (!meta.hash || meta.hash === x.hash),
    );
    let blob = old?.blob;
    if (meta.hash && old?.hash !== meta.hash) blob = undefined;
    if (remote && old?.hash !== remote.hash) blob = undefined;
    if (!blob && remote) {
      const r = await fetch(`/api/assets/${meta.id}`);
      if (r.ok) blob = await r.blob();
    }
    await saveAsset({
      key: `${id}:${meta.id}`,
      projectId: id,
      meta,
      blob,
      syncEnabled: old?.syncEnabled ?? true,
      hash: blob ? await fingerprint(blob) : undefined,
      status: blob ? (remote ? 'synced' : 'local') : 'missing',
    });
  }
  await saveProject(p);
  return p;
}
