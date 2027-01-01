/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ طبقة محوّلات المصادر الموحدة (Adapter Layer) ============
   الواجهة الموحدة لكل مصدر:
   {
     id: string, name: string,
     status: 'working' | 'partial' | 'down' | 'protected',
     lastChecked: number|null,          // وقت آخر فحص صحة (ms)
     search(query):    Promise<Manga[]>,
     getManga(id):     Promise<MangaDetails>,
     getChapters(mangaId): Promise<Chapter[]>,
     getPages(chapterId):  Promise<string[]>,  // روابط الصور
     healthCheck(force?):  Promise<{ok,via,code,ms,checkedAt,cached}>
   }
   حدّ صارم: لا كشط (scraping) ولا تجاوز حماية ولا endpoints مخفية هنا.
   دوال المحتوى ترفض حتى يُسجَّل محوّل مرخّص عبر
   SOURCE_ADAPTER.registerLicensed(id, impl) لمصدر تملك إذنًا أو
   API رسميًا موثّقًا له. healthCheck وحده يعمل فعليًا.
   رابط الباكند (المرحلة 2): الحسابات والمزامنة والتعليقات والتوصيات
   والترتيب وفحص صحة المصادر تمر عبره. ضع رابط الباكند المنشور هنا،
   مثال: 'https://api.example.com' — أو اضبطه من الواجهة (الإعدادات ←
   الحساب والمزامنة) فيُحفظ في localStorage ويتقدّم على هذه القيمة.
   عند فتح الموقع من localhost يُستخدم http://localhost:8787 تلقائيًا
   إن لم يُضبط شيء. اتركه فارغًا لوضع ضيف محلي كامل بلا حسابات. */
var SOURCE_BACKEND_URL=(typeof location!=='undefined'&&location.origin?location.origin:''); // مدمج مع البوت: نفس الأصل عبر بروكسي /manga
var SOURCE_STATUS_KEYS={working:'workingAPIPublicAvailable',
 partial:'partialWithoutAPIPublicExposed',down:'onHiatusNoResponse',
 protected:'protectedProtectionCheckIsBlockingConfirmation'};
function sourceStatusLabel(status){
 return SOURCE_STATUS_KEYS[status]?t(SOURCE_STATUS_KEYS[status]):(status||'');
}
function licensedRequiredMsg(){return t('notLinkedNeedsALicensedSource_8094b');}

/* --- طبقة طلبات مشتركة: كاش TTL + Rate Limit + Retry بتراجع أسي --- */
var SourceRequestLayer=(function(){
 var CACHE_KEY='regressor_source_cache_v1';
 var mem={},queues={},lastStart={};
 try{mem=JSON.parse(localStorage.getItem(CACHE_KEY)||'{}')||{};}catch(e){mem={};}
 function persist(){try{localStorage.setItem(CACHE_KEY,JSON.stringify(mem));}catch(e){}}
 function cacheGet(key,ttlMs){
  var e=mem[key];
  if(e&&Date.now()-e.updatedAt<ttlMs)return e;
  return null;
 }
 function cacheSet(key,value){
  mem[key]={value:value,updatedAt:Date.now()};persist();
  return mem[key];
 }
 function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
 /* طابور لكل مصدر + حد أدنى بين بدايات الطلبات (Rate Limit) */
 function enqueue(sourceId,minIntervalMs,task){
  var prev=queues[sourceId]||Promise.resolve();
  var run=prev.then(function(){
   var wait=Math.max(0,(lastStart[sourceId]||0)+minIntervalMs-Date.now());
   return sleep(wait).then(function(){lastStart[sourceId]=Date.now();return task();});
  });
  queues[sourceId]=run.then(function(){},function(){});
  return run;
 }
 /* إعادة محاولة بتراجع أسي: 500ms ثم 1000ms (+اهتزاز بسيط).
    تُعاد المحاولة عند أخطاء الشبكة/المهلة أو 5xx فقط، لا عند 4xx. */
 function withRetry(producer,attempts){
  attempts=attempts||3;
  function attempt(n){
   return producer().catch(function(err){
    var retryable=!err||!err.httpStatus||err.httpStatus>=500;
    if(n>=attempts||!retryable)throw err;
    return sleep(500*Math.pow(2,n-1)+(randomIndex(200))).then(function(){return attempt(n+1);});
   });
  }
  return attempt(1);
 }
 /* request(sourceId, cacheKey, producer, opts):
    يعيد من الكاش إن كان حديثًا (إلا مع force)، وإلا ينفّذ عبر
    الطابور والحد وإعادة المحاولة ثم يخزّن النتيجة مع تاريخ تحديثها. */
 function request(sourceId,cacheKey,producer,opts){
  opts=opts||{};
  var ttl=opts.ttlMs!=null?opts.ttlMs:5*60*1000;
  function withMeta(value,cached,at){
   var out=Array.isArray(value)?value.slice():Object.assign({},value);
   out.cached=cached;out.cacheUpdatedAt=at;return out;
  }
  if(!opts.force){
   var hit=cacheGet(cacheKey,ttl);
   if(hit)return Promise.resolve(withMeta(hit.value,true,hit.updatedAt));
  }
  return enqueue(sourceId,opts.minIntervalMs||1500,function(){
   return withRetry(producer,opts.attempts||3);
  }).then(function(value){
   var entry=cacheSet(cacheKey,value);
   return withMeta(value,false,entry.updatedAt);
  });
 }
 return{request:request,cacheGet:cacheGet,cacheSet:cacheSet,
  clearCache:function(){mem={};persist();}};
})();

