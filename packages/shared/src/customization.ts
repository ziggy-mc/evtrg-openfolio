import { z } from 'zod';
import { type Config } from './schema.js';
import { colorWithAlpha, parseColor } from './colors.js';
export const cssColor = z
  .string()
  .max(80)
  .refine((v) => !!parseColor(v), 'Use HEX, RGB, or RGBA');
export const animationKinds = [
  'none',
  'fade',
  'slide',
  'scale',
  'blur',
  'float',
  'pulse',
  'rotate',
  'shimmer',
  'typing',
] as const;
export const effectPresets = [
  { id: 'none', name: 'Still & quiet' },
  { id: 'float', name: 'Floating particles' },
  { id: 'stars', name: 'Starfield' },
  { id: 'fall', name: 'Falling particles' },
] as const;
export const defaultButtonStyle = {
  background: '#ffffff0d',
  color: '#f4f4f5',
  borderColor: '#ffffff26',
  borderWidth: 1,
  opacity: 1,
  radius: 12,
  width: 100,
  height: 0,
  paddingX: 18,
  paddingY: 14,
  align: 'left' as const,
  hover: 'lift' as const,
  entrance: 'none' as (typeof animationKinds)[number],
  glow: 0,
  shadow: 0,
  newTab: true,
  iconOnly: false,
  icon: '↗',
};
export const buttonStyleSchema = z
  .object({
    background: cssColor,
    color: cssColor,
    borderColor: cssColor,
    borderWidth: z.number().min(0).max(12),
    opacity: z.number().min(0).max(1),
    radius: z.number().min(0).max(100),
    width: z.number().min(10).max(100),
    height: z.number().min(0).max(300),
    paddingX: z.number().min(0).max(80),
    paddingY: z.number().min(0).max(80),
    align: z.enum(['left', 'center', 'right']),
    hover: z.enum(['none', 'lift', 'scale', 'glow', 'shimmer']),
    entrance: z.enum(animationKinds),
    glow: z.number().min(0).max(80),
    shadow: z.number().min(0).max(100),
    newTab: z.boolean(),
    iconOnly: z.boolean(),
    icon: z.string().max(20),
  })
  .partial();
export type ButtonStyle = z.infer<typeof buttonStyleSchema>;
export const buttonPresets: Record<string, ButtonStyle> = {
  Solid: { background: '#a78bfa', color: '#09090b', borderWidth: 0, radius: 12 },
  Outline: { background: '#00000000', color: '#f4f4f5', borderColor: '#a78bfa', radius: 8 },
  Glass: { background: '#ffffff12', borderColor: '#ffffff26', color: '#f4f4f5', radius: 16 },
  Pill: { background: '#f4f4f5', color: '#09090b', radius: 100, borderWidth: 0 },
  Neon: {
    background: '#141416',
    color: '#c4b5fd',
    borderColor: '#a78bfa',
    glow: 22,
    hover: 'glow',
  },
};

export function siteButtonDefaults(config: Config): ButtonStyle {
  return {
    background: colorWithAlpha(config.typography.accent, 0.05),
    color: config.typography.color,
    borderColor: colorWithAlpha(config.typography.accent, 0.2),
    radius: Math.min(config.layout.radius, 16),
    hover: config.animation.hover ? 'lift' : 'none',
  };
}
