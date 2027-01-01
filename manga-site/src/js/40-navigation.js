/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ navigation ============ */
var NAV=[['home','home','home'],['search','search','search'],['library','library','bookmark'],['downloads','downloads','check'],['settings','settings','gear']];
function renderNav(){
 var nav=$('#bottomnav');
 if(view==='reader'){nav.style.display='none';return;}
 nav.style.display='flex';
 var active=view;
 if(['detail','comments','suggestions','recommendations','sources','leaderboard','profile','editProfile','stats','updates','lists','storage','notifications','auth','adminCatalog','whatsNew','developers','backup','important','install','privacy','terms','copyright'].indexOf(view)>=0)active='';
 nav.innerHTML=NAV.map(function(n){return '<button class="'+(active===n[0]?'on':'')+'" data-action="nav" data-id="'+esc(n[0])+'"'+(active===n[0]?' aria-current="page"':'')+'><span class="pill">'+ic(n[2])+'</span>'+t(n[1])+'</button>';}).join('');
}
function renderDrawer(){
 var annBadge=(typeof annUnreadCount==='function'&&annUnreadCount())?annUnreadCount():'';
 var sections=[
  [tt('أفضل القراء والرسائل','Top readers & messages'),[
   ['leaderboard',t('topReadersRanking'),'trophy',''],
   ['important',tt('رسائل مهمة','Important messages'),'message',annBadge],
   ['whatsNew',t('whatsNew'),'sparkles',whatsNewUnread()?t('newBadge'):'']]],
  [tt('التصفح','Browse'),[
   ['home',t('home'),'home',''],
   ['search',t('search'),'search',''],
   ['library',t('library'),'bookmark',''],
   ['downloads',t('downloads'),'download',(S.downloads.length+(S.deviceExports||[]).length)||'']]],
  [tt('المحتوى والمتابعة','Content & following'),[
   ['updates',t('updates'),'refresh',''],
   ['history',t('history'),'history',''],
   ['suggestions',t('suggestions'),'sparkles',''],
   ['recommendations',t('recommendations'),'swap',''],
   ['favorites',t('favorites'),'heart',S.favorites.length||''],
   ['lists',t('customLists'),'list',S.lists.length||''],
   ['sources',t('sources'),'globe',''],
   ['stats',t('statistics'),'chart','']]],
  [tt('الأدوات والإعدادات','Tools & settings'),[
   ['storage',t('storage'),'database',''],
   ['notifications',t('notifications'),'bell',unreadCount()||''],
   ['backup',tt('النسخ الاحتياطي','Backup'),'folder',''],
   ['install',tt('تثبيت التطبيق','Install app'),'download',''],
   ['settings',t('settings'),'gear',''],
   ['developers',t('developers'),'user','']]],
  [tt('القانوني','Legal'),[
   ['privacy',tt('سياسة الخصوصية','Privacy policy'),'shield',''],
   ['terms',tt('شروط الاستخدام','Terms of use'),'book',''],
   ['copyright',tt('إبلاغ حقوق النشر','Copyright reports'),'alert','']]]
 ];
 if(isAdminUser())sections[3][1].push(['adminCatalog',t('catalogAdmin'),'book','']);
 var p=S.profile;
 $('#drawer').innerHTML=
  '<div style="background:linear-gradient(120deg,var(--blue2),var(--blue-soft));border-radius:16px;padding:16px;margin-bottom:14px"><div class="logo" style="font-size:21px"><img class="logo-img" src="assets/musashi-logo.jpg" alt="'+esc(t('musashiLogoAlt'))+'" width="42" height="42">'+t('regressorAPlatformForReadingManga_5b742')+
  '<button class="account-card" data-action="nav" data-id="'+(isLoggedIn()?'profile':'auth')+'" style="padding:4px 2px 16px">'+
   myAvatarHTML('')+
   '<div style="flex:1;min-width:0"><div style="font-weight:900;font-size:19px">'+esc(isLoggedIn()?p.name:t('guest'))+'</div><div class="sub" '+(isLoggedIn()?'dir="ltr" style="text-align:right"':'')+'>'+(isLoggedIn()?'@'+esc(p.username):t('logInToSyncAndComment'))+'</div></div>'+ic('chevL')+'</button>'+
  sections.map(function(sec){
   return '<div style="border-top:1px solid var(--line);padding-top:10px;margin-top:6px">'+
    '<div class="sub" style="font-weight:800;padding:2px 12px 6px">'+esc(sec[0])+'</div>'+
    sec[1].map(function(it){return '<button class="drawer-item" data-action="drawer" data-id="'+esc(it[0])+'">'+ic(it[2])+esc(it[1])+(it[3]!==''?'<span class="badge">'+it[3]+'</span>':'')+'</button>';}).join('')+'</div>';
  }).join('')+
  ((typeof installState==='function'&&!installState().standalone)
   ?'<button class="btn block" data-action="drawer" data-id="install" style="margin-top:14px">'+ic('download','sm')+tt('تثبيت تطبيق Musashi','Install the Musashi app')+'</button>':'')+
  t('regressorArabicMangaReader_3ba0e');
}
/* ============ routing: hash + History API ============
   روابط قابلة للمشاركة والفتح المباشر:
   #/home · #/search · #/library/history|favorites|lists · #/downloads
   #/settings · #/suggestions · #/recommendations · #/sources
   #/privacy · #/terms · #/copyright
   #/leaderboard · #/profile · #/editProfile · #/stats · #/updates
   #/lists · #/storage · #/notifications · #/whats-new
   #/work/<id> · #/work/<id>/comments
   #/work/<id>/chapter/<n>[/page/<p>]
   زر رجوع الجوال/المتصفح يتنقل داخل الموقع، ويغلق النافذة/الدرج أولًا. */
