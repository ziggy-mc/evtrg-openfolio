import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { readArchive } from '../apps/web/src/archive';
describe('archive import safety', () => {
  it('accepts ordinary standalone project files', async () => {
    const files = await readArchive(
      zipSync({ 'project.json': strToU8('{}'), 'assets/a.png': new Uint8Array([1, 2, 3]) }),
    );
    expect(files['assets/a.png']).toEqual(new Uint8Array([1, 2, 3]));
  });
  it.each([
    '../outside',
    'assets/../../outside',
    '/etc/passwd',
    'C:/file',
    'assets\\file',
    '.env',
    'assets/.hidden',
  ])('rejects unsafe path %s', async (name) => {
    await expect(readArchive(zipSync({ [name]: strToU8('bad') }))).rejects.toThrow('Unsafe');
  });
  it('rejects excessive file counts', async () => {
    const files = Object.fromEntries(
      Array.from({ length: 501 }, (_, i) => [`file${i}`, new Uint8Array()]),
    );
    await expect(readArchive(zipSync(files))).rejects.toThrow('file count');
  });
  it('rejects a decompression bomb using advertised sizes before inflation', async () => {
    const bytes = zipSync({ bomb: new Uint8Array(101 * 1024 * 1024) });
    await expect(readArchive(bytes)).rejects.toThrow('decompression limit');
  });
});

it('rejects an interrupted compressed file instead of leaving an import pending', async () => {
  const complete = zipSync({ 'project.json': strToU8('x'.repeat(50000)) });
  await expect(
    Promise.race([
      readArchive(complete.slice(0, 55)),
      new Promise((_, reject) => setTimeout(() => reject(new Error('import stalled')), 1000)),
    ]),
  ).rejects.not.toThrow('import stalled');
});
