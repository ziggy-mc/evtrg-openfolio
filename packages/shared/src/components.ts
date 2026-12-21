import type { Section, ProjectType, SitePage } from './schema.js';
export const componentKinds = [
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
  'profile',
  'experience',
  'education',
  'hero',
  'features',
  'product',
  'about',
  'team',
  'faq',
  'testimonials',
  'cta',
  'navigation',
  'siteFooter',
  'columns',
  'spacer',
] as const;
export type ComponentKind = (typeof componentKinds)[number];
const all: ProjectType[] = ['portfolio', 'showcase', 'scratch'];
const personal: ProjectType[] = ['portfolio', 'scratch'];
const showcase: ProjectType[] = ['showcase', 'scratch'];
type Definition = {
  type: ComponentKind;
  name: string;
  group: string;
  description: string;
  supported: ProjectType[];
  properties: string[];
  itemFields?: string[];
  responsive: string;
  validation: string;
  defaultConfig: () => Section;
  render: (section: Section, context: RenderContext) => string;
  exportBehavior: string;
};
const define = (
  type: ComponentKind,
  name: string,
  group: string,
  description: string,
  supported = all,
  properties = ['title', 'body'],
  itemFields?: string[],
): Definition => ({
  type,
  name,
  group,
  description,
  supported,
  properties,
  itemFields,
  responsive: 'Stacks on small screens; columns adapt to available width.',
  defaultConfig: () => createComponent(type),
  render: renderComponent,
  exportBehavior: 'Shared vanilla HTML/CSS/JavaScript renderer; no OpenFolio runtime required.',
  validation:
    'Validated by the shared version-1 section schema; URLs and media use the common safe validators.',
});
export const componentRegistry: Definition[] = [
  define(
    'profile',
    'Personal profile',
    'Personal',
    'Avatar, biography, pronouns, badges and personal identity.',
    personal,
    [],
  ),
  define(
    'hero',
    'Hero',
    'Showcase',
    'A clear introduction with optional media and two actions.',
    showcase,
    ['title', 'body', 'assetId', 'backgroundAsset', 'layout', 'align'],
    ['label', 'url', 'pageId'],
  ),
  define(
    'features',
    'Feature grid',
    'Showcase',
    'Explain features with icons, images and optional links.',
    showcase,
    ['title', 'body', 'columns'],
    ['label', 'description', 'icon', 'assetId', 'url'],
  ),
  define(
    'product',
    'Project or product',
    'Showcase',
    'Present a project, screenshot, highlights and technology tags.',
    showcase,
    ['title', 'body', 'assetId', 'layout'],
    ['label', 'description', 'tags', 'url', 'assetId', 'links'],
  ),
  define(
    'about',
    'About',
    'Showcase',
    'Tell your story with text and an optional illustration.',
    showcase,
    ['title', 'body', 'assetId', 'layout'],
  ),
  define(
    'team',
    'Team',
    'Showcase',
    'Introduce real people without requiring accounts.',
    showcase,
    ['title', 'body', 'columns'],
    ['label', 'role', 'description', 'assetId', 'links'],
  ),
  define(
    'faq',
    'FAQ',
    'Showcase',
    'Accessible expandable questions and answers.',
    showcase,
    ['title'],
    ['label', 'description'],
  ),
  define(
    'testimonials',
    'Testimonials',
    'Showcase',
    'Add only quotes you have permission to publish.',
    showcase,
    ['title', 'columns'],
    ['label', 'description', 'role'],
  ),
  define(
    'cta',
    'Call to action',
    'Showcase',
    'Invite visitors to take a clear next step.',
    showcase,
    ['title', 'body', 'align'],
    ['label', 'url', 'pageId'],
  ),
  define(
    'navigation',
    'Website navigation',
    'Structure',
    'Shared website links, logo and mobile menu.',
    showcase,
    ['title'],
    ['label', 'url', 'pageId'],
  ),
  define(
    'siteFooter',
    'Website footer',
    'Structure',
    'Shared columns, contact details and copyright.',
    showcase,
    ['title', 'body'],
    ['label', 'url', 'pageId'],
  ),
  define('text', 'Text', 'Content', 'Headings and readable paragraphs.'),
  define('image', 'Image', 'Content', 'A full-width image and caption.', all, [
    'title',
    'body',
    'assetId',
  ]),
  define(
    'gallery',
    'Image gallery',
    'Content',
    'Responsive images with captions and optional enlargement.',
    all,
    ['title', 'columns', 'aspect', 'enlarge'],
    ['label', 'assetId'],
  ),
  define('button', 'Link button', 'Links', 'A customizable action.', all, ['title', 'url']),
  define(
    'links',
    'Social links',
    'Links',
    'A group of links with icons.',
    all,
    ['title'],
    ['label', 'url', 'icon', 'description'],
  ),
  define(
    'portfolio',
    'Personal projects',
    'Personal',
    'Share projects, images and links.',
    personal,
    ['title'],
    ['label', 'description', 'url', 'assetId'],
  ),
  define(
    'skills',
    'Skills',
    'Personal',
    'A concise list of abilities.',
    personal,
    ['title'],
    ['label'],
  ),
  define(
    'experience',
    'Experience',
    'Personal',
    'Roles, dates and accomplishments.',
    personal,
    ['title'],
    ['label', 'role', 'description'],
  ),
  define(
    'education',
    'Education',
    'Personal',
    'Courses, institutions and achievements.',
    personal,
    ['title'],
    ['label', 'role', 'description'],
  ),
  define(
    'audio',
    'Music player',
    'Personal',
    'Your uploaded music with honest playback controls.',
    personal,
    ['title', 'body', 'assetId'],
  ),
  define(
    'contact',
    'Contact',
    'Links',
    'Email, phone or an external contact page. No pretend message form.',
    all,
    ['title', 'body', 'url'],
    ['label', 'url'],
  ),
  define('embed', 'Embedded media', 'Content', 'YouTube or Spotify media.', all, ['title', 'url']),
  define('card', 'Content card', 'Layout', 'A bordered text block with an optional link.', all, [
    'title',
    'body',
    'url',
  ]),
  define(
    'columns',
    'Columns',
    'Layout',
    'Responsive columns of text and optional images.',
    all,
    ['title', 'columns'],
    ['label', 'description', 'assetId', 'url'],
  ),
  define('divider', 'Divider', 'Layout', 'Separate related content.', all, []),
  define('spacer', 'Spacing', 'Layout', 'Control space between sections.', all, ['padding']),
];
export const componentDefinition = (type: ComponentKind) =>
  componentRegistry.find((d) => d.type === type)!;
