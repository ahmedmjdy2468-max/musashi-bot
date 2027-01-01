/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ كتالوج مصادر بعيد (SourceCatalog) ============
   تعريفات JSON من raw.githubusercontent.com فقط (رابط يضبطه المستخدم
   في الإعدادات). حدّ صارم: أنواع MAD/Them وأي sExt غير معروف
   تُعرَف للعرض وفحص الصحة فقط وترفض كل عمليات المحتوى بسبب عربي
   واضح — لا كشط HTML، لا Referer/Cookie/Authorization، لا تجاوز
   حماية. المحتوى الوحيد: كتالوج موساشي المرخّص (sExt: Licensed)
   عبر API الموقع نفسه (SOURCE_ADAPTER.registerLicensed('catalog')). */
var SOURCE_CATALOG_FIELDS=['id','name','baseUrl','sExt','headers','sorts',
 'sortUrls','listUrl','tagPrefix','genre','genreUrls','olds'];
var SOURCE_CATALOG_KNOWN=['MAD','Them','Licensed'];
var SOURCE_CATALOG_UNLICENSED='مصدر خارجي غير مرخّص: للعرض والفحص فقط، ولا يُجلب منه أي محتوى.';
var SOURCE_CATALOG_STATUS_AR={working:'يعمل',partial:'جزئي',down:'متوقف',protected:'محمي'};
var SOURCE_CATALOG_TTL_MS=6*60*60*1000;
var SOURCE_CATALOG_URL_KEY='musashi_source_catalog_url_v1';
/* تعريفات افتراضية مدمجة وقت البناء من manga-site/sources.arabic.json
   (22 مصدرًا) — تظهر فورًا بلا لصق رابط. رابط بعيد محفوظ يتجاوزها. */
var SOURCE_CATALOG_DEFAULT_DEFS=/*__DEFAULT_SOURCES__*/[];
var SOURCE_CATALOG_CACHE_KEY='musashi_source_catalog_cache_v1';
function scIsObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function scIsStrArr(v){return Array.isArray(v)&&v.every(function(x){return typeof x==='string';});}
function scStripHeaders(headers){
 var out={};
 if(!scIsObj(headers))return out;
 Object.keys(headers).forEach(function(k){
  var low=k.toLowerCase();
  if(low==='referer'||low==='cookie'||low==='authorization'||
     low==='proxy-authorization'||low==='x-api-key')return;
  if(typeof headers[k]==='string')out[k]=headers[k];
 });
 return out;
}
function scValidBaseUrl(value){
 if(typeof value!=='string'||!value.trim())return null;
 var u;try{u=new URL(value);}catch(e){return null;}
 if(u.username||u.password)return null;
 if(u.protocol==='https:')return u;
 if(u.protocol==='http:'&&(u.hostname==='localhost'||
    u.hostname==='127.0.0.1'||u.hostname==='::1'))return u;
 return null;
}
/* تحقق مخطط دقيق: حقول أحد عشر بالضبط، أزواج sorts/genre متساوية،
   مكرر/غير صالح يُتخطى مع تشخيص. sExt غير معروف = معروف-غير-مرخّص. */
