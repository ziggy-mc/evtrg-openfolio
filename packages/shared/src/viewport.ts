// Event-driven measurements keep fixed backgrounds stable as browser chrome expands.
// The content layer, rather than the oversized background, determines scroll height.
export const viewportScript = `(()=>{
let width=0,largest=0,frame=0;
const update=()=>{frame=0;const root=document.getElementById('site-root');if(!root)return;
const w=document.documentElement.clientWidth;const h=Math.max(innerHeight,visualViewport?.height||0);
if(Math.abs(w-width)>80){largest=0;width=w;}largest=Math.max(largest,h);
root.style.setProperty('--viewport-cover',largest+'px');
const stage=root.querySelector('.stage');if(stage)root.style.setProperty('--content-height',Math.max(stage.offsetHeight,h)+'px');};
const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
addEventListener('resize',schedule);addEventListener('orientationchange',()=>{largest=0;schedule();});visualViewport?.addEventListener('resize',schedule);
const observer=new ResizeObserver(schedule);const stage=document.querySelector('.stage');if(stage)observer.observe(stage);update();
})();`;
