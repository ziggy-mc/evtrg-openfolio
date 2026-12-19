import type { Project } from './schema.js';
// Stable across object key ordering, transport timestamps, and device-only metadata.
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(',')}}`;
  return JSON.stringify(value);
}
export const projectContent = (p: Project) =>
  canonical({
    title: p.title,
    config: p.config,
    assets: p.assets,
    deletedAssetIds: p.deletedAssetIds || [],
  });
