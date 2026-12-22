// Included only in editor previews. No preview bridge is shipped in standalone exports.
export function previewBridge(channel: string, editing = true, selected = '') {
  return `(()=>{const channel=${JSON.stringify(channel)};let editing=${JSON.stringify(editing)},selected=${JSON.stringify(selected)},readyTimer=0,readyAttempts=0;
const root=()=>document.getElementById('site-root');
function sync(oldNode,newNode){if(oldNode.nodeType!==newNode.nodeType||oldNode.nodeName!==newNode.nodeName){oldNode.replaceWith(newNode.cloneNode(true));return;}if(oldNode.nodeType===3){if(oldNode.textContent!==newNode.textContent)oldNode.textContent=newNode.textContent;return;}if(oldNode.nodeType!==1)return;
for(const attr of Array.from(oldNode.attributes))if(!newNode.hasAttribute(attr.name))oldNode.removeAttribute(attr.name);
for(const attr of Array.from(newNode.attributes))if(oldNode.getAttribute(attr.name)!==attr.value)oldNode.setAttribute(attr.name,attr.value);
const keyed=new Map(Array.from(oldNode.children).filter(n=>n.dataset.key).map(n=>[n.dataset.key,n]));let index=0;
for(const next of Array.from(newNode.childNodes)){let current=oldNode.childNodes[index];const key=next.nodeType===1?next.dataset.key:undefined;if(key&&keyed.has(key)){const match=keyed.get(key);if(match!==current)oldNode.insertBefore(match,current||null);current=match;}if(current)sync(current,next);else oldNode.appendChild(next.cloneNode(true));index++;}while(oldNode.childNodes.length>index)oldNode.lastChild.remove();}
function highlight(){document.querySelectorAll('[data-edit]').forEach(n=>n.classList.toggle('editor-selected',editing&&n.dataset.edit===selected));document.documentElement.classList.toggle('editor-interactive',editing);}
window.addEventListener('message',event=>{const m=event.data;if(event.source!==parent||!m||m.channel!==channel)return;
if(m.type==='preview-connected'){clearInterval(readyTimer);return;}
if(m.type==='update'&&typeof m.body==='string'&&m.body.length<16777216&&typeof m.css==='string'&&m.css.length<2097152){const parser=new DOMParser().parseFromString('<div id="site-root">'+m.body+'</div>','text/html');sync(root(),parser.getElementById('site-root'));document.getElementById('site-style').textContent=m.css;dispatchEvent(new Event('resize'));}
if(typeof m.head==='string'&&m.head.length<2097152){const parsed=new DOMParser().parseFromString('<head>'+m.head+'</head>','text/html');const selector='title,meta[name=description],meta[name=theme-color],meta[property^="og:"],meta[name^="twitter:"],link[rel=icon],link[rel=canonical]';document.head.querySelectorAll(selector).forEach(n=>n.remove());parsed.head.querySelectorAll(selector).forEach(n=>document.head.appendChild(n.cloneNode(true)));}
if(typeof m.editing==='boolean')editing=m.editing;if(typeof m.selected==='string'&&m.selected.length<100)selected=m.selected;if(m.type==='replay')document.getAnimations().forEach(a=>{a.currentTime=0;a.play();});highlight();});
document.addEventListener('click',event=>{if(!editing)return;const node=event.target.closest('[data-edit]');if(!node)return;event.preventDefault();event.stopPropagation();selected=node.dataset.edit;highlight();parent.postMessage({type:'preview-select',channel,id:selected},'*');},true);
// The frame can load before React's message listener, especially in WebKit.
const announce=()=>parent.postMessage({type:'preview-ready',channel},'*');
readyTimer=setInterval(()=>{announce();if(++readyAttempts>=20)clearInterval(readyTimer)},250);announce();highlight();})();`;
}
