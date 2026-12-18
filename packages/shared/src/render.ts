import { type Project, type Section, safeUrl } from './schema.js';
export const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const rgba = (c: string, a: number) =>
  `rgba(${parseInt(c.slice(1, 3), 16)},${parseInt(c.slice(3, 5), 16)},${parseInt(c.slice(5, 7), 16)},${a})`;
export function renderProject(
  project: Project,
  assetUrls: Record<string, string>,
  preview = false,
  nonce?: string,
) {
  const {
    profile: p,
    background: b,
    layout: l,
    typography: t,
    animation: a,
    footer: f,
    code,
    entrance,
  } = project.config;
  const e = escapeHtml;
  const asset = (id: string | undefined) => (id ? assetUrls[id] : undefined);
  const missing =
    '<div class="missing" role="img" aria-label="Asset unavailable on this device">◇ Asset unavailable on this device</div>';
  const img = (id: string | undefined, alt: string, cls = '') =>
    asset(id)
      ? `<img class="${cls}" src="${e(asset(id)!)}" alt="${e(alt)}" loading="lazy">`
      : missing;
  const link = (url: string, label: string, cls = '') =>
    `<a class="${cls}" href="${e(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  function section(s: Section): string {
    const heading = s.title ? `<h2>${e(s.title)}</h2>` : '';
    const body = s.body ? `<p>${e(s.body).replace(/\n/g, '<br>')}</p>` : '';
    switch (s.type) {
      case 'divider':
        return '<hr>';
      case 'image':
        return `${heading}${img(s.assetId, s.body)}${body}`;
      case 'button':
        return link(s.url, `${e(s.title || 'Open link')} <span>↗</span>`, 'link-button');
      case 'links':
        return `${heading}<div class="link-list">${s.items.map((i) => link(i.url, `<span class="link-icon">${e(i.icon)}</span><span><strong>${e(i.label)}</strong>${i.description ? `<small>${e(i.description)}</small>` : ''}</span><span class="arrow">↗</span>`, 'link-button')).join('')}</div>`;
      case 'gallery':
        return `${heading}<div class="gallery">${s.items.map((i) => `<figure>${img(i.assetId, i.label)}<figcaption>${e(i.label)}</figcaption></figure>`).join('')}</div>`;
      case 'portfolio':
        return `${heading}<div class="portfolio">${s.items.map((i) => `<article>${i.assetId ? img(i.assetId, i.label) : ''}<h3>${link(i.url, e(i.label))}</h3><p>${e(i.description)}</p></article>`).join('')}</div>`;
      case 'skills':
        return `${heading}<div class="skills">${s.items.map((i) => `<span>${e(i.label)}</span>`).join('')}</div>`;
      case 'contact':
        return `${heading}${body}${link(s.url, e(s.url.replace(/^(mailto:|tel:)/, '')), 'contact')}`;
      case 'embed': {
        let src = '';
        try {
          const u = new URL(s.url);
          if (['www.youtube.com', 'youtube.com', 'youtu.be'].includes(u.hostname)) {
            const id =
              u.hostname === 'youtu.be'
                ? u.pathname.slice(1)
                : u.searchParams.get('v') || u.pathname.split('/').pop();
            if (id && /^[\w-]{11}$/.test(id)) src = `https://www.youtube-nocookie.com/embed/${id}`;
          }
          if (
            u.hostname === 'open.spotify.com' &&
            /^\/(track|album|playlist)\/[a-zA-Z0-9]+$/.test(u.pathname)
          )
            src = `https://open.spotify.com/embed${u.pathname}`;
        } catch {
          /* validated below */
        }
        return `${heading}${src ? `<iframe title="${e(s.title || 'Embedded media')}" src="${e(src)}" loading="lazy" allow="fullscreen; encrypted-media" referrerpolicy="no-referrer"></iframe>` : '<p>Use a YouTube video or Spotify track, album, or playlist URL.</p>'}`;
      }
      case 'audio':
        return `${heading}${asset(s.assetId) ? `<audio controls preload="none" src="${e(asset(s.assetId)!)}"></audio>` : missing}${body}`;
      case 'card':
        return `<div class="custom-card">${heading}${body}${s.url ? link(s.url, 'Learn more ↗') : ''}</div>`;
      default:
        return heading + body;
    }
  }
  const fonts = {
    sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
    mono: 'ui-monospace, "Cascadia Code", monospace',
  };
  const bg =
    b.type === 'gradient' ? `linear-gradient(135deg,${b.color},${b.color2},${b.color})` : b.color;
  const fontSource = asset(t.fontAsset);
  const cssFontSource =
    !preview && fontSource?.startsWith('assets/') ? `../${fontSource}` : fontSource;
  const css = `${t.fontAsset && asset(t.fontAsset) ? `@font-face{font-family:uploaded;src:url("${e(cssFontSource!)}");font-display:swap}` : ''}
*{box-sizing:border-box}html{min-height:100%;background:${b.color}}body{margin:0;min-height:100vh;min-height:100dvh;color:${t.color};font:${t.size}px/1.65 ${t.fontAsset && asset(t.fontAsset) ? 'uploaded' : fonts[t.font]};overflow-wrap:anywhere}.background{position:fixed;inset:-${b.blur}px;z-index:-2;background:${bg};background-size:200% 200%;${a.gradient ? 'animation:gradient 12s ease infinite;' : ''}filter:blur(${b.blur}px)}.background img,.background video{width:100%;height:100%;object-fit:cover;object-position:${b.position}}.overlay{position:fixed;inset:0;z-index:-1;background:${rgba(b.overlay, b.opacity)}}.stage{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;justify-content:${{ top: 'flex-start', center: 'center', bottom: 'flex-end' }[l.position]};align-items:center;padding:36px 16px;gap:20px}.profile-card{width:100%;max-width:${l.width}px;padding:${l.padding}px;border-radius:${l.radius}px;background:${rgba(l.cardColor, l.cardOpacity)};backdrop-filter:blur(${l.glass}px);border:${l.borderWidth}px solid ${l.border};box-shadow:0 18px ${l.shadow * 2}px ${rgba('#000000', l.shadow / 400)},0 0 ${l.glow}px ${rgba(t.accent, 0.35)};text-align:${l.align};position:relative;${a.border ? 'animation:borderPulse 3s ease-in-out infinite;' : ''}}.banner{width:calc(100% + ${l.padding * 2}px);max-height:180px;object-fit:cover;margin:-${l.padding}px -${l.padding}px 24px;border-radius:${l.radius}px ${l.radius}px 0 0}.avatar{width:${p.avatarSize}px;height:${p.avatarSize}px;object-fit:cover;border-radius:${p.shape === 'circle' ? '50%' : p.shape === 'rounded' ? '22%' : '0'};border:3px solid ${l.border};box-shadow:0 4px 24px ${rgba(t.accent, 0.15)}}.avatar-fallback{display:inline-grid;place-items:center;background:${rgba(t.accent, 0.13)};color:${t.accent};font-size:${p.avatarSize / 2.5}px;font-weight:600}.name{font-size:2.05em;letter-spacing:-.045em;margin:14px 0 2px;line-height:1.2;${a.text ? 'animation:textPulse 4s ease-in-out infinite;' : ''}}.pronouns,.info{font-size:.8em;opacity:.65;margin:5px 0}.bio{white-space:pre-line;margin:18px 0}.status{display:inline-flex;align-items:center;gap:7px;font-size:.72em;margin:8px 0}.status:before{content:'';width:6px;height:6px;border-radius:50%;background:${t.accent}}.badges{font-size:.68em;text-transform:uppercase;letter-spacing:.08em;color:${t.accent};margin:14px 0}h2{font-size:.7em;text-transform:uppercase;letter-spacing:.14em;font-weight:600;margin:0 0 14px;opacity:.65}h3{font-size:1em}p{margin:0 0 12px}.sections{display:grid;gap:${l.gap}px;margin-top:${l.gap + 8}px}section>img,.gallery img,.portfolio img{width:100%;border-radius:${Math.min(l.radius, 16)}px}.link-list{display:grid;gap:${Math.max(6, l.gap / 2)}px}.link-button{display:flex;align-items:center;text-align:left;gap:12px;border:1px solid ${rgba(t.accent, 0.17)};border-radius:${Math.min(l.radius, 16)}px;padding:14px 17px;background:${rgba(t.accent, 0.045)};text-decoration:none;color:inherit;transition:transform .2s,background .2s}.link-button strong{font-size:.85em;font-weight:600}.link-button small{display:block;font-size:.7em;opacity:.6}.arrow{margin-left:auto}.link-icon{font-size:1.3em;min-width:26px;text-align:center}a{color:${t.accent}}${a.hover ? '.link-button:hover{transform:translateY(-3px);background:' + rgba(t.accent, 0.12) + '}' : ''}hr{border:0;border-top:1px solid ${rgba(t.accent, 0.2)};width:100%}.gallery,.portfolio{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}figure{margin:0}figcaption{font-size:.8em}.skills{display:flex;justify-content:${{ left: 'flex-start', center: 'center', right: 'flex-end' }[l.align]};gap:8px;flex-wrap:wrap}.skills span,.custom-card{border:1px solid ${rgba(t.accent, 0.2)};border-radius:12px;padding:10px 15px;background:${rgba(t.accent, 0.05)}}iframe{width:100%;min-height:200px;border:0;border-radius:12px}audio{width:100%}.missing{font-size:.75em;border:1px dashed currentColor;opacity:.6;border-radius:12px;padding:20px}.footer{font-size:${f.size}px;color:${f.color};text-align:center}.footer a{color:inherit;text-decoration:none}.entrance{position:fixed;inset:0;z-index:10;display:grid;place-items:center;background:${b.color};cursor:pointer;border:0;color:${t.color};font:inherit}.entrance span{padding:20px 30px;border:1px solid currentColor;border-radius:50px}.particles{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:-1}.particle{position:absolute;bottom:-20px;width:4px;height:4px;background:${rgba(t.accent, 0.3)};border-radius:50%;animation:particle 12s linear infinite}.motion{animation:${{ none: 'none', fade: 'fade', slide: 'slide', scale: 'scale', float: 'float' }[a.type]} ${a.duration}s ${a.easing} ${a.delay}s ${a.type === 'float' ? 'infinite alternate' : 'both'}}${a.stagger ? `section{animation:fade ${a.duration}s ${a.easing} both;animation-delay:calc(${a.delay}s + var(--i)*.1s)}` : ''}@keyframes fade{from{opacity:0}to{opacity:1}}@keyframes slide{from{opacity:0;transform:translateY(${a.intensity}px)}to{opacity:1;transform:translateY(0)}}@keyframes scale{from{opacity:0;transform:scale(${1 - a.intensity / 150})}to{opacity:1;transform:scale(1)}}@keyframes float{from{transform:translateY(0)}to{transform:translateY(-${a.intensity / 3}px)}}@keyframes particle{to{transform:translateY(-110vh) rotate(180deg)}}@keyframes gradient{50%{background-position:100% 100%}}@keyframes textPulse{50%{opacity:.6}}@keyframes borderPulse{50%{border-color:${t.accent}}}@media(max-width:600px){.stage{padding:20px 12px}.profile-card{max-width:${l.mobileWidth}px;padding:${Math.min(l.padding, 26)}px}.banner{width:calc(100% + ${Math.min(l.padding, 26) * 2}px);margin:-${Math.min(l.padding, 26)}px -${Math.min(l.padding, 26)}px 20px}.name{font-size:1.85em}}@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
${code.css}`;
  const reporter = preview
    ? `window.addEventListener('error',function(e){parent.postMessage({type:'openfolio-preview-error',message:e.message},'*')});\n`
    : '';
  const js = `document.querySelector('.entrance')?.addEventListener('click',function(){this.remove()});\n${code.js}`;
  const content = `<div class="background">${b.type === 'image' && asset(b.assetId) ? `<img alt="" src="${e(asset(b.assetId)!)}">` : b.type === 'video' && asset(b.assetId) ? `<video autoplay muted loop playsinline src="${e(asset(b.assetId)!)}"></video>` : ''}</div><div class="overlay"></div>${a.particles ? `<div class="particles" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i class="particle" style="left:${(i * 37) % 100}%;animation-delay:-${i * 0.8}s;animation-duration:${9 + (i % 7)}s"></i>`).join('')}</div>` : ''}${entrance.enabled ? `<button class="entrance"><span>${e(entrance.text)}</span></button>` : ''}<main class="stage"><div class="profile-card motion">${p.banner ? img(p.banner, 'Profile banner', 'banner') : ''}<header>${p.avatar ? img(p.avatar, p.name, 'avatar') : `<div class="avatar avatar-fallback" aria-hidden="true">${e(p.name.slice(0, 1))}</div>`}<h1 class="name">${e(p.name)}</h1>${p.pronouns ? `<p class="pronouns">${e(p.pronouns)}</p>` : ''}${p.status ? `<div class="status">${e(p.status)}</div>` : ''}<p class="bio">${e(p.bio)}</p>${p.info ? `<p class="info">${e(p.info)}</p>` : ''}${p.badges ? `<p class="badges">${e(p.badges)}</p>` : ''}</header><div class="sections">${project.config.sections
    .filter((s) => s.visible)
    .map((s, i) => `<section style="--i:${i}">${section(s)}</section>`)
    .join(
      '',
    )}</div>${preview && nonce ? code.html.replace(/<script\b/gi, `<script nonce="${e(nonce)}"`) : code.html}</div>${f.visible ? `<footer class="footer">${f.url ? link(f.url, e(f.text)) : e(f.text)}</footer>` : ''}</main>`;
  const csp = preview
    ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data: blob:; frame-src https://www.youtube-nocookie.com https://open.spotify.com; connect-src 'none'; form-action 'none'; base-uri 'none'">`
    : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="description" content="${e(p.bio.slice(0, 300))}"><title>${e(p.name || project.title)}</title>${csp}${preview ? `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>` : '<link rel="stylesheet" href="css/style.css">'}</head><body>${content}${preview ? `<script${nonce ? ` nonce="${e(nonce)}"` : ''}>${reporter}</script><script${nonce ? ` nonce="${e(nonce)}"` : ''}>${js.replace(/<\/script/gi, '<\\/script')}</script>` : '<script src="js/script.js"></script>'}</body></html>`;
  return { html, css, js };
}