function validateSourceDefs(input){
 var diagnostics=[],sources=[];
 if(!Array.isArray(input)){
  return{sources:sources,diagnostics:[{index:-1,id:null,
   errors:['الجذر يجب أن يكون مصفوفة JSON من تعريفات المصادر.']}]};
 }
 var seen={};
 input.forEach(function(item,index){
  var errors=[];
  var id=scIsObj(item)&&typeof item.id==='string'?item.id:null;
  if(!scIsObj(item)){
   diagnostics.push({index:index,id:id,errors:['العنصر يجب أن يكون كائنًا.']});
   return;
  }
  SOURCE_CATALOG_FIELDS.forEach(function(f){
   if(!(f in item))errors.push('الحقل المطلوب مفقود: '+f);
  });
  Object.keys(item).forEach(function(k){
   if(SOURCE_CATALOG_FIELDS.indexOf(k)<0)errors.push('حقل غير معروف: '+k);
  });
  if(typeof item.id!=='string'||!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(item.id||''))
   errors.push('id يجب أن يكون نصًا (حروف/أرقام/-/_ حتى 64).');
  if(typeof item.name!=='string'||!item.name.trim()||item.name.length>120)
   errors.push('name يجب أن يكون نصًا غير فارغ (حتى 120 حرفًا).');
  var base=scValidBaseUrl(item.baseUrl);
  if(!base)errors.push('baseUrl يجب أن يكون رابط HTTPS صالحًا (أو http://localhost للتطوير).');
  if(typeof item.sExt!=='string'||!item.sExt.trim())
   errors.push('sExt يجب أن يكون نصًا غير فارغ.');
  if(!scIsObj(item.headers)||!Object.keys(item.headers||{}).every(function(k){
    return typeof item.headers[k]==='string';}))
   errors.push('headers يجب أن يكون كائنًا قيمه نصوص.');
  ['sorts','sortUrls','genre','genreUrls','olds'].forEach(function(f){
   if(!scIsStrArr(item[f]))errors.push(f+' يجب أن يكون مصفوفة نصوص.');
  });
  if(scIsStrArr(item.sorts)&&scIsStrArr(item.sortUrls)&&
     item.sorts.length!==item.sortUrls.length)
   errors.push('sorts وsortUrls يجب أن يتساوى طولاهما (أزواج مرتبطة).');
  if(scIsStrArr(item.genre)&&scIsStrArr(item.genreUrls)&&
     item.genre.length!==item.genreUrls.length)
   errors.push('genre وgenreUrls يجب أن يتساوى طولاهما (أزواج مرتبطة).');
  if(typeof item.listUrl!=='string')errors.push('listUrl يجب أن يكون نصًا.');
  if(typeof item.tagPrefix!=='string')errors.push('tagPrefix يجب أن يكون نصًا.');
  if(scIsStrArr(item.olds)&&item.olds.some(function(o){return !scValidBaseUrl(o);}))
   errors.push('olds يحتوي رابطًا غير HTTPS صالح.');
  if(errors.length){diagnostics.push({index:index,id:id,errors:errors});return;}
  if(seen[item.id]){
   diagnostics.push({index:index,id:id,
    errors:['معرّف مكرر — تُخطّي هذا التعريف: '+item.id]});
   return;
  }
  seen[item.id]=true;
  var licensed=item.sExt==='Licensed';
  sources.push({id:item.id,name:item.name.trim(),
   baseUrl:base.href.replace(/\/+$/,''),sExt:item.sExt,
   headers:scStripHeaders(item.headers),
   sorts:item.sorts.slice(),sortUrls:item.sortUrls.slice(),
   listUrl:item.listUrl,tagPrefix:item.tagPrefix,
   genre:item.genre.slice(),genreUrls:item.genreUrls.slice(),
   olds:item.olds.map(function(o){return scValidBaseUrl(o).href.replace(/\/+$/,'');}),
   licensed:licensed,
   recognized:SOURCE_CATALOG_KNOWN.indexOf(item.sExt)>=0,
   contentAllowed:licensed,
   reason:licensed?null:SOURCE_CATALOG_UNLICENSED});
 });
 return{sources:sources,diagnostics:diagnostics};
}
function validateSourceCatalogUrl(value){
 if(typeof value!=='string'||!value.trim())
  return{ok:false,error:'رابط كتالوج المصادر فارغ.'};
 var u;try{u=new URL(value.trim());}catch(e){
  return{ok:false,error:'رابط كتالوج المصادر غير صالح.'};}
 if(u.protocol!=='https:'||u.hostname!=='raw.githubusercontent.com'||
    u.username||u.password)
  return{ok:false,error:'رابط كتالوج المصادر يجب أن يكون رابط ملف عام وآمن.'};
 return{ok:true,url:u.href};
}

