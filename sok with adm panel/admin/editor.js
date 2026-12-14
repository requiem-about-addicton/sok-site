/* Decap CMS extensions; use the existing GitHub backend and media library. */
(function () {
  'use strict';
  function normalise(value) {
    var s = String(value || '').trim();
    if (!s) return '';
    if (s.startsWith('sok with adm panel/assets/uploads/')) s = '/' + s.slice('sok with adm panel/'.length);
    if (s.startsWith('assets/uploads/')) s = '/' + s;
    if (/^[^/\\:?#]+\.(?:webp|png|jpe?g|gif|avif|svg)$/i.test(s)) s = '/assets/uploads/' + s;
    if (s.startsWith('/assets/uploads/') && !s.includes('..')) return s;
    try {
      var u = new URL(s);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
    } catch (e) {}
    return '';
  }
  function key(value) {
    var s = normalise(value);
    if (!s) return '';
    try {
      var u = new URL(s);
      var drive = u.pathname.match(/^\/file\/d\/([\w-]+)/);
      if (u.hostname === 'drive.google.com' && drive) return 'drive:' + drive[1];
      if (['vkvideo.ru','www.vkvideo.ru','vk.com','www.vk.com','vk.ru','www.vk.ru'].includes(u.hostname)) {
        var vk = u.pathname.match(/^\/video(-?\d+_\d+)/);
        if (vk) return 'vk:' + vk[1];
        if (u.pathname === '/video_ext.php' && u.searchParams.get('oid') && u.searchParams.get('id')) return 'vk:' + u.searchParams.get('oid') + '_' + u.searchParams.get('id');
      }
    } catch (e) {}
    return s;
  }
  function lines(value) {
    return String(value || '').split(/\r?\n/).map(function (line) {
      var i = line.indexOf('|');
      return {url: (i < 0 ? line : line.slice(0, i)).trim(), title: i < 0 ? '' : line.slice(i + 1).trim()};
    }).filter(function (row) {return row.url;});
  }
  function plain(v) { return v && typeof v.toJS === 'function' ? v.toJS() : v; }
  function imports(data) {
    var portfolio = data.get('portfolio');
    if (!portfolio || typeof portfolio.map !== 'function') return data;
    var ids = new Set();
    return data.set('portfolio', portfolio.map(function (album) {
      var id = String(album.get('gallery_id') || '').trim();
      if (id) {
        if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('ID галереи должен содержать только латиницу, цифры, дефис или подчёркивание: ' + id);
        if (ids.has(id)) throw new Error('Повторяющийся ID галереи: ' + id);
        ids.add(id);
      }
      var photoList = album.get('gallery_photos') || portfolio.clear();
      var videoList = album.get('gallery_videos') || portfolio.clear();
      var photos = new Set(photoList.map(function (p) {return key(p.get('image'));}).toArray());
      var videos = new Set(videoList.map(function (v) {return key(v.get('url'));}).toArray());
      var media = plain(album.get('bulk_photo_files'));
      if (typeof media === 'string') media = media ? [media] : [];
      var photoRows = (Array.isArray(media) ? media.map(function (url) {return {url:url,title:''};}) : []).concat(lines(album.get('bulk_photo_urls')));
      photoRows.forEach(function (row) {
        var image = normalise(row.url);
        if (!image) throw new Error('Некорректная ссылка на фото: ' + row.url);
        if (/^https?:\/\/drive\.google\.com\/file\/d\//i.test(image)) throw new Error('Для фотографии нужна прямая ссылка на изображение, не страница просмотра Google Drive.');
        var k = key(image);
        if (photos.has(k)) return;
        photos.add(k);
        photoList = photoList.push(album.clear().merge({image:image,alt:row.title || album.get('title') || '',enabled:true}));
      });
      [['bulk_video_urls','video'], ['bulk_reel_urls','reel']].forEach(function (group) {
        lines(album.get(group[0])).forEach(function (row) {
          var url = normalise(row.url);
          if (!url) throw new Error('Некорректная ссылка на видео: ' + row.url);
          var k = key(url);
          if (videos.has(k)) return;
          videos.add(k);
          videoList = videoList.push(album.clear().merge({url:url,title:row.title || (group[1] === 'reel' ? 'Рилс ' : 'Видео ') + (videoList.size + 1),format:group[1],enabled:true}));
        });
      });
      var next = album;
      if (photoRows.length) next = next.set('gallery_photos',photoList);
      if (album.get('bulk_video_urls') || album.get('bulk_reel_urls')) next = next.set('gallery_videos',videoList);
      return next.delete('bulk_photo_files').delete('bulk_photo_urls').delete('bulk_video_urls').delete('bulk_reel_urls');
    }));
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = {normalise:normalise,key:key,lines:lines,imports:imports}; return; }
  if (!window.CMS) return;
  window.CMS.registerEventListener({name:'preSave',handler:function (args) {return imports(args.entry.get('data'));}});
  if (!window.h || !window.createClass) return;
  var h = window.h;
  var Preview = window.createClass({
    render: function () {
      var d = plain(this.props.entry.get('data')) || {};
      var site = d.site || {}, hero = d.hero || {}, palette = site.colors || {}, rates = d.prices || [], self = this;
      var items = (d.portfolio || []).filter(function (p) {return p.enabled !== false;});
      var photos = 0, videos = 0;
      items.forEach(function (p) {
        photos += (p.gallery_photos || []).filter(function (x) {return x.enabled !== false;}).length;
        videos += (p.gallery_videos || []).filter(function (x) {return x.enabled !== false;}).length;
      });
      function asset(value) {
        if (!value) return '';
        try { var a = self.props.getAsset(value); return a ? a.toString() : value; } catch (e) {return value;}
      }
      function image(value, alt, style) {
        return value ? h('img',{src:asset(value),alt:alt || '',style:style || {}}) : null;
      }
      var green = palette.forest || '#073d2c', lime = palette.lime || '#c6ff2f';
      return h('div',{style:{fontFamily:'Arial,sans-serif',background:palette.cream || '#f3f1e8',color:palette.ink || '#0b1711',minHeight:'100vh'}},
        h('div',{style:{padding:'16px 22px',background:green,color:'#fff',display:'flex',justifyContent:'space-between',alignItems:'center'}},
          image(site.logo,site.brand,{width:'100px',maxHeight:'56px',objectFit:'contain'}) || h('strong',{},site.brand || 'СОК'),
          h('small',{},'ПРЕДПРОСМОТР КОНТЕНТА')),
        h('div',{style:{padding:'20px 24px',background:green,color:'#fff'}},
          h('p',{style:{color:lime,margin:'0 0 10px'}},hero.eyebrow || 'СОК Медиа'),
          h('h1',{style:{fontSize:'34px',lineHeight:1.04,margin:'0 0 12px'}},[hero.line1,hero.line2,hero.line3].filter(Boolean).join(' ')),
          h('p',{},hero.lead || ''),
          image(hero.main_image,hero.main_alt,{width:'100%',maxHeight:'240px',objectFit:'cover',borderRadius:'16px'})),
        h('div',{style:{padding:'24px'}},
          h('h2',{},'Портфолио'),
          h('p',{},items.length+' галерей · '+photos+' фото · '+videos+' видео'),
          h('div',{style:{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:'12px'}},
            items.map(function (p,i) {return h('div',{key:p.gallery_id || i,style:{background:'#fff',borderRadius:'12px',overflow:'hidden'}},
              image(p.image,p.alt,{width:'100%',height:'120px',objectFit:'cover'}),
              h('div',{style:{padding:'12px'}},h('strong',{},p.title || 'Без названия'),h('div',{style:{fontSize:'12px',marginTop:'6px',color:'#637068'}},(p.gallery_photos || []).length+' фото · '+(p.gallery_videos || []).length+' видео'))); })),
          h('h2',{},'Цены'),
          rates.filter(function (p) {return p.enabled !== false;}).map(function(p,i){return h('p',{key:i},(p.title || '')+' — '+(p.rate == null ? '—' : p.rate)+' '+((d.prices_section || {}).currency || '₽')+'/ч');}),
          h('h2',{},'SEO'),h('strong',{},site.title || ''),h('p',{},site.description || ''),h('small',{},'Предпросмотр основных данных. На сайте применяются все стили и интерактивные настройки.')));
    }
  });
  window.CMS.registerPreviewTemplate('site', Preview);
})();
