import { repositoryRoot, loadEnvironment } from '../../../packages/shared/src/environment.js';
import path from 'node:path';
import { z } from 'zod';
const number =
  (fallback: number, min = 1, max = Number.MAX_SAFE_INTEGER) =>
  (value: unknown, name: string) => {
    const result = z.coerce
      .number()
      .int()
      .min(min)
      .max(max)
      .safeParse(value ?? fallback);
    if (!result.success) throw new Error(`${name} must be an integer between ${min} and ${max}`);
    return result.data;
  };
export function loadConfig(env: NodeJS.ProcessEnv = loadEnvironment('auto', 'apps/api').env) {
  const production = env.NODE_ENV === 'production';
  let appUrl: string;
  try {
    appUrl = new URL(
      env.DEV_APP_URL && env.NODE_ENV !== 'production'
        ? env.DEV_APP_URL
        : env.APP_URL || 'http://localhost:3000',
    ).origin;
  } catch {
    throw new Error('APP_URL must be a valid browser-facing URL');
  }
  const sessionSecret =
    env.SESSION_SECRET || (!production ? 'development-only-not-for-deployment' : '');
  if (sessionSecret.length < 32)
    throw new Error('SESSION_SECRET must contain at least 32 characters');
  if (production && !appUrl.startsWith('https://'))
    throw new Error('Production APP_URL must use HTTPS');
  const result = {
    root: repositoryRoot,
    name: env.APP_NAME || 'Openfolio',
    production,
    appUrl,
    port: number(3001, 1, 65535)(env.PORT, 'PORT'),
    host: env.HOST || '0.0.0.0',
    mongoUri: env.MONGODB_URI || '',
    mongoDb: env.MONGODB_DATABASE || 'openfolio',
    sessionSecret,
    discordId: env.DISCORD_CLIENT_ID || '',
    discordSecret: env.DISCORD_CLIENT_SECRET || '',
    discordCallback:
      (env.NODE_ENV !== 'production' ? env.DEV_DISCORD_CALLBACK_URL : undefined) ||
      env.DISCORD_CALLBACK_URL ||
      `${appUrl}/api/auth/discord/callback`,
    assetDir: path.resolve(repositoryRoot, env.ASSET_DIRECTORY || 'data/assets'),
    maxProjects: number(3, 1, 50)(env.CLOUD_PROJECT_LIMIT, 'CLOUD_PROJECT_LIMIT'),
    maxAssetBytes: number(10485760, 1, 104857600)(env.CLOUD_ASSET_BYTES, 'CLOUD_ASSET_BYTES'),
    maxProjectBytes: number(1048576, 1024, 2097152)(env.CLOUD_PROJECT_BYTES, 'CLOUD_PROJECT_BYTES'),
    normalDays: number(7, 1, 365)(env.RETENTION_DAYS, 'RETENTION_DAYS'),
    vacationDays: number(21, 3, 365)(env.EXTENDED_RETENTION_DAYS, 'EXTENDED_RETENTION_DAYS'),
    cooldownDays: number(14, 1, 365)(env.RETENTION_COOLDOWN_DAYS, 'RETENTION_COOLDOWN_DAYS'),
    sessionDays: number(7, 1, 30)(env.SESSION_DAYS, 'SESSION_DAYS'),
    trustProxy: number(0, 0, 5)(env.TRUST_PROXY, 'TRUST_PROXY'),
    cleanupInterval: number(900000, 1000)(env.CLEANUP_INTERVAL_MS, 'CLEANUP_INTERVAL_MS'),
    cleanupInApi: env.CLEANUP_IN_API !== 'false',
  };
  if (result.maxProjects * result.maxProjectBytes > 12 * 1024 * 1024)
    throw new Error(
      'CLOUD_PROJECT_LIMIT × CLOUD_PROJECT_BYTES must not exceed 12 MiB (MongoDB account document budget)',
    );
  return result;
}
export type AppConfig = ReturnType<typeof loadConfig>;
