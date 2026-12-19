import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { repositoryRoot } from '../packages/shared/src/environment.js';
await mkdir(path.join(repositoryRoot, 'work'), { recursive: true });
const previous = Number(
  await readFile(path.join(repositoryRoot, 'work/build-number'), 'utf8').catch(() => '0'),
);
const number = String(Math.max(previous + 1, Math.floor(Date.now() / 1000)));
let commit = 'unknown';
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: repositoryRoot,
    encoding: 'utf8',
  }).trim();
} catch {
  /* source archive */
}
const info = { number, commit, builtAt: new Date().toISOString() };
process.env.APP_BUILD_NUMBER = number;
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

await writeFile(path.join(repositoryRoot, 'apps/web/dist/build-info.json'), JSON.stringify(info));
await writeFile(path.join(repositoryRoot, 'work/build-number'), number);