export const componentsFor = (type: ProjectType) =>
  componentRegistry.filter((d) => d.supported.includes(type));
export function createComponent(type: ComponentKind): Section {
  const d = componentDefinition(type);
  const s: Section = {
    id: crypto.randomUUID(),
    type,
    title: d.name,
    body: '',
    url: '',
    visible: true,
    items: [],
  };
  if (['divider', 'spacer', 'profile'].includes(type)) s.title = '';
  if (type === 'hero') {
    s.title = 'Introduce your project';
    s.body = 'Explain what it does and who it helps.';
    s.options = { layout: 'split', align: 'left' };
  }
  if (type === 'features') s.options = { columns: 3 };
  if (type === 'gallery') s.options = { columns: 3, aspect: 'landscape', enlarge: true };
  return s;
}
export type RenderContext = {
  e: (s: string) => string;
  img: (id: string | undefined, alt: string, cls?: string) => string;
  asset: (id: string | undefined) => string | undefined;
  link: (url: string, label: string, cls?: string) => string;
  button: (
    url: string,
    label: string,
    icon: string,
    description: string,
    style: Section['style'],
    key: string,
  ) => string;
  missing: string;
  profile: string;
  pages?: SitePage[];
};
export function sectionAnchor(section: Section, index: number) {
  return (
    (section.title || section.type)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) + `-${index + 1}`
  );
}
export function itemHref(item: Section['items'][number], pages?: SitePage[]) {
  const page = pages?.find((p) => p.id === item.pageId);
  const index = page?.sections.findIndex((s) => s.id === item.sectionId) ?? -1;
  return page
    ? `${page.slug}.html${index >= 0 ? '#' + sectionAnchor(page.sections[index], index) : ''}`
    : item.url;
}
export function renderComponent(s: Section, ctx: RenderContext): string {
  const { e, img, asset, link, button, missing } = ctx;
  const heading = s.title ? `<h2>${e(s.title)}</h2>` : '';
  const body = s.body ? `<p>${e(s.body).replace(/\n/g, '<br>')}</p>` : '';
  const cards = (body: (item: Section['items'][number]) => string) =>
    `<div class="component-grid" style="--columns:${s.options?.columns || 3}">${s.items.map((i) => `<article>${body(i)}</article>`).join('')}</div>`;
  const actions = () =>
    `<div class="site-actions">${s.items.map((i) => button(itemHref(i, ctx.pages), i.label, i.icon, i.description, i.style, `${s.id}:${i.id}`)).join('')}</div>`;
  const media = s.assetId ? img(s.assetId, s.title) : '';
  switch (s.type) {
    case 'profile':
      return `<div class="card-interaction"><div class="profile-card personal-component motion">${ctx.profile}</div></div>`;
    case 'hero':
      return `<div class="hero-content"><div><h1>${e(s.title)}</h1>${body}${actions()}</div>${media}</div>`;
    case 'features':
      return (
        heading +
        body +
        cards(
          (i) =>
            `${i.assetId ? img(i.assetId, i.label) : `<span class="feature-icon" aria-hidden="true">${e(i.icon)}</span>`}<h3>${i.url ? link(i.url, e(i.label)) : e(i.label)}</h3><p>${e(i.description)}</p>`,
        )
      );
    case 'product':
      return (
        `<div class="hero-content"><div>${heading}${body}</div>${media}</div>` +
        cards(
          (i) =>
            `${i.assetId ? img(i.assetId, i.label) : ''}<h3>${e(i.label)}</h3><p>${e(i.description)}</p>${i.tags ? `<p class="technology-tags">${e(i.tags)}</p>` : ''}${i.url ? link(i.url, 'Open ' + e(i.label)) : ''}<div class="site-actions">${(i.links || []).map((l, index) => button(l.url, l.label, '↗', '', undefined, `${s.id}:${i.id}:link-${index}`)).join('')}</div>`,
        )
      );
    case 'about':
      return `<div class="hero-content"><div>${heading}${body}</div>${media}</div>`;
    case 'team':
      return (
        heading +
        body +
        cards(
          (i) =>
            `${i.assetId ? img(i.assetId, i.label) : ''}<h3>${e(i.label)}</h3><p>${e(i.role || '')}</p><p>${e(i.description)}</p><div class="team-links">${(i.links || []).map((l) => link(l.url, e(l.label))).join(' ')}</div>`,
        )
      );
    case 'faq':
      return (
        heading +
        s.items
          .map(
            (i) =>
              `<details class="faq-item"><summary>${e(i.label)}</summary><p>${e(i.description).replace(/\n/g, '<br>')}</p></details>`,
          )
          .join('')
      );
    case 'testimonials':
      return (
        heading +
        cards(
          (i) =>
            `<figure><blockquote>${e(i.description)}</blockquote><figcaption>${e(i.label)}${i.role ? ' · ' + e(i.role) : ''}</figcaption></figure>`,
        )
      );
    case 'cta':
      return heading + body + actions();
    case 'experience':
    case 'education':
      return (
        heading +
        `<div class="timeline">${s.items.map((i) => `<article><h3>${e(i.label)}</h3><p>${e(i.role || '')}</p><p>${e(i.description)}</p></article>`).join('')}</div>`
      );
    case 'columns':
      return (
        heading +
        cards(
          (i) =>
            `${i.assetId ? img(i.assetId, i.label) : ''}<h3>${e(i.label)}</h3><p>${e(i.description)}</p>${i.url ? link(i.url, e(i.label)) : ''}`,
        )
      );
    case 'spacer':
      return `<div style="height:${s.options?.padding ?? 32}px" aria-hidden="true"></div>`;
    case 'navigation':
      return `<nav aria-label="Website navigation">${actions()}</nav>`;
    case 'siteFooter':
      return `<footer>${heading}${body}${actions()}</footer>`;
    case 'divider':
      return '<hr>';
    case 'image':
      return `${heading}${img(s.assetId, s.body)}${body}`;
    case 'button':
      return button(s.url, s.title || 'Open link', s.style?.icon || '↗', '', s.style, s.id);
    case 'links':
      return `${heading}<div class="link-list">${s.items.map((i) => button(i.url, i.label, i.icon, i.description, i.style, `${s.id}:${i.id}`)).join('')}</div>`;
    case 'gallery':
      return `${heading}<div class="gallery"${s.options ? ` style="--columns:${s.options.columns || 2};--image-aspect:${{ auto: 'auto', square: '1', landscape: '4/3', portrait: '3/4' }[s.options.aspect || 'landscape']}"` : ''}>${s.items.map((i) => `<figure>${s.options?.enlarge && asset(i.assetId) ? `<button class="gallery-enlarge" data-enlarge="${e(asset(i.assetId)!)}" aria-label="Enlarge ${e(i.label || 'image')}">${img(i.assetId, i.label)}</button>` : img(i.assetId, i.label)}<figcaption>${e(i.label)}</figcaption></figure>`).join('')}</div>`;
    case 'portfolio':
      return `${heading}<div class="portfolio">${s.items.map((i) => `<article>${i.assetId ? img(i.assetId, i.label) : ''}<h3>${link(i.url, e(i.label))}</h3><p>${e(i.description)}</p></article>`).join('')}</div>`;
    case 'skills':
      return `${heading}<div class="skills">${s.items.map((i) => `<span>${e(i.label)}</span>`).join('')}</div>`;
    case 'contact':
      return `${heading}${body}${link(s.url, e(s.url.replace(/^(mailto:|tel:)/, '')), 'contact')}`;
    case 'embed': {
      let src = '';
      try {
        const u = new URL(s.url);
        if (['www.youtube.com', 'youtube.com', 'youtu.be'].includes(u.hostname)) {
          const id =
            u.hostname === 'youtu.be'
              ? u.pathname.slice(1)
              : u.searchParams.get('v') || u.pathname.split('/').pop();
          if (id && /^[\w-]{11}$/.test(id)) src = `https://www.youtube-nocookie.com/embed/${id}`;
        }
        if (
          u.hostname === 'open.spotify.com' &&
          /^\/(track|album|playlist)\/[a-zA-Z0-9]+$/.test(u.pathname)
        )
          src = `https://open.spotify.com/embed${u.pathname}`;
      } catch {
        /* validated below */
      }
      return `${heading}${src ? `<iframe title="${e(s.title || 'Embedded media')}" src="${e(src)}" loading="lazy" allow="fullscreen; encrypted-media" referrerpolicy="no-referrer"></iframe>` : '<p>Use a YouTube video or Spotify track, album, or playlist URL.</p>'}`;
    }
    case 'audio':
      return `${heading}${asset(s.assetId) ? `<audio controls ${s.options?.loop ? 'loop ' : ''}data-volume="${s.options?.volume ?? 1}" preload="none" src="${e(asset(s.assetId)!)}"></audio>` : missing}${body}`;
    case 'card':
      return `<div class="custom-card">${heading}${body}${s.url ? link(s.url, 'Learn more ↗') : ''}</div>`;
    default:
      return heading + body;
  }
}
