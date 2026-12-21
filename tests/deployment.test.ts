import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { zipSync, unzipSync, strFromU8 } from 'fflate';
import { createExportFiles, readArchive, importProject } from '../apps/web/src/archive';
import {
  saveAsset,
  saveProject,
  listProjects,
  deleteProject,
  getProject,
} from '../apps/web/src/storage';
import { newProject, newId, type LocalProject } from '../packages/shared/src/schema';
import {
  deploymentTargetIds,
  deploymentTarget,
  exportContents,
  vercelConfiguration,
} from '../packages/shared/src/deployment';
const png = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEtEAAAAASUVORK5CYII=',
    'base64',
  ),
);
beforeEach(async () => {
  for (const project of await listProjects()) await deleteProject(project.id);
});
async function fixture() {
  const p: LocalProject = {
    ...newProject(),
    cloud: { revision: 7, generation: newId(), hash: 'test-cloud-hash' },
    localRevision: 9,
  };
  const id = newId();
  p.assets = [{ id, name: 'private-original-name.png', mime: 'image/png', size: png.length }];
  p.config.profile.avatar = id;
  p.config.background.type = 'image';
  p.config.background.assetId = id;
  p.config.metadata = { publicUrl: 'https://example.org/site/' };
  await saveProject(p);
  await saveAsset({
    projectId: p.id,
    key: `${p.id}:${id}`,
    meta: p.assets[0],
    blob: new Blob([png]),
    status: 'local',
  });
  return p;
}
it.each(deploymentTargetIds)(
  'includes only the runtime and the selected %s deployment files',
  async (target) => {
    const p = await fixture();
    const files = unzipSync(zipSync(await createExportFiles(p, { kind: 'website', target })));
    const names = Object.keys(files);
    expect(names.sort()).toEqual(
      [
        ...exportContents(target).filter((n) => n !== 'assets/'),
        'assets/',
        'css/style.css',
        'js/script.js',
        'assets/asset-1.png',
        'assets/favicon.svg',
      ].sort(),
    );
    expect(files['project.json']).toBeUndefined();
    expect(files['backup.json']).toBeUndefined();
    const content = Object.values(files)
      .map((v) => strFromU8(v))
      .join('\n');
    for (const value of [
      p.id,
      p.assets[0].id,
      p.cloud!.generation,
      'test-cloud-hash',
      'localRevision',
      'deletedAssetIds',
      'private-original-name.png',
    ])
      expect(content).not.toContain(value);
    expect(strFromU8(files['index.html'])).toContain('https://example.org/site/assets/asset-1.png');
    expect(strFromU8(files['index.html'])).toContain('assets/favicon.svg');
    expect(strFromU8(files['js/script.js'])).not.toContain('postMessage');
    if (target === 'vercel')
      expect(JSON.parse(strFromU8(files['vercel.json']))).toEqual({
        framework: null,
        buildCommand: 'mkdir -p public && cp -r index.html css js assets public/',
        outputDirectory: 'public',
      });
  },
);
it('creates all Vercel runtime directories even when media and favicon are disabled', async () => {
  const p = newProject();
  p.config.metadata = { faviconMode: 'none' };
  const files = unzipSync(
    zipSync(await createExportFiles(p, { kind: 'website', target: 'vercel' })),
  );
  for (const name of ['css/', 'js/', 'assets/']) expect(files[name]).toBeDefined();
  expect(Object.keys(files).filter((n) => n.startsWith('assets/') && n !== 'assets/')).toEqual([
    'assets/.gitkeep',
  ]);
  expect(strFromU8(files['index.html'])).toContain('href="data:,"');
});
it('keeps Project Backups reimportable without cloud or device transport metadata', async () => {
  const p = await fixture();
  const files = await createExportFiles(p, { kind: 'backup' });
  const bytes = zipSync(files);
  const unpacked = await readArchive(bytes);
  expect(Object.keys(unpacked).sort()).toEqual(
    ['README.md', 'assets/', `assets/${p.assets[0].id}.png`, 'backup.json', 'project.json'].sort(),
  );
  const project = JSON.parse(strFromU8(unpacked['project.json']));
  expect(project.cloud).toBeUndefined();
  expect(project.localRevision).toBeUndefined();
  expect(project.id).toBe(p.id);
  const restored = await importProject(new File([new Uint8Array(bytes)], 'project-backup.zip'));
  expect(restored.id).not.toBe(p.id);
  expect(restored.config).toEqual(p.config);
  expect(restored.assets).toEqual(p.assets);
});
it('does not mutate the saved project or revision when preparing any deployment target', async () => {
  const p = await fixture();
  const before = await getProject(p.id);
  for (const target of deploymentTargetIds) await createExportFiles(p, { kind: 'website', target });
  expect(await getProject(p.id)).toEqual(before);
  expect(p.cloud?.revision).toBe(7);
});
it('keeps unused originals in backups and omits them from visual-only websites', async () => {
  const p = await fixture();
  const unused = { id: newId(), name: 'unused.png', mime: 'image/png', size: png.length };
  p.assets.push(unused);
  await saveAsset({
    projectId: p.id,
    key: `${p.id}:${unused.id}`,
    meta: unused,
    blob: new Blob([png]),
    status: 'local',
  });
  const site = await createExportFiles(p);
  expect(Object.keys(site).filter((n) => /asset-\d/.test(n))).toHaveLength(1);
  const backup = await createExportFiles(p, { kind: 'backup' });
  expect(backup[`assets/${unused.id}.png`]).toBeDefined();
});
it('preserves original media and remaps known advanced-source asset references', async () => {
  const p = await fixture();
  p.config.code.html = `<img src="assets/${p.assets[0].id}.png" alt="custom">`;
  p.config.code.css = `.custom{background-image:url('../assets/${p.assets[0].id}.png')}`;
  const files = unzipSync(zipSync(await createExportFiles(p)));
  expect(strFromU8(files['index.html'])).toContain('src="assets/asset-1.png" alt="custom"');
  expect(strFromU8(files['css/style.css'])).toMatch(/url\(['"]\.\.\/assets\/asset-1\.png['"]\)/);
  expect(p.config.code.html).toContain(p.assets[0].id);
  expect(files['assets/asset-1.png']).toEqual(png);
});
it('reports missing runtime assets, while an unused unavailable file does not block a website export', async () => {
  const p = newProject();
  p.assets = [{ id: newId(), name: 'missing.png', mime: 'image/png', size: 1 }];
  await expect(createExportFiles(p)).resolves.toBeDefined();
  await expect(createExportFiles(p, { kind: 'backup' })).rejects.toThrow('Missing');
  p.config.profile.avatar = p.assets[0].id;
  await expect(createExportFiles(p)).rejects.toThrow('Missing');
  const files = unzipSync(zipSync(await createExportFiles(p, { kind: 'website' }, true)));
  expect(strFromU8(files['index.html'])).toContain('Asset unavailable');
  expect(Object.keys(files)).not.toContain('assets/asset-1.png');
});
it('has a registry-backed description and file summary for each provider', () => {
  for (const id of deploymentTargetIds) {
    expect(deploymentTarget(id).description).toBeTruthy();
    expect(exportContents(id).slice(4)).toEqual(Object.keys(deploymentTarget(id).files));
  }
  expect(deploymentTarget('vercel').files['vercel.json'].content).toContain(
    vercelConfiguration.buildCommand,
  );
});
