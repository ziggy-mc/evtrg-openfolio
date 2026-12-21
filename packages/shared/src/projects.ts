import { newProject, newId, type Project, type ProjectType, type SitePage } from './schema.js';
import { createComponent } from './components.js';
export const showcaseDisclaimer =
  'Showcase websites are stored locally on your device. Cloud synchronization is unavailable for this project type due to its potentially larger media storage requirements. You can still export, back up, and self-host your website without restrictions.';
export const projectType = (p: Project): ProjectType => p.config.projectType || 'portfolio';
export const supportsCloud = (p: Project) => projectType(p) !== 'showcase';
export const typeLabels: Record<ProjectType, string> = {
  portfolio: 'Portfolio',
  showcase: 'Showcase',
  scratch: 'From Scratch',
};
export const pageFilename = (page: SitePage) => `${page.slug}.html`;
export const homePage = (p: Project) => p.config.pages?.find((page) => page.slug === 'index');
export function projectForPage(p: Project, id?: string): Project {
  const page = p.config.pages?.find((page) => page.id === id) || homePage(p);
  if (!page) return p;
  const metadata = { ...p.config.metadata, ...page.metadata };
  if (page.slug !== 'index') {
    if (!page.metadata?.title)
      metadata.title = `${page.name} · ${p.config.metadata?.title || p.title}`;
    if (p.config.metadata?.publicUrl && !page.metadata?.publicUrl) {
      try {
        const base = new URL(p.config.metadata.publicUrl);
        if (!base.pathname.endsWith('/') && !base.pathname.split('/').pop()?.includes('.'))
          base.pathname += '/';
        metadata.publicUrl = new URL(`${page.slug}.html`, base).href;
      } catch {
        /* The shared metadata validator handles absent URLs. */
      }
    }
  }
  return { ...p, config: { ...p.config, sections: page.sections, metadata } };
}
export function createTypedProject(title: string, type: ProjectType, preset = 'minimal'): Project {
  const p = newProject(title, preset);
  p.schemaVersion = 2;
  p.config.projectType = type;
  if (type === 'portfolio') return p;
  p.config.footer.color = '#adb4c8';
  p.config.footer.size = 13;
  p.config.sections = [];
  p.config.profile.name = title;
  p.config.profile.bio = '';
  p.config.animation.type = 'none';
  p.config.animation.stagger = false;
  p.config.background = {
    ...p.config.background,
    type: 'solid',
    color: '#10131b',
    overlay: '#10131b',
    opacity: 0,
  };
  p.config.typography = { ...p.config.typography, color: '#edf0f7', accent: '#b6a0ff' };
  p.config.layout = {
    ...p.config.layout,
    width: 1160,
    mobileWidth: 740,
    align: 'left',
    cardColor: '#191e2a',
    cardOpacity: 1,
    radius: 18,
    padding: 32,
    position: 'top',
  };
  const page: SitePage = {
    id: newId(),
    name: 'Home',
    slug: 'index',
    sections: type === 'showcase' ? [createComponent('hero')] : [],
  };
  if (type === 'showcase') page.sections[0].title = title;
  p.config.pages = [page];
  // From Scratch starts with no visible navigation, footer, profile, or components.
  p.config.navigation = {
    name: title,
    sticky: false,
    background: '#10131b',
    opacity: 1,
    links: [{ id: newId(), label: 'Home', pageId: page.id, url: '', description: '', icon: '' }],
  };
  if (type === 'scratch') {
    delete p.config.navigation;
    p.config.footer.visible = false;
  }
  return p;
}
export function expandToScratch<T extends Project>(input: T): T {
  const p = structuredClone(input);
  if (!p.config.pages) {
    p.config.pages = [
      {
        id: newId(),
        name: 'Home',
        slug: 'index',
        sections: [createComponent('profile'), ...p.config.sections],
      },
    ];
    p.config.sections = [];
  }
  p.schemaVersion = 2;
  p.config.projectType = 'scratch';
  return p;
}
export function uniqueSlug(name: string, pages: SitePage[]) {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 45) || 'page';
  const safe = /^[a-z]/.test(base) ? base : `page-${base}`;
  let slug = safe,
    n = 2;
  while (pages.some((p) => p.slug === slug)) slug = `${safe}-${n++}`;
  return slug;
}

export function duplicatePage(page: SitePage, pages: SitePage[]): SitePage {
  const copy = structuredClone(page),
    ids = new Map<string, string>();
  copy.id = newId();
  copy.name = `${page.name} copy`.slice(0, 100);
  copy.slug = uniqueSlug(copy.name, pages);
  for (const section of copy.sections) {
    const id = newId();
    ids.set(section.id, id);
    section.id = id;
    section.items.forEach((item) => (item.id = newId()));
  }
  for (const section of copy.sections)
    for (const item of section.items)
      if (item.pageId === page.id) {
        item.pageId = copy.id;
        if (item.sectionId) item.sectionId = ids.get(item.sectionId);
      }
  return copy;
}
export function removePageReferences(project: Project, id: string) {
  if (project.config.navigation)
    project.config.navigation.links = project.config.navigation.links.filter(
      (i) => i.pageId !== id,
    );
  if (project.config.siteFooter) {
    for (const column of project.config.siteFooter.columns)
      column.links = column.links.filter((i) => i.pageId !== id);
    project.config.siteFooter.social = project.config.siteFooter.social.filter(
      (i) => i.pageId !== id,
    );
  }
  for (const section of [
    ...project.config.sections,
    ...(project.config.pages || []).flatMap((p) => p.sections),
  ])
    section.items = section.items.filter((i) => i.pageId !== id);
}
