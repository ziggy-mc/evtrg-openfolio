export function exportFilename(input: string) {
  const name = Array.from(input)
    .filter((c) => c.charCodeAt(0) >= 32)
    .join('')
    .normalize('NFKC')
    .replace(/(?:\.zip)+$/gi, '')
    .trim()
    .toLowerCase()
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/[-_.]{2,}/g, '-')
    .replace(/^[-_.]+|[-_.]+$/g, '')
    .slice(0, 100);
  return `${name || 'website'}.zip`;
}
