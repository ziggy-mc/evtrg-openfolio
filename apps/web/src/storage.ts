import { openDB, type DBSchema } from 'idb';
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
    title,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    cloud: undefined,
  };
  const assets = await getAssets(project.id);
  await saveProject(p);
  for (const a of assets)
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
    if (a.blob) map[a.meta.id] = await blobDataUrl(a.blob);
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
