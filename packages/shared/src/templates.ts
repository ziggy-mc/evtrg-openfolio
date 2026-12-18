import { type Project } from './schema.js';
export const templateLibrary = [
  { id: 'minimal', title: 'Monochrome', category: 'Minimal / Personal' },
  { id: 'glass', title: 'Soft focus', category: 'Glass / Profile' },
  { id: 'neon', title: 'Night signal', category: 'Cyber / Creator' },
  { id: 'gradient', title: 'Color in motion', category: 'Animated / Personal' },
  { id: 'developer', title: 'The workbench', category: 'Developer / Portfolio' },
  { id: 'creator', title: 'On air', category: 'Creator / Links' },
  { id: 'photography', title: 'Light studies', category: 'Photography / Portfolio' },
  { id: 'social', title: 'Find me here', category: 'Social / Icon links' },
  { id: 'light', title: 'Quiet morning', category: 'Clean / Light' },
  { id: 'blank', title: 'Blank canvas', category: 'Start from scratch' },
];
export function applyTemplate(project: Project, preset: string): Project {
  if (!templateLibrary.some((t) => t.id === preset)) return project;
  const c = project.config;
  Object.assign(c.background, {
    type: 'solid',
    color: '#0d0d10',
    color2: '#24202f',
    overlay: '#000000',
    opacity: 0,
  });
  Object.assign(c.layout, {
    cardColor: '#141416',
    cardOpacity: 1,
    border: '#2b2b30',
    radius: 22,
    shadow: 0,
    glass: 0,
  });
  Object.assign(c.typography, { color: '#f4f4f5', accent: '#a78bfa' });
  c.footer.color = '#a1a1aa';
  c.animation.type = 'none';
  c.animation.stagger = false;
  if (preset === 'minimal') {
    c.layout.cardOpacity = 0;
    c.layout.borderWidth = 0;
    c.layout.radius = 0;
    c.typography.accent = '#f4f4f5';
    c.profile.badges = '';
    c.profile.status = '';
  }
  if (preset === 'glass') {
    Object.assign(c.background, {
      type: 'gradient',
      color: '#2d2148',
      color2: '#151627',
      opacity: 0.1,
    });
    Object.assign(c.layout, { cardOpacity: 0.38, glass: 22, border: '#ffffff29' });
  }
  if (preset === 'neon') {
    Object.assign(c.layout, { border: '#a78bfa', glow: 28, radius: 6 });
    Object.assign(c.typography, { font: 'mono', accent: '#c4b5fd' });
    c.animation.border = true;
    c.profile.status = 'Online · making things';
  }
  if (preset === 'gradient') {
    Object.assign(c.background, { type: 'gradient', color: '#301e46', color2: '#172e4f' });
    c.animation.gradient = true;
    c.animation.type = 'fade';
    c.layout.cardOpacity = 0.7;
  }
  if (preset === 'developer') {
    Object.assign(c.layout, {
      width: 960,
      align: 'left',
      position: 'top',
      columns: 'portfolio',
      radius: 12,
    });
    c.typography.font = 'mono';
    c.profile.name = 'Alex / developer';
    c.profile.bio = 'I turn complicated problems into useful, simple tools.';
    c.sections.push(
      {
        id: crypto.randomUUID(),
        type: 'skills',
        title: 'Toolkit',
        body: '',
        url: '',
        visible: true,
        items: ['TypeScript', 'Design systems', 'Open source', 'Web APIs'].map((label) => ({
          id: crypto.randomUUID(),
          label,
          url: '',
          description: '',
          icon: '↗',
        })),
      },
      {
        id: crypto.randomUUID(),
        type: 'portfolio',
        title: 'Selected projects',
        body: '',
        url: '',
        visible: true,
        items: [
          {
            id: crypto.randomUUID(),
            label: 'A useful little tool',
            description: 'Built with care. Designed to make someone’s day easier.',
            url: 'https://example.com',
            icon: '↗',
          },
        ],
      },
    );
  }
  if (preset === 'creator') {
    c.profile.name = 'Alex / creator';
    c.profile.bio = 'Making videos, sharing ideas, and building a community.';
    c.layout.radius = 32;
    c.sections = c.sections.filter((s) => s.type === 'links');
    c.sections[0].title = 'Watch. Listen. Say hello.';
    c.sections[0].items.push({
      id: crypto.randomUUID(),
      label: 'Latest video',
      url: 'https://youtube.com',
      description: 'A new perspective, every week',
      icon: '▶',
      style: { background: '#a78bfa', color: '#09090b', radius: 100 },
    });
  }
  if (preset === 'photography') {
    Object.assign(c.background, { color: '#ece9e4' });
    Object.assign(c.layout, {
      width: 1040,
      cardOpacity: 0,
      borderWidth: 0,
      align: 'left',
      columns: 'portfolio',
    });
    Object.assign(c.typography, { font: 'serif', color: '#222222', accent: '#665b54' });
    c.profile.name = 'Alex Morgan / photographs';
    c.profile.bio = 'Looking for the quiet moments between everything else.';
    c.footer.color = '#666666';
    c.sections = [
      {
        id: crypto.randomUUID(),
        type: 'gallery',
        title: 'Selected frames',
        body: '',
        url: '',
        visible: true,
        items: ['Morning light', 'After the rain', 'A slower pace', 'Blue hour'].map((label) => ({
          id: crypto.randomUUID(),
          label,
          url: '',
          description: '',
          icon: '↗',
        })),
      },
    ];
  }
  if (preset === 'social') {
    c.sections = c.sections.filter((s) => s.type === 'links');
    for (const [i, item] of c.sections[0].items.entries())
      Object.assign(item, {
        label: i ? 'GitHub' : 'Website',
        icon: i ? '⌘' : '↗',
        style: { iconOnly: true, radius: 100, width: 20, align: 'center' },
      });
    c.sections[0].title = 'Around the internet';
    c.profile.bio = 'Everything you’re looking for, in one little place.';
    c.layout.cardOpacity = 0;
    c.layout.borderWidth = 0;
  }
  if (preset === 'light') {
    Object.assign(c.background, { color: '#fafafa' });
    Object.assign(c.layout, { cardColor: '#ffffff', border: '#e4e4e7', radius: 12, width: 620 });
    Object.assign(c.typography, { color: '#27272a', accent: '#7054b1' });
    c.footer.color = '#71717a';
  }
  if (preset === 'blank') {
    c.sections = [];
    c.profile.name = 'Your name';
    c.profile.bio = '';
    c.profile.pronouns = '';
    c.profile.info = '';
    c.profile.badges = '';
    c.profile.status = '';
    c.layout.cardOpacity = 0;
    c.layout.borderWidth = 0;
  }
  return project;
}
