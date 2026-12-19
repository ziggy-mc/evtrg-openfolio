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
import { staticServer } from '../../../packages/shared/src/static-server';
import { getAssets, saveProject, saveAsset, deleteProject, fingerprint } from './storage';
import { fileTypeFromBuffer } from 'file-type';
const MAX_TOTAL = 128 * 1024 * 1024,
  MAX_FILES = 500,
  MAX_FILE = 100 * 1024 * 1024;
export const supported =
  'image/png,image/jpeg,image/gif,image/webp,image/avif,audio/mpeg,audio/ogg,audio/wav,video/mp4,video/webm,font/woff,font/woff2,font/ttf,font/otf,.woff,.woff2,.ttf,.otf';
export async function checkFile(file: Blob, name: string) {
  if (file.size > MAX_FILE || !file.size)
    throw new Error('Use a nonempty file smaller than 100 MB.');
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
export async function exportProject(
  p: LocalProject,
  allowMissing = false,
  filename?: string,
  backup = false,
) {
  const available = await getAssets(p.id);
  const missing = p.assets.filter((m) => !available.some((a) => a.meta.id === m.id && a.blob));
  if (missing.length && !allowMissing)
    throw new Error(
      `Missing on this device: ${missing.map((m) => m.name).join(', ')}. Re-upload them or explicitly export without these files.`,
    );
  const paths = Object.fromEntries(
    p.assets
      .filter((m) => available.some((a) => a.meta.id === m.id && a.blob))
      .map((a) => [a.id, assetPath(a)]),
  );
  const favicon = await exportFavicon(p);
  if (favicon) paths.__favicon = 'assets/favicon.png';
  const { html, css, js } = renderProject(p, paths);
  const files: Zippable = {
    'index.html': strToU8(html),
    'css/style.css': strToU8(css),
    'js/script.js': strToU8(js),
    'project.json': strToU8(JSON.stringify(p, null, 2)),
    'server.js': strToU8(staticServer),
    'package.json': strToU8(
      JSON.stringify(
        {
          name: 'my-website',
          private: true,
          type: 'module',
          scripts: { start: 'node server.js' },
          engines: { node: '>=22' },
        },
        null,
        2,
      ),
    ),
    'ecosystem.config.cjs': strToU8(
      "module.exports={apps:[{name:'my-website',script:'server.js',env:{HOST:'127.0.0.1',PORT:3000}}]};\n",
    ),
    'start-linux.sh': [
      strToU8(
        '#!/bin/sh\ncd -- "$(dirname -- "$0")" || exit 1\ncommand -v node >/dev/null 2>&1 || { echo "Install Node.js 22 or newer from nodejs.org"; exit 1; }\nnode -e "if(Number(process.versions.node.split(\'.\')[0])<22)process.exit(1)" || { echo "Node.js 22 or newer is required"; exit 1; }\nexec node server.js\n',
      ),
      { os: 3, attrs: 0o100755 << 16 },
    ],
    'start-macos.sh': [
      strToU8(
        '#!/bin/sh\ncd -- "$(dirname -- "$0")" || exit 1\ncommand -v node >/dev/null 2>&1 || { echo "Install Node.js 22 or newer from nodejs.org"; exit 1; }\nnode -e "if(Number(process.versions.node.split(\'.\')[0])<22)process.exit(1)" || { echo "Node.js 22 or newer is required"; exit 1; }\nexec node server.js\n',
      ),
      { os: 3, attrs: 0o100755 << 16 },
    ],
    'start-windows.bat': strToU8(
      '@echo off\r\ncd /d "%~dp0"\r\nwhere node >nul 2>nul\r\nif errorlevel 1 (echo Install Node.js 22 or newer from nodejs.org & pause & exit /b 1)\r\nnode -e "if(Number(process.versions.node.split(\'.\')[0])<22)process.exit(1)"\r\nif errorlevel 1 (echo Node.js 22 or newer is required & pause & exit /b 1)\r\nnode server.js\r\npause\r\n',
    ),
    Dockerfile: strToU8(
      'FROM node:22-alpine\nWORKDIR /site\nCOPY . .\nUSER node\nENV HOST=0.0.0.0 PORT=3000\nEXPOSE 3000\nCMD ["node","server.js"]\n',
    ),
    'README.md': strToU8(
      `# ${p.title.replace(/[\r\n]/g, ' ')}\n\nThis website is yours. It needs no builder account, API, or build step.\n\n## Static hosting\nUpload index.html, css/, js/, and assets/ to any static host. GitHub Pages: commit these files at the repository root, then enable Pages from that branch. Nginx: point root at the extracted directory and use try_files $uri $uri/ =404. Apache: place the files in your DocumentRoot; no rewrite rules are needed. No Node.js or PM2 is required.\n\n## Local preview\nInstall Node.js 22+, extract the entire ZIP, then double-click start-windows.bat or run sh start-linux.sh / sh start-macos.sh from a terminal. Visit http://127.0.0.1:3000. The server binds to localhost by default. Set PORT to change the port; intentionally set HOST=0.0.0.0 to expose it on a network. Put public deployments behind HTTPS and a reverse proxy.\n\nPM2 (optional): npm install -g pm2, then pm2 start ecosystem.config.cjs and pm2 save. Docker: docker build -t my-website . then docker run --rm -p 127.0.0.1:3000:3000 my-website.\n\n## Editing again\nImport this ZIP into the builder. project.json contains the editable project and custom code. Keep a private backup: archives can contain personal contact information and uploaded media.\n\n${missing.length ? `Missing files at export: ${missing.map((m) => m.name).join(', ')}. Their references are preserved; re-upload them when editing.\n` : ''}Embedded YouTube/Spotify media and any remote URLs or dependencies deliberately added in custom code still require their third-party services. The generated base website has no tracking, mandatory branding, or builder dependency.\n`,
    ),
  };
  for (const a of available) {
    if (a.blob && p.assets.some((m) => m.id === a.meta.id))
      files[assetPath(a.meta)] = new Uint8Array(await a.blob.arrayBuffer());
  }
  if (favicon && !backup) files['assets/favicon.png'] = favicon;
  if (backup) {
    for (const key of Object.keys(files))
      if (key !== 'project.json' && !key.startsWith('assets/')) delete files[key];
    files['backup.json'] = strToU8(
      JSON.stringify({
        format: 'openfolio-editable-backup',
        version: 1,
        localRevision: p.localRevision || 0,
        exportedAt: new Date().toISOString(),
      }),
    );
    files['README.md'] = strToU8(
      'Import this ZIP into the builder to edit your project. This is an editable backup; choose Export website for a ready-to-host site.',
    );
  }
  const bytes = await new Promise<Uint8Array>((resolve, reject) =>
    zip(files, { level: 6 }, (error, data) => (error ? reject(error) : resolve(data))),
  );
  download(
    new Blob([new Uint8Array(bytes)], { type: 'application/zip' }),
    exportFilename(filename ?? p.title),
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
    throw new Error('The archive needs a valid project.json smaller than 16 MB.');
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
