import type { LocalProject } from '../../../packages/shared/src/schema';
import { getAssets, hasAssetBytes } from './storage';
export async function exportFavicon(p: LocalProject): Promise<Uint8Array | undefined> {
  if (p.config.metadata?.faviconMode === 'none') return;
  const id =
    p.config.metadata?.faviconMode === 'custom'
      ? p.config.metadata.favicon
      : p.config.profile.avatar;
  const file = (await getAssets(p.id)).find((a) => a.meta.id === id);
  const meta = p.assets.find((a) => a.id === id);
  if (!meta || !hasAssetBytes(file, meta) || typeof document === 'undefined') return;
  const url = URL.createObjectURL(file.blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Draw a static square crop; the uploaded animation remains untouched in assets/.
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      64,
      64,
    );
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : undefined;
  } catch {
    return;
  } finally {
    URL.revokeObjectURL(url);
  }
}
