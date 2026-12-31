/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ state ============ */
var LS_KEY='regressor_manga_v1';
function now(){return Date.now();}
function seedState(){
 var nowMs=now();
 return {
  favorites:[],hiddenSugg:[],searchHistory:[],downloads:[],deviceExports:[],
  lists:[],history:[],progress:{},
  completedKeys:{},activityLog:[],offlineQueue:[],
  continueDismissed:false,
  sources:SOURCES_SEED.map(sourceFromSeed),
  sourcesUpdatedAt:nowMs,
  notifications:[],notifSeen:{},bellLocal:[],
  profile:{name:'',username:'',email:'',gender:'',birth:'',bio:'',avatarGrad:6,coverGrad:1,avatarImg:'',coverImg:'',avatarImgRef:'',coverImgRef:''},
  ownerId:'',loggedOut:true,privacy:{showEmail:false,showLibrary:true,showComments:true},
  syncMeta:{stamps:{},deleted:{},lastSeq:0,lastPushStamp:0,accountId:''},
  phase2Migrated:true,
  settings:{theme:'amoled',accent:'sky',accentCustom:'#63b3f7',readDir:'rtl',night:true,font:'plex',cols:2,lang:'device',readerMode:'vertical',continueHome:true,pip:false,pipAuto:false,notifChapters:true,notifInteractions:true,autoSpeed:2.0}
 };
}
var S;
try{var raw=localStorage.getItem(LS_KEY);S=raw?JSON.parse(raw):seedState();}catch(e){S=seedState();}
(function merge(){var d=seedState();var wasPhase2=S.phase2Migrated===true;
 for(var k in d){if(S[k]===undefined)S[k]=d[k];}
 if(!S.settings)S.settings=d.settings;
 for(var k2 in d.settings){if(S.settings[k2]===undefined)S.settings[k2]=d.settings[k2];}
 if(!S.privacy)S.privacy=d.privacy;
 if(!S.profile)S.profile=d.profile;
 for(var k3 in d.profile){if(S.profile[k3]===undefined)S.profile[k3]=d.profile[k3];}
 (S.sources||[]).forEach(function(src){var seed=SOURCES_SEED.filter(function(x){return x.id===src.id;})[0];
  if(seed){src.apiLabelKey=seed.apiLabelKey;src.apiDetailKey=seed.apiDetailKey;
   src.apiLabel='';src.apiDetail='';src.apiChecked=API_CHECKED;
   if(src.apiKind===undefined){src.apiKind=seed.apiKind;src.apiPath=seed.apiPath;}}
  if(seed&&src.adapterStatus===undefined)src.adapterStatus=seed.adapterStatus;
  if(src.lastChecked===undefined)src.lastChecked=null;});
 if(S.profile.gender==='ذكر')S.profile.gender='male';
 if(S.profile.gender==='أنثى')S.profile.gender='female';
 if(S.profile.name==='ضيف'&&!S.profile.username)S.profile.name='';
 if(S.profile.avatarImgRef===undefined)S.profile.avatarImgRef='';
 if(S.profile.coverImgRef===undefined)S.profile.coverImgRef='';
 (S.downloads||[]).forEach(function(dl){if(dl.sizeBytes===undefined)dl.sizeBytes=null;});
 delete S.cacheCleared;
 (S.sources||[]).forEach(function(src){
  if(!src.checkedAt&&src.status==='ok'){src.status='unknown';src.healthState='unknown';}
  else if(src.healthState===undefined)
   src.healthState=src.status==='ok'?'confirmed':src.status==='unconfirmed'?'unconfirmed':src.checkedAt?'down':'unknown';
 });
 if(!S.ownerId)S.ownerId=newId('u-');
 /* ===== ترحيل المرحلة 2: إزالة بيانات البذرة الوهمية من المرحلة 1 =====
    تُحذف التوصيات والتعليقات المبذورة وأرقام الإحصائيات البذرية،
    ويُحوَّل وقت القراءة الفعلي المتراكم (extraReadSec) لنشاط حقيقي.
    بيانات المستخدم الفعلية (مفضلة/تقدم/سجل عدّلها بنفسه) تبقى. */
 if(!wasPhase2){
  var seedListIds=['l1','l2','l3','l4'];
  var seedHistory=[['aristocrat',85],['swordgod',51],['years30',28],['years30',25],['hunter',97],['loop7',41]];
  var untouchedSeed=
   (S.lists||[]).length===4&&(S.lists||[]).every(function(l){return seedListIds.indexOf(l.id)>=0;})&&
   (S.history||[]).length===seedHistory.length&&(S.history||[]).every(function(en,i){
     return en.workId===seedHistory[i][0]&&en.chapter===seedHistory[i][1];})&&
   !(S.favorites||[]).length;
  if(untouchedSeed){S.lists=[];S.history=[];S.progress={};S.notifications=[];}
  else S.notifications=(S.notifications||[]).filter(function(n){
    return ['n1','n2','n3'].indexOf(n.id)<0;});
  delete S.recommendations;delete S.recVotes;delete S.comments;
  delete S.completedBaseline;delete S.readerSeedId;
  delete S.todayReadMin;delete S.streakAttempts;delete S.streakRecovered;
  if(S.completedKeys)delete S.completedKeys['aristocrat:85'];
  if(!Array.isArray(S.activityLog))S.activityLog=[];
  if(num(S.extraReadSec)>0)
   S.activityLog.push({id:newId('act-'),workId:null,seconds:Math.floor(S.extraReadSec),
     day:dayKey(now()),at:now(),legacy:true});
  delete S.extraReadSec;
  if(S.profile&&S.profile.username==='musashi'&&S.profile.name==='Musashi'&&untouchedSeed){
   S.profile.name='';S.profile.username='';S.profile.bio='';
  }
  S.loggedOut=true;
  S.phase2Migrated=true;
 }
 if(!Array.isArray(S.activityLog))S.activityLog=[];
 if(!Array.isArray(S.offlineQueue))S.offlineQueue=[];
 if(!S.syncMeta)S.syncMeta={stamps:{},deleted:{},lastSeq:0,lastPushStamp:0,accountId:''};
 (S.history||[]).forEach(function(en){if(!en.id)en.id='h-'+en.workId+'-'+en.chapter+'-'+en.at;});
})();
function save(showErr){
 if(typeof syncDiffOnSave==='function'&&syncReady&&!syncApplying)syncDiffOnSave();
 try{localStorage.setItem(LS_KEY,JSON.stringify(S));return true;}
 catch(e){if(showErr)toast(t('storageIsFullImageNotSaved_ffd84'));return false;}}
save();

/* ============ ui state ============ */
var view='home',viewParam=null,navStack=[];
var ui={carousel:0,libTab:'history',searchChip:'all',searchQ:'',srcTab:'sources',srcQ:'',suggGenre:'__all__',suggSource:'__all__',recFilter:'new',detailExpanded:false,detailAllChapters:false,profileTab:'about',reader:null,modal:null};
var timers={carousel:null,readerTick:null,autoScroll:null};
ui.searchGenre='';ui.searchStatus='';ui.searchYear='';ui.searchSort='updated';
ui.notifTab='chapters';ui.commentTab='chapters';ui.commentSort='newest';ui.bellState={};ui.serverNotifs={state:'idle',list:[],counts:null,at:0};ui.rpComments={};ui.commentChapter=null;ui.commentWork=null;ui.commentSpoiler=false;ui.rpTab='about';ui.rpIdx=0;ui.jumpQ='';
/* معالجة أخطاء عامة (المرحلة 5): أي خطأ غير ملتقط أو وعد مرفوض
   يظهر تنبيهًا واضحًا غير كاسر مع إعادة تحميل/رجوع للرئيسية،
   دون عرض تفاصيل الخطأ للمستخدم (تذهب للكونسول فقط). */
var _appErrorShownAt=0;
function showAppError(){
 var nowMs=Date.now();
 if(nowMs-_appErrorShownAt<3000)return;
 _appErrorShownAt=nowMs;
 var box=document.querySelector('#appError');
 if(!box)return;
 box.innerHTML=t('anUnexpectedErrorOccurred_3d0cf')+
  t('theOperationCouldNotBeCompleted_8d14d')+
  t('reloadPage_ac865')+
  t('backToHome_10dc1')+
  t('text_9c01e')+ic('x','sm')+'</button></div>';
 box.hidden=false;
}
function hideAppError(){
 var box=document.querySelector('#appError');
 if(box){box.hidden=true;box.innerHTML='';}
}
if(window.addEventListener){
 window.addEventListener('error',function(e){
  if(window.console&&console.error)console.error(e&&e.message||e);
  showAppError();
 });
 window.addEventListener('unhandledrejection',function(e){
  if(window.console&&console.error)console.error(e&&e.reason||e);
  showAppError();
 });
}
function toast(msg){var el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(el._h);el._h=setTimeout(function(){el.classList.remove('show');},2600);}
function fmtTime(ts){var d=new Date(ts);var h=d.getHours(),m=d.getMinutes();var ap=h<12?t('am'):t('pm');h=h%12;if(h===0)h=12;return h+':'+(m<10?'0':'')+m+' '+ap;}
function dayLabel(ts){var d=new Date(ts),today=new Date();var start=function(x){return new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime();};
 var diff=Math.round((start(today)-start(d))/86400000);
 if(diff===0)return t('today');if(diff===1)return t('yesterday');
 return d.getFullYear()+'/'+(d.getMonth()+1)+'/'+d.getDate();}
