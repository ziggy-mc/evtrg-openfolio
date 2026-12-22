import { readFile } from 'node:fs/promises';

// Enlarge a real multi-frame GIF with a valid comment extension. Frames, delays,
// header and trailer stay intact, so browser decoding still exercises animation.
export async function animatedGif(commentBytes = 1024 * 1024) {
  const original = await readFile('tests/fixtures/animated.gif');
  const blocks: Uint8Array[] = [original.subarray(0, -1), new Uint8Array([0x21, 0xfe])];
  for (let remaining = commentBytes; remaining > 0; remaining -= 255) {
    const length = Math.min(255, remaining);
    blocks.push(new Uint8Array([length]), new Uint8Array(length).fill(32));
  }
  blocks.push(new Uint8Array([0, 0x3b]));
  return Buffer.concat(blocks);
}
