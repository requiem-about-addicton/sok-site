/* Shared, fail-open page curtain. Tracks ready media, not byte percentages. */
(function () {
  'use strict';
  function clamp(v, fallback, min, max) {
    if (v === '' || v == null) return fallback;
    const n=Number(v);
    return Number.isFinite(n) ? Math.min(max,Math.max(min,Math.round(n))) : fallback;
  }
  function required(total, percent) {return Math.ceil(total*clamp(percent,50,50,100)/100);}
  function percent(loaded,total) {return total ? Math.min(100,Math.floor(loaded/total*100)) : 100;}
  if(typeof module!=='undefined' && module.exports){module.exports={clamp,required,percent};return;}
  const doc=document, root=doc.documentElement;
  const started=performance.now();
  const observedFrames=new WeakSet(), failed=new WeakSet();
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let config={}, state='waiting', poll=0, finishTimer=0, watchdog=0, navTimer=0;
  let onReadyCalled=false;
  const get=id=>doc.getElementById(id);
  const overlay=()=>get('sokLoader');
  root.classList.add('sok-loading');
  doc.addEventListener('load',event=>{
    if(event.target?.tagName==='IFRAME' && event.target.getAttribute('src') && event.target.getAttribute('src')!=='about:blank') observedFrames.add(event.target);
  },true);
  doc.addEventListener('error',event=>{
    if(['IMG','IFRAME','VIDEO'].includes(event.target?.tagName)) failed.add(event.target);
  },true);
  function cleanup() {
    clearInterval(poll); clearTimeout(finishTimer);clearTimeout(watchdog);clearTimeout(navTimer);
    state='idle';root.classList.remove('sok-loading');
    const el=overlay();if(el)el.classList.remove('is-leaving','is-entering','is-covering');
  }
  function close(immediate=false) {
    if(state!=='waiting')return;
    clearInterval(poll);clearTimeout(watchdog);clearTimeout(finishTimer);
    const el=overlay();
    if(immediate||!el||reduced.matches){cleanup();return;}
    state='leaving';el.classList.add('is-leaving');
    const duration=clamp(config.duration_ms,650,300,1000);
    finishTimer=setTimeout(cleanup,duration+50);
  }
  // Even if the CMS script or a media host fails, the page must remain usable.
  watchdog=setTimeout(()=>close(),21000);
  function setProgress(n) {
    const bar=get('sokLoaderBar'), value=get('sokLoaderPercent');
    if(bar)bar.style.transform='scaleX('+n/100+')';
    if(value)value.textContent=n+'%';
  }
  function shown(node) {
    return !node.closest('#sokLoader,dialog,.lightbox,[hidden],.is-hidden') && node.getClientRects().length>0;
  }
  function mediaItems() {
    const map=new Map();
    function add(kind,src,node) {
      if(!src || src==='about:blank')return;
      let key;
      try{key=kind+':'+new URL(src,doc.baseURI).href;}catch{return;}
      if(!map.has(key))map.set(key,{kind,nodes:[]});
      map.get(key).nodes.push(node);
    }
    doc.querySelectorAll('img[src],iframe[src],video[src],video source[src],[data-loading-background]').forEach(node=>{
      const target=node.tagName==='SOURCE'?node.parentElement:node;
      if(!target||!shown(target)||target.hasAttribute('data-deferred-player'))return;
      if(node.hasAttribute('data-loading-background')){
        const bg=new Image();bg.src=node.dataset.loadingBackground;
        add('img',node.dataset.loadingBackground,bg);
      }else if(target.tagName==='IMG')add('img',target.currentSrc||target.getAttribute('src'),target);
      else if(target.tagName==='IFRAME')add('iframe',target.getAttribute('src'),target);
      else if(target.tagName==='VIDEO')add('video',target.currentSrc||target.getAttribute('src')||node.getAttribute('src'),target);
    });
    return [...map.values()];
  }
  function isReady(item) {
    return item.nodes.some(n=>item.kind==='img' ? n.complete&&n.naturalWidth>0 :
      item.kind==='iframe' ? observedFrames.has(n)&&!failed.has(n) : n.readyState>=1&&!n.error);
  }
  function isFailed(item) {
    return item.nodes.every(n=>failed.has(n)||(item.kind==='img'&&n.complete&&n.naturalWidth===0)||(item.kind==='video'&&n.error));
  }
  function promote(item) {
    const n=item.nodes.find(node=>!failed.has(node))||item.nodes[0];
    if(item.kind==='img'||item.kind==='iframe')n.loading='eager';
    else if(n.preload==='none'){n.preload='metadata';n.load();}
  }
  function ready(options,site) {
    if(onReadyCalled)return;onReadyCalled=true;
    config=options||{};site=site||{};
    const el=overlay(),label=get('sokLoaderLabel');
    if(label)label.textContent=config.label||'Загрузка медиа';
    if(el) {
      el.style.setProperty('--sok-loader-bg',config.background||site.colors?.forest||'#073d2c');
      el.style.setProperty('--sok-loader-accent',config.accent||site.colors?.lime||'#c6ff2f');
      el.style.setProperty('--sok-loader-duration',clamp(config.duration_ms,650,300,1000)+'ms');
      const logo=el.querySelector('img');
      if(logo&&site.logo)logo.src=site.logo;
      if(logo)logo.alt=site.logo_alt||site.brand||'СОК Медиа';
    }
    if(state!=='waiting')return;
    if(config.enabled===false){close(true);return;}
    const items=mediaItems(), total=items.length, goal=required(total,config.media_percent);
    const deadline=started+clamp(config.timeout_ms,12000,4000,20000);
    clearTimeout(watchdog);
    watchdog=setTimeout(()=>close(),Math.max(0,deadline-performance.now()));
    const promoted=new Set();
    function tick(){
      if(state!=='waiting')return;
      const loaded=items.filter(isReady).length;
      setProgress(percent(loaded,total));
      if(loaded>=goal){
        clearInterval(poll);clearTimeout(watchdog);
        finishTimer=setTimeout(()=>close(),Math.max(0,Math.min(350,deadline-performance.now())-(performance.now()-started)));
        return;
      }
      // Only force enough additional resources to reach the threshold; retain lazy loading for the rest.
      const pending=[...promoted].filter(x=>!isReady(x)&&!isFailed(x)).length;
      let need=Math.max(0,goal-loaded-pending);
      for(const item of items){
        if(!need)break;
        if(!promoted.has(item)&&!isReady(item)&&!isFailed(item)){
          promoted.add(item);promote(item);need--;
        }
      }
    }
    poll=setInterval(tick,120);tick();
  }
  window.SOKLoader={ready};
  // Cover the outgoing page only for internal page navigations, not same-page anchors,
  // external links, keyboard shortcuts, or links opening another tab.
  doc.addEventListener('click',event=>{
    if(config.enabled===false||state!=='idle'||reduced.matches||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const link=event.target.closest?.('a[href]');
    if(!link||link.hasAttribute('download')||link.hasAttribute('data-no-transition')||(link.target&&link.target!=='_self'))return;
    let u;try{u=new URL(link.href,location.href);}catch{return;}
    if(u.origin!==location.origin||!['http:','https:'].includes(u.protocol))return;
    if(!(/\/(?:index\.html|gallery\.html)?$/.test(u.pathname)))return;
    const page=p=>p.replace(/\/index\.html$/,'/');
    if(page(u.pathname)===page(location.pathname)&&u.search===location.search)return;
    const el=overlay();if(!el)return;
    event.preventDefault();state='navigating';root.classList.add('sok-loading');
    el.classList.remove('is-leaving','is-covering');el.classList.add('is-entering');
    const label=get('sokLoaderLabel');if(label)label.textContent='Переход';
    setProgress(0);void el.offsetWidth;el.classList.add('is-covering');
    navTimer=setTimeout(()=>{location.assign(u.href);},clamp(config.duration_ms,650,300,1000));
  });
  // Back/forward cache may restore a page with the outgoing curtain still visible.
  window.addEventListener('pageshow',event=>{if(event.persisted){cleanup();}});
})();