function safeColor(c){return /^#[0-9a-fA-F]{3,8}$/.test(String(c||''))?c:'#333333';}
function grad(c){c=c||[];return 'linear-gradient(150deg,'+safeColor(c[0])+','+safeColor(c[1])+')';}
function gradAt(list,idx){var n=Math.floor(num(idx,0));return list[((n%list.length)+list.length)%list.length];}
function coverHTML(w,badge){
 var photo=w.coverUrl?'<img class="cover-photo" src="'+esc(w.coverUrl)+'" alt="'+esc(t('coverOf_3ed1f')+w.title)+'" width="300" height="410" loading="lazy" decoding="async">':'';
 return '<div class="cover'+(w.coverUrl?' has-photo':'')+'" style="background:'+grad(w.c)+'">'+photo+
  (badge?'<span class="src-badge">'+esc(sourceNameForWork(w))+'</span>':'')+
  '<div class="sym">'+esc(w.sym)+'</div><div class="ct">'+esc(w.title)+'</div>'+
  '<div class="cs">'+esc(sourceNameForWork(w))+(w.chapters?t('chapter_2d506')+num(w.latestChapter||w.chapters):'')+'</div></div>';
}
function workCard(w){
 return '<button class="work-card" data-action="open-work" data-id="'+esc(w.id)+'">'+coverHTML(w,true)+
  '<div class="wt">'+esc(w.title)+'</div>'+
  '<div class="wm">'+(w.chapters?w.chapters+t('chapter_27c89'):t('noChaptersYet'))+(w.updated?' · '+esc(w.updated):'')+'</div></button>';
}
function avatarHTML(name,gradIdx,cls,frame,img){var g=gradAt(AVATAR_GRADS,gradIdx);
 if(img)return '<div class="avatar '+(cls||'')+(frame?' frame-'+frame:'')+'"><img src="'+esc(img)+'" alt="'+esc(t('profilePictureOf_bc8ee')+name)+'" width="96" height="96" loading="lazy" decoding="async"></div>';
 return '<div class="avatar '+(cls||'')+(frame?' frame-'+frame:'')+'" style="background:'+grad(g)+'">'+esc(String(name||t('text_d1486')).trim().charAt(0).toUpperCase())+'</div>';}
function myAvatarHTML(cls){var p=S.profile;var src=profileImageSrc('avatar');
 if(src)return '<div class="avatar '+(cls||'')+'"><img src="'+esc(src)+'" alt="'+esc(t('profilePicture'))+'" width="96" height="96" loading="lazy" decoding="async"></div>';
 var g=gradAt(PROFILE_GRADS,p.avatarGrad);
 return '<div class="avatar '+(cls||'')+'" style="background:'+grad(g)+'">'+esc(String(p.name||t('guest')).trim().charAt(0).toUpperCase())+'</div>';}

/* ============ المرحلة أ: قواعد الحساب (الواجهة تعرض، السيرفر يفرض) ============ */
/* اسم المستخدم: 3-32، أحرف إنجليزية صغيرة وأرقام و(. _ -) فقط */
var USERNAME_PATTERN=/^[a-z0-9._-]{3,32}$/;
function isValidUsername(name){
 return USERNAME_PATTERN.test(String(name==null?'':name).trim().toLowerCase());
}
/* معايير كلمة المرور الأربعة — مطابقة لسياسة السيرفر تمامًا */
function passwordCriteria(password){
 var p=String(password||'');
 var c={length:p.length>=8,letter:/\p{L}/u.test(p),
  digit:/[0-9]/.test(p),special:/[^\p{L}\p{N}\s]/u.test(p)};
 c.score=(c.length?1:0)+(c.letter?1:0)+(c.digit?1:0)+(c.special?1:0);
 c.ok=c.score===4;
 return c;
}
/* العمر من تاريخ ميلاد YYYY-MM-DD (null إن غير صالح) وحد 13 سنة */
function ageYearsFromBirth(birth,at){
 var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birth||'').trim());
 if(!m)return null;
 var y=+m[1],mo=+m[2],d=+m[3];
 var dt=new Date(Date.UTC(y,mo-1,d));
 if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return null;
 var t=at?new Date(at):new Date();
 var age=t.getUTCFullYear()-y;
 if(t.getUTCMonth()+1<mo||(t.getUTCMonth()+1===mo&&t.getUTCDate()<d))age--;
 return age;
}
function birthAgeOk(birth){var a=ageYearsFromBirth(birth);return a!=null&&a>=13;}
/* أقصى تاريخ ميلاد مقبول (اليوم قبل 13 سنة) لحقل التاريخ */
function maxBirthDate(){
 var t=new Date();
 t.setUTCFullYear(t.getUTCFullYear()-13);
 return t.toISOString().slice(0,10);
}
/* إكمال نطاق البريد بنقرة: يستبدل أي نطاق مكتوب جزئيًا/كليًا */
var EMAIL_DOMAIN_SUGGESTIONS=[
 ['Gmail','gmail.com'],['Outlook','outlook.com'],
 ['Hotmail','hotmail.com'],['Microsoft','microsoft.com']];
function emailWithDomain(value,domain){
 var v=String(value||'').trim();
 var at=v.indexOf('@');
 var local=at>=0?v.slice(0,at):v;
 return local+'@'+domain;
}

/* ============ اسم المستخدم: عدم التكرار ============ */
var RESERVED_USERNAMES=['admin','administrator','support','regressor','moderator','system','root','help','official','owner','staff','team'];
function reservedUsernames(){return RESERVED_USERNAMES.slice();}
/* فحص محلي فوري: current = اسمه الحالي (مقبول له) · taken · invalid · available */
function checkUsernameLocal(name){
 var u=String(name==null?'':name).trim().toLowerCase();
 if(!USERNAME_PATTERN.test(u))return{state:'invalid',username:u};
 if(u===String(S.profile.username||'').toLowerCase())return{state:'current',username:u};
 if(reservedUsernames().indexOf(u)>=0)return{state:'taken',username:u};
 return{state:'available',username:u};
}
var userCheckSeq=0;
var _userCheckTimer=null;
function setUserStatus(kind,text,statusId){
 var el=$(statusId||'#userStatus');if(!el)return;
 el.className='user-status '+kind;el.textContent=text;
}
/* فحص حي لاسم المستخدم أثناء الكتابة: صيغة محلية فورية، ثم تحقق
 * من السيرفر بعد debounce 400ms (والسيرفر يفرض حد معدل أيضًا).
 * inputId/statusId يتيحان إعادة الاستخدام في التسجيل وتعديل الملف. */
function refreshUserStatus(inputId,statusId){
 var inp=$(inputId||'#epUser');if(!inp)return;
 var isRegister=inputId==='#regUser';
 var r=checkUsernameLocal(inp.value);
 if(isRegister&&r.state==='current')
  r={state:'available',username:r.username}; /* ضيف: الاسم ليس محجوزًا له بعد */
 var seq=++userCheckSeq;
 if(_userCheckTimer){clearTimeout(_userCheckTimer);_userCheckTimer=null;}
 if(!inp.value.trim()){setUserStatus('', '',statusId);return;}
 if(r.state==='invalid'){setUserStatus('bad',t('usernameInvalidRule'),statusId);return;}
 if(r.state==='current'){setUserStatus('ok',t('thisIsYourCurrentName'),statusId);return;}
 if(r.state==='taken'){setUserStatus('bad',t('nameTakenBySomeoneElse'),statusId);return;}
 if(!backendUrl()){setUserStatus('ok',t('availableLocallyFinalConfirmationAcrossDevices_fdc1a'),statusId);return;}
 setUserStatus('wait',t('checkingWithTheBackend'),statusId);
 _userCheckTimer=setTimeout(function(){
  if(seq!==userCheckSeq)return;
  fetch(backendUrl()+'/api/usernames/'+encodeURIComponent(r.username)+'/check',
   isLoggedIn()?{headers:{authorization:'Bearer '+AUTH.token}}:undefined)
   .then(function(res){return res.json().then(function(d){return{status:res.status,d:d};});})
   .then(function(out){if(seq!==userCheckSeq)return;
    if(out.status===429){setUserStatus('wait',t('usernameCheckRateLimited'),statusId);return;}
    if(out.d.available)setUserStatus('ok',t('nameAvailable'),statusId);
    else if(out.d.valid===false)setUserStatus('bad',t('usernameInvalidRule'),statusId);
    else setUserStatus('bad',t('nameTakenBySomeoneElse'),statusId);})
   .catch(function(){if(seq!==userCheckSeq)return;
    setUserStatus('wait',t('couldnTReachTheBackendWill_14335'),statusId);});
 },400);
}


/* ============ المرحلة 2: حسابات + مزامنة + بيانات حقيقية ============
   - وضع ضيف محلي كامل بلا حساب وبلا باكند.
   - عند الدخول تُدمج بيانات الضيف المحلية مع حسابه بلا فقد:
     اتحاد السجلات، وآخر تحديث يفوز لكل سجل على حدة (طوابع زمنية).
   - التعليقات/التوصيات/الترتيب من الباكند فقط؛ بلا باكند حالات
     فارغة صادقة، لا بيانات وهمية. */
var BACKEND_URL_KEY='regressor_backend_url';
/* توكن الجلسة في localStorage — مقايضة موثقة بصدق: البديل الآمن
 * كليًا كوكي HttpOnly يتطلب تغيير مصادقة الباكند وبروكسي البوت
 * (خارج نطاق هذا الملف) وكسر رابط باكند خارجي مضبوط من المستخدم
 * (Bearer عبر CORS بلا كوكيز). التخفيف الحالي: CSP ببصمة سكربت
 * تمنع حقن سكربت/معالج حدث يسرق التوكن، وجلسة خادمية قابلة
 * للإلغاء (خروج/تغيير كلمة مرور يلغيها) بمهلة SESSION_TTL_DAYS.
 * أي XSS داخل كود الواجهة نفسه يبقى قادرًا على قراءته — لهذا
 * esc() على كل مدخل مستخدم شرط لا يُكسر. */