var SourceCatalog=(function(){
 var deps={fetch:null,sleep:null,now:null,storage:null};
 var state={url:'',sources:[],diagnostics:[],fetchedAt:null,
  cached:false,stale:false,error:'',isDefault:false};
 function storage(){
  if(deps.storage)return deps.storage;
  try{return localStorage;}catch(e){return null;}
 }
 function nowMs(){return deps.now?deps.now():Date.now();}
 function sleep(ms){
  return deps.sleep?deps.sleep(ms)
   :new Promise(function(r){setTimeout(r,ms);});
 }
 function loadCache(){
  var st=storage();if(!st)return null;
  try{
   var raw=st.getItem(SOURCE_CATALOG_CACHE_KEY);
   if(!raw)return null;
   var parsed=JSON.parse(raw);
   if(!parsed||!Array.isArray(parsed.sources))return null;
   return parsed;
  }catch(e){return null;}
 }
 function saveCache(){
  var st=storage();if(!st)return;
  try{st.setItem(SOURCE_CATALOG_CACHE_KEY,JSON.stringify({
   url:state.url,sources:state.sources,
   diagnostics:state.diagnostics,fetchedAt:state.fetchedAt}));}catch(e){}
 }
 var _defaultCache=null;
 function defaultSources(){
  if(_defaultCache)return _defaultCache;
  var v=validateSourceDefs(
   typeof SOURCE_CATALOG_DEFAULT_DEFS!=='undefined'
    ?SOURCE_CATALOG_DEFAULT_DEFS:[]);
  _defaultCache=v;
  return v;
 }
 function loadDefaults(){
  var v=defaultSources();
  state.sources=v.sources;state.diagnostics=v.diagnostics;
  state.fetchedAt=null;state.cached=false;state.stale=false;
  state.error='';state.isDefault=true;
  return state;
 }
 function getUrl(){
  if(state.url)return state.url;
  var st=storage();
  try{return (st&&st.getItem(SOURCE_CATALOG_URL_KEY))||'';}catch(e){return '';}
 }
 function setUrl(url){
  var check=validateSourceCatalogUrl(url);
  if(!check.ok)return check;
  state.url=check.url;
  var st=storage();
  try{if(st)st.setItem(SOURCE_CATALOG_URL_KEY,check.url);}catch(e){}
  return check;
 }
 function fetchOnce(url){
  var f=deps.fetch||(typeof fetch!=='undefined'?fetch:null);
  if(!f)return Promise.reject(new Error('لا توجد شبكة متاحة.'));
  return f(url,{method:'GET',cache:'no-store'}).then(function(r){
   if(!r.ok){var e=new Error('http '+r.status);e.httpStatus=r.status;throw e;}
   return r.json();
  });
 }
 /* refresh(force?): كاش TTL 6 ساعات، إعادة 3 بتراجع أسي (لا 4xx)،
    وعند فشل الشبكة يُستخدم آخر كاش محفوظ مع علامة stale. */
 function refresh(force){
  var url=getUrl();
  if(!url)return Promise.resolve(loadDefaults());
  var check=validateSourceCatalogUrl(url);
  if(!check.ok)return Promise.reject(new Error(check.error));
  state.isDefault=false;
  state.url=check.url;
  var cached=loadCache();
  if(cached&&cached.url===check.url){
   state.sources=cached.sources;state.diagnostics=cached.diagnostics||[];
   state.fetchedAt=cached.fetchedAt;
   if(!force&&cached.fetchedAt&&
      nowMs()-cached.fetchedAt<SOURCE_CATALOG_TTL_MS){
    state.cached=true;state.stale=false;state.error='';
    return Promise.resolve(state);
   }
  }
  function attempt(n){
   return fetchOnce(check.url).then(function(raw){
    var v=validateSourceDefs(raw);
    state.sources=v.sources;state.diagnostics=v.diagnostics;
    state.fetchedAt=nowMs();state.cached=false;state.stale=false;
    state.error='';saveCache();
    return state;
   }).catch(function(err){
    var retryable=!err||!err.httpStatus||err.httpStatus>=500;
    if(retryable&&n<3)
     return sleep(500*Math.pow(2,n-1)).then(function(){return attempt(n+1);});
    if(cached&&cached.url===check.url){
     state.cached=true;state.stale=true;
     state.error=String(err&&err.message||err);
     return state;
    }
    throw err;
   });
  }
  return attempt(1);
 }
 return{
  _deps:deps,
  validate:validateSourceDefs,
  validateUrl:validateSourceCatalogUrl,
  getUrl:getUrl,setUrl:setUrl,refresh:refresh,
  listSources:function(){
   if(!state.sources.length){
    var c=getUrl()?loadCache():null;
    if(c&&c.url===getUrl()){state.sources=c.sources;
     state.diagnostics=c.diagnostics||[];
     state.fetchedAt=c.fetchedAt;state.url=c.url||state.url;
     state.cached=true;state.isDefault=false;}
    else if(!getUrl())loadDefaults();
   }
   return state.sources.slice();
  },
  defaultCount:function(){return defaultSources().sources.length;},
  getSource:function(id){
   return this.listSources().filter(function(s){return s.id===id;})[0]||null;
  },
  /* مطابقة baseUrl/olds للتعرّف فقط — لا جلب محتوى منها أبدًا */
  matchUrl:function(rawUrl){
   var u;try{u=new URL(String(rawUrl||''));}catch(e){return null;}
   var host=u.hostname.toLowerCase(),found=null;
   this.listSources().forEach(function(s){
    if(found)return;
    [s.baseUrl].concat(s.olds||[]).forEach(function(c){
     if(found)return;
     try{
      if(new URL(c).hostname.toLowerCase()===host)
       found={source:s,matched:c===s.baseUrl?'baseUrl':'olds'};
     }catch(e){}
    });
   });
   return found;
  },
  state:function(){return state;},
  statusLabel:function(status){
   if(status==='unknown')return 'غير معروف';
   return SOURCE_CATALOG_STATUS_AR[status]||status||'';
  }
 };
})();

