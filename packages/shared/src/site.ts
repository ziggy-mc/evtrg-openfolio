import { type Project, safeUrl } from './schema.js';
import { itemHref } from './components.js';
import { colorWithAlpha } from './colors.js';
const e = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const anchor = (
  item: NonNullable<Project['config']['navigation']>['links'][number],
  p: Project,
  preview: boolean,
) =>
  `<a href="${e(safeUrl(itemHref(item, p.config.pages)))}"${preview && item.pageId ? ` data-page-id="${e(item.pageId)}"` : ''}>${e(item.label)}</a>`;
export function renderNavigation(p: Project, assets: Record<string, string>, preview: boolean) {
  const n = p.config.navigation;
  if (!n) return '';
  const home = p.config.pages?.find((page) => page.slug === 'index');
  return `<!-- Shared website navigation -->\n<header class="website-header${n.sticky ? ' sticky' : ''}" style="background:${colorWithAlpha(n.background, n.opacity)}"><a class="website-brand" href="index.html"${preview && home ? ` data-page-id="${e(home.id)}"` : ''}>${n.logo && assets[n.logo] ? `<img src="${e(assets[n.logo])}" alt="">` : ''}${e(n.name)}</a><button class="website-menu-toggle" aria-expanded="false" aria-controls="website-links">Menu</button><nav id="website-links" aria-label="Website navigation">${n.links.map((i) => anchor(i, p, preview)).join('\n')}</nav></header>`;
}
export function renderSiteFooter(p: Project, assets: Record<string, string>, preview: boolean) {
  void assets;
  const f = p.config.footer,
    site = p.config.siteFooter;
  if (!f.visible) return '';
  return `<!-- Shared website footer -->\n<footer class="website-footer" style="color:${f.color};font-size:${f.size}px">${site ? `<div class="footer-columns"><div><strong>${e(site.name)}</strong><p>${e(site.contact)}</p></div>${site.columns.map((c) => `<div><h2>${e(c.title)}</h2>${c.links.map((i) => anchor(i, p, preview)).join('\n')}</div>`).join('')}</div><div class="footer-social">${site.social.map((i) => anchor(i, p, preview)).join(' ')}</div><p>${e(site.copyright)}</p>` : ''}${f.text ? `<p>${f.url ? `<a href="${e(safeUrl(f.url))}">${e(f.text)}</a>` : e(f.text)}</p>` : ''}</footer>`;
}
export const siteCss = `
/* Full-page components and shared navigation */
.site-page,.website-header,.website-footer{position:relative;z-index:3}
.site-page{max-width:var(--page-width,1160px);margin:auto;padding:36px 24px;min-height:65vh;display:grid;gap:24px}
.site-section{min-width:0;padding:32px;border-radius:18px;background:color-mix(in srgb,currentColor 4%,transparent)}
.site-section h1{font-size:clamp(2.2rem,6vw,4.5rem);line-height:1.08;letter-spacing:-.04em;margin:0 0 24px}
.site-section h2{font-size:clamp(1.4rem,3vw,2rem);line-height:1.3;text-transform:none;letter-spacing:-.025em;opacity:1;margin-bottom:20px}
.site-section h3{font-size:1.15em;line-height:1.4;margin:16px 0 10px}
.site-section p{white-space:pre-line}.hero-content{display:grid;align-items:center;gap:32px}.hero-content>img{width:100%;max-height:560px;object-fit:cover;border-radius:14px}
.layout-split .hero-content,.layout-image-left .hero-content{grid-template-columns:repeat(2,minmax(0,1fr))}.layout-image-left .hero-content>img{order:-1}.hero-content:not(:has(>img)){grid-template-columns:1fr}
.site-actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:24px}.site-actions .link-button{width:auto!important;max-width:100%}
.component-grid{display:grid;grid-template-columns:repeat(var(--columns,3),minmax(0,1fr));gap:20px}.component-grid>article{padding:22px;border:1px solid color-mix(in srgb,currentColor 18%,transparent);border-radius:14px;min-width:0}.component-grid img{width:100%;max-height:300px;object-fit:cover;border-radius:10px}
.feature-icon{font-size:2rem}.technology-tags{font-family:ui-monospace,monospace;font-size:.85em;opacity:.8}.team-links{display:flex;flex-wrap:wrap;gap:12px}
.gallery[style]{grid-template-columns:repeat(var(--columns,3),minmax(0,1fr))}.gallery[style] img{aspect-ratio:var(--image-aspect,4/3);object-fit:cover}.gallery-enlarge{color:inherit;display:block;width:100%;padding:0;border:0;background:none;cursor:zoom-in}.gallery-enlarge img{display:block;width:100%}
.media-lightbox{max-width:96vw;max-height:96vh;padding:16px;border:1px solid #777;border-radius:14px;background:#15151b;color:white}.media-lightbox::backdrop{background:#000d}.media-lightbox img{display:block;max-width:86vw;max-height:80vh;object-fit:contain}.media-lightbox button{display:block;margin:0 0 12px auto;padding:10px 16px;cursor:pointer}
.faq-item{border-bottom:1px solid color-mix(in srgb,currentColor 18%,transparent);padding:18px 0}.faq-item summary{font-weight:600;cursor:pointer;min-height:32px}.faq-item p{margin-top:14px}.timeline article{border-left:2px solid currentColor;padding:0 0 20px 22px}blockquote{margin:0 0 16px;white-space:pre-line}
.website-header{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:20px max(24px,calc((100vw - 1160px)/2));backdrop-filter:blur(12px)}.website-header.sticky{position:sticky;top:0;z-index:8}.website-brand{display:flex;align-items:center;gap:12px;font-weight:700;text-decoration:none}.website-brand img{width:36px;height:36px;object-fit:contain}.website-header nav{display:flex;align-items:center;flex-wrap:wrap;gap:24px}.website-header nav a{text-decoration:none}.website-menu-toggle{display:none;background:transparent;color:inherit;border:1px solid currentColor;border-radius:8px;padding:10px 16px;min-height:44px}
.website-footer{padding:40px 24px;text-align:center;border-top:1px solid color-mix(in srgb,currentColor 16%,transparent)}.footer-columns{display:flex;justify-content:space-around;flex-wrap:wrap;gap:32px;max-width:1160px;margin:auto auto 24px;text-align:left}.footer-columns h2{font-size:1em;letter-spacing:0;text-transform:none;opacity:1}.footer-columns a{display:block;margin-block:10px}.footer-social{display:flex;flex-wrap:wrap;justify-content:center;gap:20px;margin-bottom:20px}.personal-component{margin:auto}.site-section:has(.personal-component){background:none}
.site-page :focus-visible,.website-header :focus-visible,.website-footer :focus-visible{outline:2px solid currentColor;outline-offset:4px}
@media(max-width:760px){.component-grid,.gallery[style]{grid-template-columns:repeat(min(var(--columns,2),2),minmax(0,1fr))}.layout-split .hero-content,.layout-image-left .hero-content{grid-template-columns:1fr}.layout-image-left .hero-content>img{order:0}.website-header{flex-wrap:wrap;padding:16px 20px}.website-menu-toggle{display:block}.website-header nav{display:none;width:100%;flex-direction:column;align-items:flex-start;gap:0}.website-header nav.open{display:flex}.website-header nav a{padding:12px 0;width:100%}.site-page{padding:24px 14px}.site-section{padding:24px 18px}}
@media(max-width:440px){.component-grid,.gallery[style]{grid-template-columns:1fr}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
`;
export const siteScript = `
// Accessible navigation and gallery enlargement; no framework or builder connection.
document.addEventListener('loadedmetadata',function(event){if(event.target.matches('audio[data-volume]'))event.target.volume=Number(event.target.dataset.volume)},true);
document.addEventListener('click', function(event) {
  const menu = event.target.closest('.website-menu-toggle');
  if (menu) {const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));document.getElementById(menu.getAttribute('aria-controls'))?.classList.toggle('open',open);}
  const image = event.target.closest('[data-enlarge]');
  if (image) {
    const modal=document.createElement('dialog');modal.className='media-lightbox';modal.setAttribute('aria-label','Enlarged image');
    const close=document.createElement('button');close.textContent='Close image';close.addEventListener('click',()=>modal.close());
    const img=document.createElement('img');img.src=image.dataset.enlarge;img.alt=image.querySelector('img')?.alt||'Enlarged image';
    modal.append(close,img);document.body.append(modal);modal.addEventListener('close',()=>{modal.remove();image.focus()},{once:true});modal.showModal();
  }
});
document.addEventListener('keydown',function(event){if(event.key==='Escape'){const menu=document.querySelector('.website-menu-toggle[aria-expanded="true"]');if(menu){menu.setAttribute('aria-expanded','false');document.getElementById(menu.getAttribute('aria-controls'))?.classList.remove('open');menu.focus();}}});
`;
