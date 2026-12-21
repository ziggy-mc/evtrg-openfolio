import { describe, it, expect } from 'vitest';
import {
  newProject,
  assetPath,
  projectSchema,
  migrateProject,
  newId,
} from '../packages/shared/src/schema';
import { renderProject } from '../packages/shared/src/render';
import { staticServer } from '../packages/shared/src/static-server';
describe('portable renderer and validated schema', () => {
  it('escapes content and rejects dangerous URL schemes', () => {
    const p = newProject();
    p.config.profile.name = '<script>alert(1)</script>';
    p.config.sections[0].items[0].url = 'javascript:alert(1)';
    expect(() => projectSchema.parse(p)).toThrow();
    const output = renderProject(p, {});
    expect(output.html).toContain('&lt;script&gt;');
    expect(output.html).not.toContain('href="javascript:');
  });
  it('footer remains completely removed after export', () => {
    const p = newProject();
    expect(p.config.footer.text).toBe("Eventriggers' Openfolio");
    p.config.footer.visible = false;
    const { html } = renderProject(p, {});
    expect(html).not.toContain('Eventriggers');
    expect(html).not.toContain('class="footer"');
  });
  it('uses only relative stable paths for exported assets', () => {
    const p = newProject();
    const id = newId();
    const meta = { id, name: '../my photo.png', mime: 'image/png', size: 10 };
    p.assets = [meta];
    p.config.profile.avatar = id;
    const output = renderProject(p, { [id]: assetPath(meta) });
    expect(output.html).toContain(`assets/${id}.png`);
    expect(output.html).not.toMatch(/blob:|\/api\/assets|https:\/\/example.com\/api/);
    expect(output.css).toContain('prefers-reduced-motion');
  });
  it('isolated preview has a restrictive CSP and export uses external files', () => {
    const p = newProject();
    p.config.code.js = 'console.log("mine")';
    const preview = renderProject(p, {}, true);
    expect(preview.html).toContain("connect-src 'none'");
    expect(preview.html).toContain('console.log("mine")');
    const exported = renderProject(p, {});
    expect(exported.html).toContain('css/style.css');
    expect(exported.html).toContain('js/script.js');
    expect(exported.js).toContain('console.log("mine")');
  });
  it('preserves missing media as understandable placeholders', () => {
    const p = newProject();
    p.config.profile.avatar = newId();
    expect(renderProject(p, {}).html).toContain('Asset unavailable on this device');
    expect(p.config.profile.avatar).toBeDefined();
  });
  it('supports every component and rejects unversioned or future backups', () => {
    const p = newProject();
    for (const type of [
      'text',
      'image',
      'divider',
      'button',
      'links',
      'gallery',
      'portfolio',
      'skills',
      'contact',
      'embed',
      'card',
      'audio',
    ] as const)
      p.config.sections.push({
        id: newId(),
        type,
        title: type,
        body: 'Hello',
        url: 'https://example.com',
        visible: true,
        items: [],
      });
    expect(() => projectSchema.parse(p)).not.toThrow();
    expect(renderProject(p, {}).html).toContain('audio');
    expect(() => migrateProject({ ...p, schemaVersion: 99 })).toThrow();
  });
  it('includes a dependency-free server with path and range guards', () => {
    expect(staticServer).toContain("from 'node:http'");
    expect(staticServer).toContain('realpath');
    expect(staticServer).toContain('Content-Range');
    expect(staticServer).toContain("'127.0.0.1'");
  });
});

it('resolves uploaded fonts relative to the exported css directory', () => {
  const p = newProject();
  const id = newId();
  p.config.typography.fontAsset = id;
  const css = renderProject(p, { [id]: `assets/${id}.woff2` }).css;
  expect(css).toContain(`url("../assets/${id}.woff2")`);
  const preview = renderProject(p, { [id]: 'data:font/woff2;base64,AAAA' }, true);
  expect(preview.css).toContain('url("data:font/woff2;base64,AAAA")');
});
