import net from 'node:net';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { MongoClient } from 'mongodb';
import { loadEnvironment, repositoryRoot } from '../packages/shared/src/environment.js';
import { loadConfig } from '../apps/api/src/config.js';
const { env, files } = loadEnvironment('development', 'apps/api', repositoryRoot, {
  ...process.env,
  NODE_ENV: 'development',
});
const web = loadEnvironment('development', 'apps/web').env;
console.log('Configuration files:', files.length ? files.join(', ') : 'none (guest defaults)');
let config;
try {
  config = loadConfig(env);
} catch (error) {
  console.error('FAIL:', error instanceof Error ? error.message : 'configuration invalid');
  process.exit(1);
}
const portCheck = (port: number) =>
  new Promise<void>((resolve) => {
    const server = net.createServer();
    server.once('error', () => {
      console.log(
        `WARN: port ${port} is occupied. Stop the other process or change ${port === config.port ? 'PORT' : 'DEV_PORT'}.`,
      );
      resolve();
    });
    server.listen(port, '127.0.0.1', () =>
      server.close(() => {
        console.log(`OK: port ${port} is available.`);
        resolve();
      }),
    );
  });
await portCheck(Number(web.DEV_PORT || 3000));
await portCheck(config.port);
console.log(
  config.appUrl.startsWith('http://localhost') || config.appUrl.startsWith('http://127.0.0.1')
    ? 'OK: APP_URL is local.'
    : 'NOTE: APP_URL is not a local HTTP origin. Use DEV_APP_URL / .env.development.local for local OAuth/cookies.',
);
console.log(
  web.BACKEND_URL
    ? 'NOTE: explicit BACKEND_URL overrides the development proxy target.'
    : 'OK: API proxy derives its target from PORT.',
);
if (!config.mongoUri) console.log('INFO: MONGODB_URI unset; guest mode only.');
else {
  const client = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 3000 });
  try {
    await client.connect();
    await client.db(config.mongoDb).command({ ping: 1 });
    console.log('OK: MongoDB is reachable.');
  } catch {
    console.log(
      'WARN: MongoDB unreachable. Check MONGODB_URI / MONGODB_DATABASE and start the external service. Guest mode still works.',
    );
  } finally {
    await client.close();
  }
}
const oauth = ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET'].filter((key) => !env[key]);
console.log(
  oauth.length
    ? `INFO: optional Discord sign-in is disabled or incomplete; missing ${oauth.join(', ')}.`
    : 'OK: Discord credential variables are present (live sign-in not verified by doctor).',
);
console.log(
  'Check Discord redirect configuration matches DISCORD_CALLBACK_URL (or DEV_DISCORD_CALLBACK_URL) exactly. Secret values were not printed.',
);

let directory = config.assetDir;
while (true) {
  try {
    await access(directory, constants.R_OK | constants.W_OK);
    console.log('OK: ASSET_DIRECTORY or its existing parent is writable.');
    break;
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code === 'ENOENT' &&
      path.dirname(directory) !== directory
    ) {
      directory = path.dirname(directory);
      continue;
    }
    console.log('WARN: ASSET_DIRECTORY is not writable. Cloud uploads cannot be initialized.');
    break;
  }
}