var ROUTE_VIEWS=['home','search','library','downloads','settings','suggestions',
 'recommendations','sources','leaderboard','profile','editProfile','stats',
 'updates','lists','storage','notifications','auth','adminCatalog',
 'whatsNew','developers','backup','important','install',
 'privacy','terms','copyright'];
var historyIdx=0,historyReady=false,currentOverlay=null;
var lastPopHash='',lastPopAt=0,_scrollCaptureTimer=null;
function currentRoute(){
 if(view==='reader'&&ui.reader)
  return{view:'reader',param:ui.reader.workId,chapter:ui.reader.chapter,page:ui.reader.page};
 if(view==='library')return{view:'library',param:null,libTab:ui.libTab||'history'};
 return{view:view,param:viewParam||null};
}
function routeKey(route){
 return [route.view,route.param||'',route.chapter||'',route.page||'',route.libTab||''].join('|');
}
function routeToHash(route){
 if(route.view==='detail')return'#/work/'+encodeURIComponent(route.param||'');
 if(route.view==='comments')return'#/work/'+encodeURIComponent(route.param||'')+'/comments';
 if(route.view==='reader'){
  var h='#/work/'+encodeURIComponent(route.param||'')+'/chapter/'+num(route.chapter,1);
  if(route.page&&route.page>1)h+='/page/'+num(route.page,1);
  return h;
 }
 if(route.view==='library')return'#/library/'+(route.libTab||'history');
 if(route.view==='adminCatalog')return'#/admin/catalog';
 if(route.view==='whatsNew')return'#/whats-new';
 if(route.view==='important')return'#/important-messages';
 return'#/'+route.view;
}
function parseHash(hash){
 var raw=String(hash||'').replace(/^#\/?/,'');
 var parts=raw.split('/').filter(Boolean).map(function(x){
  try{return decodeURIComponent(x);}catch(e){return x;}
 });
 if(!parts.length)return{view:'home',param:null};
 if(parts[0]==='work'&&parts[1]){
  if(parts[2]==='comments')return{view:'comments',param:parts[1]};
  if(parts[2]==='chapter')
   return{view:'reader',param:parts[1],
    chapter:Math.max(1,parseInt(parts[3],10)||1),
    page:parts[4]==='page'?Math.max(1,parseInt(parts[5],10)||1):null};
  return{view:'detail',param:parts[1]};
 }
 if(parts[0]==='admin'&&parts[1]==='catalog')
  return{view:'adminCatalog',param:null};
 if(parts[0]==='whats-new')return{view:'whatsNew',param:null};
 if(parts[0]==='important-messages')return{view:'important',param:null};
 if(parts[0]==='library')
  return{view:'library',param:null,
   libTab:['history','favorites','lists'].indexOf(parts[1])>=0?parts[1]:'history'};
 if(ROUTE_VIEWS.indexOf(parts[0])>=0)return{view:parts[0],param:null};
 return{view:'home',param:null};
}
function historyState(route,overlay,scroll){
 return{app:'regressor',idx:historyIdx,route:route,overlay:overlay||null,
  scroll:typeof scroll==='number'?scroll:window.scrollY};
}
function writeHistory(route,mode,overlay,scroll){
 if(!historyReady)return;
 if(mode==='push')historyIdx++;
 var state=historyState(route,overlay,scroll);state.idx=historyIdx;
 try{
  if(mode==='push')history.pushState(state,'',routeToHash(route));
  else history.replaceState(state,'',routeToHash(route));
 }
 catch(e){/* file:// في بعض المتصفحات قد يرفض؛ التنقل الداخلي يبقى يعمل */}
}
function captureScrollHistory(){
 if(!historyReady||currentOverlay||view==='reader')return;
 writeHistory(currentRoute(),'replace',null,window.scrollY);
}
function pushOverlayHistory(type){
 if(!historyReady||currentOverlay===type)return;
 captureScrollHistory();
 currentOverlay=type;
 writeHistory(currentRoute(),'push',type,window.scrollY);
}
function clearOverlayHistory(type,fromPop){
 if(currentOverlay!==type)return;
 currentOverlay=null;
 if(!fromPop&&historyReady)
  writeHistory(currentRoute(),'replace',null,window.scrollY);
}
function overlayOpen(){
 var m=$('#modalWrap'),d=$('#drawer');
 return !!((m&&m.classList.contains('open'))||(d&&d.classList.contains('open')));
}
var _lastFocused=null;
function rememberFocus(){
 var a=document.activeElement;
 if(a&&a!==document.body&&a.focus)_lastFocused=a;
}
function restoreFocus(){
 if(_lastFocused&&document.contains&&document.contains(_lastFocused))
  _lastFocused.focus();
 _lastFocused=null;
}
function focusableIn(container){
 if(!container||!container.querySelectorAll)return[];
 return Array.prototype.slice.call(container.querySelectorAll(
  'button:not([disabled]),a[href],input:not([disabled]),'+
  'select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'))
  .filter(function(el){return el.offsetParent!==null||el===document.activeElement;});
}
function trapTab(container,e){
 var items=focusableIn(container);
 if(!items.length){e.preventDefault();return;}
 var first=items[0],last=items[items.length-1];
 if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
 else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
 else if(items.indexOf(document.activeElement)<0){e.preventDefault();first.focus();}
}
function openDrawer(){
 if($('#drawer').classList.contains('open'))return;
 rememberFocus();
 renderDrawer();$('#drawer').classList.add('open');$('#overlay').classList.add('open');
 $('#drawer').setAttribute('aria-hidden','false');
 pushOverlayHistory('drawer');
 var items=focusableIn($('#drawer'));if(items.length)items[0].focus();
}
function closeDrawer(fromPop){
 if(!$('#drawer').classList.contains('open'))return;
 $('#drawer').classList.remove('open');$('#overlay').classList.remove('open');
 $('#drawer').setAttribute('aria-hidden','true');
 clearOverlayHistory('drawer',fromPop);
 restoreFocus();
}
function stopTimers(){if(timers.carousel)clearInterval(timers.carousel);timers.carousel=null;
 if(typeof autoEngine!=='undefined')stopAutoScroll(true);
 if(timers.readerTick)clearInterval(timers.readerTick);timers.readerTick=null;}
function targetRoute(v,param,opts){
 if(v==='reader'&&ui.reader)
  return{view:'reader',param:ui.reader.workId,chapter:ui.reader.chapter,page:ui.reader.page};
 if(v==='library')return{view:'library',param:null,libTab:(opts&&opts.libTab)||ui.libTab||'history'};
 return{view:v,param:param||null};
}
function go(v,param,push,opts){
 opts=opts||{};
 var route=targetRoute(v,param,opts);
 var same=routeKey(route)===routeKey(currentRoute());
 if(same&&!opts.force){
  stopTimers();closeDrawer();closeModal();
  if(route.libTab)ui.libTab=route.libTab;
  render();window.scrollTo(0,0);
  writeHistory(route,'replace',null,0);
  return;
 }
 if(view==='reader'&&v!=='reader')endReadingSession();
 if(opts.history!=='none')captureScrollHistory();
 if(push!==false)
  navStack.push({view:view,param:viewParam,scroll:window.scrollY,
   reader:ui.reader?{workId:ui.reader.workId,chapter:ui.reader.chapter,page:ui.reader.page}:null,
   libTab:ui.libTab});
 stopTimers();view=v;viewParam=param||null;
 if(route.libTab)ui.libTab=route.libTab;
 closeDrawer();closeModal();
 if(v==='detail'){ui.detailExpanded=false;ui.detailAllChapters=false;}
 if(opts.history!=='none')
  writeHistory(route,opts.history==='replace'?'replace':'push',null,opts.scroll||0);
 render();window.scrollTo(0,opts.scroll||0);
}
function applyRoute(route,scroll){
 if(view==='reader'&&route.view!=='reader')endReadingSession();
 stopTimers();closeDrawer(true);closeModal(true);currentOverlay=null;
 if(route.view==='reader'){
  var ok=openChapter(route.param,route.chapter,{page:route.page,history:'none',navPush:false});
  if(!ok){view='detail';viewParam=route.param;render();window.scrollTo(0,0);}
  return;
 }
 view=route.view;viewParam=route.param||null;
 if(route.libTab)ui.libTab=route.libTab;
 if(view==='detail'){ui.detailExpanded=false;ui.detailAllChapters=false;}
 render();window.scrollTo(0,scroll||0);
}
function goBack(){
 if(overlayOpen()){
  if(historyReady&&currentOverlay&&historyIdx>0){history.back();return;}
  closeModal();closeDrawer();return;
 }
 if(historyReady&&historyIdx>0){history.back();return;}
 var prev=navStack.pop();
 if(prev){
  if(prev.reader)ui.reader={workId:prev.reader.workId,chapter:prev.reader.chapter,
   page:prev.reader.page,auto:false};
  applyRoute(prev.view==='reader'
   ?{view:'reader',param:prev.reader?prev.reader.workId:prev.param,
     chapter:prev.reader?prev.reader.chapter:1,page:prev.reader?prev.reader.page:null}
   :{view:prev.view,param:prev.param,libTab:prev.libTab},prev.scroll||0);
  writeHistory(currentRoute(),'push',null,prev.scroll||0);
 }else if(view!=='home'){
  go('home',null,false);
 }
}
function onPopState(e){
 var state=e.state;
 var route=(state&&state.app==='regressor'&&state.route)?state.route:parseHash(location.hash);
 var idx=(state&&typeof state.idx==='number')?state.idx:historyIdx;
 var direction=idx<historyIdx?-1:idx>historyIdx?1:0;
 lastPopHash=location.hash;lastPopAt=Date.now();
 /* الرجوع من نافذة/درج: أغلقه فقط وابقَ في نفس الصفحة */
 if(overlayOpen()&&routeKey(route)===routeKey(currentRoute())&&!(state&&state.overlay)){
  historyIdx=idx;closeModal(true);closeDrawer(true);currentOverlay=null;return;
 }
 /* إدخال مكرر لنفس الصفحة (أُغلقت نافذته من الواجهة): تابع الاتجاه */
 if(routeKey(route)===routeKey(currentRoute())&&!overlayOpen()){
  historyIdx=idx;
  if(direction<0&&idx>0)history.back();
  else if(direction>0)history.forward();
  return;
 }
 if(direction<0){
  var top=navStack[navStack.length-1];
  if(top&&top.view===route.view&&(top.param||null)===(route.param||null))navStack.pop();
 }else if(direction>0){
  navStack.push({view:view,param:viewParam,scroll:window.scrollY,
   reader:ui.reader?{workId:ui.reader.workId,chapter:ui.reader.chapter,page:ui.reader.page}:null,
   libTab:ui.libTab});
 }
 historyIdx=idx;
 applyRoute(route,state?state.scroll:0);
 /* لا نعيد فتح نافذة عند التقدم إليها؛ المحتوى لم يعد موجودًا */
 if(state&&state.overlay)writeHistory(currentRoute(),'replace',null,state.scroll||0);
}
function onHashChange(){
 if(Date.now()-lastPopAt<150&&location.hash===lastPopHash)return;
 var route=parseHash(location.hash);
 if(routeKey(route)===routeKey(currentRoute()))return;
 historyIdx++;
 writeHistory(route,'replace',null,0);
 applyRoute(route,0);
}
function initRouting(){
 if('scrollRestoration' in history)history.scrollRestoration='manual';
 var route=parseHash(location.hash);
 historyReady=true;historyIdx=0;
 if(route.view==='reader'){
  var ok=openChapter(route.param,route.chapter,{page:route.page,history:'none',navPush:false});
  if(!ok){view='detail';viewParam=route.param;}
 }else{
  view=route.view;viewParam=route.param||null;
  if(route.libTab)ui.libTab=route.libTab;
 }
 writeHistory(currentRoute(),'replace',null,0);
 window.addEventListener('popstate',onPopState);
 window.addEventListener('hashchange',onHashChange);
 window.addEventListener('scroll',function(){
  if(_scrollCaptureTimer)return;
  _scrollCaptureTimer=setTimeout(function(){
   _scrollCaptureTimer=null;captureScrollHistory();
  },250);
 },{passive:true});
}
function replaceReaderRoute(){
 if(!historyReady||view!=='reader'||!ui.reader)return;
 writeHistory(currentRoute(),'replace',currentOverlay,0);
}
function render(keepScroll){
 var keepY=keepScroll?window.scrollY:0;
 applySettings();
 var app=$('#app');app.className=(view==='reader'?'no-nav':'');
 var html='';
 switch(view){
  case 'home':html=vHome();break;
  case 'search':html=vSearch();break;
  case 'library':html=vLibrary();break;
  case 'downloads':html=vDownloads();break;
  case 'settings':html=vSettings();break;
  case 'detail':html=vDetail(viewParam);break;
  case 'comments':html=vComments(viewParam);break;
  case 'reader':html='';break;
  case 'suggestions':html=vSuggestions();break;
  case 'recommendations':html=vRecommendations();break;
  case 'sources':html=vSources();break;
  case 'leaderboard':html=vLeaderboard();break;
  case 'profile':html=vProfile();break;
  case 'editProfile':html=vEditProfile();break;
  case 'stats':html=vStats();break;
  case 'updates':html=vUpdates();break;
  case 'lists':html=vLists();break;
  case 'storage':html=vStorage();break;
  case 'notifications':html=vNotifications();break;
  case 'auth':html=vAuth();break;
  case 'adminCatalog':html=vAdminCatalog();break;
  case 'whatsNew':html=vWhatsNew();break;
  case 'developers':html=vDevelopers();break;
  case 'backup':html=(typeof vBackup==='function')?vBackup():vSettings();break;
  case 'important':html=(typeof vImportant==='function')?vImportant():vHome();break;
  case 'install':html=(typeof vInstall==='function')?vInstall():vSettings();break;
  case 'privacy':html=vPrivacy();break;
  case 'terms':html=vTerms();break;
  case 'copyright':html=vCopyright();break;
  default:html=vHome();
 }
 app.innerHTML=html;
 var old=$('#reader');if(old)old.remove();
 if(view==='reader')openReaderDOM();
 renderNav();
 if(view==='home')startCarousel();
 if(view==='editProfile')refreshUserStatus();
 bindCatalogSentinels();
 if(keepScroll)window.scrollTo(0,keepY);
}
var ACCENTS={sky:['#63b3f7','#2f6fb4','#173a5c'],violet:['#b388ff','#7c4dff','#2c1a52'],
 pink:['#ff7eb6','#d63384','#4d1530'],green:['#3ddc84','#1d9e57','#0f3d24'],
 orange:['#ffb04d','#e07b1f','#4d2f0d'],red:['#ff6b6b','#d63a3a','#4d1616'],
 gold:['#f5c542','#c79a1d','#4d3d0d'],teal:['#2dd4bf','#0d9488','#0b3d38'],
 indigo:['#818cf8','#4f46e5','#1e1b4b'],rose:['#fb7185','#e11d48','#4c0519']};
function hexMix(hex,other,amt){function p(h){return[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];}
 var a=p(hex),b=p(other);return '#'+a.map(function(v,i){var x=Math.round(v+(b[i]-v)*amt);
  return (x<16?'0':'')+x.toString(16);}).join('');}
function accentColors(){var st=S.settings;
 if(st.accent==='custom'&&/^#[0-9a-fA-F]{6}$/.test(st.accentCustom||''))
  return[st.accentCustom,hexMix(st.accentCustom,'#000000',.35),hexMix(st.accentCustom,'#000000',.72)];
 return ACCENTS[st.accent]||ACCENTS.sky;}
/* لوحات فاخرة اختيارية: لونان متناغمان + لون صارخ واحد للأزرار
   الرئيسية فقط (--cta). الروابط والمفاتيح والتقدم بلون متناغم هادئ.
   القيم محسوبة لتباين WCAG ‏>=4.5:1 للنص ونص الزر. */
var LUX_THEMES={
 'lux-cream':{bg:'#f5eddc',scheme:'light',link:'#3d2c17',link2:'#241a0e',soft:'#eadfc6',cta:'#c2410c',onCta:'#ffffff'},
 'lux-navy':{bg:'#071633',scheme:'dark',link:'#dbe7ff',link2:'#a9bde6',soft:'#14356e',cta:'#ff2e7e',onCta:'#1c0010'},
 'lux-charcoal':{bg:'#1b1d21',scheme:'dark',link:'#e8dcc2',link2:'#c9bda3',soft:'#30353e',cta:'#1e6bff',onCta:'#ffffff'}};
function isLuxTheme(id){return Object.prototype.hasOwnProperty.call(LUX_THEMES,id||'');}
function effectiveLang(){var l=S.settings.lang;
 if(l==='ar'||l==='en')return l;
 return /^ar/i.test(navigator.language||'')?'ar':'en';}
function applySettings(previewTheme){
 var st=S.settings;
 /* المعاينة الحية: ثيم مؤقت عند التمرير/التركيز دون حفظ التفضيل */
 var chosen=previewTheme||st.theme||'amoled';
 var theme=isLuxTheme(chosen)?chosen:(!st.night?'light':chosen);
 document.body.className=(theme!=='amoled'?'theme-'+theme:'')+
  (st.font==='system'?' font-system':st.font==='cairo'?' font-cairo':'');
 var ac=accentColors(),root=document.documentElement;
 /* في الثيم الفاتح يُغمَّق لون التمييز حتى يصلح نصًا/رابطًا بتباين
    كافٍ (الألوان الفاتحة الأصلية ~2:1 على الأبيض) */
 var lux=LUX_THEMES[theme];
 var blueMain=lux?lux.link:(theme==='light'?hexMix(ac[0],'#000000',.42):ac[0]);
 root.style.setProperty('--blue',blueMain);
 root.style.setProperty('--blue2',lux?lux.link2:(theme==='light'?hexMix(ac[1],'#000000',.25):ac[1]));
 root.style.setProperty('--blue-soft',lux?lux.soft:(theme==='light'?hexMix(ac[0],'#ffffff',.82):ac[2]));
 /* أزرار الإجراء خضراء؛ اللوحات الفاخرة تحتفظ بلون زرها الخاص */
 var ctaDefault='#2ecc71';
 root.style.setProperty('--cta',lux?lux.cta:ctaDefault);
 /* نص مقروء فوق لون الزر: داكن على الفاتح، أبيض على الغامق */
 var ctaHex=lux?lux.cta:ctaDefault;
 var rgb=[1,3,5].map(function(i){return parseInt(ctaHex.slice(i,i+2),16);});
 var lum=(0.299*rgb[0]+0.587*rgb[1]+0.114*rgb[2])/255;
 root.style.setProperty('--on-accent',lux?lux.onCta:(lum>0.55?'#10151c':'#ffffff'));
 root.style.setProperty('--cols',st.cols);
 var lang=effectiveLang();
 root.lang=lang;root.dir=lang==='ar'?'rtl':'ltr';
 document.title=t('app.title');
 var desc=document.querySelector('meta[name=description]');
 if(desc)desc.setAttribute('content',t('app.description'));
 var meta=document.querySelector('meta[name=color-scheme]');
 if(meta)meta.setAttribute('content',lux?lux.scheme:(theme==='light'?'light':'dark'));
 var themeMeta=document.querySelector('meta[name=theme-color]');
 if(themeMeta&&lux)themeMeta.setAttribute('content',lux.bg);
 var navEl=document.querySelector('#bottomnav');
 if(navEl)navEl.setAttribute('aria-label',t('mainNavigation'));
 var drawerEl=document.querySelector('#drawer');
 if(drawerEl)drawerEl.setAttribute('aria-label',t('sideMenu'));
}

