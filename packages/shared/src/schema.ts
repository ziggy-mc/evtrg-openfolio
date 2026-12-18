import { z } from 'zod';
import { branding } from './branding.js';
export const idSchema = z.string().uuid();
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const text = z.string().max(4000);
const url = z
  .string()
  .max(2048)
  .refine(
    (v) => !v || /^(https?:\/\/|mailto:|tel:|#)/i.test(v),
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
export const itemSchema = z.object({
  id: idSchema,
  label: z.string().max(160),
  url: url.default(''),
  description: z.string().max(1000).default(''),
  assetId: idSchema.optional(),
  icon: z.string().max(20).default('↗'),
});
export const sectionSchema = z.object({
  id: idSchema,
  type: z.enum([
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
  ]),
  title: z.string().max(160).default(''),
  body: text.default(''),
  url: url.default(''),
  assetId: idSchema.optional(),
  items: z.array(itemSchema).max(50).default([]),
  visible: z.boolean().default(true),
});
export const configSchema = z.object({
  profile: z.object({
    name: z.string().max(100),
    bio: text,
    pronouns: z.string().max(80),
    info: z.string().max(160),
    avatar: idSchema.optional(),
    banner: idSchema.optional(),
    avatarSize: z.number().min(40).max(220),
    shape: z.enum(['circle', 'rounded', 'square']),
    badges: z.string().max(180),
    status: z.string().max(100),
  }),
  background: z.object({
    type: z.enum(['solid', 'gradient', 'image', 'video']),
    color,
    color2: color,
    assetId: idSchema.optional(),
    blur: z.number().min(0).max(30),
    opacity: z.number().min(0).max(1),
    position: z.enum(['center', 'top', 'bottom']),
    overlay: color,
  }),
  layout: z.object({
    width: z.number().min(280).max(1200),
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
    size: z.number().min(12).max(24),
  }),
  animation: z.object({
    type: z.enum(['none', 'fade', 'slide', 'scale', 'float']),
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
  footer: z.object({
    visible: z.boolean(),
    text: z.string().max(240),
    url,
    color,
    size: z.number().min(10).max(30),
  }),
  entrance: z.object({ enabled: z.boolean(), text: z.string().max(160) }),
  sections: z.array(sectionSchema).max(80),
  code: z.object({
    html: z.string().max(200000),
    css: z.string().max(200000),
    js: z.string().max(200000),
  }),
});
export const projectSchema = z.object({
  schemaVersion: z.literal(1),
  id: idSchema,
  title: z.string().min(1).max(100),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  config: configSchema,
  assets: z.array(assetSchema).max(300),
});
export type Project = z.infer<typeof projectSchema>;
export type Config = z.infer<typeof configSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type AssetMeta = z.infer<typeof assetSchema>;
export type LocalProject = Project & {
  cloud?: { revision: number; generation: string; hash: string };
};
export const newId = () => crypto.randomUUID();
export function newProject(title = 'Untitled space', preset = 'moss'): Project {
  const now = new Date().toISOString();
  const dark = preset === 'midnight',
    warm = preset === 'paper';
  return {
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
        text: `Made with ${branding.name}`,
        url: '',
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
}
export function migrateProject(input: unknown): Project {
  // Future versions add explicit transformations here; never guess at unknown schemas.
  return projectSchema.parse(input);
}
export function safeUrl(value: string): string {
  return /^(https?:\/\/|mailto:|tel:|#)/i.test(value) ? value : '#';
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