/* ============ واجهة المحلّل الموحدة ============
   search(query,page?) / popular(page?) / latest(page?) /
   details(idOrUrl) / chapters(idOrUrl) / pageImage(chapterIdOrUrl)
   المرخّص فقط يعمل (كتالوج الموقع)؛ MAD/Them/غير المعروف يرفض. */
function sourceParserFor(def){
 if(def&&def.licensed&&typeof SOURCE_ADAPTER!=='undefined'){
  return{id:def.id,name:def.name,sExt:def.sExt,licensed:true,
   search:function(q,page){
    return SOURCE_ADAPTER.search('catalog',q||'',{page:page||1});},
   popular:function(page){
    return SOURCE_ADAPTER.search('catalog','',{page:page||1,sort:'chapters'});},
   latest:function(page){
    return SOURCE_ADAPTER.search('catalog','',{page:page||1,sort:'updated'});},
   details:function(id){return SOURCE_ADAPTER.getManga('catalog',id);},
   chapters:function(id){return SOURCE_ADAPTER.getChapters('catalog',id);},
   pageImage:function(chapterId){
    return SOURCE_ADAPTER.getPages('catalog',chapterId);}};
 }
 var reject=function(){
  var e=new Error(SOURCE_CATALOG_UNLICENSED);
  e.code='unlicensed_source';
  return Promise.reject(e);
 };
 return{id:def?def.id:'unknown',name:def?def.name:'غير معروف',
  sExt:def?def.sExt:'?',licensed:false,
  search:reject,popular:reject,latest:reject,
  details:reject,chapters:reject,pageImage:reject};
}

