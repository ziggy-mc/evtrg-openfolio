import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';
export function findRepositoryRoot(start = process.cwd()) {
  let directory = path.resolve(start);
  while (true) {
    const file = path.join(directory, 'package.json');
    if (existsSync(file)) {
      try {
        if (JSON.parse(readFileSync(file, 'utf8')).name === 'openfolio') return directory;
      } catch {
        /* keep looking */
      }
    }
    const parent = path.dirname(directory);
    if (parent === directory) throw new Error('Run this command inside the Openfolio repository');
    directory = parent;
  }
}
export const repositoryRoot = findRepositoryRoot();
export function loadEnvironment(
  mode = 'development',
  workspace?: string,
  root = repositoryRoot,
  overrides: NodeJS.ProcessEnv = process.env,
) {
  if (mode === 'auto') {
    const base: NodeJS.ProcessEnv = {};
    for (const directory of [root, ...(workspace ? [path.resolve(root, workspace)] : [])])
      for (const name of ['.env', '.env.local']) {
        const file = path.join(directory, name);
        if (existsSync(file)) Object.assign(base, parse(readFileSync(file)));
      }
    mode = overrides.NODE_ENV || base.NODE_ENV || 'development';
  }
  const result: NodeJS.ProcessEnv = {};
  const files: string[] = [];
  for (const directory of [root, ...(workspace ? [path.resolve(root, workspace)] : [])])
    for (const name of ['.env', `.env.${mode}`, '.env.local', `.env.${mode}.local`]) {
      const file = path.join(directory, name);
      if (existsSync(file)) {
        Object.assign(result, parse(readFileSync(file)));
        files.push(path.relative(root, file));
      }
    }
  return { env: { ...result, ...overrides }, files };
}