var AUTH_KEY='regressor_auth_v1';
var AUTH=null;
try{AUTH=JSON.parse(localStorage.getItem(AUTH_KEY)||'null');}catch(e){AUTH=null;}
if(AUTH&&(!AUTH.token||!AUTH.user||(AUTH.expiresAt&&AUTH.expiresAt<=now())))AUTH=null;
var syncReady=false,syncApplying=false,_syncPrev=null,_syncPushTimer=null,_syncBusy=false;
ui.leaderboard={state:'idle',list:[],at:0};
ui.recs={state:'idle',list:[],at:0};
ui.commentsCache={};
ui.syncState='';
ui.serverStats={state:'idle',data:null,at:0};
ui.catalogLists={};ui.searchTimer=null;ui.admin={state:'idle',works:[],selectedId:null,chapters:[],reports:[],error:null};
ui.authTab='login';
ui.replyTo=null;
ui.devToken='';
ui.pendingVerify=null; /* {email,devCode,resendAfterSec} بعد التسجيل/دخول غير مفعّل */
ui.backendMsg='';

function backendUrl(){
 var saved='';
 try{saved=localStorage.getItem(BACKEND_URL_KEY)||'';}catch(e){}
 var url=(saved||SOURCE_BACKEND_URL||'').replace(/\/+$/,'');
 if(!url&&typeof location!=='undefined'&&
    /^(localhost|127\.0\.0\.1)$/.test(location.hostname||''))
  url='http://localhost:8787';
 return url;
}
function setBackendUrl(url){
 url=String(url||'').trim().replace(/\/+$/,'');
 try{
  if(url)localStorage.setItem(BACKEND_URL_KEY,url);
  else localStorage.removeItem(BACKEND_URL_KEY);
 }catch(e){}
 ui.leaderboard.state='idle';ui.recs.state='idle';ui.commentsCache={};
 resetCatalogCache();ui.admin={state:'idle',works:[],selectedId:null,chapters:[],reports:[],error:null};
 return backendUrl();
}
function isLoggedIn(){return !!(AUTH&&AUTH.token&&AUTH.user);}
function saveAuth(){
 try{
  if(AUTH)localStorage.setItem(AUTH_KEY,JSON.stringify(AUTH));
  else localStorage.removeItem(AUTH_KEY);
 }catch(e){}
 S.loggedOut=!isLoggedIn();
}
function api(path,opts){
 opts=opts||{};
 var base=backendUrl();
 if(!base){
  var e0=new Error('no_backend');e0.error='no_backend';
  e0.detail=t('backendNotConnectedYetSetIts_f13a6');
  return Promise.reject(e0);
 }
 var headers={'content-type':'application/json'};
 if(isLoggedIn())headers.authorization='Bearer '+AUTH.token;
 return adapterFetch(base+path,{
  method:opts.method||'GET',headers:headers,mode:'cors',
  body:opts.body!=null?JSON.stringify(opts.body):undefined
 },opts.timeout||12000).then(function(r){
  return r.json().catch(function(){return {};}).then(function(j){
   if(!r.ok){
    var e=new Error(j.detail||j.error||('http '+r.status));
    e.status=r.status;e.error=j.error;e.detail=j.detail;e.data=j;
    throw e;
   }
   return j;
  });
 },function(){
  var e=new Error('network');e.error='network';
  e.detail=t('couldNotReachTheBackendAt_59d45')+base+t('makeSureItIsRunningOr_8e10d');
  throw e;
 });
}
function backendText(text){
 if(!text)return null;
 if(effectiveLang()==='en'&&/[\u0600-\u06FF]/.test(text))return null;
 return text;
}
function apiErrToast(e){
 toast(backendText(e&&e.detail)||t('somethingWentWrongTryAgain'));
}

/* ----- نشاط قراءة فعلي (وقت/ستريك/جلسات) ----- */
function dayKey(ts){
 var d=new Date(ts);
 return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
}
function activitySeconds(){
 return (S.activityLog||[]).reduce(function(a,r){return a+Math.max(0,num(r.seconds));},0);
}
function todayReadMin(){
 var today=dayKey(now()),sec=0;
 (S.activityLog||[]).forEach(function(r){if(r.day===today)sec+=Math.max(0,num(r.seconds));});
 return Math.floor(sec/60);
}
function streakDays(){
 var days={};
 (S.activityLog||[]).forEach(function(r){if(num(r.seconds)>0&&r.day)days[r.day]=1;});
 var cursor=new Date();cursor.setHours(12,0,0,0);
 if(!days[dayKey(cursor.getTime())])cursor.setDate(cursor.getDate()-1);
 var streak=0;
 while(days[dayKey(cursor.getTime())]){streak++;cursor.setDate(cursor.getDate()-1);}
 return streak;
}
function longestSessionMin(){
 var m=0;
 (S.activityLog||[]).forEach(function(r){m=Math.max(m,num(r.seconds));});
 return Math.floor(m/60);
}
function weekActivity(){
 var dayNames=[t('sun'),t('mon'),t('tue'),t('wed'),t('thu'),t('fri'),t('sat')];
 var byDay={};
 (S.activityLog||[]).forEach(function(r){
  if(r.day)byDay[r.day]=(byDay[r.day]||0)+Math.max(0,num(r.seconds));});
 var out=[];
 for(var i=6;i>=0;i--){
  var d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()-i);
  out.push([dayNames[d.getDay()],Math.floor((byDay[dayKey(d.getTime())]||0)/60)]);
 }
 return out;
}
function mostReadWorks(){
 var byWork={};
 (S.activityLog||[]).forEach(function(r){
  if(r.workId&&num(r.seconds)>0)byWork[r.workId]=(byWork[r.workId]||0)+num(r.seconds);});
 return Object.keys(byWork)
  .map(function(id){return[id,Math.floor(byWork[id]/60)];})
  .filter(function(x){return x[1]>0;})
  .sort(function(a,b){return b[1]-a[1];}).slice(0,5);
}
/* XP/مستوى/رتبة محسوبة من نشاط فعلي فقط:
   XP = فصول مكتملة×10 + دقائق قراءة÷5؛ المستوى من الجذر التربيعي. */
function xpInfo(readMinutes,completed){
 var xp=Math.floor(completed*10+readMinutes/5);
 var level=Math.floor(Math.sqrt(xp/40))+1;
 var levelStart=Math.pow(level-1,2)*40;
 var levelNext=Math.pow(level,2)*40;
 var hours=readMinutes/60;
 var letter=hours>=350?'A':hours>=200?'B':hours>=120?'C':hours>=70?'D':
  hours>=35?'E':hours>=12?'F':'NOOB';
 return{xp:xp,level:level,levelStart:levelStart,levelNext:levelNext,
  pct:levelNext>levelStart?Math.min(100,Math.round((xp-levelStart)/(levelNext-levelStart)*100)):0,
  letter:letter,badge:letter+' · Lv'+level};
}
function myXpInfo(){return xpInfo(totalReadMin(),completedChapters());}

