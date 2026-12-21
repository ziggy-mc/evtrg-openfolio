import { z } from 'zod';
import { branding } from './branding.js';
import { cssColor, buttonStyleSchema, animationKinds } from './customization.js';
import { componentKinds } from './components.js';
import { applyTemplate } from './templates.js';
export const idSchema = z.string().uuid();
const color = cssColor;
const text = z.string().max(4000);
const url = z
  .string()
  .max(2048)
  .refine(
    (v) =>
      !v || /^(https?:\/\/|mailto:|tel:|#|[a-z][a-z0-9-]*\.html(?:#[a-zA-Z0-9_-]+)?$)/i.test(v),
    'Use an https, http, mailto, tel or anchor URL',
  );
export const assetSchema = z.object({
  id: idSchema,
  hash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  name: z.string().min(1).max(180),
  mime: z.string().max(100),
  size: z
    .number()
    .int()
    .nonnegative()
    .max(100 * 1024 * 1024),
});
export const projectTypes = ['portfolio', 'showcase', 'scratch'] as const;
export const projectTypeSchema = z.enum(projectTypes);
export const linkSchema = z.object({ label: z.string().max(160), url: url.default('') });
export const itemSchema = z.object({
  pageId: idSchema.optional(),
  sectionId: idSchema.optional(),
  role: z.string().max(160).optional(),
  tags: z.string().max(500).optional(),
  links: z.array(linkSchema).max(12).optional(),
  style: buttonStyleSchema.optional(),
  id: idSchema,
  label: z.string().max(160),
  url: url.default(''),
  description: z.string().max(1000).default(''),
  assetId: idSchema.optional(),
  icon: z.string().max(20).default('↗'),
});
export const sectionSchema = z.object({
  style: buttonStyleSchema.optional(),
  id: idSchema,
  type: z.enum(componentKinds),
  options: z
    .object({
      loop: z.boolean().optional(),
      volume: z.number().min(0).max(1).optional(),
      columns: z.number().int().min(1).max(6).optional(),
      align: z.enum(['left', 'center', 'right']).optional(),
      layout: z.enum(['centered', 'split', 'image-left']).optional(),
      aspect: z.enum(['auto', 'square', 'landscape', 'portrait']).optional(),
      enlarge: z.boolean().optional(),
      backgroundAsset: idSchema.optional(),
      padding: z.number().min(0).max(160).optional(),
    })
    .optional(),
  title: z.string().max(160).default(''),
  body: text.default(''),
  url: url.default(''),
  assetId: idSchema.optional(),
  items: z.array(itemSchema).max(5000).default([]),
  visible: z.boolean().default(true),
});
export const metadataSchema = z.object({
  title: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
  image: idSchema.optional(),
  themeColor: color.optional(),
  publicUrl: z
    .string()
    .max(2000)
    .refine((v) => !v || /^https?:\/\//i.test(v), 'Use a public http or https URL')
    .optional(),
  card: z.enum(['summary', 'summary_large_image']).optional(),
  faviconMode: z.enum(['avatar', 'custom', 'none']).optional(),
  favicon: idSchema.optional(),
});
export const pageSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(100),
  slug: z.string().regex(/^[a-z][a-z0-9-]{0,59}$/),
  sections: z.array(sectionSchema).max(2000),
  metadata: metadataSchema.optional(),
});
export const navigationSchema = z.object({
  name: z.string().max(160),
  logo: idSchema.optional(),
  sticky: z.boolean(),
  background: color,
  opacity: z.number().min(0).max(1),
  links: z.array(itemSchema).max(100),
});
export const siteFooterSchema = z.object({
  name: z.string().max(160),
  copyright: z.string().max(240),
  contact: z.string().max(1000),
  columns: z
    .array(z.object({ title: z.string().max(100), links: z.array(itemSchema).max(100) }))
    .max(6),
  social: z.array(itemSchema).max(30),
});
export const configSchema = z.object({
  projectType: projectTypeSchema.optional(),
  pages: z.array(pageSchema).min(1).max(30).optional(),
  navigation: navigationSchema.optional(),
  siteFooter: siteFooterSchema.optional(),
  profile: z.object({
    name: z.string().max(100),
    bio: text,
    pronouns: z.string().max(80),
    info: z.string().max(160),
    avatar: idSchema.optional(),
    banner: idSchema.optional(),
    avatarX: z.number().min(0).max(100).optional(),
    avatarY: z.number().min(0).max(100).optional(),
    avatarZoom: z.number().min(1).max(3).optional(),
    avatarAlign: z.enum(['left', 'center', 'right']).optional(),
    avatarGlow: z.number().min(0).max(60).optional(),
    avatarBorderWidth: z.number().min(0).max(12).optional(),
    avatarBorderColor: color.optional(),
    avatarSize: z.number().min(40).max(220),
    shape: z.enum(['circle', 'rounded', 'square']),
    badges: z.string().max(180),
    status: z.string().max(100),
  }),
  background: z.object({
    type: z.enum(['solid', 'gradient', 'image', 'video']),
    fit: z.enum(['cover', 'contain', 'stretch']).optional(),
    attachment: z.enum(['fixed', 'scroll']).optional(),
    color,
    color2: color,
    angle: z.number().min(0).max(360).optional(),
    stops: z
      .array(z.object({ color, position: z.number().min(0).max(100) }))
      .min(2)
      .max(32)
      .optional(),
    x: z.number().min(0).max(100).optional(),
    y: z.number().min(0).max(100).optional(),
    assetId: idSchema.optional(),
    blur: z.number().min(0).max(30),
    opacity: z.number().min(0).max(1),
    position: z.enum(['center', 'top', 'bottom']),
    overlay: color,
  }),
  layout: z.object({
    width: z.number().min(280).max(2400),
    height: z.number().min(0).max(2400).optional(),
    margin: z.number().min(0).max(200).optional(),
    columns: z.enum(['single', 'portfolio']).optional(),
    padding: z.number().min(8).max(100),
    gap: z.number().min(0).max(80),
    radius: z.number().min(0).max(80),
    align: z.enum(['left', 'center', 'right']),
    position: z.enum(['top', 'center', 'bottom']),
    cardColor: color,
    cardOpacity: z.number().min(0).max(1),
    border: color,
    borderWidth: z.number().min(0).max(8),
    shadow: z.number().min(0).max(100),
    glass: z.number().min(0).max(30),
    glow: z.number().min(0).max(80),
    mobileWidth: z.number().min(280).max(800),
  }),
  typography: z.object({
    font: z.enum(['sans', 'serif', 'mono']),
    fontAsset: idSchema.optional(),
    color,
    accent: color,
    size: z.number().min(10).max(48),
    weight: z.number().min(100).max(900).optional(),
    letterSpacing: z.number().min(-3).max(12).optional(),
    lineHeight: z.number().min(1).max(3).optional(),
    shadow: z.number().min(0).max(50).optional(),
    gradient: z.boolean().optional(),
    gradientColor: color.optional(),
  }),
  animation: z.object({
    type: z.enum(animationKinds),
    speed: z.number().min(0.1).max(5).optional(),
    direction: z.enum(['normal', 'reverse', 'alternate']).optional(),
    duration: z.number().min(0.1).max(10),
    delay: z.number().min(0).max(10),
    intensity: z.number().min(1).max(60),
    easing: z.enum(['ease', 'ease-in', 'ease-out', 'ease-in-out', 'linear']),
    particles: z.boolean(),
    hover: z.boolean(),
    text: z.boolean(),
    gradient: z.boolean(),
    stagger: z.boolean(),
    border: z.boolean(),
  }),
  effects: z
    .object({
      particles: z.enum(['none', 'float', 'stars', 'fall']),
      count: z.number().int().min(0).max(80),
      speed: z.number().min(0.1).max(5),
      cursor: z.boolean(),
      parallax: z.boolean(),
      tilt: z.boolean(),
    })
    .optional(),
  footer: z.object({
    visible: z.boolean(),
    text: z.string().max(240),
    url,
    color,
    size: z.number().min(10).max(30),
  }),
  entrance: z.object({ enabled: z.boolean(), text: z.string().max(160) }),
  sections: z.array(sectionSchema).max(2000),
  metadata: metadataSchema.optional(),
  code: z.object({
    html: z.string().max(200000),
    css: z.string().max(200000),
    js: z.string().max(200000),
  }),
});
export const projectSchema = z.object({
  schemaVersion: z.union([z.literal(1), z.literal(2)]),
  id: idSchema,
  title: z.string().min(1).max(100),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  config: configSchema.superRefine((config, ctx) => {
    if (!config.pages) return;
    const pages = config.pages;
    if (
      new Set(pages.map((p) => p.id)).size !== pages.length ||
      new Set(pages.map((p) => p.slug)).size !== pages.length ||
      pages.filter((p) => p.slug === 'index').length !== 1
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Pages need unique identifiers and filenames, with exactly one index page.',
      });
    if (pages.reduce((n, p) => n + p.sections.length, config.sections.length) > 2000)
      ctx.addIssue({
        code: 'custom',
        message: 'A project supports at most 2000 components across all pages.',
      });
  }),
  assets: z.array(assetSchema).max(3000),
  deletedAssetIds: z.array(idSchema).max(10000).optional(),
});
export type Project = z.infer<typeof projectSchema>;
export type ProjectType = z.infer<typeof projectTypeSchema>;
export type SitePage = z.infer<typeof pageSchema>;
export type Config = z.infer<typeof configSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type AssetMeta = z.infer<typeof assetSchema>;
export type LocalProject = Project & {
  cloudDisabled?: boolean;
  localRevision?: number;
  localHash?: string;
  cloud?: {
    revision: number;
    generation: string;
    hash: string;
    contentHash?: string;
    syncedLocalRevision?: number;
  };
};
export const newId = () => crypto.randomUUID();
export function newProject(title = 'Untitled space', preset = 'minimal'): Project {
  const now = new Date().toISOString();
  const dark = preset === 'midnight',
    warm = preset === 'paper';
  const project: Project = {
    schemaVersion: 1,
    id: newId(),
    title,
    createdAt: now,
    updatedAt: now,
    assets: [],
    config: {
      profile: {
        name: 'Alex Morgan',
        bio: 'Designer, maker & curious human.\nCollecting ideas and making things that matter.',
        pronouns: 'they / them',
        info: 'Based somewhere on Earth',
        avatarSize: 88,
        shape: 'circle',
        badges: 'Independent · Available for work',
        status: 'Making something new',
      },
      background: {
        type: 'gradient',
        color: dark ? '#151d35' : warm ? '#f3e7da' : '#dce7dc',
        color2: dark ? '#30253e' : warm ? '#e9c9aa' : '#a8bcb2',
        blur: 0,
        opacity: 0.3,
        position: 'center',
        overlay: '#101b18',
      },
      layout: {
        width: 540,
        padding: 36,
        gap: 18,
        radius: warm ? 4 : 28,
        align: 'center',
        position: 'center',
        cardColor: dark ? '#141b2b' : '#ffffff',
        cardOpacity: 0.85,
        border: dark ? '#40475a' : '#ffffff',
        borderWidth: 1,
        shadow: 30,
        glass: 14,
        glow: 0,
        mobileWidth: 540,
      },
      typography: {
        font: warm ? 'serif' : 'sans',
        color: dark ? '#edf0f7' : '#233d32',
        accent: dark ? '#b4b9fd' : warm ? '#925d3d' : '#426e55',
        size: 15,
      },
      animation: {
        type: 'fade',
        duration: 0.8,
        delay: 0,
        intensity: 20,
        easing: 'ease-out',
        particles: false,
        hover: true,
        text: false,
        gradient: false,
        stagger: true,
        border: false,
      },
      footer: {
        visible: true,
        text: `Made with Even Trigger's ${branding.name}`,
        url: branding.url,
        color: dark ? '#a7afc4' : '#526c5e',
        size: 11,
      },
      entrance: { enabled: false, text: 'Step into my space' },
      sections: [
        {
          id: newId(),
          type: 'links',
          title: 'Find me elsewhere',
          body: '',
          url: '',
          visible: true,
          items: [
            {
              id: newId(),
              label: 'My work',
              url: 'https://example.com',
              description: 'Selected projects & experiments',
              icon: '↗',
            },
            {
              id: newId(),
              label: 'GitHub',
              url: 'https://github.com',
              description: 'Things I’m building',
              icon: '⌘',
            },
          ],
        },
        {
          id: newId(),
          type: 'text',
          title: 'A little about me',
          body: 'I believe the best things on the internet feel a little more human. Welcome to my small corner of it.',
          url: '',
          items: [],
          visible: true,
        },
      ],
      code: { html: '', css: '', js: '' },
    },
  };
  return applyTemplate(project, preset);
}
export function migrateProject(input: unknown): Project {
  // Version 1 remains unchanged; version 2 protects typed/page projects from older editors.
  // Missing projectType means Portfolio; no existing content is rewritten.
  return projectSchema.parse(input);
}
export function safeUrl(value: string): string {
  return /^(https?:\/\/|mailto:|tel:|#|[a-z][a-z0-9-]*\.html(?:#[a-zA-Z0-9_-]+)?$)/i.test(value)
    ? value
    : '#';
}
export function assetPath(asset: AssetMeta): string {
  const ext =
    asset.name
      .split('.')
      .pop()
      ?.toLowerCase()
      .replace(/[^a-z0-9]/g, '') || 'bin';
  return `assets/${asset.id}.${ext.slice(0, 10)}`;
}
