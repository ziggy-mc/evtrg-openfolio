import type { Project } from './schema.js';
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export function websiteMetadata(p: Project, assets: Record<string, string>) {
  const m = p.config.metadata;
  const title = m?.title?.trim() || p.config.profile.name || p.title;
  const description = m?.description?.trim() || p.config.profile.bio;
  let url = '';
  try {
    const u = new URL(m?.publicUrl || '');
    if (/^https?:$/.test(u.protocol)) {
      u.hash = '';
      url = u.href;
    }
  } catch {
    /* no known deployment */
  }
  const image = assets[m?.image || p.config.profile.avatar || ''] || '';
  let socialImage = image;
  if (url && image && !/^(data:|blob:)/.test(image)) {
    const base = new URL(url);
    if (!base.pathname.endsWith('/') && !base.pathname.split('/').pop()?.includes('.'))
      base.pathname += '/';
    socialImage = new URL(image, base).href;
  }
  const themeColor = m?.themeColor || p.config.typography.accent;
  const faviconId =
    m?.faviconMode === 'none'
      ? undefined
      : m?.faviconMode === 'custom'
        ? m.favicon
        : p.config.profile.avatar;
  const fallback = `data:image/svg+xml,${encodeURIComponent(fallbackFaviconSvg(p))}`;
  const favicon =
    m?.faviconMode === 'none' ? 'data:,' : assets.__favicon || assets[faviconId || ''] || fallback;
  const meta = (name: string, value: string, property = false) =>
    `<meta ${property ? 'property' : 'name'}="${name}" content="${escape(value)}">`;
  const head = `<title>${escape(title)}</title>${meta('description', description)}${meta('theme-color', themeColor)}<link rel="icon" href="${escape(favicon)}">${meta('og:type', 'website', true)}${meta('og:title', title, true)}${meta('og:description', description, true)}${meta('twitter:card', m?.card || 'summary')}${meta('twitter:title', title)}${meta('twitter:description', description)}${url ? `${meta('og:url', url, true)}<link rel="canonical" href="${escape(url)}">` : ''}${socialImage ? `${meta('og:image', socialImage, true)}${meta('twitter:image', socialImage)}` : ''}`;
  return { title, description, image, socialImage, url, themeColor, favicon, head };
}

export function fallbackFaviconSvg(p: Project) {
  const title = p.config.metadata?.title?.trim() || p.config.profile.name || p.title;
  const theme = p.config.metadata?.themeColor || p.config.typography.accent;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${escape(p.config.background.color)}"/><text x="32" y="44" text-anchor="middle" font-family="sans-serif" font-size="40" fill="${escape(theme)}">${escape(title.slice(0, 1) || 'W')}</text></svg>`;
}
