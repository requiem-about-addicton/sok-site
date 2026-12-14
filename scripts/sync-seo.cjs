/* Generate static metadata and the sitemap from Decap CMS content on every Netlify deploy. */
'use strict';
const ORIGIN='https://xn----8sbldqipn0a.xn--p1ai';
const escape=s=>String(s??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/'/g,'&#39;');
function absolute(value) {
  if (!value) return '';
  try {const u=new URL(value,ORIGIN+'/');return ['https:','http:'].includes(u.protocol)?u.href:'';} catch{return '';}
}
function meta(html,attr,key,value) {
  const pattern=new RegExp('<meta\\s+'+attr+'="'+key.replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&')+'"\\s+content="[^"]*"\\s*/?>','i');
  const tag='<meta '+attr+'="'+key+'" content="'+escape(value)+'">';
  return pattern.test(html)?html.replace(pattern,()=>tag):html.replace('</head>','  '+tag+'\n</head>');
}
function render(html,data) {
  const site=data.site||{}, hero=data.hero||{}, contacts=data.contacts||{};
  const brand=site.seo_brand||site.brand||'СОК Медиа', area=site.service_area||'';
  const title=site.title||brand, description=site.description||'';
  const shareTitle=site.social_title||title, shareDescription=site.social_description||description, shareImage=absolute(site.social_image||hero.main_image);
  html=html.replace(/<title>[\s\S]*?<\/title>/i,()=>'<title>'+escape(title)+'</title>');
  for(const [attr,key,value] of [
    ['name','description',description],['property','og:title',shareTitle],['name','twitter:title',shareTitle],
    ['property','og:description',shareDescription],['name','twitter:description',shareDescription],['property','og:site_name',brand],
    ['property','og:image',shareImage],['name','twitter:image',shareImage]
  ]) html=meta(html,attr,key,value);
  html=html.replace(/<link\s+rel="icon"[^>]*data-cms-icon="true"[^>]*>\s*/gi,'');
  if(absolute(site.favicon))html=html.replace('</head>','  <link rel="icon" data-cms-icon="true" href="'+escape(absolute(site.favicon))+'">\n</head>');
  const org={'@type':'Organization','@id':ORIGIN+'/#organization',name:brand,url:ORIGIN+'/'};
  if(absolute(site.logo))org.logo=absolute(site.logo);
  if(contacts.copy_email)org.email=contacts.copy_email;
  if(area)org.areaServed={'@type':'Place',name:area};
  const service={'@type':'Service',name:'Фото- и видеосъёмка'+(area?' — '+area:''),provider:{'@id':org['@id']},serviceType:['Фотосъёмка','Видеосъёмка','Свадебная съёмка','Репортажная съёмка','Портретная съёмка'],url:ORIGIN+'/'};
  if(area)service.areaServed={'@type':'Place',name:area};
  const ld={'@context':'https://schema.org','@graph':[{'@type':'WebSite','@id':ORIGIN+'/#website',url:ORIGIN+'/',name:brand,alternateName:site.brand||brand,inLanguage:'ru',publisher:{'@id':org['@id']}},org,service]};
  const tag='<script type="application/ld+json">'+JSON.stringify(ld).replace(/</g,'\\u003c')+'</script>';
  const ldPattern=/<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/i;
  html=ldPattern.test(html)?html.replace(ldPattern,()=>tag):html.replace('</head>','  '+tag+'\n</head>');
  const urls=[ORIGIN+'/'], seen=new Set();
  for(const album of data.portfolio||[]) {
    const id=String(album.gallery_id||'').trim();
    if(!id||album.enabled===false)continue;
    if(!/^[a-zA-Z0-9_-]+$/.test(id)||seen.has(id))throw Error('Invalid or duplicate gallery ID: '+id);
    seen.add(id);urls.push(ORIGIN+'/gallery.html?album='+encodeURIComponent(id));
  }
  const sitemap='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(u=>'  <url><loc>'+escape(u)+'</loc></url>').join('\n')+'\n</urlset>\n';
  return {html,sitemap,urls};
}
module.exports={render};
if(require.main===module){
  const fs=require('node:fs'),path=require('node:path');
  const root=path.join(__dirname,'..','sok with adm panel');
  const home=path.join(root,'index.html');
  const data=JSON.parse(fs.readFileSync(path.join(root,'content/site.json'),'utf8'));
  const out=render(fs.readFileSync(home,'utf8'),data);
  fs.writeFileSync(home,out.html,'utf8');fs.writeFileSync(path.join(root,'sitemap.xml'),out.sitemap,'utf8');
  console.log('SEO metadata and sitemap synchronized: '+out.urls.length+' URLs');
}