/* ----- سجلات المزامنة ----- */
function syncRecordMap(){
 var map={};
 function put(kind,id,data,fallbackAt){
  var key=kind+':'+id;
  var stamp=S.syncMeta.stamps[key];
  map[key]={kind:kind,id:String(id),data:data,
   updatedAt:typeof stamp==='number'?stamp:(fallbackAt||0)};
 }
 (S.favorites||[]).forEach(function(id){put('favorite',id,{workId:id},0);});
 Object.keys(S.progress||{}).forEach(function(id){
  var p=S.progress[id];
  put('progress',id,{workId:id,chapter:p.chapter,page:p.page,pages:p.pages,scrollRatio:p.scrollRatio||0,at:p.at},p.at||0);});
 (S.history||[]).forEach(function(en){
  put('history',en.id,{id:en.id,workId:en.workId,chapter:en.chapter,at:en.at},en.at||0);});
 (S.lists||[]).forEach(function(l){
  put('list',l.id,{id:l.id,name:l.name,items:(l.items||[]).slice()},0);});
 put('settings','settings',{settings:S.settings,hiddenSugg:S.hiddenSugg||[],
  continueDismissed:!!S.continueDismissed},0);
 put('profile','profile',{name:S.profile.name,username:S.profile.username,
  bio:S.profile.bio,gender:S.profile.gender,birth:S.profile.birth,
  avatarGrad:S.profile.avatarGrad,coverGrad:S.profile.coverGrad,
  privacy:S.privacy},0);
 Object.keys(S.completedKeys||{}).forEach(function(key){
  if(S.completedKeys[key])put('completed',key,{key:key},0);});
 /* المرحلة ب: نشاط القراءة المحلي لا يُزامَن كرقم رسمي أبدًا —
    ساعات الحساب وستريكه ومستواه من نبضات خادمية فقط، وسجل
    النشاط المحلي يبقى لعرض الضيف على جهازه. علامات الإكمال
    تُزامَن كحالة جهاز، والعدد الرسمي من أحداث موثقة خادميًا. */
 return map;
}
function syncSnapshot(){
 var map=syncRecordMap(),snap={};
 Object.keys(map).forEach(function(k){snap[k]=JSON.stringify(map[k].data);});
 return snap;
}
function syncDiffOnSave(){
 var snap;
 try{snap=syncSnapshot();}catch(e){return;}
 if(!_syncPrev){_syncPrev=snap;return;}
 var changed=false,stamp=now();
 Object.keys(snap).forEach(function(k){
  if(_syncPrev[k]!==snap[k]){
   S.syncMeta.stamps[k]=stamp;
   delete S.syncMeta.deleted[k];
   changed=true;
  }
 });
 Object.keys(_syncPrev).forEach(function(k){
  if(!(k in snap)){
   S.syncMeta.deleted[k]=stamp;
   delete S.syncMeta.stamps[k];
   changed=true;
  }
 });
 _syncPrev=snap;
 if(changed)scheduleSyncPush();
}
function scheduleSyncPush(){
 if(!isLoggedIn()||!backendUrl())return;
 if(_syncPushTimer)clearTimeout(_syncPushTimer);
 _syncPushTimer=setTimeout(function(){syncNow();},4000);
}
function collectPushRecords(all){
 var map=syncRecordMap(),out=[];
 var since=all?0:(S.syncMeta.lastPushStamp||0);
 Object.keys(map).forEach(function(k){
  var r=map[k];
  if(all||r.updatedAt>since)
   /* طابع 0 = بيانات محلية قديمة بلا وقت معروف: لا تطغى على سجل حساب أحدث */
   out.push({kind:r.kind,id:r.id,data:r.data,updatedAt:r.updatedAt||0,deleted:false});
 });
 Object.keys(S.syncMeta.deleted||{}).forEach(function(k){
  var at=S.syncMeta.deleted[k];
  if(all||at>since){
   var idx=k.indexOf(':');
   out.push({kind:k.slice(0,idx),id:k.slice(idx+1),data:{},
    updatedAt:at,deleted:true});
  }
 });
 return out;
}
function applySyncRecords(records){
 if(!records||!records.length)return 0;
 var applied=0;
 syncApplying=true;
 try{
  records.forEach(function(rec){
   var key=rec.kind+':'+rec.id;
   var localStamp=S.syncMeta.stamps[key];
   var localDeleted=S.syncMeta.deleted[key];
   var localAt=Math.max(typeof localStamp==='number'?localStamp:0,
     typeof localDeleted==='number'?localDeleted:0);
   if(localAt>rec.updatedAt)return;
   var d=rec.data||{};
   if(rec.deleted){
    S.syncMeta.deleted[key]=rec.updatedAt;
    delete S.syncMeta.stamps[key];
   }else{
    S.syncMeta.stamps[key]=rec.updatedAt;
    delete S.syncMeta.deleted[key];
   }
   applied++;
   switch(rec.kind){
    case 'favorite':
     if(rec.deleted)S.favorites=S.favorites.filter(function(x){return x!==rec.id;});
     else if(S.favorites.indexOf(rec.id)<0)S.favorites.push(rec.id);
     break;
    case 'progress':
     if(rec.deleted)delete S.progress[rec.id];
     else S.progress[rec.id]={chapter:d.chapter,page:d.page,pages:d.pages,scrollRatio:num(d.scrollRatio),at:d.at||rec.updatedAt};
     break;
    case 'history':{
     S.history=S.history.filter(function(en){return en.id!==rec.id;});
     if(!rec.deleted)S.history.push({id:rec.id,workId:d.workId,chapter:d.chapter,at:d.at||rec.updatedAt});
     S.history.sort(function(a,b){return b.at-a.at;});
     S.history=S.history.slice(0,60);
     break;}
    case 'list':{
     S.lists=S.lists.filter(function(l){return l.id!==rec.id;});
     if(!rec.deleted)S.lists.push({id:rec.id,name:d.name||t('list'),items:Array.isArray(d.items)?d.items:[]});
     break;}
    case 'settings':
     if(!rec.deleted&&d.settings){
      for(var sk in d.settings)S.settings[sk]=d.settings[sk];
      if(Array.isArray(d.hiddenSugg))S.hiddenSugg=d.hiddenSugg;
      S.continueDismissed=!!d.continueDismissed;
     }
     break;
    case 'profile':
     if(!rec.deleted){
      if(d.name)S.profile.name=d.name;
      if(d.username)S.profile.username=d.username;
      if(typeof d.bio==='string')S.profile.bio=d.bio;
      if(typeof d.gender==='string')S.profile.gender=d.gender;
      if(typeof d.birth==='string')S.profile.birth=d.birth;
      if(d.avatarGrad!=null)S.profile.avatarGrad=d.avatarGrad;
      if(d.coverGrad!=null)S.profile.coverGrad=d.coverGrad;
      if(d.privacy)S.privacy=d.privacy;
     }
     break;
    case 'completed':
     if(rec.deleted)delete S.completedKeys[rec.id];
     else S.completedKeys[rec.id]=1;
     break;
    case 'activity':{
     S.activityLog=S.activityLog.filter(function(r){return r.id!==rec.id;});
     if(!rec.deleted&&d.id)S.activityLog.push(d);
     break;}
   }
  });
  save();
 }finally{
  syncApplying=false;
  _syncPrev=syncSnapshot();
 }
 return applied;
}
function syncNow(opts){
 opts=opts||{};
 if(!isLoggedIn()||!backendUrl()||_syncBusy)return Promise.resolve(false);
 _syncBusy=true;
 ui.syncState='syncing';
 var records=collectPushRecords(!!opts.all);
 var maxStamp=S.syncMeta.lastPushStamp||0;
 records.forEach(function(r){maxStamp=Math.max(maxStamp,r.updatedAt);});
 var push=records.length
  ?api('/api/sync/push',{method:'POST',body:{records:records},timeout:20000})
  :Promise.resolve({conflicts:[]});
 return push.then(function(res){
  if(res.conflicts&&res.conflicts.length)applySyncRecords(res.conflicts);
  S.syncMeta.lastPushStamp=maxStamp;
  return api('/api/sync/pull?since='+(opts.all?0:(S.syncMeta.lastSeq||0)),
   {timeout:20000});
 }).then(function(pull){
  if(pull.records&&pull.records.length)applySyncRecords(pull.records);
  if(typeof pull.seq==='number')S.syncMeta.lastSeq=pull.seq;
  ui.syncState='ok';
  save();
  _syncBusy=false;
  return true;
 }).catch(function(e){
  ui.syncState='error';
  _syncBusy=false;
  if(opts.toast)apiErrToast(e);
  return false;
 });
}
function afterAuth(data,guestProfile){
 AUTH={token:data.token,expiresAt:data.expiresAt,user:data.user};
 saveAuth();
 var u=data.user;
 syncApplying=true;
 S.profile.name=u.displayName||S.profile.name;
 S.profile.username=u.username;
 S.profile.email=u.email;
 if(u.bio)S.profile.bio=u.bio;
 else if(guestProfile&&guestProfile.bio&&guestProfile.username){
  S.profile.bio=guestProfile.bio;
  S.syncMeta.stamps['profile:profile']=now();
 }
 if(u.gender)S.profile.gender=u.gender;
 if(u.birth)S.profile.birth=u.birth;
 S.profile.avatarGrad=u.avatarGrad;
 S.profile.coverGrad=u.coverGrad;
 if(u.privacy)S.privacy=u.privacy;
 syncApplying=false;
 if(S.syncMeta.accountId!==u.id){
  S.syncMeta.accountId=u.id;
  S.syncMeta.lastSeq=0;
  S.syncMeta.lastPushStamp=0;
 }
 save();
 _syncPrev=syncSnapshot();
 /* دمج بيانات الضيف المحلية مع الحساب بلا فقد ثم جلب بيانات الحساب */
 return syncNow({all:true}).then(function(){
  pullLibraryApi();
  ui.leaderboard.state='idle';ui.recs.state='idle';ui.commentsCache={};
  ui.bellState={};ui.serverNotifs={state:'idle',list:[],counts:null,at:0};
  ui.serverStats={state:'idle',data:null,at:0};
  fetchMyStats(true);
  fetchServerNotifications(true);
  flushOfflineQueue();
 });
}
function doLogout(){
 endReadingSession();
 var finish=function(){
  AUTH=null;saveAuth();
  /* طابور دون إنترنت يبقى محفوظًا لحسابه عند الدخول التالي —
     لا فقد عند الخروج، ولا يُرسَل لحساب آخر */
  ui.serverStats={state:'idle',data:null,at:0};
  ui.bellState={};ui.serverNotifs={state:'idle',list:[],counts:null,at:0};
  ui.leaderboard.state='idle';ui.recs.state='idle';ui.commentsCache={};
  save();render();toast(t('loggedOutYouAreNowA_18092'));
 };
 if(isLoggedIn()&&backendUrl())
  api('/api/auth/logout',{method:'POST',body:{}}).then(finish,finish);
 else finish();
}
function applyLibrarySnapshot(lib){
 if(!lib)return;
 if(Array.isArray(lib.favorites))S.favorites=lib.favorites.slice();
 if(lib.progress&&typeof lib.progress==='object'){
  Object.keys(lib.progress).forEach(function(id){
   var p=lib.progress[id]||{};
   S.progress[id]={chapter:p.chapter,page:p.page,pages:p.pages,
    scrollRatio:num(p.scrollRatio),at:p.at||now()};
  });
 }
 if(Array.isArray(lib.history)){
  S.history=lib.history.map(function(en){
   return{id:en.id,workId:en.workId,chapter:en.chapter,at:en.at||now()};
  }).sort(function(a,b){return b.at-a.at;}).slice(0,60);
 }
 if(Array.isArray(lib.lists)){
  S.lists=lib.lists.map(function(l){
   return{id:l.id,name:l.name||t('list'),items:Array.isArray(l.items)?l.items:[]};
  });
 }
 save();
}
function pullLibraryApi(){
 if(!isLoggedIn()||!backendUrl())return Promise.resolve(false);
 return api('/api/library').then(function(lib){
  applyLibrarySnapshot(lib);
  if(view==='library'||view==='home'||view==='favorites')render(true);
  return true;
 }).catch(function(){return false;});
}
function pushLibraryFavorite(id,on){
 if(!isLoggedIn()||!backendUrl()||!id)return;
 var path='/api/library/favorites/'+encodeURIComponent(id);
 api(path,{method:on?'PUT':'DELETE',body:on?{}:undefined}).catch(function(){});
}
var _libraryProgressTimer=null;
function pushLibraryProgress(workId){
 if(!isLoggedIn()||!backendUrl()||!workId||!S.progress[workId])return;
 if(_libraryProgressTimer)clearTimeout(_libraryProgressTimer);
 _libraryProgressTimer=setTimeout(function(){
  var p=S.progress[workId];
  if(!p)return;
  api('/api/library/progress/'+encodeURIComponent(workId),{
   method:'PUT',
   body:{chapter:p.chapter,page:p.page,pages:p.pages,scrollRatio:p.scrollRatio||0}
  }).catch(function(){});
 },1200);
 if(_libraryProgressTimer&&_libraryProgressTimer.unref)_libraryProgressTimer.unref();
}
function validateSession(){
 if(!isLoggedIn()||!backendUrl())return;
 api('/api/auth/me').then(function(res){
  AUTH.user=res.user;saveAuth();
  syncNow().then(function(){pullLibraryApi();});
  fetchMyStats();
  fetchServerNotifications();
  flushOfflineQueue();
 }).catch(function(e){
  if(e&&e.status===401){
   AUTH=null;saveAuth();save();
   toast(t('yourSessionExpiredLogInAgain_f9336'));
   render(true);
  }
 });
}

