(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const title = $('galleryTitle'), lead = $('galleryLead'), grid = $('galleryGrid');
  const dialog = $('photoDialog'), photo = $('largePhoto'), caption = $('photoCaption');
  const prev = dialog.querySelector('.gallery-prev'), next = dialog.querySelector('.gallery-next');
  let photos = [], index = 0, opener = null, startX = null, settings = {}, siteConfig = {}, loaderConfig = {};
  const bounded = (value, fallback, min, max) => {
    const n = value === undefined || value === null || value === '' ? fallback : Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
  };
  const urlFor = id => `gallery.html?album=${encodeURIComponent(id)}`;
  function safeUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    try { const u = new URL(value, document.baseURI); return ['http:', 'https:'].includes(u.protocol) ? u : null; }
    catch { return null; }
  }
  function image(value, alt) {
    const u = safeUrl(value); if (!u) return null;
    const img = document.createElement('img'); img.src = u.href; img.alt = alt || ''; img.loading = 'lazy'; img.decoding = 'async';
    return img;
  }
  function updatePhoto() {
    const p = photos[index]; if (!p) return;
    photo.src = p.url; photo.alt = p.alt;
    caption.textContent = `${index + 1} / ${photos.length}${p.alt ? ' · ' + p.alt : ''}`;
    prev.disabled = next.disabled = photos.length < 2;
  }
  function move(delta) { if (photos.length) { index = (index + delta + photos.length) % photos.length; updatePhoto(); } }
  function showPhoto(i, button) { index = i; opener = button; updatePhoto(); dialog.showModal(); }
  prev.addEventListener('click', () => move(-1)); next.addEventListener('click', () => move(1));
  dialog.querySelector('.gallery-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { photo.removeAttribute('src'); opener?.focus(); });
  dialog.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); move(e.key === 'ArrowLeft' ? -1 : 1); } });
  photo.addEventListener('touchstart', e => { startX = e.changedTouches[0].clientX; }, {passive:true});
  photo.addEventListener('touchend', e => { if (startX !== null) { const delta = e.changedTouches[0].clientX - startX; if (Math.abs(delta) > 50) move(delta > 0 ? -1 : 1); startX = null; } }, {passive:true});
  function renderPhotos(album) {
    const entries = Array.isArray(album.gallery_photos) ? album.gallery_photos : [];
    photos = entries.filter(p => p?.enabled !== false).map(p => ({
      url: safeUrl(p?.image)?.href, thumbnail: safeUrl(p?.thumbnail)?.href, alt: p?.alt || ''
    })).filter(p => p.url);
    if (!entries.length && safeUrl(album.image)) photos = [{url:safeUrl(album.image).href,alt:album.alt || album.title}];
    lead.textContent = album.gallery_description || (photos.length ? 'Нажмите на фотографию, чтобы открыть её в полном размере.' : 'Фотографии скоро появятся.');
    const size = bounded(settings.photo_page_size,0,0,200) || photos.length;
    let shown = 0;
    const more = document.createElement('button');
    more.type = 'button'; more.className = 'gallery-load-more';
    function appendPage() {
      const end = Math.min(shown + size, photos.length);
      for (let i=shown; i<end; i++) {
        const p=photos[i], btn=document.createElement('button');
        btn.type='button'; btn.className='gallery-photo';
        btn.setAttribute('aria-label','Открыть фотографию '+(i+1)+(p.alt ? ': '+p.alt : ''));
        const img=image(p.thumbnail || p.url,p.alt);
        if (p.thumbnail && img) img.addEventListener('error', () => {if (img.src !== p.url) img.src=p.url;},{once:true});
        btn.append(img); btn.addEventListener('click',() => showPhoto(i,btn)); grid.append(btn);
      }
      shown=end; more.hidden=shown>=photos.length;
      more.textContent=(settings.more_label || 'Показать ещё')+' · '+shown+'/'+photos.length;
    }
    more.addEventListener('click',appendPage);
    grid.after(more); appendPage();
  }
  function youtubeId(u) {
    if (u.hostname === 'youtu.be') return u.pathname.slice(1).split('/')[0];
    if (['www.youtube.com','youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(u.hostname)) return u.searchParams.get('v') || u.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1];
    return null;
  }
  function vkEmbed(u) {
    if (!['vkvideo.ru','www.vkvideo.ru','vk.com','www.vk.com','vk.ru','www.vk.ru'].includes(u.hostname)) return null;
    const match = u.pathname.match(/^\/video(-?\d+)_(\d+)\/?$/);
    const oid = match ? match[1] : u.pathname === '/video_ext.php' ? u.searchParams.get('oid') : null;
    const id = match ? match[2] : u.pathname === '/video_ext.php' ? u.searchParams.get('id') : null;
    if (!oid || !id || !/^-?\d+$/.test(oid) || !/^\d+$/.test(id)) return null;
    const embed = new URL('https://vkvideo.ru/video_ext.php');
    embed.searchParams.set('oid', oid);
    embed.searchParams.set('id', id);
    embed.searchParams.set('hd', '2');
    embed.searchParams.set('autoplay', '0');
    const hash = u.searchParams.get('hash');
    if (hash && /^[a-zA-Z0-9_-]+$/.test(hash)) embed.searchParams.set('hash', hash);
    return embed.href;
  }
  function renderVideos(album) {
    grid.classList.add('is-video');
    const entries = (Array.isArray(album.gallery_videos) ? album.gallery_videos : []).filter(v => v?.enabled !== false).map(v => ({...v, parsed:safeUrl(v?.url)})).filter(v => v.parsed);
    lead.textContent = album.gallery_description || (entries.length ? 'Наши видео, фильмы и ролики.' : 'Видеоработы скоро появятся.');
    const toolbar = document.createElement('div');
    toolbar.className = 'gallery-video-filters';
    toolbar.setAttribute('role', 'group');
    toolbar.setAttribute('aria-label', 'Формат видеоработ');
    grid.before(toolbar);
    const filters = [
      { id: 'video', label: settings.video_label || 'Видео' },
      { id: 'reel', label: settings.reel_label || 'Рилсы' }
    ];
    const formatOf = v => v.format === 'reel' ? 'reel' : 'video';
    const mobile = settings.mobile_player_optimization !== false && window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
    let disposeFormat = () => {};
    const buttons = filters.map(filter => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'gallery-video-filter';
      button.textContent = filter.label + (settings.show_video_counts === false ? '' : ' · ' + entries.filter(v => formatOf(v) === filter.id).length);
      button.setAttribute('aria-controls', grid.id);
      button.addEventListener('click', () => showFormat(filter.id, true));
      toolbar.append(button);
      return { button, id: filter.id };
    });
    function showFormat(format, updateURL = false) {
      buttons.forEach(({button,id}) => button.setAttribute('aria-pressed', String(id === format)));
      grid.classList.toggle('is-reels', format === 'reel');
      disposeFormat();
      grid.replaceChildren();
      if (updateURL) {
        const url = new URL(location.href);
        if (format === 'reel') url.searchParams.set('format', 'reels');
        else url.searchParams.delete('format');
        history.replaceState(null, '', url.href);
      }
      const selected = entries.filter(v => formatOf(v) === format);
      if (!selected.length) {
        const empty = document.createElement('p');
        empty.className = 'gallery-video-empty';
        empty.textContent = format === 'reel' ? 'Рилсы скоро появятся.' : 'Видеоработы скоро появятся.';
        grid.append(empty);
      }
      const pending = new Set(), waiting = new Map(), cleanups = [];
      let disposed = false, observer = null;
      function drain() {
        if (disposed) return;
        for (const [card, job] of waiting) {
          if (pending.size >= 2) break;
          waiting.delete(card);
          pending.add(card);
          job(() => {pending.delete(card); drain();});
        }
      }
      if (mobile && settings.click_to_play !== true && 'IntersectionObserver' in window) {
        observer = new IntersectionObserver(records => {
          records.forEach(record => {
            const card = record.target;
            if (record.isIntersecting && card.sokMount) waiting.set(card,card.sokMount);
            else waiting.delete(card);
          });
          drain();
        }, {rootMargin:'80px 0px',threshold:0});
      }
      disposeFormat = () => {
        disposed = true; observer?.disconnect(); waiting.clear(); pending.clear();
        cleanups.forEach(fn=>fn());
      };
      selected.forEach((v,i) => {
        const figure = document.createElement('figure'); figure.className = 'gallery-video';
        const u = v.parsed, name = v.title || 'Видео '+(i+1), yt = youtubeId(u), vk = vkEmbed(u);
        let source = '', kind = 'iframe';
        if (/\.(mp4|webm|ogv|ogg)$/i.test(u.pathname)) {source=u.href;kind='video';}
        else if (yt && /^[\w-]{11}$/.test(yt)) source='https://www.youtube-nocookie.com/embed/'+yt;
        else if (vk) source=vk;
        else if (u.hostname==='drive.google.com' && /^\/file\/d\/[\w-]+(?:\/view|\/preview)?\/?$/.test(u.pathname)) source='https://drive.google.com/file/d/'+u.pathname.split('/')[3]+'/preview';
        const poster=safeUrl(v.poster);
        function makeMedia() {
          const media=document.createElement(kind);
          if (kind==='video') {
            media.controls=true; media.preload='none'; media.playsInline=true;
            media.setAttribute('playsinline','');
            if (poster) media.poster=poster.href;
            media.setAttribute('aria-label',name);
          } else {
            media.title=name; media.loading=mobile?'eager':'lazy'; media.allowFullscreen=true;
            media.setAttribute('allowfullscreen','');
            media.allow='autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock';
            media.referrerPolicy='strict-origin-when-cross-origin';
          }
          if (mobile) media.dataset.deferredPlayer='true';
          return media;
        }
        if (!source) {
          const link=document.createElement('a');
          link.className='gallery-video-link';link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';
          link.textContent='Смотреть видео ↗';figure.append(link);
        } else if (mobile || settings.click_to_play===true) {
          const stage=document.createElement('div'); stage.className='gallery-video-stage';
          const launch=document.createElement('button');launch.type='button';launch.className='gallery-video-launch';
          launch.setAttribute('aria-label','Открыть проигрыватель: '+name);
          if (poster) {const preview=image(poster.href,'');if(preview)launch.append(preview);}
          const play=document.createElement('span');play.className='gallery-video-play';play.textContent='▶';play.setAttribute('aria-hidden','true');launch.append(play);
          stage.append(launch);figure.append(stage);
          let media=null, timer=0, finish=null, mounted=false;
          function stopWait() {
            clearTimeout(timer);
            if(finish){const done=finish;finish=null;done();}
          }
          function mount(done=()=>{}, retry=false) {
            if(disposed || (mounted && !retry)){done();return;}
            waiting.delete(figure);observer?.unobserve(figure);delete figure.sokMount;
            stopWait();mounted=true;
            if(media)media.remove();
            media=makeMedia();
            const current=media;
            finish=done;
            const settle=()=>{if(current!==media)return;stopWait();};
            current.addEventListener(kind==='video'?'loadedmetadata':'load',settle,{once:true});
            current.addEventListener('error',settle,{once:true});
            stage.replaceChildren(current);
            if(kind==='video'&&mobile)current.preload='metadata';
            current.src=source;
            timer=setTimeout(settle,8000);
          }
          launch.addEventListener('click',()=>mount());
          if(mobile){
            const actions=document.createElement('div');actions.className='gallery-player-actions';
            const retry=document.createElement('button');retry.type='button';retry.className='gallery-player-action';
            retry.setAttribute('aria-label','Перезагрузить видео: '+name);retry.title='Перезагрузить видео';retry.textContent='↻';
            retry.addEventListener('click',()=>mount(()=>{},true));
            const external=document.createElement('a');external.className='gallery-player-action';external.href=u.href;external.target='_blank';external.rel='noopener noreferrer';
            external.setAttribute('aria-label','Открыть видео на исходной платформе: '+name);external.title='Открыть видео напрямую';external.textContent='↗';
            actions.append(retry,external);figure.append(actions);
          }
          if(observer){figure.sokMount=mount;observer.observe(figure);}
          // Older browsers without IntersectionObserver still have the explicit Play button.
          cleanups.push(()=>{clearTimeout(timer);finish=null;});
        } else {
          const media=makeMedia();media.src=source;figure.append(media);
        }
        if(settings.show_video_captions===true){const cap=document.createElement('figcaption');cap.textContent=name;figure.append(cap);}
        grid.append(figure);
      });
    }
    showFormat(new URLSearchParams(location.search).get('format') === 'reels' ? 'reel' : 'video');
  }
  function applyTheme(site) {
    const root = document.documentElement.style;
    for (const key of ['forest','forest_2','forest_3','lime','lime_soft','mint','cream','paper','ink','muted']) if (site.colors?.[key]) root.setProperty('--'+key.replace('_','-'),site.colors[key]);
    if (site.font_family) document.body.style.fontFamily = site.font_family;
    root.setProperty('--gallery-photo-columns',String(bounded(settings.photo_columns,3,1,5)));
    root.setProperty('--gallery-video-columns',String(bounded(settings.video_columns,2,1,3)));
    root.setProperty('--gallery-reel-width',bounded(settings.reel_width,340,180,500)+'px');
    if (site.favicon && safeUrl(site.favicon)) {const icon=document.createElement('link'); icon.rel='icon'; icon.href=safeUrl(site.favicon).href; document.head.append(icon);}
    if (Number.isFinite(site.layout?.radius)) root.setProperty('--radius',`${site.layout.radius}px`);
    if (Number.isFinite(site.layout?.container_width)) root.setProperty('--container-max',`${site.layout.container_width}px`);
    const logo = image(site.logo,site.logo_alt || site.brand || 'СОК');
    if (logo) { logo.className = 'brand-logo'; logo.loading = 'eager'; logo.style.width = `${Number(site.logo_width)||90}px`; $('galleryBrand').replaceChildren(logo); }
  }
  function setAlbumSEO(album) {
    const setMeta = (key, value, property = false) => {
      const attr = property ? 'property' : 'name';
      let el = document.querySelector('meta[' + attr + '="' + key + '"]');
      if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
      el.content = value;
    };
    if (!album) { setMeta('robots', 'noindex,follow'); return; }
    const canonical = 'https://xn----8sbldqipn0a.xn--p1ai/' + urlFor(album.gallery_id);
    const brand=siteConfig.seo_brand || 'СОК Медиа', area=siteConfig.service_area || '';
    const pageTitle=album.seo_title || album.title+' — '+brand+(area ? ', '+area : '');
    const pageDescription=album.seo_description || album.gallery_description || album.title+': портфолио '+brand+(area ? ', '+area : '')+'. Примеры работ фотографа и видеографа.';
    let link = document.querySelector('link[rel="canonical"]');
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); }
    link.href = canonical;
    document.title = pageTitle;
    setMeta('description', pageDescription);
    setMeta('og:title', pageTitle, true);
    setMeta('og:description', pageDescription, true);
    setMeta('og:url', canonical, true);
    setMeta('twitter:title', pageTitle);
    setMeta('twitter:description', pageDescription);
    const cover = safeUrl(album.image);
    if (cover) { const imageURL = cover.origin === location.origin ? 'https://xn----8sbldqipn0a.xn--p1ai' + cover.pathname : cover.href; setMeta('og:image', imageURL, true); setMeta('twitter:image', imageURL); }
  }
  async function init() {
    $('galleryYear').textContent = new Date().getFullYear();
    try {
      const response = await fetch('content/site.json',{cache:'no-store'}); if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json(); settings=data.gallery_settings || {}; siteConfig=data.site || {}; loaderConfig=data.page_loader || {}; applyTheme(siteConfig);
      const albums = (data.portfolio || []).filter(p => p.enabled !== false && p.gallery_id);
      let id = new URLSearchParams(location.search).get('album');
      if (id === 'portraits' && !albums.some(p => p.gallery_id === id)) {
        id = 'studio';
        const url = new URL(location.href);
        url.searchParams.set('album', id);
        history.replaceState(null, '', url.href);
      }
      const album = albums.find(p => p.gallery_id === id);
      const nav = $('galleryCategories');
      albums.filter(p => p !== album).forEach(p => {const a = document.createElement('a'); a.href = urlFor(p.gallery_id); a.textContent = p.title; nav.append(a);}); nav.hidden = !nav.children.length;
      setAlbumSEO(album);
      if (!album) {title.textContent = 'Галерея не найдена'; lead.textContent = 'Выберите другую категорию или вернитесь к портфолио.'; return;}
      title.textContent = album.title;
      if (album.category === 'video' || album.gallery_id === 'video') renderVideos(album); else renderPhotos(album);
    } catch (error) { console.error(error); title.textContent = 'Галерея недоступна'; lead.textContent = 'Не удалось загрузить работы. Попробуйте обновить страницу.'; }
  }
  init().finally(() => window.SOKLoader?.ready(loaderConfig, siteConfig));
})();