/* ============ واجهة: بطاقة كتالوج المصادر (مصادر + إعدادات) ============ */
function sourceCatalogCardHTML(){
 var st=SourceCatalog.state();
 var list=SourceCatalog.listSources();
 var url=SourceCatalog.getUrl();
 var updated=st.fetchedAt
  ?new Date(st.fetchedAt).toLocaleString(tt('ar-EG','en-GB')):'—';
 var cacheTxt=st.isDefault
  ?tt('افتراضي مدمج','Built-in default')
  :st.fetchedAt
  ?(st.stale?tt('نسخة قديمة (فشل التحديث — تُعرض آخر محفوظة)','Old copy (refresh failed — showing last saved)')
    :st.cached?tt('من النسخة المحفوظة','From the saved copy'):tt('محدّث الآن','Fresh'))
  :tt('لا نسخة محفوظة بعد','No saved copy yet');
 var h='<div class="card" style="margin-bottom:14px;overflow:hidden"><b>'+
  tt('كتالوج المصادر البعيد','Remote source catalog')+'</b>'+
  '<div class="hint" style="line-height:1.8;margin-top:8px">'+
  tt('المصادر العربية الافتراضية مدمجة وتظهر فورًا بلا رابط. اختياريًا ضع رابط ملف مصادر عام لتجاوزها؛ تحديث المصدر يكون بتحرير ذلك الملف فقط. المصادر الخارجية للفحص والعرض فقط، ولا يُجلب منها محتوى غير مرخّص؛ المحتوى من كتالوج موساشي المرخّص فقط.',
     'Built-in Arabic sources appear immediately with no URL. Optionally paste a public source-file URL to override them; updating a source is a file edit only. External sources are for checking and display only, with no unlicensed content fetching; content comes from the licensed Musashi catalog only.')+'</div>'+
  '<div class="field" style="margin-top:12px"><label for="sourceCatalogUrl">'+
  tt('رابط كتالوج المصادر (اختياري — تجاوز الافتراضي)','Source catalog URL (optional override)')+'</label>'+
  '<input id="sourceCatalogUrl" dir="ltr" style="text-align:left;width:100%;box-sizing:border-box" '+
  'placeholder="'+tt('الصق رابط ملف المصادر هنا','Paste the sources file URL here')+'" value="'+
  esc(url)+'"></div>'+
  '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">'+
  '<button class="btn" data-action="source-catalog-save" style="flex:1 1 140px;min-height:44px">'+
  tt('حفظ الرابط','Save URL')+'</button>'+
  '<button class="btn ghost" data-action="source-catalog-refresh" style="flex:1 1 140px;min-height:44px">'+
  ic('refresh','sm')+tt('تحديث الآن','Refresh now')+'</button></div>'+
  '<div class="sub" style="margin-top:10px;line-height:1.9">'+
  tt('آخر تحديث: ','Last updated: ')+esc(updated)+' · '+
  tt('حالة النسخة: ','Copy status: ')+esc(cacheTxt)+' · '+
  tt('المصادر: ','Sources: ')+num(list.length)+
  (st.diagnostics&&st.diagnostics.length
   ?' · '+tt('تعريفات متخطاة: ','Skipped definitions: ')+num(st.diagnostics.length):'')+
  '</div>';
 if(st.error)h+='<div class="hint" style="color:var(--red,#f87171)">'+
  esc(st.error)+'</div>';
 if(list.length){
  h+='<div style="margin-top:10px;display:grid;gap:8px">'+list.map(function(s){
   var health=(typeof ui!=='undefined'&&ui.sourceCatalogHealth&&
    ui.sourceCatalogHealth[s.id])||null;
   var status=health?health.status:(s.licensed?'working':'partial');
   var dispName=s.licensed
    ?tt(s.name,'Musashi licensed catalog')
    :tt(s.name,(function(){try{return new URL(s.baseUrl).hostname;}
      catch(e){return s.id;}})());
   return '<div class="row" style="min-width:0;flex-wrap:wrap"><span class="set-icon">'+
    ic(s.licensed?'checkCircle':'globe')+'</span>'+
    '<div class="info" style="min-width:0;flex:1 1 150px"><div class="t">'+esc(dispName)+
    ' <span class="badge">'+esc(s.licensed?tt('مرخّص','Licensed'):tt('غير مرخّص','Unlicensed'))+'</span></div>'+
    '<div class="m">'+esc(s.licensed
     ?tt('كتالوج الموقع المرخّص','Licensed site catalog')
     :tt('النطاق مخفي — فحص صحة فقط، بلا جلب محتوى','Domain hidden — health check only, no content fetch'))+'</div>'+
    '<div class="m">'+tt('الحالة: ','Status: ')+
    esc(tt(SourceCatalog.statusLabel(status),status==='unknown'?'Unknown':status))+
    (s.licensed?' · '+tt('مرخّص — بحث وفصول وصفحات من كتالوج الموقع','Licensed — search/chapters/pages from the site catalog')
     :' · '+esc(tt(s.reason||SOURCE_CATALOG_UNLICENSED,
       'Unlicensed external source: definition known for health-check/display only, no content is fetched. Content comes from the licensed Musashi catalog only.')))+
    '</div></div>'+
    '<button class="ping-btn" data-action="source-catalog-health" data-id="'+
    esc(s.id)+'" style="min-height:44px;flex:0 0 auto">'+
    tt('فحص الصحة','Health check')+'</button></div>';
  }).join('')+'</div>';
 }else{
  h+='<div class="sub" style="margin-top:10px;line-height:1.8">'+
   tt('لا تعريفات بعد — احفظ الرابط ثم اضغط «تحديث الآن». بلا بيانات وهمية.',
      'No definitions yet — save the URL then tap “Refresh now”. No fake data.')+'</div>';
 }
 return h+'</div>';
}