function adapterFetch(url,opts,ms){
 var ctrl=('AbortController' in window)?new AbortController():null;
 var timer=setTimeout(function(){if(ctrl)ctrl.abort();},ms||8000);
 opts=opts||{};opts.cache='no-store';if(ctrl)opts.signal=ctrl.signal;
 return fetch(url,opts).then(function(r){clearTimeout(timer);return r;},
  function(e){clearTimeout(timer);throw e;});
}

/* فحص صحة فعلي: الباكند إن ضُبط رابطه، وإلا نقطة API العامة بوضع cors
   (رمز حالة حقيقي) ثم جذر الموقع بوضع no-cors كاحتياط — ورد no-cors
   معتم (opaque): يثبت أن الموقع ردّ فقط ولا يُقرأ منه رمز الحالة.
   فشل الشبكة يُرمى كخطأ لتعيد طبقة الطلبات المحاولة؛ ونتيجة
   «لا يرد» النهائية تُبنى في healthCheck بعد استنفاد المحاولات. */
function probeSourceHealth(src){
 var start=performance.now();
 function done(ok,via,code,confirmed){return{ok:ok,reachable:ok||via==='root',confirmed:!!confirmed,
  state:confirmed?(ok?'confirmed':'down'):(via==='root'?'unconfirmed':'down'),via:via,code:code||null,
  ms:Math.round(performance.now()-start),checkedAt:Date.now()};}
 if(backendUrl()){
  return adapterFetch(backendUrl()+'/api/sources/'+
    encodeURIComponent(src.id)+'/health',{mode:'cors'},10000)
   .then(function(r){if(!r.ok){var e=new Error('backend '+r.status);e.httpStatus=r.status;throw e;}
    return r.json();})
   .then(function(j){return{ok:!!j.ok,reachable:!!j.ok,confirmed:j.httpStatus!=null,
    state:j.ok?'confirmed':'down',via:'backend',code:j.httpStatus||null,
    ms:j.responseMs!=null?j.responseMs:Math.round(performance.now()-start),
    checkedAt:j.lastChecked||Date.now(),backendStatus:j.status||null};});
 }
 function rootFallback(){
  return adapterFetch(src.url,{mode:'no-cors'},8000)
   .then(function(){return done(false,'root',null,false);});
 }
 if(src.apiPath){
  return adapterFetch(src.url.replace(/\/+$/,'')+src.apiPath,{mode:'cors'},8000)
   .then(function(r){
    if(r.ok)return done(true,'api',r.status,true);
    if(r.status>=500){var e=new Error('http '+r.status);e.httpStatus=r.status;throw e;}
    return rootFallback();
   })
   .catch(function(err){
    if(err&&err.httpStatus>=500)throw err;
    return rootFallback();
   });
 }
 return rootFallback();
}

