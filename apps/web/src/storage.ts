import { openDB, type DBSchema } from 'idb';
import { applyAssetTombstones, removeAssetReferences } from '../../../packages/shared/src/assets';
import { type LocalProject, type AssetMeta, newId } from '../../../packages/shared/src/schema';
export type AssetStatus = 'local' | 'synced' | 'pending' | 'failed' | 'missing';
export type LocalAsset = {
  key: string;
  projectId: string;
  meta: AssetMeta;
  blob?: Blob;
  hash?: string;
  syncEnabled?: boolean;
  status: AssetStatus;
};
interface Database extends DBSchema {
  projects: { key: string; value: LocalProject };
  assets: { key: string; value: LocalAsset; indexes: { project: string } };
  preferences: { key: string; value: unknown };
}
const db = openDB<Database>('openfolio', 1, {
  upgrade(db) {
    db.createObjectStore('projects', { keyPath: 'id' });
    const assets = db.createObjectStore('assets', { keyPath: 'key' });
    assets.createIndex('project', 'projectId');
    db.createObjectStore('preferences');
  },
});
export const listProjects = async () =>
  (await (await db).getAll('projects')).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
export const getProject = async (id: string) => (await db).get('projects', id);
export const saveProject = async (p: LocalProject) => {
  await (await db).put('projects', p);
};
export const getAssets = async (id: string) => (await db).getAllFromIndex('assets', 'project', id);
export const saveAsset = async (a: LocalAsset) => {
  await (await db).put('assets', a);
};
export const getAsset = async (projectId: string, id: string) =>
  (await db).get('assets', `${projectId}:${id}`);
export const removeAsset = async (projectId: string, id: string) => {
  await (await db).delete('assets', `${projectId}:${id}`);
};
export const preference = async <T>(key: string, fallback: T): Promise<T> =>
  ((await (await db).get('preferences', key)) as T | undefined) ?? fallback;
export const setPreference = async (key: string, value: unknown) => {
  await (await db).put('preferences', value, key);
};
export async function deleteProject(id: string) {
  const database = await db;
  const keys = await database.getAllKeysFromIndex('assets', 'project', id);
  const tx = database.transaction(['projects', 'assets'], 'readwrite');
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
export async function previewAssets(p: LocalProject) {
  const map: Record<string, string> = {};
  for (const a of await getAssets(p.id)) {
    if (
      a.blob &&
      p.assets.some((m) => m.id === a.meta.id) &&
      !p.deletedAssetIds?.includes(a.meta.id)
    )
      map[a.meta.id] = await blobDataUrl(a.blob);
  }
  return map;
}
export function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read local file'));
    reader.readAsDataURL(blob);
  });
}

export async function fingerprint(blob: Blob) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}

export async function deleteProjectAsset(project: LocalProject, id: string) {
  const next = removeAssetReferences(project, id);
  next.updatedAt = new Date().toISOString();
  const database = await db;
  const tx = database.transaction(['projects', 'assets'], 'readwrite');
  await tx.objectStore('projects').put(next);
  await tx.objectStore('assets').delete(`${project.id}:${id}`);
  await tx.done;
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
  const database = await db;
  const tx = database.transaction(['projects', 'assets'], 'readwrite');
  const project = await tx.objectStore('projects').get(projectId);
  const current = await tx.objectStore('assets').get(`${projectId}:${id}`);
  if (
    !project ||
    !current ||
    project.deletedAssetIds?.includes(id) ||
    !project.assets.some((a) => a.id === id) ||
    (current.hash && current.hash !== hash)
  ) {
    await tx.done;
    return false;
  }
  await tx.objectStore('assets').put({ ...current, status, hash });
  await tx.done;
  return true;
}
export async function mergeCloudRevision(
  snapshot: LocalProject,
  cloud: NonNullable<LocalProject['cloud']>,
) {
  const database = await db;
  const tx = database.transaction('projects', 'readwrite');
  const current = await tx.store.get(snapshot.id);
  if (!current) {
    await tx.done;
    return { ...snapshot, cloud };
  }
  const base = current.updatedAt >= snapshot.updatedAt ? current : snapshot;
  const next = applyAssetTombstones({
    ...base,
    cloud,
    deletedAssetIds: [
      ...new Set([...(current.deletedAssetIds || []), ...(snapshot.deletedAssetIds || [])]),
    ],
  });
  await tx.store.put(next);
  await tx.done;
  return next;
}
