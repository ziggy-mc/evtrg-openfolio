import { pageFilename } from '../../../packages/shared/src/projects';
import { exportFavicon } from './favicon';
import { zip, Unzip, UnzipInflate, strToU8, strFromU8, type Zippable } from 'fflate';
import {
  assetPath,
  migrateProject,
  newId,
  type LocalProject,
} from '../../../packages/shared/src/schema';
import { renderProject } from '../../../packages/shared/src/render';
import { exportFilename } from '../../../packages/shared/src/filenames';
import { deploymentTarget, type DeploymentTargetId } from '../../../packages/shared/src/deployment';
import { assetReferences } from '../../../packages/shared/src/assets';
import { projectSchema } from '../../../packages/shared/src/schema';
import { fallbackFaviconSvg } from '../../../packages/shared/src/metadata';
import {
  getAssets,
  saveProject,
  saveAsset,
  deleteProject,
  fingerprint,
  hasAssetBytes,
} from './storage';
import { fileTypeFromBuffer } from 'file-type';
const MAX_TOTAL = 128 * 1024 * 1024,
  MAX_FILES = 500,
  MAX_FILE = 100 * 1024 * 1024;
export const supported =
  'image/png,image/jpeg,image/gif,image/webp,image/avif,audio/mpeg,audio/ogg,audio/wav,video/mp4,video/webm,font/woff,font/woff2,font/ttf,font/otf,.woff,.woff2,.ttf,.otf';
