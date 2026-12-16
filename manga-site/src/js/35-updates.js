/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ المرحلة د: تحديثات داخل التطبيق ============
   APP_VERSION وRELEASE_NOTES يحقنهما البناء من package.json
   وreleases.json (سجل إصدارات المشروع الحقيقي، أحدث أولًا).
   عند فتح الموقع يُفحص version.json المجاور للواجهة (بلا كاش)
   مرة واحدة: إن وُجد إصدار أحدث ظهر شريط تحديث يفتح «ما الجديد؟»
   أو يطبّق التحديث، مع تأجيل (24 ساعة) أو تجاهل محفوظين لكل
   إصدار على هذا الجهاز حتى لا يُزعج المستخدم بتكرار. تطبيق
   التحديث يفعّل Service Worker المنتظر ويعيد التحميل مرة واحدة؛
   الحالة المحلية والجلسة وطابور المزامنة في localStorage لا
   يمسّها تحديث الهيكل. */
var APP_VERSION='__APP_VERSION__';
var RELEASE_NOTES=/*__RELEASE_NOTES__*/[];
var UPDATE_STATE_KEY='regressor_update_state_v1';
var UPDATE_SNOOZE_MS=24*60*60*1000;
ui.remoteVersion='';ui.remoteRelease=null;
ui.updateCheckState='idle';ui._updateCheckedAt=0;
ui._swWaiting=false;ui._updateReloaded=false;

function parseVersion(v){
 var m=/^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v==null?'':v).trim());
 return m?[+m[1],+m[2],+m[3]]:null;
}
/* مقارنة إصدارات x.y.z: 1 إن a أحدث، -1 إن أقدم، 0 إن تساويا،
   وnull إن أيٌّ منهما غير صالح الصيغة. */
function compareVersions(a,b){
 var pa=parseVersion(a),pb=parseVersion(b);
 if(!pa||!pb)return null;
 for(var i=0;i<3;i++){if(pa[i]!==pb[i])return pa[i]>pb[i]?1:-1;}
 return 0;
}
function isNewerVersion(remote,current){
 return compareVersions(remote,current)===1;
}
function updateStateRead(){
 try{
  var raw=localStorage.getItem(UPDATE_STATE_KEY);
  var st=raw?JSON.parse(raw):null;
  if(st&&typeof st==='object')return st;
 }catch(e){}
 return{};
}
function updateStateWrite(patch){
 var st=updateStateRead();
 for(var k in patch)st[k]=patch[k];
 try{localStorage.setItem(UPDATE_STATE_KEY,JSON.stringify(st));}
 catch(e){}
 return st;
}
function latestKnownVersion(){
 return isNewerVersion(ui.remoteVersion,APP_VERSION)
  ?ui.remoteVersion:APP_VERSION;
}
/* شارة «جديد» صادقة: ملاحظات أحدث إصدار معروف لم تُفتح بعد. */
function whatsNewUnread(){
 var seen=updateStateRead().seen||'';
 return compareVersions(latestKnownVersion(),seen||'0.0.0')===1;
}
function markWhatsNewSeen(){
 updateStateWrite({seen:latestKnownVersion()});
}
/* قرار إظهار الشريط لإصدار بعينه: لا إظهار إن لم يكن أحدث، أو
   جرى تجاهله، أو ما زال مؤجلًا. */
function shouldShowUpdateBanner(version,state,nowMs){
 if(!isNewerVersion(version,APP_VERSION))return false;
 state=state||updateStateRead();
 if(state.dismissed===version)return false;
 if(state.snoozedVersion===version&&
    num(state.snoozedUntil)>(nowMs||now()))return false;
 return true;
}
function snoozeUpdate(version){
 updateStateWrite({snoozedVersion:version,
  snoozedUntil:now()+UPDATE_SNOOZE_MS});
}
function dismissUpdate(version){
 updateStateWrite({dismissed:version});
}

