import { spawn } from 'node:child_process';
import path from 'node:path';
import { loadEnvironment, repositoryRoot } from '../packages/shared/src/environment.js';
import { loadConfig } from '../apps/api/src/config.js';
const { env } = loadEnvironment('development', 'apps/api', repositoryRoot, {
  ...process.env,
  NODE_ENV: 'development',
});
let config;
try {
  config = loadConfig(env);
} catch (error) {
  console.error(
    'Development configuration:',
    error instanceof Error ? error.message : 'invalid .env',
  );
  process.exit(1);
}
const webEnv = loadEnvironment('development', 'apps/web', repositoryRoot, {
  ...process.env,
  NODE_ENV: 'development',
}).env;
const frontendPort = Number(webEnv.DEV_PORT || 3000);
if (frontendPort === config.port) {
  console.error('DEV_PORT and PORT conflict. Choose different frontend and API ports.');
  process.exit(1);
}
console.log(
  `Starting studio on port ${frontendPort} and API on port ${config.port}. MongoDB is an external optional service. Run npm run doctor for diagnostics.`,
);
const api = spawn(
  process.execPath,
  [path.join(repositoryRoot, 'node_modules/tsx/dist/cli.mjs'), 'watch', 'apps/api/src/index.ts'],
  { cwd: repositoryRoot, env, stdio: 'inherit' },
);
const web = spawn(
  process.execPath,
  [
    path.join(repositoryRoot, 'node_modules/vite/bin/vite.js'),
    '--config',
    'apps/web/vite.config.ts',
    'apps/web',
  ],
  { cwd: repositoryRoot, env: { ...webEnv, NODE_ENV: 'development' }, stdio: 'inherit' },
);
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  api.kill('SIGTERM');
  web.kill('SIGTERM');
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, stop);
web.on('exit', (code) => {
  stop();
  process.exitCode = code || 0;
});
api.on('exit', (code) => {
  if (!stopping)
    console.error(`API stopped (${code}). Guest mode remains available. Run npm run doctor.`);
});