export function checkFileSize(file: Pick<Blob, 'size'>) {
  if (file.size > MAX_FILE || !file.size)
    throw new Error('Use a nonempty file smaller than 100 MB.');
}
export async function checkFile(file: Blob, name: string) {
  checkFileSize(file);
  const type = await fileTypeFromBuffer(new Uint8Array(await file.slice(0, 8192).arrayBuffer()));
  const extensions: Record<string, string[]> = {
    'image/jpeg': ['jpg', 'jpeg'],
    'image/png': ['png'],
    'image/gif': ['gif'],
    'image/webp': ['webp'],
    'image/avif': ['avif'],
    'video/mp4': ['mp4'],
    'video/webm': ['webm'],
    'audio/mpeg': ['mp3'],
    'audio/ogg': ['ogg', 'oga'],
    'video/ogg': ['ogg', 'ogv'],
    'audio/wav': ['wav'],
    'audio/x-wav': ['wav'],
    'font/woff': ['woff'],
    'font/woff2': ['woff2'],
    'font/ttf': ['ttf'],
    'font/otf': ['otf'],
    'application/font-sfnt': ['ttf', 'otf'],
  };
  if (!type || !extensions[type.mime]?.includes(name.split('.').pop()?.toLowerCase() || ''))
    throw new Error(
      'Unsupported file or mismatched extension. Use images (no SVG), MP3/OGG/WAV, MP4/WebM, or WOFF/WOFF2/TTF/OTF fonts.',
    );
  return type.mime;
}
export function download(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
}
export type ExportOptions = { kind: 'website'; target?: DeploymentTargetId } | { kind: 'backup' };
export function exportManifest(p: LocalProject, backup = false) {
  const hasCode = Object.values(p.config.code).some((value) => value.trim());
  return p.assets.filter(
    (meta) =>
      !p.deletedAssetIds?.includes(meta.id) &&
      (backup || hasCode || assetReferences(p, meta.id).length),
  );
}
export async function createExportFiles(
  p: LocalProject,
  options: ExportOptions = { kind: 'website' },
  allowMissing = false,
): Promise<Zippable> {
  const backup = options.kind === 'backup';
  // Advanced source can refer to any project file. Keep those files and remap known
  // generated asset paths; visual-only exports need only their referenced assets.
  const manifest = exportManifest(p, backup);
  const available = (await getAssets(p.id)).filter((file) =>
    manifest.some((meta) => hasAssetBytes(file, meta)),
  );
  const missing = manifest.filter(
    (meta) => !available.some((file) => file.meta.id === meta.id && file.blob),
  );
  if (missing.length && !allowMissing)
    throw new Error(
      `Missing on this device: ${missing.map((m) => m.name).join(', ')}. Re-upload them or explicitly export without these files.`,
    );
  const files: Zippable = { 'assets/': new Uint8Array() };
  if (backup) {
    // Device/session/cloud transport state is not needed to restore an editable project.
    files['project.json'] = strToU8(JSON.stringify(projectSchema.parse(p), null, 2));
    files['backup.json'] = strToU8(
      JSON.stringify({
        format: 'openfolio-editable-backup',
        version: 1,
        exportedAt: new Date().toISOString(),
      }),
    );
    files['README.md'] = strToU8(
      'Project Backup: import this ZIP into the builder to edit your settings, source code and available original files. Use Export Website for deployable HTML/CSS/JavaScript.',
    );
    for (const file of available)
      if (file.blob) files[assetPath(file.meta)] = new Uint8Array(await file.blob.arrayBuffer());
    return files;
  }
  const paths: Record<string, string> = {};
  for (const [index, meta] of manifest.entries()) {
    const file = available.find((file) => file.meta.id === meta.id && file.blob);
    if (!file?.blob) continue;
    const extension = assetPath(meta).split('.').pop()!;
    const name = `assets/asset-${index + 1}.${extension}`;
    paths[meta.id] = name;
    files[name] = new Uint8Array(await file.blob.arrayBuffer());
  }
  const source = structuredClone(p);
  for (const meta of manifest)
    if (paths[meta.id])
      for (const key of ['html', 'css', 'js'] as const)
        source.config.code[key] = source.config.code[key].replaceAll(
          assetPath(meta),
          paths[meta.id],
        );
  if (p.config.metadata?.faviconMode !== 'none') {
    const favicon = await exportFavicon(p);
    paths.__favicon = favicon ? 'assets/favicon.png' : 'assets/favicon.svg';
    files[paths.__favicon] = favicon || strToU8(fallbackFaviconSvg(p));
  }
  const { readableSource } = await import('./format-export');
  const pageList = source.config.pages;
  const rendered = renderProject(source, paths);
  if (pageList)
    for (const page of pageList) {
      const output = renderProject(source, paths, false, undefined, undefined, page.id);
      files[pageFilename(page)] = strToU8(await readableSource(output.html, 'html'));
    }
  else files['index.html'] = strToU8(await readableSource(rendered.html, 'html'));
  files['css/'] = new Uint8Array();
  files['css/style.css'] = strToU8(await readableSource(rendered.css, 'css'));
  files['js/'] = new Uint8Array();
  files['js/script.js'] = strToU8(await readableSource(rendered.js, 'babel'));
  const target = deploymentTarget(options.target || 'none', pageList?.length || 1);
  // Git cannot store an empty directory. Provider build commands still need assets/.
  if (
    target.keepEmptyAssets &&
    !Object.keys(files).some((name) => name.startsWith('assets/') && name !== 'assets/')
  )
    files['assets/.gitkeep'] = new Uint8Array();
  for (const [name, file] of Object.entries(target.files))
    files[name] = file.executable
      ? [strToU8(file.content), { os: 3, attrs: 0o100755 << 16 }]
      : strToU8(file.content);
  return files;
}
export async function exportProject(
  p: LocalProject,
  allowMissing = false,
  filename?: string,
  options: ExportOptions = { kind: 'website' },
) {
  const files = await createExportFiles(p, options, allowMissing);
  const bytes = await new Promise<Uint8Array>((resolve, reject) =>
    zip(files, { level: 6 }, (error, data) => (error ? reject(error) : resolve(data))),
  );
  download(
    new Blob([new Uint8Array(bytes)], { type: 'application/zip' }),
    exportFilename(filename || (options.kind === 'backup' ? `${p.title}-project-backup` : p.title)),
  );
}
export async function readArchive(bytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  if (bytes.length > MAX_TOTAL) throw new Error('Archive is too large (128 MB maximum).');
  return new Promise((resolve, reject) => {
    const files: Record<string, Uint8Array> = Object.create(null);
    let total = 0,
      count = 0,
      pending = 0,
      ended = false,
      failed = false;
    const fail = (error: Error) => {
      failed = true;
      reject(error);
    };
    const done = () => {
      if (ended && !pending && !failed) resolve(files);
    };
    const unzip = new Unzip((file) => {
      if (failed) {
        file.terminate();
        return;
      }
      count++;
      const name = file.name;
      if (
        count > MAX_FILES ||
        !name ||
        name.length > 250 ||
        /^(\/|\\|[a-zA-Z]:)/.test(name) ||
        name.includes('\\') ||
        name.includes('\0') ||
        name.split('/').some((p) => p === '..' || p === '.' || p.startsWith('.')) ||
        Object.hasOwn(files, name)
      ) {
        file.terminate();
        fail(new Error('Unsafe archive path, duplicate entry, or excessive file count.'));
        return;
      }
      if ((file.originalSize || 0) > MAX_FILE || (file.originalSize || 0) + total > MAX_TOTAL) {
        file.terminate();
        fail(new Error('Archive decompression limit exceeded.'));
        return;
      }
      files[name] = new Uint8Array();
      pending++;
      const chunks: Uint8Array[] = [];
      let length = 0;
      file.ondata = (error, chunk, final) => {
        if (failed) {
          file.terminate();
          return;
        }
        if (error) {
          fail(error);
          return;
        }
        length += chunk.length;
        total += chunk.length;
        if (length > MAX_FILE || total > MAX_TOTAL) {
          file.terminate();
          fail(new Error('Archive decompression limit exceeded.'));
          return;
        }
        chunks.push(chunk);
        if (final) {
          const result = new Uint8Array(length);
          let offset = 0;
          for (const c of chunks) {
            result.set(c, offset);
            offset += c.length;
          }
          files[name] = result;
          pending--;
          done();
        }
      };
      file.start();
    });
    unzip.register(UnzipInflate);
    try {
      for (let offset = 0; offset < bytes.length && !failed; offset += 4096)
        unzip.push(
          bytes.subarray(offset, Math.min(offset + 4096, bytes.length)),
          offset + 4096 >= bytes.length,
        );
      ended = true;
      done();
    } catch (error) {
      fail(error instanceof Error ? error : new Error('Invalid ZIP'));
    }
  });
}
export async function importProject(file: File) {
  const files = await readArchive(new Uint8Array(await file.arrayBuffer()));
  if (!files['project.json'] || files['project.json'].length > 16 * 1048576)
    throw new Error(
      'Import a Project Backup ZIP containing project.json (smaller than 16 MB). Website-only exports cannot be reimported.',
    );
  const p = migrateProject(JSON.parse(strFromU8(files['project.json'])));
  p.id = newId();
  p.title = `${p.title} (imported)`;
  p.title = p.title.slice(0, 100);
  p.createdAt = p.updatedAt = new Date().toISOString();
  const assets = [];
  for (const meta of p.assets) {
    const bytes = files[assetPath(meta)];
    if (!bytes) continue;
    const blob = new Blob([new Uint8Array(bytes)], { type: meta.mime });
    const mime = await checkFile(blob, meta.name);
    const digest = await fingerprint(blob);
    if (meta.hash && meta.hash !== digest) throw new Error(`Asset checksum mismatch: ${meta.name}`);
    if (mime !== meta.mime || bytes.length !== meta.size)
      throw new Error(`Asset metadata mismatch: ${meta.name}`);
    assets.push({
      key: `${p.id}:${meta.id}`,
      projectId: p.id,
      meta,
      blob,
      hash: digest,
      status: 'local' as const,
    });
  }
  // Validation finishes before touching browser storage. Imports always create a new project.
  try {
    for (const a of assets) await saveAsset(a);
    await saveProject(p);
  } catch (error) {
    await deleteProject(p.id);
    throw error;
  }
  return p as LocalProject;
}