/* ---------- صفحة «ما الجديد؟» ---------- */
function releaseTitle(rel){
 var lang=currentLang();
 return (rel.title&&(rel.title[lang]||rel.title.ar))||'';
}
function releaseNotesList(rel){
 var lang=currentLang();
 var list=rel.notes&&(rel.notes[lang]||rel.notes.ar);
 return Array.isArray(list)?list:[];
}
function releaseCardHTML(rel){
 var isCurrent=rel.version===APP_VERSION;
 var isNewer=isNewerVersion(rel.version,APP_VERSION);
 var badge=isCurrent
  ?'<span class="badge blue">'+esc(t('currentVersion'))+'</span>'
  :(isNewer?'<span class="badge">'+esc(t('newBadge'))+'</span>':'');
 return '<div class="card release-card">'+
  '<div class="release-head"><b dir="ltr">'+
   esc(t('versionLabel',{version:rel.version}))+'</b>'+badge+
   '<span class="sub">'+esc(t('releasedOn',{date:rel.date||''}))+
   '</span></div>'+
  '<div class="release-title">'+esc(releaseTitle(rel))+'</div>'+
  '<ul class="release-notes">'+releaseNotesList(rel).map(function(note){
    return '<li>'+esc(note)+'</li>';}).join('')+'</ul></div>';
}
function updateStatusText(){
 if(ui.updateCheckState==='checking')return t('checkingForUpdates');
 if(ui.updateCheckState==='error')return t('updateCheckFailed');
 if(ui.updateCheckState==='unsupported')
  return t('updateCheckUnsupported');
 if(isNewerVersion(ui.remoteVersion,APP_VERSION))
  return t('updateAvailableTitle',{version:ui.remoteVersion});
 if(ui.updateCheckState==='uptodate')
  return t('upToDate',{version:APP_VERSION});
 return t('whatsNewSub');
}
function vWhatsNew(){
 markWhatsNewSeen();
 var h=pageHead(t('whatsNew'));
 var newer=isNewerVersion(ui.remoteVersion,APP_VERSION);
 h+='<div class="card"><div class="set-row" style="border-bottom:0">'+
  '<span class="set-icon">'+ic('sparkles')+'</span>'+
  '<div class="info"><div class="t">'+esc(t('currentVersion'))+
  ' <span dir="ltr">'+esc(APP_VERSION)+'</span></div>'+
  '<div class="m" id="updateStatus">'+esc(updateStatusText())+
  '</div></div></div>'+
  '<div class="release-actions">'+
  '<button class="btn ghost" data-action="check-updates">'+
   ic('refresh','sm')+esc(t('checkForUpdates'))+'</button>'+
  (newer||ui._swWaiting
   ?'<button class="btn" data-action="apply-update">'+
     esc(t('applyUpdate'))+'</button>':'')+
  '</div>'+
  '<div class="sub" style="margin-top:10px;line-height:1.8">'+
   esc(t('updateWillReloadNote'))+'</div></div>';
 var releases=RELEASE_NOTES.slice();
 /* ملاحظات الإصدار الأحدث القادمة من version.json تتصدر القائمة
    حتى يقرأها المستخدم قبل تطبيق التحديث. */
 if(newer&&ui.remoteRelease&&
    !releases.some(function(r){return r.version===ui.remoteVersion;}))
  releases.unshift(ui.remoteRelease);
 if(releases.length)
  h+=releases.map(releaseCardHTML).join('');
 else
  h+=emptyHTML('sparkles',t('noReleaseNotes'),t('whatsNewSub'));
 return h;
}

/* ---------- فحص version.json عند الفتح ---------- */
function versionJsonUrl(){
 try{return new URL('version.json',location.href).href;}
 catch(e){return 'version.json';}
}
function checkForAppUpdate(opts){
 opts=opts||{};
 if(typeof location==='undefined'||!/^https?:$/.test(location.protocol||'')){
  ui.updateCheckState='unsupported';
  return Promise.resolve({status:'unsupported',version:APP_VERSION});
 }
 var nowMs=now();
 if(!opts.force&&ui._updateCheckedAt&&
    nowMs-ui._updateCheckedAt<5*60*1000)
  return Promise.resolve({status:ui.updateCheckState,
   version:ui.remoteVersion||APP_VERSION,cached:true});
 ui._updateCheckedAt=nowMs;
 ui.updateCheckState='checking';
 return fetch(versionJsonUrl(),{
  cache:'no-store',
  headers:{accept:'application/json'}
 }).then(function(res){
  if(!res||!res.ok)throw new Error('version_http');
  return res.json();
 }).then(function(data){
  var remote=data&&data.version;
  if(!parseVersion(remote))throw new Error('version_invalid');
  ui.remoteVersion=remote;
  ui.remoteRelease={
   version:remote,date:data.date||'',
   title:data.title||{},notes:data.notes||{}};
  var newer=isNewerVersion(remote,APP_VERSION);
  ui.updateCheckState=newer?'available':'uptodate';
  maybeShowUpdateBanner();
  if(view==='whatsNew'||view==='settings')render(true);
  return{status:ui.updateCheckState,version:remote};
 }).catch(function(){
  /* فشل الفحص (دون إنترنت غالبًا) صامت عند الفتح: لا شريط ولا
     تنبيه، ويظهر السبب فقط لمن ضغط زر التحقق بنفسه. */
  ui.updateCheckState='error';
  if(view==='whatsNew')render(true);
  return{status:'error',version:APP_VERSION};
 });
}

/* ---------- شريط التحديث وتطبيقه بأمان ---------- */
function removeUpdateBanner(){
 var bar=$('#updateBanner');
 if(bar)bar.remove();
 ui._updateBannerKey='';
}
/* يُظهر الشريط إن وُجد إصدار أحدث غير مؤجل/متجاهَل، أو Service
   Worker منتظر. إن كان الإصدار مؤجلًا يُخفى شريط قائم أيضًا. */
