/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs.
   إعداد هوية الموقع والمطوّر في مكان واحد.
   روابط التواصل ومفتاح البحث لا تُخترع هنا: يضبطهما صاحب الموقع
   من السيرفر بمتغيرات البيئة DEVELOPER_SEARCH_KEY و
   DEVELOPER_LINK_DISCORD/WHATSAPP/TELEGRAM/GITHUB/INSTAGRAM،
   وتجلبها الواجهة من GET /api/developer-card. القيم الفارغة هنا
   تعني «غير مضبوط» فلا تظهر أزرار ولا مفتاح. */
var SITE_CONFIG={
 name:'Musashi',
 logo:'assets/musashi-logo.jpg',
 developer:{
  name:'Musashi',
  avatar:'assets/musashi-logo.jpg',
  searchKey:'',
  links:{discord:'',whatsapp:'',telegram:'',github:'',instagram:''}
 }
};
var developerCardState={state:'idle',searchKey:'',links:{}};
function developerLinks(){
 var out=[],labels={discord:'Discord',whatsapp:'WhatsApp',
  telegram:'Telegram',github:'GitHub',instagram:'Instagram'};
 var links=developerCardState.links||{};
 Object.keys(labels).forEach(function(k){
  var url=String(links[k]||SITE_CONFIG.developer.links[k]||'').trim();
  if(/^https:\/\//i.test(url))out.push({key:k,label:labels[k],url:url});
 });
 return out;
}
function fetchDeveloperCard(){
 if(developerCardState.state==='loading'||developerCardState.state==='done')
  return Promise.resolve(developerCardState);
 if(!backendUrl()){developerCardState.state='done';return Promise.resolve(developerCardState);}
 developerCardState.state='loading';
 return api('/api/developer-card').then(function(d){
  developerCardState={state:'done',
   searchKey:String((d&&d.searchKey)||''),
   links:(d&&d.links)||{}};
  if(view==='developers')render(true);
  return developerCardState;
 }).catch(function(){
  developerCardState.state='done';return developerCardState;
 });
}
function vDevelopers(){
 fetchDeveloperCard();
 var links=developerLinks();
 var key=developerCardState.searchKey||SITE_CONFIG.developer.searchKey;
 var h=pageHead(t('developers'));
 h+='<div class="card dev-card">'+
  '<div class="dev-head"><img class="dev-avatar" src="'+
   esc(SITE_CONFIG.developer.avatar)+'" alt="'+esc(t('musashiLogoAlt'))+
   '" width="512" height="512" loading="lazy" decoding="async">'+
  '<div class="dev-id"><div class="dev-name"><span class="dev-verified" '+
   'role="img" aria-label="'+esc(t('verifiedDeveloper'))+'">'+
   ic('checkCircle','sm')+'</span>Musashi</div>'+
  '<div class="dev-role">'+esc(t('developerFounderRole'))+'</div>'+
  '<div class="sub">'+esc(t('developerApiLead'))+'</div></div></div>';
 if(key){
  h+='<div class="dev-key-row"><button class="dev-key" '+
   'data-action="copy-developer-key" data-id="'+esc(key)+'">'+
   ic('key','sm')+'<span>'+esc(t('searchKey'))+': <b dir="ltr">'+
   esc(key)+'</b></span>'+ic('copy','sm')+'</button>'+
   '<span class="sub">'+esc(t('tapToCopySearchKey'))+'</span></div>';
 }
 if(links.length){
  h+='<div class="dev-links">'+links.map(function(l){
   return '<a class="dev-link dev-link-'+esc(l.key)+'" href="'+esc(l.url)+
    '" target="_blank" rel="noopener noreferrer">'+esc(l.label)+'</a>';
  }).join('')+'</div>';
 }else{
  h+='<div class="sub dev-nolinks">'+
   esc(t('contactLinksNotConfigured'))+'</div>';
 }
 h+='</div>';
 h+='<div class="card dev-about"><div class="dev-about-title">'+
  ic('info','sm')+'<span>Musashi</span></div><p>'+
  esc(t('developersAboutText'))+'</p></div>';
 return h;
}
