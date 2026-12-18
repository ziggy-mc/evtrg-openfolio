import { type LocalProject } from '../../../packages/shared/src/schema';
import * as storage from './storage';
import { exportProject } from './archive';
export function readableBytes(n: number) {
  return `${(n / 1048576).toFixed(1)} MB`;
}
export async function safeExport(p: LocalProject) {
  const assets = await storage.getAssets(p.id);
  const missing = p.assets.filter((x) => !assets.some((a) => a.meta.id === x.id && a.blob));
  if (
    missing.length &&
    !window.confirm(
      `These files are unavailable on this device: ${missing.map((x) => x.name).join(', ')}. Export without them? Their references will be kept.`,
    )
  )
    return;
  await exportProject(p, !!missing.length);
}
