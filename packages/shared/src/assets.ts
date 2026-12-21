import { type Project } from './schema.js';
export function assetReferences(p: Project, id: string) {
  const refs: string[] = [];
  const c = p.config;
  if (c.metadata?.image === id) refs.push('Social preview image');
  if (c.metadata?.favicon === id) refs.push('Custom favicon');
  if (c.profile.avatar === id) refs.push('Profile picture');
  if (c.profile.banner === id) refs.push('Profile banner');
  if (c.background.assetId === id) refs.push('Background');
  if (c.typography.fontAsset === id) refs.push('Custom font');
  if (c.navigation?.logo === id) refs.push('Website logo');
  for (const page of c.pages || []) {
    if (page.metadata?.image === id) refs.push(`${page.name} social image`);
    if (page.metadata?.favicon === id) refs.push(`${page.name} favicon`);
  }
  for (const s of [...c.sections, ...(c.pages || []).flatMap((p) => p.sections)]) {
    if (s.options?.backgroundAsset === id) refs.push(`${s.title || s.type} background`);
    if (s.assetId === id) refs.push(s.title || s.type);
    for (const i of s.items) if (i.assetId === id) refs.push(`${s.title || s.type}: ${i.label}`);
  }
  return refs;
}
export function removeAssetReferences<T extends Project>(project: T, id: string): T {
  const p = structuredClone(project);
  const c = p.config;
  if (c.metadata?.image === id) delete c.metadata.image;
  if (c.metadata?.favicon === id) delete c.metadata.favicon;
  if (c.profile.avatar === id) delete c.profile.avatar;
  if (c.profile.banner === id) delete c.profile.banner;
  if (c.background.assetId === id) {
    delete c.background.assetId;
    c.background.type = 'solid';
  }
  if (c.typography.fontAsset === id) delete c.typography.fontAsset;
  if (c.navigation?.logo === id) delete c.navigation.logo;
  for (const page of c.pages || []) {
    if (page.metadata?.image === id) delete page.metadata.image;
    if (page.metadata?.favicon === id) delete page.metadata.favicon;
  }
  for (const s of [...c.sections, ...(c.pages || []).flatMap((p) => p.sections)]) {
    if (s.options?.backgroundAsset === id) delete s.options.backgroundAsset;
    if (s.assetId === id) delete s.assetId;
    for (const i of s.items) if (i.assetId === id) delete i.assetId;
  }
  p.assets = p.assets.filter((a) => a.id !== id);
  p.deletedAssetIds = [...new Set([...(p.deletedAssetIds || []), id])];
  return p;
}
export function applyAssetTombstones<T extends Project>(p: T): T {
  let result = p;
  for (const id of p.deletedAssetIds || []) result = removeAssetReferences(result, id);
  return result;
}
