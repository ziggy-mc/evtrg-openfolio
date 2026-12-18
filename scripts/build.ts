import { spawn } from 'node:child_process';
import path from 'node:path';
import { repositoryRoot } from '../packages/shared/src/environment.js';
async function run(file: string, args: string[]) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(repositoryRoot, file), ...args], {
      cwd: repositoryRoot,
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: 'inherit',
    });
    child.on('error', () => reject(new Error('Build executable unavailable. Run npm ci first.')));
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error('Production build failed.')),
    );
  });
}
await run('node_modules/vite/bin/vite.js', [
  'build',
  'apps/web',
  '--config',
  'apps/web/vite.config.ts',
  '--mode',
  'production',
]);
await run('node_modules/typescript/bin/tsc', ['-p', 'apps/api/tsconfig.json']);