/* ----- بيانات حقيقية من الباكند: ترتيب/توصيات/تعليقات ----- */
function fetchLeaderboard(force){
 if(!backendUrl()){ui.leaderboard={state:'nobackend',list:[],at:now()};return;}
 if(ui.leaderboard.state==='loading')return;
 if(!force&&(ui.leaderboard.state==='ok'||ui.leaderboard.state==='error')&&now()-ui.leaderboard.at<30000)return;
 ui.leaderboard.state='loading';
 api('/api/leaderboard').then(function(res){
  ui.leaderboard={state:'ok',list:res.leaderboard||[],at:now()};
  if(view==='leaderboard'||view==='profile'||view==='settings')render(true);
 }).catch(function(){
  ui.leaderboard={state:'error',list:[],at:now()};
  if(view==='leaderboard')render(true);
 });
}
function readers(){
 return (ui.leaderboard.list||[]).map(function(r){
  /* المستوى/الرتبة والشارات كما أرسلها السيرفر فقط */
  var lvl=r.level||null;
  return{rank:r.rank,name:r.displayName,username:r.username,
   badge:lvl?lvl.badge:'',level:lvl,badges:r.badges||null,
   hours:r.hours,grad:r.avatarGrad,me:!!r.me,
   img:r.me?profileImageSrc('avatar'):'',
   frame:r.rank===1?'gold':'',verified:r.role==='admin',raw:r};
 });
}
/* شارتا مطوّر/عضوية مميزة: عرض فقط لما منحه السيرفر */
function badgesHTML(badges){
 if(!badges)return '';
 var h='';
 if(badges.developer)
  h+='<span class="user-badge dev">'+ic('shield','sm')+esc(t('badgeDeveloper'))+'</span>';
 if(badges.premium)
  h+='<span class="user-badge premium">'+ic('crown','sm')+esc(t('badgePremium'))+'</span>';
 return h;
}
function levelBadgeHTML(level){
 return level&&level.badge
  ?'<span class="rank-badge">'+esc(level.badge)+'</span>':'';
}
/* وقت قراءة خادمي: ساعات ودقائق */
function fmtServerHM(seconds){
 var min=Math.floor(Math.max(0,num(seconds))/60);
 return t('hoursMinutesHM',{h:Math.floor(min/60),m:min%60});
}
function fetchRecs(force){
 if(!backendUrl()){ui.recs={state:'nobackend',list:[],at:now()};return;}
 if(ui.recs.state==='loading')return;
 if(!force&&(ui.recs.state==='ok'||ui.recs.state==='error')&&now()-ui.recs.at<30000)return;
 ui.recs.state='loading';
 api('/api/recommendations').then(function(res){
  ui.recs={state:'ok',list:res.recommendations||[],at:now()};
  if(view==='recommendations')render(true);
 }).catch(function(){
  ui.recs={state:'error',list:[],at:now()};
  if(view==='recommendations')render(true);
 });
}
/* تعليقات بترتيب/تصفية/ترقيم خادمي (المرحلة ج): sort newest|top،
   scope work|chapters|all، chapter اختياري، page للتحميل المزيد */
function fetchComments(workId,force,opts){
 opts=opts||{};
 var sort=opts.sort==='top'?'top':'newest';
 var scope=['work','chapters'].indexOf(opts.scope)>=0?opts.scope:'all';
 var chapter=opts.chapter!=null?opts.chapter:null;
 var page=Math.max(1,opts.page||1);
 var sig=sort+'|'+scope+'|'+(chapter==null?'':chapter);
 var cache=ui.commentsCache[workId];
 if(!backendUrl()){
  ui.commentsCache[workId]={state:'nobackend',list:[],sig:sig,
   counts:{work:0,chapters:0,all:0},pagination:null,at:now()};
  return;
 }
 if(cache&&cache.state==='loading'&&cache.sig===sig)return;
 if(!force&&!opts.append&&cache&&cache.sig===sig&&
    (cache.state==='ok'||cache.state==='error')&&now()-cache.at<20000)return;
 var keepList=opts.append&&cache&&cache.sig===sig?cache.list:[];
 ui.commentsCache[workId]={state:'loading',sig:sig,
  list:keepList,counts:cache?cache.counts:{work:0,chapters:0,all:0},
  pagination:cache?cache.pagination:null,at:now()};
 var qs='?sort='+sort+'&scope='+scope+'&page='+page+'&limit=50'+
  (chapter!=null?'&chapter='+encodeURIComponent(chapter):'');
 api('/api/works/'+encodeURIComponent(workId)+'/comments'+qs)
 .then(function(res){
  var incoming=res.comments||[];
  var list=incoming;
  if(opts.append){
   var seen={};keepList.forEach(function(c){seen[c.id]=1;});
   list=keepList.concat(incoming.filter(function(c){return !seen[c.id];}));
  }
  ui.commentsCache[workId]={state:'ok',sig:sig,list:list,
   counts:res.counts||{work:0,chapters:0,all:0},
   pagination:res.pagination||null,at:now()};
  if((view==='comments'&&viewParam===workId)||(view==='detail'&&viewParam===workId))
   render(true);
 }).catch(function(){
  ui.commentsCache[workId]={state:'error',sig:sig,list:keepList,
   counts:{work:0,chapters:0,all:0},pagination:null,at:now()};
  if(view==='comments'&&viewParam===workId)render(true);
 });
}
/* ===== المرحلة ج: جرس لكل عمل وإشعارات خادمية =====
   مسجّل+باكند: الحالة من السيرفر (جرس صريح/إلغاء/مفضلة ضمنية).
   ضيف: قائمة محلية على الجهاز فقط (S.bellLocal) بلا ادعاء Push. */
function bellLocalHas(workId){
 return (S.bellLocal||[]).indexOf(workId)>=0;
}
function fetchBellState(workId,force){
 if(!isLoggedIn()||!backendUrl())return;
 var cur=ui.bellState[workId];
 if(cur&&(cur.state==='loading'||(!force&&cur.state==='ok'&&
    now()-cur.at<20000)))return;
 ui.bellState[workId]={state:'loading',at:now(),
  subscribed:cur?cur.subscribed:null,source:cur?cur.source:null};
 api('/api/works/'+encodeURIComponent(workId)+'/notification-subscription')
 .then(function(res){
  var sub=res.subscription||{};
  ui.bellState[workId]={state:'ok',at:now(),
   subscribed:!!sub.subscribed,source:sub.source||'none',
   explicit:!!sub.explicit};
  if(view==='detail'&&viewParam===workId)render(true);
 }).catch(function(){
  ui.bellState[workId]={state:'error',at:now(),subscribed:null,source:null};
  if(view==='detail'&&viewParam===workId)render(true);
 });
}
function fetchServerNotifications(force){
 if(!isLoggedIn()||!backendUrl()){
  /* بلا حساب/باكند لا جلب — ولا مسح لما هو معروض أصلًا */
  return Promise.resolve(null);
 }
 var cur=ui.serverNotifs;
 if(cur.state==='loading')return Promise.resolve(null);
 if(!force&&cur.state==='ok'&&now()-cur.at<20000)
  return Promise.resolve(cur);
 ui.serverNotifs={state:'loading',list:cur.list||[],
  counts:cur.counts,at:now()};
 return api('/api/notifications?limit=100').then(function(res){
  ui.serverNotifs={state:'ok',list:res.notifications||[],
   counts:res.counts||null,at:now()};
  if(view==='notifications'||view==='home'||view==='more')render(true);
  return ui.serverNotifs;
 }).catch(function(){
  ui.serverNotifs={state:'error',list:cur.list||[],
   counts:cur.counts,at:now()};
  if(view==='notifications')render(true);
  return null;
 });
}
function commentCount(workId){
 var cache=ui.commentsCache[workId];
 return cache&&cache.counts?cache.counts.all:null;
}

/* ===== المرحلة ب: إحصائيات خادمية وجلسات قراءة وطابور دون إنترنت =====
   السيرفر مرجع كل رقم/شارة/مستوى/ستريك: الواجهة تعرض فقط ما
   يرسله، ولا ترسل أي مجموع ساعات. وقت القراءة يُحتسب خادميًا من
   نبضات أثناء فتح القارئ فقط (كل 15 ثانية والمتصفح ظاهر). */
