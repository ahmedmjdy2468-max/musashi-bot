/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ icons ============ */
var ICONS={
menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
bell:'<path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/>',
heart:'<path d="M12 20.5S3.5 15.4 3.5 9.3A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 8.5 2.7c0 6.1-8.5 11.2-8.5 11.2z"/>',
search:'<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.6-4.6"/>',
refresh:'<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 3v5h-5"/>',
home:'<path d="m4 11 8-7 8 7"/><path d="M6 9.5V20h12V9.5"/>',
bookmark:'<path d="M7 4h10v16l-5-4-5 4z"/>',
bookmarkPlus:'<path d="M7 4h10v16l-5-4-5 4z"/><path d="M12 7v5M9.5 9.5h5"/>',
check:'<path d="m4.5 12.5 5 5 10-11"/>',
gear:'<path d="M12.2 2.5h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.8l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.8v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7v-.2a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
back:'<path d="M4 12h15M13 6l6 6-6 6"/>',
play:'<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
pause:'<path d="M8 5v14M16 5v14" stroke-width="3"/>',
x:'<path d="m6 6 12 12M18 6 6 18"/>',
trash:'<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
download:'<path d="M12 4v11M7 11l5 5 5-5"/><path d="M4 20h16"/>',
share:'<circle cx="6" cy="12" r="2.6"/><circle cx="17.5" cy="5.5" r="2.6"/><circle cx="17.5" cy="18.5" r="2.6"/><path d="m8.3 10.8 6.8-4M8.3 13.2l6.8 4"/>',
shield:'<path d="M12 3 5 5.6v5.6c0 4.6 3 7.7 7 9.3 4-1.6 7-4.7 7-9.3V5.6z"/><path d="m9 11.6 2.2 2.2L15.4 9.6"/>',
flame:'<path d="M12 21c-4 0-6.5-2.6-6.5-6.2 0-2.7 1.6-4.6 3-6.3.4 1 1 1.8 2 2.3C10.3 8 11.3 5 14 3c-.3 3 .8 4.7 2 6.4 1.1 1.6 2.5 3.2 2.5 5.4C18.5 18.4 16 21 12 21z"/>',
clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
history:'<path d="M4 5v5h5"/><path d="M4.6 10a8 8 0 1 1-.6 4"/><path d="M12 8v4.5l3 1.8"/>',
trophy:'<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 5H4.5a3.5 3.5 0 0 0 3.7 3.5M16 5h3.5a3.5 3.5 0 0 1-3.7 3.5M12 13v4M8.5 20h7M10 17h4l.6 3H9.4z"/>',
chart:'<path d="M4 20V10M10 20V4M16 20v-8M21 20H3"/>',
database:'<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8v-13"/><path d="M4.5 12c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8"/>',
sparkles:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
list:'<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke-width="3"/>',
globe:'<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.2 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.2-3.6-8.5s1.2-6.2 3.6-8.5z"/>',
moon:'<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
palette:'<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.9 0-1.4 1.1-2.1 2.6-2.1H18a3.4 3.4 0 0 0 3.4-3.4C21.4 7.9 17.2 3 12 3z"/><circle cx="7.5" cy="10.5" r="1.3" fill="currentColor"/><circle cx="12" cy="7.5" r="1.3" fill="currentColor"/><circle cx="16.5" cy="10.5" r="1.3" fill="currentColor"/>',
font:'<path d="M5 20 10 5h2l5 15M7 14.5h8M15.5 20 19 11l2.5 9"/>',
grid:'<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>',
chevL:'<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
plus:'<path d="M12 5v14M5 12h14"/>',
minus:'<path d="M5 12h14"/>',
eyeOff:'<path d="M4 4l16 16"/><path d="M10.6 6.2A9.6 9.6 0 0 1 12 6c5 0 8.5 4.2 9.5 6a13.6 13.6 0 0 1-3 3.7M6.6 7.4C4 9 2.7 11 2.5 12c1 1.8 4.5 6 9.5 6 1.5 0 2.9-.4 4.1-1"/>',
eye:'<path d="M2.5 12C3.5 10.2 7 6 12 6s8.5 4.2 9.5 6c-1 1.8-4.5 6-9.5 6s-8.5-4.2-9.5-6z"/><circle cx="12" cy="12" r="3"/>',
camera:'<path d="M4 8h3l2-2.5h6L17 8h3a1.5 1.5 0 0 1 1.5 1.5V18A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18V9.5A1.5 1.5 0 0 1 4 8z"/><circle cx="12" cy="13.5" r="3.5"/>',
message:'<path d="M21 12a8 8 0 0 1-8 8H4l2.2-3A8 8 0 1 1 21 12z"/><path d="M8.5 11h7M8.5 14.5h4.5"/>',
star:'<path d="m12 3.5 2.6 5.3 5.9.9-4.2 4.1 1 5.8-5.3-2.8-5.3 2.8 1-5.8L3.5 9.7l5.9-.9z"/>',
book:'<path d="M12 6c-1.6-1.5-3.8-2-7-2v14c3.2 0 5.4.5 7 2 1.6-1.5 3.8-2 7-2V4c-3.2 0-5.4.5-7 2z"/><path d="M12 6v14"/>',
crown:'<path d="m4 17-1.2-8L8 13l4-7 4 7 5.2-4L20 17z"/><path d="M5 20.5h14"/>',
edit:'<path d="M4 20h4.5L20 8.5a2.1 2.1 0 0 0-3-3L5.5 17z"/><path d="m14.5 7 3 3"/>',
send:'<path d="M21 3 10.5 13.5M21 3l-6.8 18-3.7-7.5L3 9.8z"/>',
folder:'<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
zap:'<path d="M13 2.5 4.5 13.5H11L9.8 21.5 18.5 10H12z"/>',
user:'<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
calendar:'<rect x="4" y="5.5" width="16" height="15" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
checkCircle:'<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-5"/>',
alert:'<path d="M12 3.5 2.8 20h18.4z"/><path d="M12 10v4.5M12 17.4h.01" stroke-width="2.6"/>',
pip:'<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12.5" y="12" width="6" height="4.5" rx="1" fill="currentColor" stroke="none"/>',
lang:'<path d="M4 6h9M8.5 4v2c0 4-2.3 7.4-5 9.5M6 9c1.2 2.6 3.6 5 6.5 6.5"/><path d="m13.5 20 4-9 4 9M14.8 16.8h5.4"/>',
puzzle:'<path d="M10 4a2 2 0 1 1 4 0v2h5v5h-2a2 2 0 1 0 0 4h2v5h-5v-2a2 2 0 1 0-4 0v2H5v-5h2a2 2 0 1 0 0-4H5V6h5z"/>',
timer:'<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2.5 1.5M9.5 2.8h5"/>',
swap:'<path d="M4 7h13M13.5 3.5 17 7l-3.5 3.5M20 17H7M10.5 13.5 7 17l3.5 3.5"/>',
arrowUp:'<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>',
arrowDown:'<path d="M12 5v14M5.5 12.5 12 19l6.5-6.5"/>',
thumbUp:'<path d="M7 11v9H4v-9z"/><path d="M7 11l4.2-7.2c1.6 0 2.6 1.1 2.4 2.7L13 9.5h6.2c1 0 1.7.9 1.5 1.9l-1 6.6c-.2 1.1-1.1 2-2.2 2H7"/>',
thumbDown:'<path d="M7 13V4H4v9z"/><path d="M7 13l4.2 7.2c1.6 0 2.6-1.1 2.4-2.7L13 14.5h6.2c1 0 1.7-.9 1.5-1.9l-1-6.6c-.2-1.1-1.1-2-2.2-2H7"/>',
key:'<circle cx="8" cy="15.5" r="4.5"/><path d="m11.2 12.3 8.3-8.3M16 7.5l3 3M13.5 10l2.5 2.5"/>',
copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
info:'<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6h.01" stroke-width="2.6"/>'
};
function ic(name,cls){var body=(ICONS[name]||'').replace(/<(path|circle|rect|ellipse) /g,'<$1 pathLength="1" ');return '<svg class="ic '+(cls||'')+'" data-icon="'+name+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+body+'</svg>';}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function num(v,fallback){var n=Number(v);return isFinite(n)?n:(fallback||0);}
var _idCounter=0;
function newId(prefix){
 var c=(typeof crypto!=='undefined')?crypto:null;
 if(c&&typeof c.randomUUID==='function')return (prefix||'')+c.randomUUID();
 if(c&&typeof c.getRandomValues==='function'){
  var b=new Uint8Array(16);c.getRandomValues(b);
  b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
  var h=Array.prototype.map.call(b,function(x){return ('0'+x.toString(16)).slice(-2);}).join('');
  return (prefix||'')+h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
 }
 /* سياق غير آمن بلا WebCrypto: عدّاد + وقت، بلا مولّد عشوائي غير آمن */
 _idCounter++;
 return (prefix||'')+Date.now().toString(36)+'-'+_idCounter.toString(36)+'-'+
  (typeof performance!=='undefined'?Math.floor(performance.now()*1000).toString(36):'0');
}
function randomIndex(length){
 if(!length)return 0;
 var c=(typeof crypto!=='undefined')?crypto:null;
 if(c&&typeof c.getRandomValues==='function'){
  var a=new Uint32Array(1);c.getRandomValues(a);return a[0]%length;
 }
 _idCounter++;return (Date.now()+_idCounter)%length;
}
function $(s,r){return (r||document).querySelector(s);}
function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s));}
/* تطبيع عربي للبحث المحلي (نفس منطق الباكند): أ/إ/آ←ا، ة←ه، ى←ي،
   بلا تشكيل/تطويل، أرقام عربية←غربية، حروف صغيرة ومسافات مطوية */
