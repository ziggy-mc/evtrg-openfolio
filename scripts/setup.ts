import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { randomBytes } from 'node:crypto';
import { access, writeFile, mkdir, chmod } from 'node:fs/promises';
const rl = createInterface({ input: stdin, output: stdout });
const ask = async (label: string, fallback: string) =>
  (await rl.question(`${label} [${fallback}]: `)).trim() || fallback;
try {
  try {
    await access('.env');
    const answer = await ask('.env already exists. Replace it? (yes/no)', 'no');
    if (answer !== 'yes') process.exit(0);
  } catch {
    /* no existing configuration */
  }
  console.log(
    'Secrets entered here are visible in the terminal. Use a private terminal. No secrets are sent anywhere.',
  );
  const appUrl = new URL(await ask('Public application URL', 'http://localhost:3000')).origin;
  const values: Record<string, string> = {
    APP_NAME: await ask('Platform name', 'Openfolio'),
    APP_URL: appUrl,
    BACKEND_URL: await ask(
      'Backend URL (same-origin reverse proxy in production)',
      'http://localhost:3001',
    ),
    DISCORD_CLIENT_ID: await ask('Discord client ID (blank disables sign-in)', ''),
    DISCORD_CLIENT_SECRET: await ask('Discord client secret', ''),
    DISCORD_CALLBACK_URL: await ask('Discord callback URL', `${appUrl}/api/auth/discord/callback`),
    MONGODB_URI: await ask('MongoDB URI (blank disables cloud)', ''),
    MONGODB_DATABASE: await ask('MongoDB database', 'openfolio'),
    SESSION_SECRET: randomBytes(48).toString('hex'),
    ASSET_DIRECTORY: await ask('Asset directory', './data/assets'),
    CLOUD_PROJECT_LIMIT: await ask('Cloud projects per account', '3'),
    CLOUD_ASSET_BYTES: await ask('Cloud asset bytes per account', '10485760'),
    CLOUD_PROJECT_BYTES: await ask('Cloud configuration bytes per project', '1048576'),
    RETENTION_DAYS: await ask('Normal retention days', '7'),
    EXTENDED_RETENTION_DAYS: await ask('Extended retention days', '21'),
    RETENTION_COOLDOWN_DAYS: await ask('Cooldown days after extended protection ends', '14'),
    TRUST_PROXY: await ask('Trusted reverse-proxy hops', '0'),
    PORT: await ask('API listening port', '3001'),
    HOST: '0.0.0.0',
    NODE_ENV: appUrl.startsWith('https://') ? 'production' : 'development',
    CLEANUP_IN_API: 'true',
  };
  for (const [key, value] of Object.entries(values)) {
    if (/[\r\n'\\]/.test(value))
      throw new Error(`Use a value without newlines, single quotes, or backslashes in ${key}`);
  }
  // Single quotes preserve spaces and #. Quote/backslash characters must be URL-encoded in secrets/URIs.
  await writeFile(
    '.env',
    Object.entries(values)
      .map(([k, v]) => `${k}='${v}'`)
      .join('\n') + '\n',
    { mode: 0o600 },
  );
  await chmod('.env', 0o600);
  await mkdir(values.ASSET_DIRECTORY, { recursive: true, mode: 0o700 });
  console.log(
    'Saved .env with a fresh session secret. Use npm run dev, or npm run build and npm start. Configure Discord redirect URI exactly as entered.',
  );
} finally {
  rl.close();
}
