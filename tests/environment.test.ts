import { it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { loadEnvironment } from '../packages/shared/src/environment';
import { loadConfig } from '../apps/api/src/config';
it('loads root and workspace files consistently without depending on API cwd', async () => {
  const root = await mkdtemp(path.resolve('work/env-test-'));
  try {
    await mkdir(path.join(root, 'apps/api'), { recursive: true });
    await writeFile(
      path.join(root, '.env'),
      'PORT=3311\nAPP_NAME=RootName\nSESSION_SECRET=do-not-log-this-test-secret-value\n',
    );
    await writeFile(path.join(root, '.env.development.local'), 'PORT=3312\n');
    await writeFile(path.join(root, 'apps/api/.env.local'), 'PORT=3313\n');
    const first = loadEnvironment('development', 'apps/api', root, {});
    expect(first.env.PORT).toBe('3313');
    expect(first.env.APP_NAME).toBe('RootName');
    expect(first.files).toHaveLength(3);
    expect(loadEnvironment('development', 'apps/api', root, { PORT: '3314' }).env.PORT).toBe(
      '3314',
    );
    expect(loadConfig(first.env).port).toBe(3313);
    expect(loadConfig(first.env).name).toBe('RootName');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
it('identifies invalid configuration by variable name without exposing secret values', () => {
  expect(() => loadConfig({ PORT: 'invalid' })).toThrow('PORT');
  expect(() => loadConfig({ APP_URL: 'not a url' })).toThrow('APP_URL');
  expect(() =>
    loadConfig({
      NODE_ENV: 'production',
      APP_URL: 'https://example.com',
      SESSION_SECRET: 'private',
    }),
  ).toThrow('SESSION_SECRET');
});
