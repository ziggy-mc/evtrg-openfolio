import { renderComponent, sectionAnchor } from './components.js';
import { projectForPage } from './projects.js';
import { siteCss, siteScript, renderNavigation, renderSiteFooter } from './site.js';
import { websiteMetadata } from './metadata.js';
import { viewportScript } from './viewport.js';
import { type Project, safeUrl } from './schema.js';
import { colorWithAlpha } from './colors.js';
import { type ButtonStyle, defaultButtonStyle, siteButtonDefaults } from './customization.js';
import { previewBridge } from './preview-bridge.js';
import { siteEffects } from './site-effects.js';
export const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const rgba = colorWithAlpha;
export function renderProject(
  original: Project,
  assetUrls: Record<string, string>,
  preview = false,
  nonce?: string,
  editor?: { channel: string; selected?: string; editing?: boolean },
  pageId?: string,
  anchor?: string,
) {
  const project = projectForPage(original, pageId);
  const isSite = !!original.config.pages;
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
  const metadata = websiteMetadata(project, assetUrls);
  const e = escapeHtml;
  const asset = (id: string | undefined) =>
    id && !project.deletedAssetIds?.includes(id) ? assetUrls[id] : undefined;
  const mark = (id: string) => (preview ? ` data-edit="${e(id)}" data-key="${e(id)}"` : '');
  const missing =
    '<div class="missing" role="img" aria-label="Asset unavailable on this device">◇ Asset unavailable on this device</div>';
  const img = (id: string | undefined, alt: string, cls = '') =>
    asset(id)
      ? `<img class="${cls}" src="${e(asset(id)!)}" alt="${e(alt)}" loading="lazy">`
      : id
        ? missing
        : '<div class="image-placeholder">Add your image</div>';
  const link = (url: string, label: string, cls = '') =>
    `<a class="${cls}" href="${e(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  const arrowIcon =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" focusable="false"><path d="M7 17 17 7M7 7h10v10"/></svg>';
  function button(
    url: string,
    label: string,
    icon: string,
    description: string,
    style: ButtonStyle | undefined,
    key: string,
  ) {
    const v = {
      ...defaultButtonStyle,
      ...siteButtonDefaults(project.config),
      background: rgba(t.accent, 0.05),
      color: t.color,
      borderColor: rgba(t.accent, 0.2),
      radius: Math.min(l.radius, 16),
      ...style,
    };
    if (/^(?:#|[a-z][a-z0-9-]*\.html(?:#|$))/i.test(url) && style?.newTab === undefined)
      v.newTab = false;
    const inline = `background:${v.background};color:${v.color};border:${v.borderWidth}px solid ${v.borderColor};opacity:${v.opacity};border-radius:${v.radius}px;width:${v.iconOnly ? 'auto' : v.width + '%'};min-height:${v.height}px;padding:${v.paddingY}px ${v.paddingX}px;justify-content:${{ left: 'flex-start', center: 'center', right: 'flex-end' }[v.align]};box-shadow:0 ${v.shadow / 6}px ${v.shadow}px #0004,0 0 ${v.glow}px ${rgba(v.background, 0.6)};animation-duration:${a.duration}s;animation-delay:${a.delay}s;`;
    return `<a${mark(key)} class="link-button styled-button hover-${v.hover} entrance-${v.entrance}${v.iconOnly ? ' icon-only' : ''}" href="${e(safeUrl(url))}"${v.newTab ? ' target="_blank" rel="noopener noreferrer"' : ''} aria-label="${e(label)}" style="${e(inline)}"><span class="link-icon" aria-hidden="true">${icon === '↗' ? arrowIcon : e(icon)}</span>${v.iconOnly ? '' : `<span><strong>${e(label)}</strong>${description ? `<small>${e(description)}</small>` : ''}</span><span class="arrow" aria-hidden="true">${arrowIcon}</span>`}</a>`;
  }
  const fonts = {
    sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
    mono: 'ui-monospace, "Cascadia Code", monospace',
  };
  const bg =
    b.type === 'gradient'
      ? `linear-gradient(${b.angle ?? 135}deg,${b.stops?.map((stop) => `${stop.color} ${stop.position}%`).join(',') || `${b.color},${b.color2},${b.color}`})`
      : b.color;
  const fontSource = asset(t.fontAsset);
  const cssFontSource =
    !preview && fontSource?.startsWith('assets/') ? `../${fontSource}` : fontSource;
  const css = `${t.fontAsset && asset(t.fontAsset) ? `@font-face{font-family:uploaded;src:url("${e(cssFontSource!)}");font-display:swap}` : ''}
*{box-sizing:border-box}html{min-height:100%;overflow-x:clip;background:${b.color}}body{margin:0;min-height:100vh;min-height:100dvh;color:${t.color};font:${t.size}px/1.65 ${t.fontAsset && asset(t.fontAsset) ? 'uploaded' : fonts[t.font]};overflow-wrap:anywhere}#site-root{position:relative;isolation:isolate;min-height:100vh;min-height:100dvh}.background{position:${b.attachment === 'scroll' ? 'absolute' : 'fixed'};top:-${b.blur}px;left:-${b.blur}px;right:-${b.blur}px;height:calc(${b.attachment === 'scroll' ? 'var(--content-height,100%)' : 'max(100lvh,var(--viewport-cover,100vh))'} + ${b.blur * 2}px);min-height:calc(100vh + ${b.blur * 2}px);z-index:0;pointer-events:none;background:${bg};background-size:200% 200%;${a.gradient ? 'animation:gradient 12s ease infinite;' : ''}filter:blur(${b.blur}px)}.background img,.background video{width:100%;height:100%;object-fit:${b.fit === 'stretch' ? 'fill' : b.fit || 'cover'};object-position:${b.position}}.overlay{position:${b.attachment === 'scroll' ? 'absolute' : 'fixed'};inset:0;z-index:1;pointer-events:none;background:${rgba(b.overlay, b.opacity)}}.stage{position:relative;z-index:3;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;justify-content:${{ top: 'flex-start', center: 'center', bottom: 'flex-end' }[l.position]};align-items:center;padding:36px 16px;gap:20px}.profile-card{width:100%;max-width:${l.width}px;padding:${l.padding}px;border-radius:${l.radius}px;background:${rgba(l.cardColor, l.cardOpacity)};backdrop-filter:blur(${l.glass}px);border:${l.borderWidth}px solid ${l.border};box-shadow:0 18px ${l.shadow * 2}px ${rgba('#000000', l.shadow / 400)},0 0 ${l.glow}px ${rgba(t.accent, 0.35)};text-align:${l.align};position:relative;${a.border ? 'animation:borderPulse 3s ease-in-out infinite;' : ''}}.banner{width:calc(100% + ${l.padding * 2}px);max-height:180px;object-fit:cover;margin:-${l.padding}px -${l.padding}px 24px;border-radius:${l.radius}px ${l.radius}px 0 0}.avatar{width:${p.avatarSize}px;height:${p.avatarSize}px;object-fit:cover;border-radius:${p.shape === 'circle' ? '50%' : p.shape === 'rounded' ? '22%' : '0'};border:3px solid ${l.border};box-shadow:0 4px 24px ${rgba(t.accent, 0.15)}}.avatar-fallback{display:inline-grid;place-items:center;background:${rgba(t.accent, 0.13)};color:${t.accent};font-size:${p.avatarSize / 2.5}px;font-weight:600}.name{font-size:2.05em;letter-spacing:-.045em;margin:14px 0 2px;line-height:1.2;${a.text ? 'animation:textPulse 4s ease-in-out infinite;' : ''}}.pronouns,.info{font-size:.8em;opacity:.65;margin:5px 0}.bio{white-space:pre-line;margin:18px 0}.status{display:inline-flex;align-items:center;gap:7px;font-size:.72em;margin:8px 0}.status:before{content:'';width:6px;height:6px;border-radius:50%;background:${t.accent}}.badges{font-size:.68em;text-transform:uppercase;letter-spacing:.08em;color:${t.accent};margin:14px 0}h2{font-size:.7em;text-transform:uppercase;letter-spacing:.14em;font-weight:600;margin:0 0 14px;opacity:.65}h3{font-size:1em}p{margin:0 0 12px}.sections{display:grid;gap:${l.gap}px;margin-top:${l.gap + 8}px}section>img,.gallery img,.portfolio img{width:100%;border-radius:${Math.min(l.radius, 16)}px}.link-list{display:grid;gap:${Math.max(6, l.gap / 2)}px}.link-button{display:flex;align-items:center;text-align:left;gap:12px;border:1px solid ${rgba(t.accent, 0.17)};border-radius:${Math.min(l.radius, 16)}px;padding:14px 17px;background:${rgba(t.accent, 0.045)};text-decoration:none;color:inherit;transition:transform .2s,background .2s}.link-button strong{font-size:.85em;font-weight:600}.link-button small{display:block;font-size:.7em;opacity:.6}.arrow{margin-left:auto}.link-icon{font-size:1.3em;min-width:26px;text-align:center}a{color:${t.accent}}${a.hover ? '.link-button:hover{transform:translateY(-3px);background:' + rgba(t.accent, 0.12) + '}' : ''}hr{border:0;border-top:1px solid ${rgba(t.accent, 0.2)};width:100%}.gallery,.portfolio{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}figure{margin:0}figcaption{font-size:.8em}.skills{display:flex;justify-content:${{ left: 'flex-start', center: 'center', right: 'flex-end' }[l.align]};gap:8px;flex-wrap:wrap}.skills span,.custom-card{border:1px solid ${rgba(t.accent, 0.2)};border-radius:12px;padding:10px 15px;background:${rgba(t.accent, 0.05)}}iframe{width:100%;min-height:200px;border:0;border-radius:12px}audio{width:100%}.missing{font-size:.75em;border:1px dashed currentColor;opacity:.6;border-radius:12px;padding:20px}.footer{font-size:${f.size}px;color:${f.color};text-align:center}.footer a{color:inherit;text-decoration:none}.entrance{position:fixed;inset:0;z-index:10;display:grid;place-items:center;background:${b.color};cursor:pointer;border:0;color:${t.color};font:inherit}.entrance span{padding:20px 30px;border:1px solid currentColor;border-radius:50px}.particles{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:2}.particle{position:absolute;bottom:-20px;width:4px;height:4px;background:${rgba(t.accent, 0.3)};border-radius:50%;animation:particle 12s linear infinite}.motion{animation:${a.type === 'typing' ? 'none' : a.type} ${a.duration}s ${a.easing} ${a.delay}s ${['float', 'pulse', 'rotate', 'shimmer'].includes(a.type) ? 'infinite ' + (a.direction || 'alternate') : 'both'}}${a.stagger ? `section{animation:fade ${a.duration}s ${a.easing} both;animation-delay:calc(${a.delay}s + var(--i)*.1s)}` : ''}@keyframes fade{from{opacity:0}to{opacity:1}}@keyframes slide{from{opacity:0;transform:translateY(${a.intensity}px)}to{opacity:1;transform:translateY(0)}}@keyframes scale{from{opacity:0;transform:scale(${1 - a.intensity / 150})}to{opacity:1;transform:scale(1)}}@keyframes float{from{transform:translateY(0)}to{transform:translateY(-${a.intensity / 3}px)}}@keyframes particle{to{transform:translateY(-110vh) rotate(180deg)}}@keyframes gradient{50%{background-position:100% 100%}}@keyframes textPulse{50%{opacity:.6}}@keyframes borderPulse{50%{border-color:${t.accent}}}@media(max-width:600px){.stage{padding:20px 12px}.profile-card{max-width:${l.mobileWidth}px;padding:${Math.min(l.padding, 26)}px}.banner{width:calc(100% + ${Math.min(l.padding, 26) * 2}px);margin:-${Math.min(l.padding, 26)}px -${Math.min(l.padding, 26)}px 20px}.name{font-size:1.85em}}@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
${expandedCss(project, preview)}
${p.avatarGlow !== undefined || p.avatarBorderWidth !== undefined ? `.avatar-crop,.avatar-fallback{box-shadow:0 0 ${p.avatarGlow || 0}px ${p.avatarBorderColor || t.accent};border:${p.avatarBorderWidth || 0}px solid ${p.avatarBorderColor || t.accent}}` : ''}
${siteCss}
${isSite ? `.site-page{padding-block:${l.margin ?? 36}px;gap:${l.gap}px;${l.columns === 'portfolio' ? 'grid-template-columns:repeat(2,minmax(0,1fr));' : ''}}.site-section{padding:${l.padding}px;border-radius:${l.radius}px;background:${rgba(l.cardColor, l.cardOpacity)};border:${l.borderWidth}px solid ${l.border};box-shadow:0 8px ${l.shadow}px #0003,0 0 ${l.glow}px ${rgba(t.accent, 0.3)};backdrop-filter:blur(${l.glass}px)}@media(max-width:760px){.site-page{max-width:${l.mobileWidth}px;grid-template-columns:1fr}.site-section{padding:${Math.min(l.padding, 26)}px}}` : ''}
/* Your custom CSS */
${code.css}`;
  const reporter = preview
    ? `window.addEventListener('error',function(e){parent.postMessage({type:'openfolio-preview-error',message:e.message},'*')});\n`
    : '';
  const js = `// Viewport and motion helpers\n${viewportScript}\n${siteEffects}\n${siteScript}\n// Your custom JavaScript\n${code.js}`;
  const effects = project.config.effects || {
    particles: a.particles ? 'float' : 'none',
    count: 18,
    speed: 1,
    cursor: false,
    parallax: false,
    tilt: false,
  };
  const profileContent = `<!-- Personal profile -->
<header${mark('profile')}>${p.avatar ? `<div class="avatar-crop"${mark('avatar')}>${img(p.avatar, p.name, 'avatar')}</div>` : `<div class="avatar avatar-fallback"${mark('avatar')}>${e(p.name.slice(0, 1))}</div>`}<h1 class="name"${mark('name')}>${e(p.name)}</h1>${p.pronouns ? `<p class="pronouns">${e(p.pronouns)}</p>` : ''}${p.status ? `<div class="status">${e(p.status)}</div>` : ''}<p class="bio">${e(p.bio)}</p>${p.info ? `<p class="info">${e(p.info)}</p>` : ''}${p.badges ? `<p class="badges">${e(p.badges)}</p>` : ''}</header>`;
  const legacyContent = `<div class="background"${mark('background')}>${b.type === 'image' && asset(b.assetId) ? `<img alt="" src="${e(asset(b.assetId)!)}">` : b.type === 'video' && asset(b.assetId) ? `<video autoplay muted loop playsinline src="${e(asset(b.assetId)!)}"></video>` : ''}</div><div class="overlay"></div>${effects.particles !== 'none' ? `<div class="particles ${effects.particles}" aria-hidden="true">${Array.from({ length: effects.count }, (_, i) => `<i class="particle" style="left:${(i * 37) % 100}%;${effects.particles === 'stars' ? `top:${(i * 23) % 100}%;` : ''}animation-delay:-${i * 0.8}s;animation-duration:${(9 + (i % 7)) / effects.speed}s"></i>`).join('')}</div>` : ''}${effects.cursor ? '<div class="cursor-glow"></div>' : ''}${entrance.enabled ? `<button class="entrance"><span>${e(entrance.text)}</span></button>` : ''}<main class="stage" data-effects="${e(JSON.stringify(effects))}"${mark('background')}><!-- Profile card -->
<div class="card-interaction"${mark('layout')}><div class="profile-card motion">${p.banner ? img(p.banner, 'Profile banner', 'banner') : ''}${profileContent}<div class="sections">${project.config.sections
    .filter((s) => s.visible)
    .map(
      (s, i) =>
        `<section${mark(s.id)} style="--i:${i}">${renderComponent(s, { e, img, asset, link, button, missing, profile: profileContent, pages: original.config.pages })}</section>`,
    )
    .join(
      '',
    )}</div>${preview && nonce ? code.html.replace(/<script\b/gi, `<script nonce="${e(nonce)}"`) : code.html}</div></div>${
    f.visible
      ? `<!-- Website footer -->
<footer class="footer"${mark('footer')}>${f.url ? link(f.url, e(f.text)) : e(f.text)}</footer>`
      : ''
  }</main>`;
  const pageContent = project.config.sections
    .filter((s) => s.visible)
    .map((s, index) => {
      const o = s.options;
      const background = asset(o?.backgroundAsset);
      return `<section id="${sectionAnchor(s, index)}"${mark(s.id)} class="site-section component-${s.type} layout-${o?.layout || 'centered'}" style="text-align:${o?.align || l.align};${o?.padding !== undefined ? `padding:${o.padding}px;` : ''}${background ? `background-image:linear-gradient(#0008,#0008),url(&quot;${e(background)}&quot;);background-size:cover;` : ''}"><!-- ${s.type} section -->${renderComponent(s, { e, img, asset, link, button, missing, profile: profileContent, pages: original.config.pages })}</section>`;
    })
    .join('\n');
  const prefix = legacyContent.slice(0, legacyContent.indexOf('<main'));
  const content = isSite
    ? `${prefix}${renderNavigation(original, assetUrls, preview)}<main class="site-page"${preview ? ` data-page-file="${e(project.config.pages?.find((p) => p.id === pageId)?.slug || 'index')}.html"` : ''} data-effects="${e(JSON.stringify(effects))}" style="--page-width:${l.width}px"><!-- Page content -->${pageContent}${preview && nonce ? code.html.replace(/<script\b/gi, `<script nonce="${e(nonce)}"`) : code.html}</main>${renderSiteFooter(original, assetUrls, preview)}`
    : legacyContent;
  const pageBridge = preview
    ? `(()=>{let pending=${JSON.stringify(anchor || '')},file='';const scroll=()=>{if(!pending)return;const page=document.querySelector('.site-page');if(file&&page?.dataset.pageFile!==file)return;const node=document.getElementById(pending);if(node){node.scrollIntoView();pending=''}};new MutationObserver(scroll).observe(document.getElementById('site-root'),{childList:true,subtree:true,attributes:true});requestAnimationFrame(scroll);document.addEventListener('click',function(event){const a=event.target.closest?.('a');if(!a)return;const href=a.getAttribute('href')||'',filename=href.split('#')[0];if(a.dataset.pageId||/^[a-z][a-z0-9-]*\\.html$/.test(filename)){event.preventDefault();pending=href.split('#')[1]||'';file=filename;parent.postMessage({type:'openfolio-preview-page',pageId:a.dataset.pageId,filename,anchor:pending,channel:${JSON.stringify(editor?.channel || '')}},'*');scroll()}})})();`
    : '';
  const csp = preview
    ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data: blob:; frame-src https://www.youtube-nocookie.com https://open.spotify.com; connect-src 'none'; form-action 'none'; base-uri 'none'">`
    : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">${metadata.head}${csp}${preview ? `<style id="site-style">${css.replace(/<\/style/gi, '<\\/style')}</style>` : '<link rel="stylesheet" href="css/style.css">'}</head><body><div id="site-root">${content}</div>${preview ? `<script${nonce ? ` nonce="${e(nonce)}"` : ''}>${reporter}${pageBridge}${editor ? previewBridge(editor.channel) : ''}</script><script${nonce ? ` nonce="${e(nonce)}"` : ''}>${js.replace(/<\/script/gi, '<\\/script')}</script>` : '<script src="js/script.js"></script>'}</body></html>`;
  return { html, css, js, body: content, head: metadata.head };
}
function expandedCss(project: Project, preview: boolean) {
  const { profile: p, layout: l, typography: t, background: b, animation: a } = project.config;
  return `${a.border ? `.profile-card:before{content:'';position:absolute;inset:-1px;border:${Math.max(1, l.borderWidth)}px solid ${t.accent};border-radius:inherit;pointer-events:none;animation:borderReveal ${3 / (a.speed || 1)}s ease-in-out infinite}@keyframes borderReveal{50%{opacity:.15;box-shadow:0 0 18px ${rgba(t.accent, 0.3)}}}` : ''}body{font-weight:${t.weight ?? 400};line-height:${t.lineHeight ?? 1.65};letter-spacing:${t.letterSpacing ?? 0}px;text-shadow:0 2px ${t.shadow ?? 0}px #0004}.background img,.background video{object-position:${b.x ?? 50}% ${b.y ?? { top: 0, center: 50, bottom: 100 }[b.position]}%}.stage{padding:${l.margin ?? 36}px 16px}.card-interaction{width:100%;max-width:${l.width}px;transform:perspective(1000px) translateY(var(--parallax,0px)) rotateX(var(--tilt-x,0deg)) rotateY(var(--tilt-y,0deg));transition:transform .12s ease-out;transform-style:preserve-3d}.profile-card{max-width:100%;height:${l.height ? l.height + 'px' : 'auto'};overflow:${l.height ? 'auto' : 'visible'}}.avatar-crop{width:${p.avatarSize}px;height:${p.avatarSize}px;overflow:hidden;border-radius:${p.shape === 'circle' ? '50%' : p.shape === 'rounded' ? '22%' : '0'};display:inline-block;vertical-align:middle}.avatar-crop .avatar{width:100%;height:100%;object-position:${p.avatarX ?? 50}% ${p.avatarY ?? 50}%;transform:scale(${p.avatarZoom ?? 1});border:0}.avatar-crop,.avatar-fallback{${p.avatarAlign === 'left' ? 'display:block;margin-right:auto' : p.avatarAlign === 'right' ? 'display:block;margin-left:auto' : ''}}.name{${t.gradient ? `background:linear-gradient(90deg,${t.accent},${t.gradientColor || t.color});background-size:200% auto;background-clip:text;-webkit-background-clip:text;color:transparent;animation:gradient ${8 / (a.speed || 1)}s linear infinite;` : ''}}.image-placeholder{min-height:150px;display:grid;place-items:center;border:1px dashed currentColor;opacity:.3;border-radius:12px;font-size:.8em;background:linear-gradient(135deg,#8882,#8880)}.gallery img{aspect-ratio:4/3;object-fit:cover}.gallery .image-placeholder{aspect-ratio:4/3}.sections{${l.columns === 'portfolio' ? 'grid-template-columns:repeat(2,minmax(0,1fr));text-align:left;' : ''}}.link-list{display:flex;flex-wrap:wrap;gap:${Math.max(6, l.gap / 2)}px}.styled-button{position:relative;overflow:hidden;flex-shrink:0;text-align:inherit}.styled-button.icon-only{display:inline-flex;aspect-ratio:1;padding:14px!important}.icon-only .link-icon{min-width:22px}.styled-button.hover-none:hover{transform:none}.hover-lift:hover{transform:translateY(-4px)}.hover-scale:hover{transform:scale(1.035)}.hover-glow:hover{filter:brightness(1.2);box-shadow:0 0 24px currentColor!important}.hover-shimmer:after{content:'';position:absolute;inset:0;background:linear-gradient(100deg,transparent,#fff3,transparent);transform:translateX(-110%);transition:transform .5s}.hover-shimmer:hover:after{transform:translateX(110%)}.motion{animation-duration:${a.duration / (a.speed || 1)}s}.entrance-fade{animation-name:fade;animation-fill-mode:both}.entrance-slide{animation-name:slide;animation-fill-mode:both}.entrance-scale{animation-name:scale;animation-fill-mode:both}.entrance-blur{animation-name:blur;animation-fill-mode:both}.entrance-pulse{animation:pulse 3s infinite}.entrance-float{animation:float 3s infinite alternate}.entrance-rotate{animation:rotate 12s linear infinite}.entrance-shimmer{animation:shimmer 3s infinite}.entrance-typing{animation:typing 2s steps(30) both}@keyframes blur{from{opacity:0;filter:blur(${a.intensity / 2}px);transform:translateY(8px)}to{opacity:1;filter:blur(0);transform:none}}@keyframes pulse{50%{transform:scale(1.02);opacity:.82}}@keyframes rotate{to{transform:rotate(360deg)}}@keyframes shimmer{50%{filter:brightness(1.35)}}@keyframes typing{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0)}}.name{${a.type === 'typing' ? `animation:typing ${a.duration}s steps(35) ${a.delay}s both;` : ''}}.stars .particle{animation-name:twinkle}.fall .particle{bottom:auto;top:-20px;animation-name:fall}.cursor-glow{position:fixed;inset:0;pointer-events:none;z-index:2;background:radial-gradient(300px circle at var(--cursor-x,50%) var(--cursor-y,50%),${rgba(t.accent, 0.13)},transparent 80%)}@keyframes twinkle{50%{opacity:.1;transform:scale(.4)}}@keyframes fall{to{transform:translate(30px,110vh)}}@media(max-width:600px){.sections{grid-template-columns:1fr}.card-interaction{max-width:${l.mobileWidth}px}.stage{padding:${Math.min(l.margin ?? 20, 30)}px 12px}}@media(prefers-reduced-motion:reduce){.card-interaction{transform:none!important}.cursor-glow,.particles{display:none!important}}${preview ? `.editor-interactive [data-edit]{cursor:pointer}.editor-interactive [data-edit]:hover{outline:1px dashed #a78bfa99;outline-offset:4px}.editor-selected{outline:2px solid #a78bfa!important;outline-offset:4px}` : ''}`;
}
