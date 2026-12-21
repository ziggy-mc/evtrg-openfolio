import 'fake-indexeddb/auto';
import { beforeEach, it, expect } from 'vitest';
import {
  newProject,
  newId,
  migrateProject,
  projectSchema,
  type LocalProject,
} from '../packages/shared/src/schema';
import {
  createTypedProject,
  projectType,
  supportsCloud,
  expandToScratch,
} from '../packages/shared/src/projects';
import {
  componentRegistry,
  componentsFor,
  createComponent,
} from '../packages/shared/src/components';
import { assetReferences, removeAssetReferences } from '../packages/shared/src/assets';
import { renderProject } from '../packages/shared/src/render';
import { projectContent } from '../packages/shared/src/project-content';
import {
  saveProject,
  getProject,
  getSyncJob,
  listProjects,
  deleteProject,
  queueProject,
} from '../apps/web/src/storage';
import { createExportFiles, importProject } from '../apps/web/src/archive';
import { zipSync, unzipSync, strFromU8 } from 'fflate';
import { deploymentTargetIds } from '../packages/shared/src/deployment';
beforeEach(async () => {
  for (const p of await listProjects()) await deleteProject(p.id);
});
it('keeps legacy content, hashes and rendering unchanged during migration', () => {
  const old = newProject('Existing website');
  const serialized = JSON.stringify(old),
    hashContent = projectContent(old),
    html = renderProject(old, {}).html;
  const migrated = migrateProject(JSON.parse(serialized));
  expect(projectType(migrated)).toBe('portfolio');
  expect(supportsCloud(migrated)).toBe(true);
  expect(migrated).toEqual(old);
  expect(projectContent(migrated)).toBe(hashContent);
  expect(renderProject(migrated, {}).html).toBe(html);
});
it('provides genuinely distinct defaults and a blank From Scratch canvas', () => {
  const portfolio = createTypedProject('Person', 'portfolio'),
    showcase = createTypedProject('Product', 'showcase'),
    scratch = createTypedProject('Blank', 'scratch');
  expect(portfolio.schemaVersion).toBe(2);
  expect(portfolio.config.pages).toBeUndefined();
  expect(showcase.config.pages![0].sections.some((s) => s.type === 'hero')).toBe(true);
  expect(scratch.config.pages![0].sections).toEqual([]);
  expect(scratch.config.navigation).toBeUndefined();
  expect(scratch.config.footer.visible).toBe(false);
  const body = renderProject(scratch, {}).body;
  expect(body).not.toContain('class="name"');
  expect(body).not.toContain('<section');
  expect(body).not.toContain('website-footer');
  expect([portfolio, showcase, scratch].map(supportsCloud)).toEqual([true, false, true]);
});
it('filters purpose-specific components and exposes the union in From Scratch', () => {
  const personal = componentsFor('portfolio').map((d) => d.type),
    showcase = componentsFor('showcase').map((d) => d.type),
    all = componentsFor('scratch').map((d) => d.type);
  expect(personal).toContain('experience');
  expect(personal).not.toContain('team');
  expect(showcase).toContain('hero');
  expect(showcase).not.toContain('profile');
  expect(new Set(all)).toEqual(new Set([...personal, ...showcase]));
  for (const d of componentRegistry) {
    expect(
      projectSchema.safeParse({
        ...newProject(),
        config: { ...newProject().config, sections: [createComponent(d.type)] },
      }).success,
    ).toBe(true);
    expect(d.properties).toBeDefined();
    expect(d.responsive).toBeTruthy();
  }
});
it('expands a Portfolio without losing assets, content, design, source, or cloud linkage', () => {
  const old: LocalProject = {
    ...newProject('Personal'),
    cloud: { revision: 4, generation: newId(), hash: 'receipt' },
  };
  old.config.code.html = '<p>My code</p>';
  const before = structuredClone(old);
  const expanded = expandToScratch(old);
  expect(expanded.cloud).toEqual(old.cloud);
  expect(expanded.assets).toEqual(old.assets);
  expect(expanded.config.profile).toEqual(old.config.profile);
  expect(expanded.config.code).toEqual(old.config.code);
  expect(expanded.config.pages![0].sections.slice(1)).toEqual(old.config.sections);
  expect(expanded.config.pages![0].sections[0].type).toBe('profile');
  expect(old).toEqual(before);
});
it('rejects unsafe, duplicate, missing-home and excessive page documents', () => {
  const p = createTypedProject('Site', 'scratch'),
    page = p.config.pages![0];
  for (const pages of [
    [{ ...page, slug: '../escape' }],
    [page, { ...page }],
    [{ ...page, slug: 'about' }],
  ])
    expect(projectSchema.safeParse({ ...p, config: { ...p.config, pages } }).success).toBe(false);
  expect(
    projectSchema.safeParse({
      ...p,
      config: {
        ...p.config,
        pages: Array.from({ length: 31 }, (_, i) => ({
          ...page,
          id: newId(),
          slug: i ? `page-${i}` : 'index',
        })),
      },
    }).success,
  ).toBe(false);
});
it('tracks and clears assets across pages, hero backgrounds, metadata and shared navigation', () => {
  const p = createTypedProject('Assets', 'showcase'),
    id = newId(),
    hero = p.config.pages![0].sections[0];
  hero.assetId = id;
  hero.options = { backgroundAsset: id };
  p.config.pages![0].metadata = { image: id };
  p.config.navigation!.logo = id;
  expect(assetReferences(p, id)).toHaveLength(4);
  const next = removeAssetReferences(p, id);
  expect(assetReferences(next, id)).toEqual([]);
  expect(assetReferences(p, id)).toHaveLength(4);
});
it('never queues Showcase writes and preserves a pre-existing cloud reference', async () => {
  const p: LocalProject = {
    ...createTypedProject('Local', 'showcase'),
    cloud: { revision: 7, generation: newId(), hash: 'previous' },
  };
  await saveProject(p);
  await queueProject(p.id);
  expect(await getSyncJob(p.id)).toBeUndefined();
  expect((await getProject(p.id))!.cloud).toEqual(p.cloud);
  await expect(saveProject(p, { enableCloud: true })).rejects.toThrow('Showcase');
  expect((await getProject(p.id))!.config).toEqual(p.config);
});
it('renders FAQ, real quotes, responsive cards, and safe internal links without provider dependencies', () => {
  const p = createTypedProject('Components', 'scratch');
  const faq = createComponent('faq');
  faq.items = [
    {
      id: newId(),
      label: 'Is it free?',
      description: 'Yes <script>alert(1)</script>',
      url: '',
      icon: '',
    },
  ];
  const testimonial = createComponent('testimonials');
  expect(testimonial.items).toEqual([]);
  p.config.pages![0].sections = [faq, testimonial];
  const out = renderProject(p, {});
  expect(out.html).toContain('<details class="faq-item">');
  expect(out.html).toContain('&lt;script&gt;');
  expect(out.html).not.toContain('alert(1)</script>');
  expect(out.js).not.toContain('/api/');
});
it.each(deploymentTargetIds)(
  'exports every static page and working shared links for %s',
  async (target) => {
    const p = createTypedProject('Multi-page', 'scratch'),
      home = p.config.pages![0],
      about = {
        id: newId(),
        name: 'About',
        slug: 'about',
        sections: [{ ...createComponent('about'), title: 'Our story' }],
        metadata: { title: 'About this project', description: 'A page description' },
      };
    p.config.pages!.push(about);
    p.config.navigation = {
      name: 'Multi-page',
      background: '#10131b',
      opacity: 1,
      sticky: true,
      links: [
        { id: newId(), label: 'About', pageId: about.id, url: '', description: '', icon: '' },
      ],
    };
    home.sections.push({ ...createComponent('hero'), title: 'Hello' });
    await saveProject(p);
    const files = unzipSync(zipSync(await createExportFiles(p, { kind: 'website', target })));
    expect(files['index.html']).toBeDefined();
    expect(files['about.html']).toBeDefined();
    expect(strFromU8(files['about.html'])).toContain('<title>About this project</title>');
    expect(strFromU8(files['index.html'])).toContain('href="about.html"');
    expect(files['project.json']).toBeUndefined();
    if (target === 'vercel' || target === 'render')
      expect(JSON.parse(strFromU8(files['vercel.json'])).buildCommand).toContain('*.html');
    if (target === 'render') expect(strFromU8(files['render.yaml'])).toContain('cp -r *.html');
    if (target === 'docker') expect(strFromU8(files.Dockerfile)).toContain('*.html package.json');
    expect(strFromU8(files['css/style.css'])).toContain('\n  ');
    expect(strFromU8(files['js/script.js'])).toContain('// Accessible navigation');
    const backup = unzipSync(zipSync(await createExportFiles(p, { kind: 'backup' })));
    const restored = await importProject(new File([zipSync(backup)], 'backup.zip'));
    expect(restored.config).toEqual(p.config);
  },
);