/* --- سجل المحوّلات: محوّل لكل مصدر بحالته الموثقة من فحص 16 ديسمبر 2026 --- */
var SOURCE_REGISTRY={};
var LICENSED_ADAPTERS={};
function createSourceAdapter(src){
 var adapter={
  _src:src,
  id:src.id,name:src.name,
  status:src.adapterStatus||'partial',
  lastChecked:src.lastChecked||null,
  search:function(q){return licensedCall(src.id,'search',[q]);},
  getManga:function(id){return licensedCall(src.id,'getManga',[id]);},
  getChapters:function(mangaId){return licensedCall(src.id,'getChapters',[mangaId]);},
  getPages:function(chapterId){return licensedCall(src.id,'getPages',[chapterId]);},
  healthCheck:function(force){
   var src=adapter._src;
   if(!src.url)return Promise.resolve({ok:false,reachable:false,confirmed:false,state:'unknown',
    via:null,code:null,ms:null,checkedAt:Date.now(),cached:false,reason:'nourl'});
   return SourceRequestLayer.request(src.id,'health:'+src.id+':'+src.url,
    function(){return probeSourceHealth(src);},
    {force:!!force,ttlMs:5*60*1000,minIntervalMs:1500,attempts:3})
   .then(function(res){
    /* تطبيع نتائج كاش قديمة: رد root المعتم ليس تأكيدًا أبدًا */
    if(res.via==='root'){res.confirmed=false;res.state='unconfirmed';res.reachable=true;res.ok=false;}
    else if(res.confirmed===undefined){res.confirmed=res.code!=null;res.state=res.ok?'confirmed':'down';res.reachable=!!res.ok;}
    adapter.lastChecked=res.checkedAt;
    src.lastChecked=res.checkedAt;
    src.healthState=res.state;
    src.status=res.state==='confirmed'?'ok':res.state==='unconfirmed'?'unconfirmed':'bad';
    /* تحديث حالة المحوّل بما ثبت فعليًا فقط: API مؤكد يرد = working،
       وردّ جذر معتم لا يرفع الحالة إلى working ولا ينفي حماية موثقة. */
    if(res.ok&&res.confirmed&&res.via==='api'){adapter.status='working';src.adapterStatus='working';}
    else if(res.backendStatus&&res.confirmed){adapter.status=res.backendStatus;src.adapterStatus=res.backendStatus;}
    return res;
   })
   .catch(function(){
    var res={ok:false,reachable:false,confirmed:false,state:'down',via:null,code:null,ms:null,checkedAt:Date.now(),cached:false};
    adapter.lastChecked=res.checkedAt;src.lastChecked=res.checkedAt;
    src.healthState='down';src.status='bad';
    return res;
   });
  }
 };
 return adapter;
}
function licensedCall(sourceId,method,args){
 var impl=LICENSED_ADAPTERS[sourceId];
 if(!impl||typeof impl[method]!=='function')
  return Promise.reject(new Error(licensedRequiredMsg()));
 return impl[method].apply(impl,args);
}
function getSourceAdapter(src){
 if(!SOURCE_REGISTRY[src.id])SOURCE_REGISTRY[src.id]=createSourceAdapter(src);
 var a=SOURCE_REGISTRY[src.id];
 a._src=src;
 a.name=src.name;
 if(src.adapterStatus)a.status=src.adapterStatus;
 return a;
}
SOURCES_SEED.forEach(function(seed){getSourceAdapter(sourceFromSeed(seed));});