function maybeShowUpdateBanner(){
 var newer=isNewerVersion(ui.remoteVersion,APP_VERSION);
 if(newer&&!shouldShowUpdateBanner(ui.remoteVersion)){
  removeUpdateBanner();
  return false;
 }
 if(!newer&&!ui._swWaiting)return false;
 if(!newer){
  /* SW منتظر بلا رقم معروف بعد: التأجيل/التجاهل بمفتاح النسخة
     الحالية حتى لا يعود الشريط كل فتح. */
  var st=updateStateRead(),key='sw:'+APP_VERSION;
  if(st.dismissed===key||(st.snoozedVersion===key&&
     num(st.snoozedUntil)>now())){removeUpdateBanner();return false;}
 }
 showUpdateBanner();
 return true;
}
function showUpdateBanner(reg){
 if(reg&&typeof reg==='object'&&('waiting' in reg))ui.swReg=reg;
 if(typeof document==='undefined'||!document.body)return;
 var newer=isNewerVersion(ui.remoteVersion,APP_VERSION);
 var version=newer?ui.remoteVersion:'';
 var title=newer
  ?t('updateAvailableTitle',{version:version}):t('updateReadyTitle');
 var body=newer
  ?t('updateAvailableBody',{current:APP_VERSION})
  :t('updateReadyBody');
 var bar=$('#updateBanner');
 /* شريط قائم لنفس الإصدار: لا إعادة رسم ولا ربط مستمعات مكرر */
 var bannerKey=version||'sw:'+APP_VERSION;
 if(bar&&ui._updateBannerKey===bannerKey)return;
 ui._updateBannerKey=bannerKey;
 if(!bar){
  bar=document.createElement('div');
  bar.id='updateBanner';
  bar.className='update-banner';
  bar.setAttribute('role','status');
  document.body.appendChild(bar);
 }
 bar.innerHTML='<span class="update-banner-text"><b>'+esc(title)+
  '</b><span>'+esc(body)+'</span></span>'+
  '<button class="btn" id="updateNowBtn">'+esc(t('applyUpdate'))+
  '</button>'+
  '<button class="count-blue" id="updateWhatsNewBtn">'+
   esc(t('viewWhatsNew'))+'</button>'+
  '<button class="count-blue" id="updateLaterBtn">'+
   esc(t('snoozeUpdate'))+'</button>'+
  '<button class="icon-btn" id="updateDismissBtn" aria-label="'+
   esc(t('dismissUpdate'))+'">'+ic('x','sm')+'</button>';
 var bannerVersion=version||('sw:'+APP_VERSION);
 var nowBtn=$('#updateNowBtn'),laterBtn=$('#updateLaterBtn'),
     whatsBtn=$('#updateWhatsNewBtn'),dismissBtn=$('#updateDismissBtn');
 if(nowBtn)nowBtn.addEventListener('click',function(){
  removeUpdateBanner();
  applyAppUpdate();
 });
 if(whatsBtn)whatsBtn.addEventListener('click',function(){
  removeUpdateBanner();
  go('whatsNew');
 });
 if(laterBtn)laterBtn.addEventListener('click',function(){
  snoozeUpdate(bannerVersion);
  removeUpdateBanner();
 });
 if(dismissBtn)dismissBtn.addEventListener('click',function(){
  dismissUpdate(bannerVersion);
  removeUpdateBanner();
 });
}
/* إعادة تحميل واحدة فقط مهما تكرر controllerchange. */
function reloadAppOnce(){
 if(ui._updateReloaded)return false;
 ui._updateReloaded=true;
 try{location.reload();}catch(e){}
 return true;
}
/* تطبيق التحديث: حفظ الحالة أولًا (تقدم القارئ/الطابور/الجلسة في
   localStorage أصلًا)، ثم تفعيل SW المنتظر وانتظار controllerchange،
   أو طلب تحديث التسجيل، أو إعادة تحميل مباشرة بلا SW. مهلة احتياطية
   تعيد التحميل مرة واحدة إن لم يصل controllerchange. */
function applyAppUpdate(){
 try{
  if(view==='reader'&&ui.reader&&typeof captureReaderPosition==='function')
   captureReaderPosition();
  save();
  if(typeof saveAuth==='function')saveAuth();
 }catch(e){}
 toast(t('updateApplying'));
 var reg=ui.swReg;
 var waiting=reg&&reg.waiting;
 if(waiting){
  ui._swUpdating=true;
  waiting.postMessage({type:'SKIP_WAITING'});
  var fallback=setTimeout(function(){reloadAppOnce();},3000);
  if(fallback&&fallback.unref)fallback.unref();
  return Promise.resolve('sw-waiting');
 }
 if(reg&&typeof reg.update==='function'){
  return reg.update().then(function(){
   var w=reg.waiting;
   if(w){
    ui._swUpdating=true;
    w.postMessage({type:'SKIP_WAITING'});
    var fb=setTimeout(function(){reloadAppOnce();},3000);
    if(fb&&fb.unref)fb.unref();
    return 'sw-updated';
   }
   reloadAppOnce();
   return 'reload';
  }).catch(function(){reloadAppOnce();return 'reload';});
 }
 reloadAppOnce();
 return Promise.resolve('reload');
}
