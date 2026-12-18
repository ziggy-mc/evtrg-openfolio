import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { newProject, newId, projectSchema } from '../packages/shared/src/schema';
import { assetReferences, removeAssetReferences } from '../packages/shared/src/assets';
import { parseColor, normalizeColor } from '../packages/shared/src/colors';
import { exportFilename } from '../packages/shared/src/filenames';
import { templateLibrary } from '../packages/shared/src/templates';
import { renderProject } from '../packages/shared/src/render';
import {
  saveProject,
  saveAsset,
  deleteProjectAsset,
  getProject,
  getAssets,
  cloneProject,
  previewAssets,
} from '../apps/web/src/storage';
import { previewBridge } from '../packages/shared/src/preview-bridge';
describe('second-generation editing primitives', () => {
  it.each([
    ['My Personal Portfolio', 'my-personal-portfolio.zip'],
    ['hello.zip.zip', 'hello.zip'],
    ['  <>:/?  ', 'website.zip'],
    ['Å Space.zip', 'å-space.zip'],
    ['a\u0000b', 'ab.zip'],
  ])('cleans ZIP filename %s', (name, want) => {
    expect(exportFilename(name)).toBe(want);
  });
  it('parses colors without allowing CSS injection', () => {
    expect(parseColor('#abc')?.hex).toBe('#aabbcc');
    expect(parseColor('#ffffff80')?.alpha).toBeCloseTo(0.502, 2);
    expect(normalizeColor('rgb(10, 20, 30)')).toBe('#0a141e');
    expect(normalizeColor('rgba(10,20,30,.4)')).toBe('rgba(10,20,30,0.4)');
    expect(parseColor('rgb(999,0,0)')).toBeUndefined();
    expect(parseColor('red; background:url(x)')).toBeUndefined();
  });
  it('permanently deletes an asset and every reference in one local transaction, preserving other projects', async () => {
    const p = newProject();
    const id = newId();
    const meta = { id, name: 'photo.png', mime: 'image/png', size: 4 };
    p.assets = [meta];
    p.config.profile.avatar = id;
    p.config.profile.banner = id;
    p.config.background.assetId = id;
    p.config.background.type = 'image';
    p.config.typography.fontAsset = id;
    p.config.sections[0].assetId = id;
    p.config.sections[0].items[0].assetId = id;
    await saveProject(p);
    await saveAsset({
      key: `${p.id}:${id}`,
      projectId: p.id,
      meta,
      blob: new Blob(['test']),
      status: 'local',
    });
    const copy = await cloneProject(p);
    expect(assetReferences(p, id)).toHaveLength(6);
    const next = await deleteProjectAsset(p, id);
    expect(assetReferences(next, id)).toEqual([]);
    expect(next.deletedAssetIds).toContain(id);
    expect(next.config.background.type).toBe('solid');
    expect((await getProject(p.id))?.assets).toEqual([]);
    expect(await getAssets(p.id)).toEqual([]);
    expect((await getProject(copy.id))?.config.profile.avatar).toBe(id);
    expect((await getAssets(copy.id))[0].blob?.size).toBe(4);
  });
  it('does not restore orphaned IndexedDB files to previews', async () => {
    const p = newProject();
    const id = newId();
    await saveProject(p);
    await saveAsset({
      key: `${p.id}:${id}`,
      projectId: p.id,
      meta: { id, name: 'orphan.png', mime: 'image/png', size: 1 },
      blob: new Blob(['x']),
      status: 'local',
    });
    expect(await previewAssets(p)).toEqual({});
  });
  it('leaves the original project untouched while clearing references', () => {
    const p = newProject();
    const id = newId();
    p.config.profile.avatar = id;
    const next = removeAssetReferences(p, id);
    expect(p.config.profile.avatar).toBe(id);
    expect(next.config.profile.avatar).toBeUndefined();
  });
  it('renders individual button styles and export effects in vanilla source', () => {
    const p = newProject();
    p.config.sections[0].items[0].style = {
      newTab: false,
      iconOnly: true,
      background: 'rgba(12,20,30,.4)',
      radius: 66,
      entrance: 'blur',
      hover: 'shimmer',
    };
    p.config.effects = {
      particles: 'stars',
      count: 24,
      speed: 2,
      cursor: true,
      parallax: true,
      tilt: true,
    };
    p.config.animation.type = 'blur';
    const parsed = projectSchema.parse(p);
    const result = renderProject(parsed, {});
    expect(result.html).toContain('entrance-blur icon-only');
    expect(result.html).toContain('border-radius:66px');
    expect(result.html).toContain('particles stars');
    expect(result.js).toContain('pointermove');
    expect(result.js).toContain('prefers-reduced-motion');
    expect(result.html).not.toContain('preview-select');
    expect(result.js).not.toContain('postMessage');
  });
  it('provides distinct, validated templates and preserves historical presets', () => {
    const projects = templateLibrary.map((t) => newProject(t.title, t.id));
    for (const p of projects) expect(() => projectSchema.parse(p)).not.toThrow();
    expect(
      new Set(
        projects.map((p) =>
          JSON.stringify({
            layout: p.config.layout,
            sections: p.config.sections.map((s) => s.type),
          }),
        ),
      ).size,
    ).toBeGreaterThanOrEqual(8);
    expect(newProject('Legacy', 'moss').config.background.color).toBe('#dce7dc');
    expect(newProject('Blank', 'blank').config.sections).toEqual([]);
  });
  it('keeps preview selection code out of exports and restricts its message source', () => {
    const bridge = previewBridge('test-channel');
    expect(bridge).toContain('event.source!==parent');
    expect(bridge).toContain('m.channel!==channel');
    expect(bridge).toContain('sync(root()');
    const p = newProject();
    expect(renderProject(p, {}, true, undefined, { channel: 'test-channel' }).html).toContain(
      'preview-select',
    );
    expect(renderProject(p, {}).html).not.toContain('data-edit');
  });
  it('accepts practical button collections without the previous 50 item restriction', () => {
    const p = newProject();
    p.config.sections[0].items = Array.from({ length: 120 }, () => ({
      id: newId(),
      label: 'A link',
      url: 'https://example.com',
      description: '',
      icon: '↗',
    }));
    expect(projectSchema.parse(p).config.sections[0].items).toHaveLength(120);
  });
});

it('keeps global hover and animated borders effective alongside entrance animations', () => {
  const p = newProject();
  p.config.animation.hover = false;
  p.config.animation.border = true;
  p.config.animation.type = 'fade';
  const result = renderProject(p, {});
  expect(result.html).toContain('hover-none');
  expect(result.css).toContain('.profile-card:before');
  expect(result.css).toContain('borderReveal');
  p.config.sections[0].items[0].style = { hover: 'shimmer' };
  expect(renderProject(p, {}).html).toContain('hover-shimmer');
});
