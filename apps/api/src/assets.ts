import { fileTypeFromBuffer } from 'file-type';
import { createHash } from 'node:crypto';
import { ApiError } from './store.js';
const allowed = new Map([
  ['image/jpeg', ['jpg', 'jpeg']],
  ['image/png', ['png']],
  ['image/gif', ['gif']],
  ['image/webp', ['webp']],
  ['image/avif', ['avif']],
  ['video/mp4', ['mp4']],
  ['video/webm', ['webm']],
  ['audio/mpeg', ['mp3']],
  ['audio/ogg', ['ogg', 'oga']],
  ['video/ogg', ['ogg', 'ogv']],
  ['audio/wav', ['wav']],
  ['audio/x-wav', ['wav']],
  ['font/woff', ['woff']],
  ['font/woff2', ['woff2']],
  ['font/ttf', ['ttf']],
  ['font/otf', ['otf']],
  ['application/font-sfnt', ['ttf', 'otf']],
]);
export async function verifyAsset(bytes: Uint8Array, name: string) {
  const type = await fileTypeFromBuffer(bytes);
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (!type || !allowed.get(type.mime)?.includes(ext))
    throw new ApiError(
      415,
      'FILE_TYPE',
      'Use a supported image, GIF, MP3/OGG/WAV audio, MP4/WebM video, or WOFF/WOFF2/TTF/OTF font with a matching filename. SVG and executable files are not accepted.',
    );
  return { mime: type.mime, hash: createHash('sha256').update(bytes).digest('hex') };
}
