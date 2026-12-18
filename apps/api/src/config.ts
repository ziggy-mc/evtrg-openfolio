import 'dotenv/config';
import path from 'node:path';
import { z } from 'zod';
const number =
  (fallback: number, min = 1, max = Number.MAX_SAFE_INTEGER) =>
  (v: unknown) =>
    z.coerce
      .number()
      .int()
      .min(min)
      .max(max)
      .parse(v ?? fallback);
export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const production = env.NODE_ENV === 'production';
  const appUrl = new URL(env.APP_URL || 'http://localhost:3000').origin;
  const sessionSecret =
    env.SESSION_SECRET || (!production ? 'development-only-not-for-deployment' : '');
  if (sessionSecret.length < 32)
    throw new Error('SESSION_SECRET must contain at least 32 characters');
  if (production && !appUrl.startsWith('https://'))
    throw new Error('Production APP_URL must use HTTPS');
  const result = {
    production,
    appUrl,
    port: number(3001, 1, 65535)(env.PORT),
    host: env.HOST || '0.0.0.0',
    mongoUri: env.MONGODB_URI || '',
    mongoDb: env.MONGODB_DATABASE || 'openfolio',
    sessionSecret,
    discordId: env.DISCORD_CLIENT_ID || '',
    discordSecret: env.DISCORD_CLIENT_SECRET || '',
    discordCallback: env.DISCORD_CALLBACK_URL || `${appUrl}/api/auth/discord/callback`,
    assetDir: path.resolve(env.ASSET_DIRECTORY || 'data/assets'),
    maxProjects: number(3, 1, 50)(env.CLOUD_PROJECT_LIMIT),
    maxAssetBytes: number(10485760, 1, 104857600)(env.CLOUD_ASSET_BYTES),
    maxProjectBytes: number(1048576, 1024, 2097152)(env.CLOUD_PROJECT_BYTES),
    normalDays: number(7, 1, 365)(env.RETENTION_DAYS),
    vacationDays: number(21, 3, 365)(env.EXTENDED_RETENTION_DAYS),
    cooldownDays: number(14, 1, 365)(env.RETENTION_COOLDOWN_DAYS),
    sessionDays: number(7, 1, 30)(env.SESSION_DAYS),
    trustProxy: number(0, 0, 5)(env.TRUST_PROXY),
    cleanupInterval: number(900000, 1000)(env.CLEANUP_INTERVAL_MS),
    cleanupInApi: env.CLEANUP_IN_API !== 'false',
  };
  if (result.maxProjects * result.maxProjectBytes > 12 * 1024 * 1024)
    throw new Error(
      'CLOUD_PROJECT_LIMIT × CLOUD_PROJECT_BYTES must not exceed 12 MiB (MongoDB account document budget)',
    );
  return result;
}
export type AppConfig = ReturnType<typeof loadConfig>;