function normalizeArabicSearch(value){
 return String(value==null?'':value)
  .replace(/[\u064B-\u065F\u0670\u0640]/g,'')
  .replace(/[\u0622\u0623\u0625\u0671]/g,'\u0627')
  .replace(/\u0629/g,'\u0647').replace(/\u0649/g,'\u064A')
  .replace(/[\u0660-\u0669]/g,function(d){return String(d.charCodeAt(0)-0x0660);})
  .replace(/[\u06F0-\u06F9]/g,function(d){return String(d.charCodeAt(0)-0x06F0);})
  .toLowerCase().replace(/\s+/g,' ').trim();
}
function arabicSearchMatch(haystack,query){
 var q=normalizeArabicSearch(query);if(!q)return true;
 var hay=normalizeArabicSearch(haystack);
 return q.split(' ').every(function(w){return hay.indexOf(w)>=0;});
}
function prefersReducedMotion(){
 return !!(window.matchMedia&&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
function scrollBehavior(){return prefersReducedMotion()?'auto':'smooth';}

/* ============ data ============ */
/* ============ المرحلة 3: كتالوج حقيقي من الباكند ============
   لا أعمال ثابتة في الواجهة. الأعمال تأتي من كتالوج صاحب الموقع
   المرخّص في الباكند (يدخله المالك/المشرف من صفحة الإدارة)،
   بترقيم صفحات وتمرير لا نهائي. بلا باكند أو كتالوج فارغ:
   حالة فارغة صادقة، ووضع الضيف المحلي يبقى كما هو. */
var CATALOG_BY_ID={};
var CATALOG_DETAIL={};   /* id -> {state, chapters, error} */
var CATALOG_MISSING={};  /* id -> وقت التأكد من غيابه */
var CATALOG_GENRES={state:'idle',list:[]};
var CATALOG_GRADS=[['#7a4a8c','#2b1b3d'],['#274b8f','#0d1830'],
 ['#1f6e5c','#0b2a24'],['#8f3a27','#2e120c'],['#5c2b8f','#1c0f30'],
 ['#2b7a4a','#0f2e1c'],['#8f2b4a','#2e0f1a'],['#2b5c7a','#0f2233']];
var WORK_STATUS_KEYS={ongoing:'ongoing',completed:'completed',
 hiatus:'onHiatus',cancelled:'cancelled'};
function catalogGradient(id){
 var h=0,s=String(id||'');
 for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;
 return CATALOG_GRADS[h%CATALOG_GRADS.length];
}
function absoluteCatalogUrl(url){
 var u=String(url||'').trim();
 if(!u)return'';
 if(/^(https?:|data:|blob:)/i.test(u))return u;
 if(u.charAt(0)==='/')return backendUrl()+u;
 return u;
}
function workDateLabel(ts){
 if(!ts)return'';
 var d=new Date(ts);
 return d.getFullYear()+'/'+(d.getMonth()+1)+'/'+d.getDate();
}
function normalizeWork(raw){
 if(!raw||!raw.id)return null;
 var w={
  id:String(raw.id),title:String(raw.title||''),
  author:raw.author||'',desc:raw.description||raw.desc||'',
  genres:Array.isArray(raw.genres)?raw.genres:[],
  status:raw.status||'ongoing',year:raw.year||null,
  coverUrl:absoluteCatalogUrl(raw.coverUrl),
  source:raw.source||'catalog',
  sourceName:raw.sourceName||(raw.source==='mangadex'?t('mangaDexOfficial'):
   raw.source==='owner'?t('ownerSource'):t('siteCatalog')),
  chapters:raw.chapterCount!=null?num(raw.chapterCount):num(raw.chapters),
  latestChapter:raw.latestChapter!=null?raw.latestChapter:null,
  updatedAt:raw.updatedAt||0,createdAt:raw.createdAt||0,
  updated:workDateLabel(raw.updatedAt),
  published:raw.published,pinned:!!raw.pinned,
  c:catalogGradient(raw.id),
  sym:(String(raw.title||'?').trim().charAt(0)||'?').toUpperCase(),
  rating:null
 };
 CATALOG_BY_ID[w.id]=w;
 delete CATALOG_MISSING[w.id];
 return w;
}
function work(id){return CATALOG_BY_ID[id]||null;}
function workNotFoundHTML(){return pageHead(t('titleNotFound'))+
 emptyHTML('search',t('titleNotFound'),t('theLinkMayBeOldOr_015da'));}
function validWorks(ids){return (ids||[]).map(work).filter(Boolean);}
function catalogWorks(){
 return Object.keys(CATALOG_BY_ID).map(function(id){return CATALOG_BY_ID[id];})
  .sort(function(a,b){return b.updatedAt-a.updatedAt;});
}
function statusLabel(w){
 return WORK_STATUS_KEYS[w.status]?t(WORK_STATUS_KEYS[w.status]):(w.status||'');
}

/* قوائم مرقّمة لكل سياق: home / search / sugg */
function catalogList(name){
 if(!ui.catalogLists)ui.catalogLists={};
 if(!ui.catalogLists[name])
  ui.catalogLists[name]={state:'idle',items:[],page:0,total:0,hasMore:false,
   paramsKey:'',params:null,loading:false,loadingMore:false,error:null};
 return ui.catalogLists[name];
}
function catalogListParamsKey(params){return JSON.stringify(params||{});}
function refreshCatalogView(name){
 if(name==='search'){
  var box=$('#searchResults');
  if(box&&view==='search'){box.innerHTML=searchResultsHTML();bindCatalogSentinels();return;}
 }
 if(view==='home'||view==='search'||view==='suggestions'||view==='updates'||
    view==='recommendations'||view==='library')
  render(true);
}
function fetchCatalogList(name,params,opts){
 opts=opts||{};
 var list=catalogList(name);
 params=params||{sort:'updated',limit:24};
 var key=catalogListParamsKey(params);
 if(!backendUrl()){
  list.state='nobackend';list.items=[];list.total=0;list.hasMore=false;
  list.paramsKey=key;list.params=params;list.loading=false;
  return Promise.resolve(list);
 }
 if(list.loading){
  /* طلب بمعايير مختلفة أثناء التحميل يُنفَّذ بعد الحالي لا يُبتلع */
  if(list.paramsKey!==key&&list._promise)
   return list._promise.then(function(){
    return fetchCatalogList(name,params,opts);});
  return list._promise||Promise.resolve(list);
 }
 if(!opts.append&&!opts.force&&list.paramsKey===key&&
    (list.state==='ok'||list.state==='error'))
  return Promise.resolve(list);
 if(list.paramsKey!==key){list.items=[];list.page=0;list.total=0;list.hasMore=false;}
 list.paramsKey=key;list.params=params;
 list.loading=true;list.loadingMore=!!opts.append;list.error=null;
 if(!list.items.length)list.state='loading';
 var page=opts.append?list.page+1:1;
 var reqParams={page:page,limit:params.limit||24,genre:params.genre||'',
  status:params.status||'',year:params.year||'',sort:params.sort||'updated'};
 var source=params.source||'all';
 var qs='q='+encodeURIComponent(params.q||'')+
  '&page='+page+'&limit='+(params.limit||24)+
  '&genre='+encodeURIComponent(params.genre||'')+
  '&status='+encodeURIComponent(params.status||'')+
  '&year='+encodeURIComponent(params.year||'')+
  '&sort='+encodeURIComponent(params.sort||'updated')+
  '&source='+encodeURIComponent(source);
 list._promise=api('/api/search?'+qs)
 .then(function(res){
  var works=((res&&res.works)||[]).map(normalizeWork).filter(Boolean);
  if(opts.append){
   var seen={};list.items.forEach(function(w){seen[w.id]=1;});
   list.items=list.items.concat(works.filter(function(w){return !seen[w.id];}));
  }else list.items=works;
  list.page=res.page||page;list.total=res.total||list.items.length;
  list.hasMore=!!res.hasMore;list.state='ok';
  list.unavailable=res.unavailable||[];
  list.sources=res.sources||[];
  list.source=source;
  list.loading=false;list.loadingMore=false;
  refreshCatalogView(name);
  return list;
 }).catch(function(e){
  list.loading=false;list.loadingMore=false;list.error=e;
  list.state=list.items.length?'ok':'error';
  refreshCatalogView(name);
  return list;
 });
 return list._promise;
}
function loadMoreCatalog(name){
 var list=catalogList(name);
 if(!list.hasMore||list.loading||!list.params)return;
 fetchCatalogList(name,list.params,{append:true});
}
var _catalogObserver=null;
function bindCatalogSentinels(){
 if(typeof IntersectionObserver==='undefined')return;
 if(_catalogObserver)_catalogObserver.disconnect();
 var nodes=$$('.load-sentinel');
 if(!nodes.length)return;
 _catalogObserver=new IntersectionObserver(function(entries){
  entries.forEach(function(en){
   if(en.isIntersecting)
    loadMoreCatalog(en.target.getAttribute('data-list'));
  });
 },{rootMargin:'600px'});
 nodes.forEach(function(n){_catalogObserver.observe(n);});
}
function musashiLoaderHTML(){return '<div class="musashi-loader" aria-hidden="true"><span class="mon-coin">文</span><span class="katana"></span></div>';}
function skeletonGridHTML(n){
 var cards='';
 for(var i=0;i<(n||6);i++)
  cards+='<div><div class="skeleton-card"></div><div class="skeleton-line"></div></div>';
 return musashiLoaderHTML()+t('text_0baf9')+cards+'</div>';
}
function skeletonRowsHTML(n){
 var rows='';
 for(var i=0;i<(n||4);i++)
  rows+='<div class="skeleton-row"><div class="skeleton-avatar"></div>'+
   '<div class="skeleton-lines"><div class="skeleton-line"></div>'+
   '<div class="skeleton-line"></div></div></div>';
 return musashiLoaderHTML()+t('text_290d8')+rows+'</div>';
}
/* حالة قائمة كتالوج: تحميل/بلا باكند/خطأ+إعادة/فارغ — أو '' إن فيها أعمال */
function catalogStateHTML(list,emptyBig,emptySmall){
 if(list.items.length)return'';
 if(list.state==='loading'||list.state==='idle')
  return skeletonGridHTML(6);
 if(list.state==='nobackend')
  return '<div class="catalog-state">'+
   emptyHTML('book',t('theCatalogNeedsTheBackend'),
    t('realTitlesComeFromTheLicensed_7f3b2'))+
   t('setBackendURL_946b2');
 if(list.state==='error')
  return '<div class="catalog-state">'+
   emptyHTML('alert',t('couldNotLoadTheCatalog'),
    t('theBackendIsNotRespondingMake_251b4'))+
   t('retry_ffcc2');
 return '<div class="catalog-state">'+emptyHTML('book',emptyBig,emptySmall)+'</div>';
}
function catalogLoadMoreHTML(list,name){
 if(!list.items.length)return'';
 var h='<div class="load-sentinel" data-list="'+esc(name)+'"></div>';
 if(list.loadingMore)
  h+=t('loadingMore_71c95');
 else if(list.hasMore)
  h+='<button class="btn ghost block load-more" data-action="catalog-more" data-id="'+esc(name)+t('loadMore_9e236');
 return h;
}
/* جلب أعمال بمعرّفاتها (مفضلة/سجل/قوائم/توصيات...) مرة واحدة */
var _ensureWorksPending={};
function ensureWorks(ids){
 var missing=(ids||[]).filter(function(id){
  return id&&!CATALOG_BY_ID[id]&&!CATALOG_MISSING[id]&&!_ensureWorksPending[id];
 });
 if(!missing.length||!backendUrl())return Promise.resolve();
 missing.forEach(function(id){_ensureWorksPending[id]=1;});
 return api('/api/reader/works?ids='+missing.map(encodeURIComponent).join(','))
 .then(function(res){
  var found={};
  ((res&&res.works)||[]).forEach(function(raw){
   var w=normalizeWork(raw);if(w)found[w.id]=1;
  });
  missing.forEach(function(id){
   delete _ensureWorksPending[id];
   if(!found[id])CATALOG_MISSING[id]=now();
  });
  if(view!=='reader')render(true);
 }).catch(function(){
  missing.forEach(function(id){delete _ensureWorksPending[id];});
 });
}
function ensureWorkDetail(id,force){
 if(typeof localWorkById==='function'&&localWorkById(id)){
  if(typeof registerLocalWorks==='function')registerLocalWorks();
  return Promise.resolve(CATALOG_DETAIL[id]);
 }
 var d=CATALOG_DETAIL[id];
 if(!backendUrl()){
  CATALOG_DETAIL[id]={state:'nobackend',chapters:[],error:null};
  return Promise.resolve(CATALOG_DETAIL[id]);
 }
 if(d&&d.state==='loading')return Promise.resolve(d);
 if(d&&!force&&(d.state==='ok'||d.state==='error'||d.state==='notfound'))
  return Promise.resolve(d);
 CATALOG_DETAIL[id]={state:'loading',chapters:d?d.chapters:[],error:null};
 return api('/api/reader/works/'+encodeURIComponent(id)).then(function(res){
  normalizeWork(res.work);
  CATALOG_DETAIL[id]={state:'ok',chapters:res.chapters||[],error:null};
  if((view==='detail'||view==='comments')&&viewParam===id)render(true);
  return CATALOG_DETAIL[id];
 }).catch(function(e){
  CATALOG_DETAIL[id]={state:(e&&e.status===404)?'notfound':'error',
   chapters:[],error:e};
  if(e&&e.status===404)CATALOG_MISSING[id]=now();
  if((view==='detail'||view==='comments')&&viewParam===id)render(true);
  return CATALOG_DETAIL[id];
 });
}
function fetchCatalogGenres(force){
 if(!backendUrl()){CATALOG_GENRES={state:'nobackend',list:[]};return;}
 if(CATALOG_GENRES.state==='loading')return;
 if(!force&&(CATALOG_GENRES.state==='ok'||CATALOG_GENRES.state==='error'))return;
 CATALOG_GENRES.state='loading';
 api('/api/catalog/genres').then(function(res){
  CATALOG_GENRES={state:'ok',list:res.genres||[]};
  if(view==='suggestions'||view==='search')render(true);
 }).catch(function(){
  CATALOG_GENRES={state:'error',list:[]};
 });
}
function resetCatalogCache(){
 CATALOG_BY_ID={};CATALOG_DETAIL={};CATALOG_MISSING={};
 CATALOG_GENRES={state:'idle',list:[]};
 if(typeof ui!=='undefined')ui.catalogLists={};
 if(typeof SOURCE_ADAPTER!=='undefined')
  SOURCE_ADAPTER.requestLayer.clearCache();
}
/* حالة API التالية موثقة بفحص شبكي فعلي بتاريخ 2026-12-16:
   طلب الصفحة الرئيسية و/wp-json/ لكل مصدر وتسجيل رمز الحالة وCORS. */
var API_CHECKED='2026-12-16';
var SOURCES_SEED=[
{id:'teamx',name:'Team X',url:'https://fareeqx.com',apiKind:'none',apiPath:null,adapterStatus:'partial',
 apiLabelKey:'noAPIPublicExposedResponseCheck_04b9c',
 apiDetailKey:'homePageRespondsAndWpJson_99737'},
{id:'swat',name:'MangaSwat',url:'https://meshmanga.com',apiKind:'none',apiPath:null,adapterStatus:'partial',
 apiLabelKey:'noAPIPublicExposedResponseCheck_04b9c',
 apiDetailKey:'homePageRespondsAndWpJson_765ba'},
{id:'tek',name:'MangaTek',url:'https://mangatek.com',apiKind:'blocked',apiPath:null,adapterStatus:'protected',
 apiLabelKey:'blockedByACheckCloudflareCan_141dc',
 apiDetailKey:'theHomePageAndWpJson_06140'},
{id:'lek',name:'مانجا ليك',url:'https://mangaleknet.com',apiKind:'api',apiPath:'/wp-json/',adapterStatus:'working',
 apiLabelKey:'apiPublicAvailableWordPressREST',
 apiDetailKey:'wpJsonRespondingJSONAndHas_8da78'},
{id:'starz',name:'Manga Starz',url:'https://starzmanga.org',apiKind:'blocked',apiPath:null,adapterStatus:'protected',
 apiLabelKey:'botProtectionNoAPIConfirmed',
 apiDetailKey:'responsesAreFluctuatingBetweenAndA_bf2a7'},
{id:'azora',name:'Azora',url:'https://azorafly.com',apiKind:'none',apiPath:null,adapterStatus:'partial',
 apiLabelKey:'noAPIPublicExposedResponseCheck_04b9c',
 apiDetailKey:'homePageRespondsAndWpJson_765ba'},
{id:'asq',name:'مانجا العاشق',url:'https://3asq.online',apiKind:'api',apiPath:'/wp-json/',adapterStatus:'working',
 apiLabelKey:'apiPublicAvailableWordPressRESTWp_9169e',
 apiDetailKey:'wpJsonRespondingJSONAndHas_74838'},
{id:'dar',name:'MangaDar',url:'https://mangadar.com',apiKind:'down',apiPath:null,adapterStatus:'down',
 apiLabelKey:'theSiteIsnTRespondingFrom_6d33c',
 apiDetailKey:'replyThenTheConnectionFailedOn_d4ed4'},
{id:'hijala',name:'Hijala',url:'',apiKind:'nourl',apiPath:null,adapterStatus:'down',
 apiLabelKey:'noLinkAddTheLinkTo_b1e6c',
 apiDetailKey:'thisSourceSLinkIsnT_1d092'}
];
function sourceFromSeed(x){return{id:x.id,name:x.name,url:x.url,enabled:true,status:'unknown',healthState:'unknown',ms:null,checkedAt:null,
 apiKind:x.apiKind,apiPath:x.apiPath,apiLabel:'',apiLabelKey:x.apiLabelKey,apiDetail:'',apiDetailKey:x.apiDetailKey,apiChecked:API_CHECKED,
 adapterStatus:x.adapterStatus||'partial',lastChecked:null};}
