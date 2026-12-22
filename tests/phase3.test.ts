import 'fake-indexeddb/auto';
import { it, expect, beforeEach } from 'vitest';
import { newProject, newId } from '../packages/shared/src/schema';
import { canonical, projectContent } from '../packages/shared/src/project-content';
import { websiteMetadata } from '../packages/shared/src/metadata';
import { renderProject } from '../packages/shared/src/render';
import {
  saveProject,
  getProject,
  listProjects,
  deleteProject,
  getSyncJob,
  claimSync,
  finishSync,
  mergeCloudRevision,
  detachCloud,
  deleteProjectAsset,
} from '../apps/web/src/storage';
import { searchSettings } from '../apps/web/src/settings-index';
beforeEach(async () => {
  for (const p of await listProjects()) await deleteProject(p.id);
});
it('counts meaningful local edits, with unchanged saves and export timestamps excluded', async () => {
  const p = await saveProject(newProject());
  expect(p.localRevision).toBe(1);
  const same = await saveProject({ ...p, updatedAt: new Date().toISOString() });
  expect(same.localRevision).toBe(1);
  const changed = await saveProject({
    ...same,
    title: 'Changed',
    updatedAt: new Date().toISOString(),
  });
  expect(changed.localRevision).toBe(2);
  expect(canonical({ b: 2, a: 1 })).toBe(canonical({ a: 1, b: 2 }));
  expect(projectContent({ ...p, updatedAt: changed.updatedAt })).toBe(projectContent(p));
});
it('durably queues changes, serializes tabs, and preserves an edit arriving during an acknowledgement', async () => {
  const p = await saveProject({
    ...newProject(),
    cloud: { revision: 0, generation: newId(), hash: '' },
  });
  const job = (await claimSync(p.id, 'tab-a'))!;
  expect(job).toBeDefined();
  expect(await claimSync(p.id, 'tab-b')).toBeUndefined();
  const next = await saveProject({
    ...p,
    title: 'Typed during request',
    updatedAt: new Date().toISOString(),
  });
  await mergeCloudRevision(p, {
    ...p.cloud!,
    revision: 1,
    hash: 'cloud',
    contentHash: p.localHash,
  });
  await finishSync(job);
  expect((await getProject(p.id))?.title).toBe(next.title);
  expect((await getProject(p.id))?.cloud?.revision).toBe(1);
  expect((await getSyncJob(p.id))?.hash).toBe(next.localHash);
  const remaining = (await claimSync(p.id, 'tab-b'))!;
  expect(remaining.status).toBe('syncing');
  await finishSync(remaining);
  expect(await getSyncJob(p.id)).toBeUndefined();
});
it('retains a failed job across reads and keeps conflict retries explicit', async () => {
  const p = await saveProject({
    ...newProject(),
    cloud: { revision: 1, generation: newId(), hash: 'old' },
  });
  const job = (await claimSync(p.id, 'tab'))!;
  await finishSync(job, { status: 'conflict', message: 'Other device changed it' });
  const persisted = await getSyncJob(p.id);
  expect(persisted?.status).toBe('conflict');
  expect(await claimSync(p.id, 'other')).toBeUndefined();
  await saveProject({ ...p, title: 'Further local work', updatedAt: new Date().toISOString() });
  expect((await getSyncJob(p.id))?.hash).not.toBe(persisted?.hash);
});
it('detaching a deleted cloud copy prevents a late response from linking or recreating it', async () => {
  const p = await saveProject({
    ...newProject(),
    cloud: { revision: 1, generation: newId(), hash: 'old' },
  });
  await detachCloud(p.id);
  await mergeCloudRevision(p, { ...p.cloud!, revision: 2, hash: 'late' });
  await saveProject({ ...p, title: 'Edited after detaching', updatedAt: new Date().toISOString() });
  expect((await getProject(p.id))?.cloud).toBeUndefined();
  expect(await getSyncJob(p.id)).toBeUndefined();
});
it('exports escaped metadata and final deployment image URLs, with profile defaults and favicon disabling', () => {
  const p = newProject();
  const id = newId();
  p.config.profile.avatar = id;
  p.config.metadata = {
    publicUrl: 'https://example.org/portfolio',
    title: 'A <title>',
    description: '"quoted"',
    faviconMode: 'none',
    card: 'summary_large_image',
  };
  const m = websiteMetadata(p, { [id]: 'assets/avatar.gif' });
  expect(m.socialImage).toBe('https://example.org/portfolio/assets/avatar.gif');
  expect(m.head).toContain('A &lt;title&gt;');
  expect(m.head).toContain('href="data:,"');
  expect(m.head).toContain('twitter:card');
  expect(m.head).not.toContain('/builder/');
  delete p.config.metadata;
  expect(websiteMetadata(p, {}).title).toBe(p.config.profile.name);
  expect(websiteMetadata(p, {}).head).not.toContain('og:url');
});
it('keeps background media visible above a stable viewport and shares sizing behavior with export', () => {
  const p = newProject();
  p.config.background.fit = 'contain';
  p.config.background.attachment = 'scroll';
  const { css, js } = renderProject(p, {});
  expect(css).toContain('object-fit:contain');
  expect(css).toContain('--content-height');
  expect(css).toContain('isolation:isolate');
  expect(css).not.toContain('z-index:-');
  expect(js).toContain('visualViewport');
});
it('finds distinct background and card blur controls and metadata by keyword', () => {
  expect(searchSettings('blur').some((r) => r.category === 'background')).toBe(true);
  expect(searchSettings('blur').some((r) => r.category === 'layout')).toBe(true);
  expect(searchSettings('deployment').some((r) => r.label === 'Public deployment URL')).toBe(true);
});