it.each(['portfolio', 'showcase', 'scratch'] as const)(
  'keeps all five single-page deployment formats available for %s',
  async (type) => {
    const p = createTypedProject('Single page', type);
    await saveProject(p);
    for (const target of deploymentTargetIds) {
      const files = unzipSync(zipSync(await createExportFiles(p, { kind: 'website', target })));
      expect(files['index.html']).toBeDefined();
      expect(files['css/style.css']).toBeDefined();
      expect(files['js/script.js']).toBeDefined();
      if (target === 'vercel')
        expect(JSON.parse(strFromU8(files['vercel.json'])).buildCommand).toContain('index.html');
      if (target === 'render') {
        expect(files['render.yaml']).toBeDefined();
        expect(files['vercel.json']).toBeDefined();
      }
      if (target === 'selfHosted')
        for (const n of [
          'server.js',
          'package.json',
          'ecosystem.config.cjs',
          'start-windows.bat',
          'start-linux.sh',
          'start-macos.sh',
          'README.md',
        ])
          expect(files[n]).toBeDefined();
      if (target === 'docker') {
        expect(files.Dockerfile).toBeDefined();
        expect(files['.dockerignore']).toBeDefined();
      }
    }
  },
);
it('renders every registered component with user content using the shared export renderer', () => {
  const p = createTypedProject('Library', 'scratch');
  p.config.pages![0].sections = componentRegistry.map((d) => {
    const c = d.defaultConfig();
    c.title = `A ${d.name}`;
    c.body = 'User-provided details';
    c.items = [
      {
        id: newId(),
        label: 'A real item',
        description: 'User supplied content',
        url: 'https://example.org',
        icon: '★',
        role: 'Role',
        tags: 'TypeScript',
        links: [{ label: 'Profile', url: 'https://example.org' }],
      },
    ];
    return c;
  });
  const output = renderProject(projectSchema.parse(p), {});
  for (const name of [
    'hero-content',
    'component-grid',
    'faq-item',
    'timeline',
    'gallery',
    'link-list',
    'profile-card',
  ])
    expect(output.html).toContain(name);
  expect(output.html).not.toContain('data-edit=');
  expect(output.html).not.toContain('/api/');
  expect(output.js).not.toContain('postMessage');
});

