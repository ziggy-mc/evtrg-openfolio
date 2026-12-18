export type ParsedColor = { hex: string; r: number; g: number; b: number; alpha: number };
export function parseColor(value: string): ParsedColor | undefined {
  const text = value.trim();
  let r: number,
    g: number,
    b: number,
    alpha = 1;
  if (/^#[\da-f]{3,8}$/i.test(text) && [4, 5, 7, 9].includes(text.length)) {
    let raw = text.slice(1);
    if (raw.length < 5)
      raw = raw
        .split('')
        .map((c) => c + c)
        .join('');
    r = parseInt(raw.slice(0, 2), 16);
    g = parseInt(raw.slice(2, 4), 16);
    b = parseInt(raw.slice(4, 6), 16);
    if (raw.length === 8) alpha = parseInt(raw.slice(6), 16) / 255;
  } else {
    const match =
      /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i.exec(
        text,
      );
    if (!match) return;
    r = Number(match[1]);
    g = Number(match[2]);
    b = Number(match[3]);
    alpha = match[4] === undefined ? 1 : Number(match[4]);
  }
  if ([r, g, b].some((n) => n > 255) || alpha > 1) return;
  return {
    r,
    g,
    b,
    alpha,
    hex: '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join(''),
  };
}
export function colorWithAlpha(color: string, opacity: number) {
  const c = parseColor(color) || parseColor('#000000')!;
  return `rgba(${c.r},${c.g},${c.b},${Number((c.alpha * opacity).toFixed(3))})`;
}
export function normalizeColor(value: string) {
  const c = parseColor(value);
  return c
    ? c.alpha === 1
      ? c.hex
      : `rgba(${c.r},${c.g},${c.b},${Number(c.alpha.toFixed(3))})`
    : undefined;
}
export function projectColors(input: unknown): string[] {
  const colors = new Set<string>();
  function walk(value: unknown) {
    if (typeof value === 'string' && parseColor(value)) colors.add(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  }
  walk(input);
  return [...colors].slice(0, 24);
}