function fetchMyStats(force){
 if(!isLoggedIn()||!backendUrl()){
  ui.serverStats={state:'idle',data:null,at:0};return Promise.resolve(null);
 }
 if(ui.serverStats.state==='loading')return Promise.resolve(null);
 if(!force&&ui.serverStats.state==='ok'&&now()-ui.serverStats.at<30000)
  return Promise.resolve(ui.serverStats.data);
 ui.serverStats.state='loading';
 return api('/api/stats/me').then(function(res){
  ui.serverStats={state:'ok',data:res,at:now()};
  if(AUTH&&AUTH.user){AUTH.user.badges=res.badges;AUTH.user.level=res.level;saveAuth();}
  if(view==='profile'||view==='stats')render(true);
  return res;
 }).catch(function(){
  ui.serverStats={state:'error',data:ui.serverStats.data,at:now()};
  if(view==='profile'||view==='stats')render(true);
  return null;
 });
}
var _readingSession=null; /* {id,workId,chapter,seq,timer} */
function readingSessionActive(){return !!_readingSession;}
function startReadingSession(workId,chapter){
 endReadingSession(true);
 if(!isLoggedIn()||!backendUrl())return Promise.resolve(false);
 var mine={id:null,workId:workId,chapter:chapter,seq:0,timer:null};
 _readingSession=mine;
 return api('/api/reading/sessions',{method:'POST',
  body:{workId:workId,chapter:chapter}}).then(function(res){
  if(_readingSession!==mine)return false;
  mine.id=res.session.sessionId;
  mine.timer=setInterval(function(){sendReadingHeartbeat();},15000);
  if(mine.timer&&mine.timer.unref)mine.timer.unref();
  return true;
 }).catch(function(){
  /* دون إنترنت أو فصل غير منشور: لا جلسة — القراءة المحلية تستمر
     بصراحة، وأي إكمال يُطابَق محليًا دون توثيق رسمي */
  if(_readingSession===mine)_readingSession=null;
  return false;
 });
}
function sendReadingHeartbeat(){
 var mine=_readingSession;
 if(!mine||!mine.id||!isLoggedIn())return Promise.resolve(false);
 if(typeof document!=='undefined'&&document.hidden)
  return Promise.resolve(false); /* خمول/خلفية: لا نبض، والفجوة بحدها خادميًا */
 mine.seq++;
 return api('/api/reading/sessions/'+encodeURIComponent(mine.id)+'/heartbeat',
  {method:'POST',body:{seq:mine.seq,page:ui.reader?ui.reader.page:null},
   timeout:8000}).then(function(){return true;}).catch(function(e){
  if(e&&(e.status===410||e.status===404)&&_readingSession===mine&&
     view==='reader'&&ui.reader&&ui.reader.workId===mine.workId&&
     ui.reader.chapter===mine.chapter){
   /* انتهت للخمول أو أُغلقت بجلسة جهاز آخر: افتح جلسة جديدة */
   return startReadingSession(mine.workId,mine.chapter);
  }
  return false;
 });
}
function endReadingSession(silent){
 var mine=_readingSession;
 if(!mine)return Promise.resolve(false);
 _readingSession=null;
 if(mine.timer)clearInterval(mine.timer);
 if(!mine.id||!isLoggedIn()||!backendUrl())return Promise.resolve(false);
 return api('/api/reading/sessions/'+encodeURIComponent(mine.id)+'/close',
  {method:'POST',body:{},timeout:8000}).then(function(){
   if(!silent)fetchMyStats(true);
   return true;
  }).catch(function(){return false;});
}
/* إكمال فصل: علامة محلية فورًا + حدث موثق للسيرفر عبر الطابور.
   دون إنترنت يبقى في الطابور المحلي ويُزامَن عند عودة الاتصال. */
function queueChapterCompletion(workId,chapter){
 var key=workId+':'+chapter;
 var already=S.completedKeys[key];
 S.completedKeys[key]=1;
 if(!isLoggedIn()||!AUTH.user)return already;
 var sessionId=(_readingSession&&_readingSession.workId===workId&&
   _readingSession.chapter===chapter)?_readingSession.id:null;
 var exists=(S.offlineQueue||[]).some(function(q){
  return q.type==='complete'&&q.workId===workId&&q.chapter===chapter&&
   q.accountId===AUTH.user.id;});
 if(!exists){
  S.offlineQueue.push({type:'complete',workId:workId,chapter:chapter,
   sessionId:sessionId,accountId:AUTH.user.id,at:now()});
  save();
 }
 flushOfflineQueue();
 return already;
}
var _queueFlushing=false;
function flushOfflineQueue(){
 if(_queueFlushing||!isLoggedIn()||!backendUrl()||!AUTH.user)
  return Promise.resolve(false);
 var mine=(S.offlineQueue||[]).filter(function(q){
  return q.accountId===AUTH.user.id;});
 if(!mine.length)return Promise.resolve(true);
 _queueFlushing=true;
 var chain=Promise.resolve();
 mine.forEach(function(item){
  chain=chain.then(function(){
   var send=function(){
    return api('/api/reading/complete',{method:'POST',body:{
     workId:item.workId,chapter:item.chapter,
     sessionId:item.sessionId||undefined},timeout:10000});
   };
   /* نبضة أخيرة قبل التوثيق حتى يُحتسب زمن الجلسة حتى الآن */
   var pre=(_readingSession&&item.sessionId&&
     _readingSession.id===item.sessionId)
    ?sendReadingHeartbeat():Promise.resolve(false);
   return pre.then(send).then(function(){
    S.offlineQueue=S.offlineQueue.filter(function(q){return q!==item;});
    save();
   }).catch(function(e){
    if(e&&e.error==='session_too_short'&&_readingSession&&
       _readingSession.id===item.sessionId){
     /* الجلسة ما زالت مفتوحة وستتراكم نبضاتها: أعد المحاولة قريبًا
        بدل إسقاط إكمال مشروع لفصل قصير */
     var retryTimer=setTimeout(function(){flushOfflineQueue();},7000);
     if(retryTimer&&retryTimer.unref)retryTimer.unref();
     return;
    }
    if(e&&e.status>=400&&e.status<500&&e.status!==401&&e.status!==429){
     /* رفض نهائي (لا جلسة موثقة/فصل غير منشور): علامة الجهاز
        تبقى، والعدد الرسمي لا يشملها — بصراحة للمستخدم */
     S.offlineQueue=S.offlineQueue.filter(function(q){return q!==item;});
     save();
     toast(t('completionNotVerified'));
    }
    /* خطأ شبكة/5xx: يبقى في الطابور لعودة الاتصال */
   });
  });
 });
 return chain.then(function(){
  _queueFlushing=false;
  fetchMyStats(true);
  return true;
 }).catch(function(){_queueFlushing=false;return false;});
}
function offlineQueueCount(){
 if(!isLoggedIn()||!AUTH.user)return (S.offlineQueue||[]).length;
 return (S.offlineQueue||[]).filter(function(q){
  return q.accountId===AUTH.user.id;}).length;
}
/* عودة الاتصال: مزامنة السجلات (تقدم/مفضلة/سجل/إعدادات محفوظة
   بطوابعها محليًا) + طابور أحداث الإكمال، تلقائيًا */
if(typeof window!=='undefined'&&window.addEventListener){
 window.addEventListener('online',function(){
  if(isLoggedIn()){syncNow();flushOfflineQueue();fetchMyStats(true);}
 });
 window.addEventListener('beforeunload',function(){
  if(_readingSession&&_readingSession.id&&isLoggedIn()&&backendUrl()&&
     typeof fetch!=='undefined'){
   try{
    fetch(backendUrl()+'/api/reading/sessions/'+
     encodeURIComponent(_readingSession.id)+'/close',{
     method:'POST',keepalive:true,
     headers:{'content-type':'application/json',
      authorization:'Bearer '+AUTH.token},body:'{}'});
   }catch(e){/* الخمول الخادمي يغلقها على أي حال */}
  }
 });
}
_syncPrev=syncSnapshot();
syncReady=true;


/* ============ صور الملف من الجهاز: IndexedDB ============
   الحالة تحفظ مرجعًا فقط (avatarImgRef/coverImgRef مثل idb:<uuid>)،
   والصورة نفسها Blob في IndexedDB. الصور القديمة base64 في localStorage
   تُرحَّل تلقائيًا عند الإقلاع ثم تُحذف من الحالة. عند غياب IndexedDB
   يقع البديل الصادق: مفتاح localStorage منفصل مع تنبيه للمستخدم. */