var SOURCE_ADAPTER={
 registry:SOURCE_REGISTRY,
 requestLayer:SourceRequestLayer,
 statusLabel:sourceStatusLabel,
 get:function(src){return getSourceAdapter(src);},
 /* تسجيل محوّل مرخّص: impl يجب أن يطبّق search/getManga/getChapters/getPages
    لمصدر تملك إذنًا أو API رسميًا موثّقًا له. */
 registerLicensed:function(sourceId,impl){
  ['search','getManga','getChapters','getPages'].forEach(function(m){
   if(!impl||typeof impl[m]!=='function')
    throw new Error(t('licensedAdapterIsIncompleteFunction_25dce')+m+t('requiredInTheUnifiedInterface_fe074'));
  });
  LICENSED_ADAPTERS[sourceId]=impl;
  return true;
 },
 search:function(sourceId,q,opts){return licensedCall(sourceId,'search',[q,opts]);},
 getManga:function(sourceId,id){return licensedCall(sourceId,'getManga',[id]);},
 getChapters:function(sourceId,mangaId){return licensedCall(sourceId,'getChapters',[mangaId]);},
 getPages:function(sourceId,chapterId){return licensedCall(sourceId,'getPages',[chapterId]);}
};

/* ===== المحوّل المرخّص المنفّذ: كتالوج صاحب الموقع عبر باكنده =====
   نفس الواجهة الموحدة، وكل طلب عبر طبقة الكاش/Rate Limit/Retry.
   المصادر التسعة تبقى فحص صحة فقط حتى يُسجَّل لها محوّل بإذن. */
SOURCE_ADAPTER.registerLicensed('catalog',{
 id:'catalog',name:'catalog',status:'working',lastChecked:null,
 search:function(query,opts){
  opts=opts||{};
  var qs='q='+encodeURIComponent(query||'')+
   '&page='+(opts.page||1)+'&limit='+(opts.limit||24)+
   (opts.genre?'&genre='+encodeURIComponent(opts.genre):'')+
   (opts.status?'&status='+encodeURIComponent(opts.status):'')+
   (opts.year?'&year='+encodeURIComponent(opts.year):'')+
   '&sort='+encodeURIComponent(opts.sort||'updated');
  return SourceRequestLayer.request('catalog','catalog:search:'+qs,
   function(){return api('/api/search?source=catalog&'+qs);},
   {ttlMs:30000,minIntervalMs:20,attempts:2});
 },
 getManga:function(id){
  return SourceRequestLayer.request('catalog','catalog:work:'+id,
   function(){
    return api('/api/reader/works/'+encodeURIComponent(id))
     .then(function(res){return res.work;});
   },{ttlMs:30000,minIntervalMs:20,attempts:2});
 },
 getChapters:function(mangaId){
  return SourceRequestLayer.request('catalog','catalog:chapters:'+mangaId,
   function(){
    return api('/api/reader/works/'+encodeURIComponent(mangaId)+'/chapters')
     .then(function(res){return res.chapters||[];});
   },{ttlMs:30000,minIntervalMs:20,attempts:2});
 },
 getPages:function(chapterId){
  var raw=String(chapterId||''),sep=raw.lastIndexOf(':');
  var workId=sep>0?raw.slice(0,sep):raw;
  var number=sep>0?raw.slice(sep+1):'';
  return SourceRequestLayer.request('catalog','catalog:pages:'+raw,
   function(){
    return api('/api/reader/works/'+encodeURIComponent(workId)+
     '/chapters/'+encodeURIComponent(number)+'/pages')
     .then(function(res){return res.pages||[];});
   },{ttlMs:30000,minIntervalMs:20,attempts:2});
 },
 healthCheck:function(force){
  return SourceRequestLayer.request('catalog','catalog:health',
   function(){
    return api('/api/sources/catalog/health'+(force?'?force=1':''));
   },{ttlMs:60000,minIntervalMs:20,attempts:2,force:!!force});
 }
});

var AVATAR_GRADS=[['#f59e0b','#b45309'],['#ec4899','#9d174d'],['#38bdf8','#1d4ed8'],['#a78bfa','#6d28d9'],['#34d399','#047857'],['#f87171','#991b1b'],['#63b3f7','#1e4d7a'],['#fbbf24','#92400e']];
var PROFILE_GRADS=[['#63b3f7','#1e4d7a'],['#a78bfa','#4c1d95'],['#f472b6','#831843'],['#34d399','#064e3b'],['#fbbf24','#78350f'],['#f87171','#7f1d1d'],['#22d3ee','#164e63'],['#94a3b8','#1e293b']];