it('persists requested cloud asset deletion across new edits and failed attempts', async () => {
  const id = newId();
  let p = await saveProject({
    ...newProject(),
    assets: [{ id, name: 'file.png', mime: 'image/png', size: 1 }],
    cloud: { revision: 1, generation: newId(), hash: 'old' },
  });
  p = await deleteProjectAsset(p, id, true);
  expect((await getSyncJob(p.id))?.deleteAssetIds).toContain(id);
  p = await saveProject({
    ...p,
    title: 'Edited after deletion',
    updatedAt: new Date().toISOString(),
  });
  expect((await getSyncJob(p.id))?.deleteAssetIds).toContain(id);
  const job = (await claimSync(p.id, 'tab'))!;
  await finishSync(job, { status: 'retry', message: 'Offline' });
  expect((await getSyncJob(p.id))?.deleteAssetIds).toContain(id);
});

it('does not let an abandoned attempt release or acknowledge the next lease owner', async () => {
  const p = await saveProject({
    ...newProject(),
    cloud: { revision: 0, generation: newId(), hash: '' },
  });
  const abandoned = (await claimSync(p.id, 'before-suspension'))!;
  const { releaseSyncOwner, renewSync } = await import('../apps/web/src/storage');
  await releaseSyncOwner(abandoned.leaseOwner!);
  const resumed = (await claimSync(p.id, 'after-suspension'))!;
  expect(resumed.mutationId).toBe(abandoned.mutationId);
  expect(await renewSync(abandoned)).toBe(false);
  await finishSync(abandoned);
  expect((await getSyncJob(p.id))?.leaseOwner).toBe(resumed.leaseOwner);
  await finishSync(resumed);
  expect(await getSyncJob(p.id)).toBeUndefined();
});

it('ignores an old acknowledgement after an explicit link to a different cloud workspace', async () => {
  const p = await saveProject({
    ...newProject(),
    cloud: { revision: 1, generation: newId(), hash: 'old' },
  });
  await detachCloud(p.id);
  const linked = await saveProject(
    { ...p, cloud: { revision: 0, generation: newId(), hash: '' } },
    { enableCloud: true },
  );
  await mergeCloudRevision(p, { ...p.cloud!, revision: 10, hash: 'late' });
  expect((await getProject(p.id))?.cloud?.generation).toBe(linked.cloud?.generation);
  expect((await getProject(p.id))?.cloud?.revision).toBe(0);
});