var PROFILE_IMG_DB='regressor_manga_assets';
var PROFILE_IMG_FALLBACK_KEY='regressor_profile_images_v1';
var profileImgUrls={avatar:'',cover:''};
var profileImgSizes={avatar:0,cover:0};
var _idbPromise=null;
function profileImageRef(kind){return S.profile[kind==='avatar'?'avatarImgRef':'coverImgRef']||'';}
function hasProfileImage(kind){
 var legacy=S.profile[kind==='avatar'?'avatarImg':'coverImg'];
 return !!(profileImageRef(kind)||legacy);
}
function fallbackImages(){
 try{return JSON.parse(localStorage.getItem(PROFILE_IMG_FALLBACK_KEY)||'{}')||{};}
 catch(e){return {};}
}
function profileImageSrc(kind){
 if(profileImgUrls[kind])return profileImgUrls[kind];
 var legacy=S.profile[kind==='avatar'?'avatarImg':'coverImg'];
 if(legacy)return legacy; /* قبل اكتمال الترحيل فقط */
 if(profileImageRef(kind).indexOf('local:')===0)return fallbackImages()[kind]||'';
 return '';
}
function idbOpen(){
 if(_idbPromise)return _idbPromise;
 _idbPromise=new Promise(function(resolve,reject){
  if(typeof indexedDB==='undefined'||!indexedDB){reject(new Error('indexeddb_unavailable'));return;}
  var req=indexedDB.open(PROFILE_IMG_DB,1);
  req.onupgradeneeded=function(){
   var db=req.result;
   if(!db.objectStoreNames.contains('images'))db.createObjectStore('images',{keyPath:'id'});
  };
  req.onsuccess=function(){resolve(req.result);};
  req.onerror=function(){reject(req.error||new Error('indexeddb_open_failed'));};
  req.onblocked=function(){reject(new Error('indexeddb_blocked'));};
 });
 return _idbPromise;
}
function idbRequest(mode,makeRequest){
 return idbOpen().then(function(db){
  return new Promise(function(resolve,reject){
   var tx=db.transaction('images',mode);
   var req=makeRequest(tx.objectStore('images'));
   req.onsuccess=function(){resolve(req.result);};
   req.onerror=function(){reject(req.error||new Error('indexeddb_request_failed'));};
   tx.onerror=function(){reject(tx.error||new Error('indexeddb_tx_failed'));};
  });
 });
}
function idbPutImage(record){return idbRequest('readwrite',function(st){return st.put(record);});}
function idbGetImage(id){return idbRequest('readonly',function(st){return st.get(id);});}
function idbDeleteImage(id){return idbRequest('readwrite',function(st){return st.delete(id);});}
function idbAllImages(){return idbRequest('readonly',function(st){return st.getAll();});}
function dataUrlToBlob(dataUrl){
 var comma=dataUrl.indexOf(',');
 var meta=dataUrl.slice(0,comma),b64=dataUrl.slice(comma+1);
 var type=(/data:([^;]+)/.exec(meta)||[])[1]||'image/jpeg';
 var bin=atob(b64),bytes=new Uint8Array(bin.length);
 for(var i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
 return new Blob([bytes],{type:type});
}
function blobToDataUrl(blob){
 if(blob&&blob.arrayBuffer){
  return blob.arrayBuffer().then(function(buf){
   var bytes=new Uint8Array(buf),bin='';
   for(var i=0;i<bytes.length;i+=0x8000)
    bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));
   return 'data:'+(blob.type||'application/octet-stream')+';base64,'+btoa(bin);
  });
 }
 return new Promise(function(resolve,reject){
  var r=new FileReader();
  r.onload=function(){resolve(r.result);};
  r.onerror=function(){reject(r.error||new Error('read_failed'));};
  r.readAsDataURL(blob);
 });
}
function setRuntimeProfileImage(kind,blob){
 if(profileImgUrls[kind]&&profileImgUrls[kind].indexOf('blob:')===0)
  URL.revokeObjectURL(profileImgUrls[kind]);
 profileImgUrls[kind]=blob?URL.createObjectURL(blob):'';
 profileImgSizes[kind]=blob?blob.size:0;
}
function deleteStoredProfileImage(ref){
 if(!ref)return Promise.resolve();
 if(ref.indexOf('idb:')===0)return idbDeleteImage(ref.slice(4)).catch(function(){});
 if(ref.indexOf('local:')===0){
  var kind=ref.slice(6),all=fallbackImages();delete all[kind];
  try{localStorage.setItem(PROFILE_IMG_FALLBACK_KEY,JSON.stringify(all));}catch(e){}
 }
 return Promise.resolve();
}
function storeProfileImage(kind,blob){
 var id=newId(kind+'-');
 var record={id:id,kind:kind,blob:blob,type:blob.type||'image/jpeg',
  size:blob.size,updatedAt:now()};
 return idbPutImage(record).then(function(){
  return{ref:'idb:'+id,fallback:false};
 }).catch(function(){
  return blobToDataUrl(blob).then(function(dataUrl){
   var all=fallbackImages();all[kind]=dataUrl;
   localStorage.setItem(PROFILE_IMG_FALLBACK_KEY,JSON.stringify(all));
   return{ref:'local:'+kind,fallback:true};
  });
 });
}
var profileImagesReady=null;
function initProfileImages(){
 if(profileImagesReady)return profileImagesReady;
 var changed=false;
 function loadKind(kind){
  var legacyKey=kind==='avatar'?'avatarImg':'coverImg';
  var refKey=kind==='avatar'?'avatarImgRef':'coverImgRef';
  var legacy=S.profile[legacyKey],ref=S.profile[refKey]||'';
  if(legacy&&legacy.indexOf('data:')===0){
   var blob;
   try{blob=dataUrlToBlob(legacy);}catch(e){return Promise.resolve();}
   return storeProfileImage(kind,blob).then(function(stored){
    S.profile[refKey]=stored.ref;S.profile[legacyKey]='';
    setRuntimeProfileImage(kind,blob);changed=true;
   }).catch(function(){/* تبقى legacy مؤقتًا إن فشل الترحيل */});
  }
  if(ref.indexOf('idb:')===0){
   return idbGetImage(ref.slice(4)).then(function(record){
    if(record&&record.blob){setRuntimeProfileImage(kind,record.blob);changed=true;}
    else{S.profile[refKey]='';changed=true;}
   }).catch(function(){});
  }
  if(ref.indexOf('local:')===0){
   var dataUrl=fallbackImages()[kind];
   if(dataUrl){profileImgUrls[kind]=dataUrl;changed=true;
    try{profileImgSizes[kind]=dataUrlToBlob(dataUrl).size;}catch(e){}}
   else{S.profile[refKey]='';changed=true;}
  }
  return Promise.resolve();
 }
 profileImagesReady=Promise.all([loadKind('avatar'),loadKind('cover')]).then(function(){
  if(!changed)return true;
  save();
  updateImgPreviews();
  var ae=document.activeElement;
  if(!ae||!/INPUT|TEXTAREA|SELECT/.test(ae.tagName||''))render(true);
  return true;
 }).catch(function(){return false;});
 return profileImagesReady;
}
function profileImagesBytes(){
 var known=(profileImgSizes.avatar||0)+(profileImgSizes.cover||0);
 if(known||(!profileImageRef('avatar')&&!profileImageRef('cover')))
  return Promise.resolve(known);
 return idbAllImages().then(function(records){
  return (records||[]).reduce(function(a,r){return a+(r.size||(r.blob?r.blob.size:0));},0);
 }).catch(function(){return known;});
}
/* قصّ مركزي: أكبر مستطيل بنسبة العرض المطلوبة من وسط الصورة */
function cropRect(sw,sh,aspect){
 var w=sw,h=sw/aspect;
 if(h>sh){h=sh;w=sh*aspect;}
 return{x:Math.round((sw-w)/2),y:Math.round((sh-h)/2),w:Math.round(w),h:Math.round(h)};
}
var IMG_SPECS={avatar:{w:512,h:512,label:t('profilePicture')},cover:{w:1200,h:480,label:t('coverImage')}};
function canvasBlob(cv,quality){
 return new Promise(function(resolve,reject){
  if(cv.toBlob)cv.toBlob(function(b){b?resolve(b):reject(new Error('canvas_blob_failed'));},'image/jpeg',quality);
  else{
   try{resolve(dataUrlToBlob(cv.toDataURL('image/jpeg',quality)));}
   catch(e){reject(e);}
  }
 });
}
function processProfileImage(file,kind,done){
 var spec=IMG_SPECS[kind];
 if(!file)return;
 if(!/^image\//.test(file.type||'')){toast(t('chooseAValidImageFile'));return;}
 if(file.size>15*1024*1024){toast(t('imageIsTooLargeMoreThan_a44ef'));return;}
 var url=URL.createObjectURL(file);var img=new Image();
 img.onload=function(){
  try{
   var r=cropRect(img.naturalWidth,img.naturalHeight,spec.w/spec.h);
   var cv=document.createElement('canvas');cv.width=spec.w;cv.height=spec.h;
   cv.getContext('2d').drawImage(img,r.x,r.y,r.w,r.h,0,0,spec.w,spec.h);
   canvasBlob(cv,0.82).then(function(blob){
    if(blob.size<=700000)return blob;
    return canvasBlob(cv,0.62).then(function(b2){
     if(b2.size<=1000000)return b2;
     var cv2=document.createElement('canvas');
     cv2.width=Math.round(spec.w/2);cv2.height=Math.round(spec.h/2);
     cv2.getContext('2d').drawImage(cv,0,0,cv2.width,cv2.height);
     return canvasBlob(cv2,0.7);
    });
   }).then(function(blob){
    URL.revokeObjectURL(url);done(blob);
   }).catch(function(){
    URL.revokeObjectURL(url);toast(t('couldnTProcessTheImageTry_bcc12'));
   });
  }catch(e){URL.revokeObjectURL(url);toast(t('couldnTProcessTheImageTry_bcc12'));}
 };
 img.onerror=function(){URL.revokeObjectURL(url);toast(t('couldnTReadTheImageTry_47c4b'));};
 img.src=url;
}
/* ===== قصّ الصورة الشخصية الدائري التفاعلي (المرحلة أ) =====
   سحب لتحريك الصورة داخل دائرة، تكبير/تصغير بمنزلق وأزرار وعجلة
   فأرة وقرص بإصبعين، ثم حفظ الناتج 512×512 عبر setProfileImage
   (IndexedDB كما هو معمول به). الحساب النقي منفصل للاختبار. */
function cropMinScale(imgW,imgH,view){return Math.max(view/imgW,view/imgH);}
function clampCropState(c){
 var min=cropMinScale(c.imgW,c.imgH,c.view);
 c.scale=Math.max(min,Math.min(min*4,c.scale||min));
 c.tx=Math.max(c.view-c.imgW*c.scale,Math.min(0,c.tx||0));
 c.ty=Math.max(c.view-c.imgH*c.scale,Math.min(0,c.ty||0));
 return c;
}
function cropSourceRect(c){
 clampCropState(c);
 var side=c.view/c.scale;
 return{x:-c.tx/c.scale,y:-c.ty/c.scale,w:side,h:side};
}
var _crop=null;
function applyCropTransform(){
 if(!_crop)return;
 clampCropState(_crop);
 var img=$('#cropImg');if(!img)return;
 img.style.width=(_crop.imgW*_crop.scale)+'px';
 img.style.height=(_crop.imgH*_crop.scale)+'px';
 img.style.transform='translate('+_crop.tx+'px,'+_crop.ty+'px)';
 var range=$('#cropZoom');
 if(range){
  var min=cropMinScale(_crop.imgW,_crop.imgH,_crop.view);
  range.value=String(Math.round((_crop.scale/min-1)/3*100));
 }
}
function setCropZoom(factor){
 if(!_crop)return;
 var center=_crop.view/2;
 var next=_crop.scale*factor;
 var ratio=next/_crop.scale;
 _crop.tx=center-(center-_crop.tx)*ratio;
 _crop.ty=center-(center-_crop.ty)*ratio;
 _crop.scale=next;
 applyCropTransform();
}
function closeAvatarCropper(){
 if(_crop&&_crop.url)URL.revokeObjectURL(_crop.url);
 _crop=null;
 closeModal();
}
function saveAvatarCrop(){
 if(!_crop)return;
 var c=_crop,r=cropSourceRect(c);
 var cv=document.createElement('canvas');cv.width=512;cv.height=512;
 cv.getContext('2d').drawImage(c.img,r.x,r.y,r.w,r.h,0,0,512,512);
 canvasBlob(cv,0.85).then(function(blob){
  if(blob.size<=700000)return blob;
  return canvasBlob(cv,0.62);
 }).then(function(blob){
  closeAvatarCropper();
  return setProfileImage('avatar',blob);
 }).catch(function(){toast(t('couldnTProcessTheImageTry_bcc12'));});
}
function openAvatarCropper(file){
 if(!file)return;
 if(!/^image\//.test(file.type||'')){toast(t('chooseAValidImageFile'));return;}
 if(file.size>15*1024*1024){toast(t('imageIsTooLargeMoreThan_a44ef'));return;}
 var url=URL.createObjectURL(file);var img=new Image();
 img.onload=function(){
  var view=264;
  var min=cropMinScale(img.naturalWidth,img.naturalHeight,view);
  _crop={img:img,url:url,imgW:img.naturalWidth,imgH:img.naturalHeight,
   view:view,scale:min,
   tx:(view-img.naturalWidth*min)/2,ty:(view-img.naturalHeight*min)/2};
  openModal('<h3>'+esc(t('cropProfilePicture'))+'</h3>'+
   '<p class="sub" style="line-height:1.8;margin:0 0 12px">'+esc(t('cropHint'))+'</p>'+
   '<div class="crop-viewport" id="cropViewport">'+
   '<img id="cropImg" src="'+esc(url)+'" alt="'+esc(t('profilePicture'))+'" decoding="async" draggable="false"></div>'+
   '<div class="crop-controls">'+
   '<button type="button" class="icon-btn" data-action="crop-zoom-out" aria-label="'+esc(t('zoomOut'))+'">'+ic('minus','sm')+'</button>'+
   '<input type="range" id="cropZoom" min="0" max="100" value="0" aria-label="'+esc(t('zoom'))+'">'+
   '<button type="button" class="icon-btn" data-action="crop-zoom-in" aria-label="'+esc(t('zoomIn'))+'">'+ic('plus','sm')+'</button></div>'+
   '<div class="actions"><button type="button" class="btn ghost" data-action="crop-cancel">'+esc(t('cancel'))+'</button>'+
   '<button type="button" class="btn" data-action="crop-save">'+esc(t('savePicture'))+'</button></div>');
  applyCropTransform();
  bindCropGestures();
 };
 img.onerror=function(){URL.revokeObjectURL(url);toast(t('couldnTReadTheImageTry_47c4b'));};
 img.src=url;
}
function bindCropGestures(){
 var vp=$('#cropViewport');if(!vp||!vp.addEventListener)return;
 var pointers={},lastPinch=0;
 vp.addEventListener('pointerdown',function(e){
  pointers[e.pointerId]={x:e.clientX,y:e.clientY};
  if(vp.setPointerCapture)vp.setPointerCapture(e.pointerId);
 });
 vp.addEventListener('pointermove',function(e){
  if(!_crop||!pointers[e.pointerId])return;
  var prev=pointers[e.pointerId];
  pointers[e.pointerId]={x:e.clientX,y:e.clientY};
  var ids=Object.keys(pointers);
  if(ids.length===1){
   _crop.tx+=e.clientX-prev.x;_crop.ty+=e.clientY-prev.y;
   applyCropTransform();
  }else if(ids.length===2){
   var a=pointers[ids[0]],b=pointers[ids[1]];
   var dist=Math.hypot(a.x-b.x,a.y-b.y);
   if(lastPinch>0&&dist>0)setCropZoom(dist/lastPinch);
   lastPinch=dist;
  }
 });
 function release(e){delete pointers[e.pointerId];lastPinch=0;}
 vp.addEventListener('pointerup',release);
 vp.addEventListener('pointercancel',release);
 vp.addEventListener('wheel',function(e){
  e.preventDefault();
  setCropZoom(e.deltaY<0?1.08:0.93);
 },{passive:false});
 var range=$('#cropZoom');
 if(range)range.addEventListener('input',function(){
  if(!_crop)return;
  var min=cropMinScale(_crop.imgW,_crop.imgH,_crop.view);
  var target=min*(1+3*(Number(range.value)||0)/100);
  setCropZoom(target/_crop.scale);
 });
}
function setProfileImage(kind,blob){
 var refKey=kind==='avatar'?'avatarImgRef':'coverImgRef';
 var legacyKey=kind==='avatar'?'avatarImg':'coverImg';
 var prevRef=S.profile[refKey]||'',prevLegacy=S.profile[legacyKey]||'';
 return initProfileImages().then(function(){
  return storeProfileImage(kind,blob);
 }).then(function(stored){
  S.profile[refKey]=stored.ref;S.profile[legacyKey]='';
  if(!save(true)){
   S.profile[refKey]=prevRef;S.profile[legacyKey]=prevLegacy;
   return deleteStoredProfileImage(stored.ref);
  }
  setRuntimeProfileImage(kind,blob);
  updateImgPreviews();
  toast(stored.fallback
   ?t('saved_0266d')+IMG_SPECS[kind].label+t('locallyIndexedDBIsNotAvailableIn_3f9d5')
   :t('saved_0266d')+IMG_SPECS[kind].label+t('fromYourDevice_67cd0'));
  if(prevRef&&prevRef!==stored.ref)return deleteStoredProfileImage(prevRef);
 }).catch(function(){
  toast(t('couldNotSaveTheImageTry_9a678'));
 });
}
function clearProfileImage(kind){
 var refKey=kind==='avatar'?'avatarImgRef':'coverImgRef';
 var legacyKey=kind==='avatar'?'avatarImg':'coverImg';
 var prevRef=S.profile[refKey]||'';
 S.profile[refKey]='';S.profile[legacyKey]='';
 setRuntimeProfileImage(kind,null);
 save();updateImgPreviews();
 return deleteStoredProfileImage(prevRef);
}
function updateImgPreviews(){
 var p=S.profile;
 var ap=$('#avatarPreview');if(ap)ap.innerHTML=myAvatarHTML('');
 var rap=$('#regAvatarPreview');if(rap)rap.innerHTML=myAvatarHTML('lg');
 var cp=$('#coverPreview');
 if(cp){var cg=gradAt(PROFILE_GRADS,p.coverGrad);var coverSrc=profileImageSrc('cover');
  cp.style.background=grad(cg);
  cp.innerHTML=coverSrc?'<img src="'+esc(coverSrc)+'" alt="'+esc(t('coverImage'))+'" width="300" height="120" loading="lazy" decoding="async">':'';}
 var ra=$('#removeAvatarBtn');if(ra)ra.style.display=hasProfileImage('avatar')?'':'none';
 var rc=$('#removeCoverBtn');if(rc)rc.style.display=hasProfileImage('cover')?'':'none';
}
function switchHTML(on,action,data,label){return '<button class="switch '+(on?'on':'')+'" role="switch" aria-checked="'+!!on+'" data-action="'+esc(action)+'" '+(data||'')+' aria-label="'+esc(label||t('toggleSwitch'))+'"></button>';}
function pageHead(title,extra){return t('text_44891')+ic('back')+'</button><h1 class="page-title">'+esc(title)+'</h1><div class="spacer"></div>'+(extra||'')+'</div>';}
function emptyHTML(icon,big,small){return '<div class="empty">'+ic(icon)+'<div class="big">'+esc(big)+'</div><div>'+esc(small)+'</div></div>';}
function isFav(id){return S.favorites.indexOf(id)>=0;}
function unreadCount(){
 /* عدّاد مدمج بلا تكرار (خادمي رسمي + محلي غير مكرر) — تعريفه
    في وحدة الإشعارات ويُرفع بنطاق السكربت الواحد */
 if(typeof unreadNotificationsCount==='function')
  return unreadNotificationsCount();
 return S.notifications.filter(function(n){return !n.read;}).length;
}
function totalReadMin(){return Math.floor(activitySeconds()/60);}
function fmtHM(min){var h=Math.floor(min/60),m=min%60;return h+t('h_09228')+(m<10?'0':'')+m+t('m');}
function fmtHM_en(min){var h=Math.floor(min/60),m=min%60;return h+'h '+m+'m';}
function validCompletedKeyCount(){
 return Object.keys(S.completedKeys||{}).filter(function(k){
  var m=/^(.+):(\d+)$/.exec(k);if(!m)return false;
  return parseInt(m[2],10)>=1;
 }).length;
}
function completedChapters(){return validCompletedKeyCount();}
function myRank(){
 if(!isLoggedIn())return null;
 var me=(ui.leaderboard.list||[]).filter(function(r){return r.me;})[0];
 return me?me.rank:null;
}

