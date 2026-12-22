// Local previews keep their opaque sandbox. Outbound navigation is requested
// from the containing application instead of granting popup access to site code.
export function previewNavigation(channel: string, anchor = '') {
  return `(()=>{const channel=${JSON.stringify(channel)};let pending=${JSON.stringify(anchor)},file='';
const fragment=value=>{try{return decodeURIComponent(value)}catch{return value}};
const scroll=()=>{if(!pending)return;const page=document.querySelector('.site-page');if(file&&page?.dataset.pageFile!==file)return;const node=document.getElementById(pending);if(node){node.scrollIntoView();pending=''}};
new MutationObserver(scroll).observe(document.getElementById('site-root'),{childList:true,subtree:true,attributes:true});requestAnimationFrame(scroll);
const navigate=event=>{if(!event.isTrusted||event.defaultPrevented||(event.type==='click'?event.button!==0:event.button!==1))return;
const a=event.target.closest?.('a[href]');if(!a||a.getAttribute('aria-disabled')==='true')return;
const href=(a.getAttribute('href')||'').trim(),filename=href.split('#')[0];
if(a.dataset.pageId||/^[a-z][a-z0-9-]*\\.html$/i.test(filename)){event.preventDefault();pending=fragment(href.split('#')[1]||'');file=filename;parent.postMessage({type:'openfolio-preview-page',pageId:a.dataset.pageId,filename,anchor:pending,channel},'*');scroll();return;}
if(href.startsWith('#')){event.preventDefault();file='';pending=fragment(href.slice(1));if(pending)scroll();else scrollTo(0,0);return;}
let url;try{url=new URL(href)}catch{return}if(!['http:','https:','mailto:','tel:'].includes(url.protocol))return;
event.preventDefault();parent.postMessage({type:'openfolio-preview-link',href:url.href,channel},'*');};
document.addEventListener('click',navigate);document.addEventListener('auxclick',navigate);})();`;
}