it('derives page-specific titles and canonical paths without rewriting saved metadata', () => {
  const p = createTypedProject('Site', 'scratch');
  p.config.metadata = { publicUrl: 'https://example.org/subfolder/' };
  p.config.pages!.push({ id: newId(), name: 'About', slug: 'about', sections: [] });
  const original = structuredClone(p);
  const rendered = renderProject(p, {}, false, undefined, undefined, p.config.pages![1].id);
  expect(rendered.head).toContain('https://example.org/subfolder/about.html');
  expect(rendered.head).toContain('About · Site');
  expect(p).toEqual(original);
});

it('restores the selected type and its storage policy from every type of Project Backup', async () => {
  for (const type of ['portfolio', 'showcase', 'scratch'] as const) {
    const p = createTypedProject('Backup', type);
    await saveProject(p);
    const bytes = zipSync(await createExportFiles(p, { kind: 'backup' }));
    const imported = await importProject(new File([bytes], 'backup.zip'));
    expect(projectType(imported)).toBe(type);
    expect(supportsCloud(imported)).toBe(type !== 'showcase');
    expect(imported.config).toEqual(p.config);
    expect(imported.schemaVersion).toBe(2);
  }
});

it('exports product download and documentation actions with the supplied labels', () => {
  const p = createTypedProject('Product', 'showcase'),
    product = createComponent('product');
  product.items = [
    {
      id: newId(),
      label: 'Release',
      description: 'Available files',
      url: '',
      icon: '',
      links: [
        { label: 'Download', url: 'https://example.org/download.zip' },
        { label: 'Documentation', url: 'https://example.org/docs' },
      ],
    },
  ];
  p.config.pages![0].sections = [product];
  const html = renderProject(p, {}).html;
  expect(html).toContain('aria-label="Download"');
  expect(html).toContain('aria-label="Documentation"');
  expect(html).toContain('https://example.org/download.zip');
});
