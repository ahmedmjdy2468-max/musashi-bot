/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ detail & comments ============ */
/* جرس إشعارات لكل عمل (المرحلة ج): الحالة الفعلية ظاهرة دائمًا —
   مسجّل من السيرفر، وضيف حفظ محلي موثّق بلا ادعاء Push */
function bellStateFor(workId){
 if(!isLoggedIn()){
  var on=bellLocalHas(workId);
  return {subscribed:on,source:on?'guest-local':'none',guest:true};
 }
 if(!backendUrl())return {subscribed:null,source:'nobackend'};
 var cur=ui.bellState[workId];
 if(!cur||cur.state==='loading')
  return {subscribed:cur?cur.subscribed:null,source:'loading'};
 if(cur.state==='error')return {subscribed:null,source:'error'};
 return {subscribed:cur.subscribed,source:cur.source};
}
function bellButtonHTML(workId,cls){
 var st=bellStateFor(workId);
 var on=st.subscribed===true;
 var label=on?t('bellDisable'):t('bellEnable');
 return '<button class="'+(cls||'square-btn')+(on?' on':'')+
  '" data-action="toggle-bell" data-id="'+esc(workId)+
  '" aria-pressed="'+on+'" aria-label="'+esc(label)+
  '" title="'+esc(label)+'" style="color:'+
  (on?'var(--blue)':'inherit')+'">'+ic('bell')+'</button>';
}
function bellCardHTML(w){
 var st=bellStateFor(w.id);
 var on=st.subscribed===true;
 var stateText,hint;
 if(st.source==='loading'){stateText=t('bellChecking');hint=t('bellOffHint');}
 else if(st.source==='nobackend'||st.source==='error'){
  stateText=t('bellStateOff');hint=t('bellNeedsBackend');}
 else if(st.guest){
  stateText=on?t('bellGuestOn'):t('bellStateOff');hint=t('bellGuestHint');}
 else if(on&&st.source==='favorite'){
  stateText=t('bellStateOn');hint=t('bellSourceFavorite');}
 else if(on&&S.settings.notifChapters===false){
  stateText=t('bellStateOn');hint=t('bellGeneralOffHint');}
 else if(on){stateText=t('bellStateOn');hint=t('bellOnHint');}
 else{stateText=t('bellStateOff');hint=t('bellOffHint');}
 return '<div class="card bell-card" style="margin-top:14px;display:flex;align-items:center;gap:13px">'+
  '<span class="set-icon">'+ic('bell')+'</span>'+
  '<div style="flex:1;min-width:0"><div style="font-weight:900">'+
  esc(t('bellWorkNotifications'))+' · <span style="color:'+
  (on?'var(--blue)':'var(--muted)')+'">'+esc(stateText)+'</span></div>'+
  '<div class="sub" style="line-height:1.7">'+esc(hint)+'</div></div>'+
  bellButtonHTML(w.id,'square-btn')+'</div>';
}
function vDetail(id){
 var w=work(id);
 if(!w||!CATALOG_DETAIL[id]||CATALOG_DETAIL[id].state==='idle')
  ensureWorkDetail(id);
 var detail=CATALOG_DETAIL[id];
 if(!w){
  if(detail&&detail.state==='notfound')return workNotFoundHTML();
  if(detail&&detail.state==='nobackend')
   return pageHead(t('title'))+emptyHTML('book',t('theCatalogNeedsTheBackend'),
    t('titleDetailsComeFromTheLicensed_0d3db'))+
    t('setBackendURL_4d2c3');
  if(detail&&detail.state==='error')
   return pageHead(t('title'))+emptyHTML('alert',t('couldNotLoadTheTitle'),
    t('theBackendIsNotRespondingMake_251b4'))+
    '<button class="btn block" data-action="catalog-detail-retry" data-id="'+esc(id)+t('retry_67102');
  return pageHead(t('title'))+'<div style="margin-top:16px">'+skeletonGridHTML(2)+
   t('loadingTitle_29938');
 }
 var chapters=(detail&&detail.chapters)||[];
 var fav=isFav(id);var pr=S.progress[id];
 var firstChapter=chapters.length?chapters[0].number:null;
 var startCh=pr?pr.chapter:firstChapter;
 var latest=w.latestChapter||(chapters.length?chapters[chapters.length-1].number:null);
 var h='<div class="detail-hero" style="--herobg:'+grad(w.c)+'">'+
  t('text_ad51e')+ic('back')+'</button><div class="spacer"></div>'+
  '<button class="icon-btn" data-action="toggle-fav" data-id="'+esc(w.id)+t('ariaLabelFavoriteStyleColor_2b919')+(fav?'var(--red)':'inherit')+'">'+ic('heart')+'</button>'+bellButtonHTML(w.id,'icon-btn')+'<button class="icon-btn" data-action="share-work" data-id="'+esc(w.id)+t('ariaLabelShare_70a4d')+ic('share')+'</button></div>'+
  '<div class="detail-main">'+coverHTML(w,false)+
  '<div style="flex:1;min-width:0"><h1 class="detail-title">'+esc(w.title)+'</h1>'+
  '<div style="display:flex;gap:7px;flex-wrap:wrap"><span class="badge blue">'+esc(sourceNameForWork(w))+'</span>'+
  '<span class="badge green">'+esc(statusLabel(w))+'</span>'+
  (w.year?'<span class="badge">'+w.year+'</span>':'')+
  '<span class="badge">'+w.chapters+t('chapter_0b8e5')+
  (w.author?t('author_cd329')+esc(w.author)+'</div>':'')+
  (w.updated?t('lastUpdated_a6b8f')+esc(w.updated)+'</div>':'')+
  '</div></div></div>';
 if(chapters.length){
  h+='<div class="action-row"><button class="btn" data-action="read" data-id="'+esc(w.id)+'" data-ch="'+esc(startCh)+'">'+ic('play','sm')+(pr?t('continueChapter_7d2eb')+startCh:t('startReading'))+'</button>'+
   downloadButtonHTML(w.id,latest,'btn ghost')+
   '<button class="square-btn" data-action="add-to-list" data-id="'+esc(w.id)+t('ariaLabelSaveToList_238a8')+ic('bookmark')+'</button>'+
   '<button class="square-btn '+(fav?'on':'')+'" data-action="toggle-fav" data-id="'+esc(w.id)+t('ariaLabelFavorite_76aa7')+ic('heart')+'</button></div>';
 }else{
  h+='<div class="action-row"><button class="square-btn" data-action="add-to-list" data-id="'+esc(w.id)+t('ariaLabelSaveToList_238a8')+ic('bookmark')+'</button>'+
   '<button class="square-btn '+(fav?'on':'')+'" data-action="toggle-fav" data-id="'+esc(w.id)+t('ariaLabelFavorite_76aa7')+ic('heart')+'</button></div>';
 }
 fetchBellState(id);
 h+=bellCardHTML(w);
 fetchComments(id);var cc=commentCount(id);
 h+='<button class="card" data-action="open-comments" data-id="'+esc(w.id)+'" style="width:100%;text-align:right;margin-top:16px;display:flex;align-items:center;gap:13px">'+
  '<span class="set-icon">'+ic('message')+t('readerCommentsAndDiscussions_9b15f')+(cc==null?t('loadingComments'):cc+t('commentShareYourThoughtsOnThis_0fcdd'))+'</span></span>'+ic('chevL')+'</button>';
 h+=t('description_482d4');
 if(w.desc){
  var long=w.desc.length>220;
  h+='<p style="line-height:1.95;color:var(--text);opacity:.92;margin:0">'+
   esc(ui.detailExpanded||!long?w.desc:w.desc.slice(0,220)+'…')+'</p>';
  if(long)h+='<button class="count-blue" data-action="toggle-desc" style="padding:8px 0">'+(ui.detailExpanded?t('showLess'):t('showMore'))+'</button>';
 }else{
  h+=t('noDescriptionForThisTitleYet_1ae00');
 }
 if(w.genres.length)
  h+='<div class="genre-chips" style="margin-top:6px">'+w.genres.map(function(g){return '<button class="chip" data-action="genre-sugg" data-id="'+esc(g)+'">'+esc(g)+'</button>';}).join('')+'</div>';
 h+=t('chapters_ac7b9')+chapters.length+t('chapter_0b8e5');
 if(detail&&detail.state==='loading'&&!chapters.length){
  h+=skeletonRowsHTML(3);
 }else if(!chapters.length){
  h+=emptyHTML('book',t('noPublishedChaptersYet'),t('theOwnerAddedThisTitleBut_aa521'));
 }else{
  h+='<div class="sub save-local-note">'+tt('يُحفظ على جهازك — لا يُرفع إلى الخادم','Saved on your device — not uploaded to the server')+'</div>';
  var sorted=chapters.slice().sort(function(a,b){return b.number-a.number;});
  var shown=ui.detailAllChapters?sorted:sorted.slice(0,30);
  h+='<div>'+shown.map(function(ch){
    var read=(pr&&ch.number<pr.chapter)||S.completedKeys[id+':'+ch.number];
    var dlEntry=downloadEntry(id,ch.number);
    var devEntry=(typeof deviceExportEntry==='function')
     ?deviceExportEntry(id,ch.number):null;
    var dlNote=dlEntry&&dlEntry.status==='complete'
      ?' · '+tt('محفوظ على جهازك','Saved on your device')+
       ' ('+fmtBytes(num(dlEntry.sizeBytes))+')'
      :(devEntry?' · '+tt('مصدّر ملف الفصل','CBZ exported')+
       ' ('+fmtBytes(num(devEntry.sizeBytes))+')':'');
    return '<div class="chapter-row '+(read?'read':'')+'"><span class="num">'+ch.number+'</span>'+
     '<button class="info" data-action="read" data-id="'+esc(w.id)+'" data-ch="'+esc(ch.number)+t('styleTextAlignRightPaddingChapter_5ff66')+ch.number+(ch.title?' · '+esc(ch.title):'')+'</span><span class="sub">'+(ch.number===latest?t('latest'):read?t('read'):'')+(ch.pageCount?' · '+ch.pageCount+t('page_5161f'):'')+esc(dlNote)+'</span></button>'+
     (read?'<span style="color:var(--green)">'+ic('checkCircle')+'</span>':'')+
     downloadButtonHTML(id,ch.number)+'</div>'+
     downloadProgressHTML(id,ch.number);
  }).join('')+'</div>';
  if(!ui.detailAllChapters&&chapters.length>30)
   h+=t('viewAllChapters_aec8f')+chapters.length+')</button>';
 }
 return h;
}
/* ============ reader: real page images from getPages ============ */
function readerPageCount(){
 var r=ui.reader;
 if(r&&r.pages&&r.pages.length)return r.pages.length;
 if(r){var pr=S.progress[r.workId];
  if(pr&&pr.chapter===r.chapter&&pr.pages)return pr.pages;}
 return 0;
}
function readerChapterNumbers(){
 var r=ui.reader;
 if(r&&r.chapters&&r.chapters.length)
  return r.chapters.map(function(c){return c.number;})
   .sort(function(a,b){return a-b;});
 var d=r?CATALOG_DETAIL[r.workId]:null;
 if(d&&d.chapters&&d.chapters.length)
  return d.chapters.map(function(c){return c.number;})
   .sort(function(a,b){return a-b;});
 return [];
}
function readerNeighborChapter(delta){
 var r=ui.reader;if(!r)return null;
 var nums=readerChapterNumbers();
 if(nums.length){
  var i=nums.indexOf(r.chapter);
  if(i>=0){
   var n=nums[i+delta];
   return n==null?null:n;
  }
  /* فصل غير موجود في القائمة: أقرب فصل بالاتجاه المطلوب */
  var cand=nums.filter(function(n){
   return delta>0?n>r.chapter:n<r.chapter;});
  return cand.length?(delta>0?cand[0]:cand[cand.length-1]):null;
 }
 return delta>0?r.chapter+1:(r.chapter>1?r.chapter-1:null);
}
function readerPageImagesHTML(r){
 if(r.state==='loading')
  return '<div class="reader-state"><div class="spin-loader" aria-hidden="true">文</div>'+
   t('loadingChapter_0c783')+
   t('fetchingChapterPages_2649a')+r.chapter+t('fromTheSiteCatalog_dedd7');
 if(r.state==='nobackend')
  return t('readingNeedsTheBackend_6a0d0')+
   t('chapterPagesComeFromTheLicensed_e95ab')+
   t('setBackendURL_5221a')+
   t('openDownloads_d084b');
 if(r.state==='error')
  return t('couldNotLoadTheChapter_5dcf5')+
   t('theBackendIsNotRespondingOr_d2130')+
   t('retry_37199')+
   t('openDownloads_d084b');
 if(!r.pages||!r.pages.length)
  return t('noPagesInThisChapterYet_0cbdb')+
   t('thisChapterWasPublishedWithoutPages_8d568');
 var total=r.pages.length;
 return r.pages.map(function(p,i){
  var n=i+1;
  var url=absoluteCatalogUrl(p.url);
  /* أبعاد محجوزة: نسبة فعلية معروفة لهذه الصفحة إن حُمّلت من قبل
     في الجلسة، وإلا نسبة افتراضية تُستبدل بنسبة أول صفحة محمّلة
     (--page-ratio) ثم بالنسبة الدقيقة عند تحميل الصفحة نفسها،
     فلا يقفز التخطيط أثناء التمرير. أول صفحتين eager بأولوية،
     والباقي lazy بأولوية منخفضة حتى لا ينافس الصفحة الحالية. */
  var ratio=r.pageRatios&&r.pageRatios[n];
  var dims=ratio?{w:Math.round(ratio*1000),h:1000}:{w:720,h:1000};
  var wrapStyle=ratio?' style="aspect-ratio:'+ratio+'"':'';
  return '<div class="page" data-page="'+n+'">'+
   '<div class="page-img-wrap" data-wrap="'+n+'"'+wrapStyle+'>'+
   '<div class="page-loading" data-loading="'+n+t('loadingPage_88a98')+n+'…</div>'+
   '<img class="page-img" data-page-img="'+n+'" src="'+esc(url)+'" '+
    t('altPage_56158')+n+t('from_5b41f')+total+'" '+
    'width="'+dims.w+'" height="'+dims.h+'" '+
    'loading="'+(n<=2?'eager':'lazy')+'" decoding="async" '+
    'fetchpriority="'+(n===1?'high':n<=3?'auto':'low')+'" '+
    'draggable="false">'+
   '<div class="page-error" data-error="'+n+'" hidden>'+
    t('couldNotLoadThisPage_fc8d1')+
    '<button class="btn" data-action="page-retry" data-id="'+n+t('retryLoadingThePage_6d15d')+
   '</div></div>'+
   t('page_432fc')+n+t('from_5b41f')+total+'</span>'+
   '<button class="report-page-btn" data-action="report-page" data-id="'+n+'">'+
    ic('alert','sm')+t('reportABrokenPage_eba47');
 }).join('');
}
/* تجهيز الصفحتين التاليتين فقط: رفع تحميل عنصر الصورة القائم نفسه
   (لا طلب مكرر بصورة منفصلة) وفك تشفيره مسبقًا إن اكتمل، حتى
   تظهر فور التمرير إليها بلا وميض ولا منافسة للصفحة الحالية. */
function preloadReaderPages(fromPage){
 var r=ui.reader;if(!r||!r.pages)return;
 [fromPage+1,fromPage+2].forEach(function(n){
  var p=r.pages[n-1];if(!p)return;
  var img=document.querySelector('[data-page-img="'+n+'"]');
  if(!img)return;
  if(img.loading==='lazy')img.loading='eager';
  if('fetchPriority' in img)img.fetchPriority='high';
  if(img.complete&&img.naturalWidth>0&&img.decode)
   img.decode().catch(function(){});
 });
}
function saveReaderProgress(){
 var r=ui.reader;if(!r)return;
 var total=readerPageCount();
 S.progress[r.workId]={chapter:r.chapter,page:r.page,
  pages:total||r.page,scrollRatio:r.scrollRatio||0,at:now()};
 if(total&&r.page>=total)queueChapterCompletion(r.workId,r.chapter);
 if(typeof pushLibraryProgress==='function')pushLibraryProgress(r.workId);
}
/* مواضع الصفحات مخزّنة: تُحسب مرة وتُبطل عند تحميل صورة أو تغيّر
   عرض الحاوية، فلا يقرأ معالج التمرير offsetTop لكل صفحة في كل
   إطار (إعادة تخطيط قسرية أثناء التمرير). */
function readerPageOffsets(sc){
 var r=ui.reader;
 if(!r||!sc)return[];
 var pages=$$('.page',sc);
 if(r._offsets&&r._offsets.length===pages.length&&
    r._offsetsWidth===sc.clientWidth)return r._offsets;
 r._offsets=pages.map(function(pg){
  return{page:parseInt(pg.getAttribute('data-page'),10)||0,
   top:pg.offsetTop,height:pg.offsetHeight||1,
   width:pg.offsetWidth||1};
 });
 r._offsetsWidth=sc.clientWidth;
 return r._offsets;
}
function invalidateReaderOffsets(){
 if(ui.reader)ui.reader._offsets=null;
}
/* موضع دقيق: الصفحة الحالية + نسبة التمرير داخلها (0..1) */
function captureReaderPosition(){
 var r=ui.reader,sc=$('#readerScroll');
 if(!r||!sc||!r.pages||!r.pages.length)return;
 var page=currentReaderPage();
 r.page=page;
 var off=readerPageOffsets(sc)[page-1];
 if(off){
  if(S.settings.readerMode==='horizontal'){
   r.scrollRatio=Math.max(0,Math.min(1,
    (Math.abs(sc.scrollLeft)-(page-1)*(off.width+14))/off.width));
  }else{
   r.scrollRatio=Math.max(0,Math.min(1,
    (sc.scrollTop-(off.top-70))/off.height));
  }
 }
 saveReaderProgress();
}
function restoreReaderPosition(){
 var r=ui.reader,sc=$('#readerScroll');
 if(!r||!sc||!r.pages||!r.pages.length)return;
 var target=sc.querySelector('[data-page="'+r.page+'"]');
 if(!target)return;
 var ratio=r.scrollRatio||0;
 if(S.settings.readerMode==='horizontal'){
  sc.scrollLeft=readerSign()*((r.page-1)*(target.offsetWidth+14)+
   ratio*target.offsetWidth);
 }else{
  sc.scrollTop=target.offsetTop-70+ratio*target.offsetHeight;
 }
}
function loadReaderChapter(){
 var r=ui.reader;if(!r)return Promise.resolve(false);
 var workId=r.workId,chapter=r.chapter;
 function still(){
  return ui.reader&&ui.reader.workId===workId&&ui.reader.chapter===chapter;}
 function applyPages(pages,offline){
  var oldUrls=r._blobUrls||[];
  r.pages=(pages||[]).slice()
   .sort(function(a,b){return a.pageNumber-b.pageNumber;});
  r._blobUrls=r.pages.map(function(p){return p.url;})
   .filter(function(u){return u&&u.indexOf('blob:')===0;});
  oldUrls.forEach(function(u){
   if(r._blobUrls.indexOf(u)<0&&typeof URL!=='undefined'&&URL.revokeObjectURL)
    URL.revokeObjectURL(u);});
  r.offline=!!offline;
  r.state='ok';
  var total=r.pages.length;
  if(total)r.page=Math.max(1,Math.min(total,r.page||1));
  saveReaderProgress();save();
  if(view==='reader')render();
  return true;
 }
 function downloadedAsPages(downloaded){
  return downloaded.map(function(p){
   return{pageNumber:p.pageNumber,url:p.url,downloaded:true};});
 }
 /* النسخة المحمّلة أولًا: قراءة كاملة دون إنترنت إن اكتمل التحميل */
 return getDownloadedPages(workId,chapter)
 .catch(function(){return[];})
 .then(function(downloaded){
  if(!still()){
   downloaded.forEach(function(p){
    if(p.url&&typeof URL!=='undefined'&&URL.revokeObjectURL)
     URL.revokeObjectURL(p.url);});
   return false;
  }
  var entry=downloadEntry(workId,chapter);
  var complete=downloaded.length&&entry&&entry.status==='complete'&&
   downloaded.length>=num(entry.totalPages,downloaded.length);
  if(complete){
   ensureWorkDetail(workId).then(function(){
    if(still()){
     r.chapters=((CATALOG_DETAIL[workId]||{}).chapters)||r.chapters;
     updateReaderUI();
    }
   });
   return applyPages(downloadedAsPages(downloaded),true);
  }
  if(!backendUrl()){
   if(downloaded.length)
    return applyPages(downloadedAsPages(downloaded),true);
   r.state='nobackend';r.pages=[];r.offline=false;
   if(view==='reader')render();
   return false;
  }
  r.state='loading';
  return Promise.all([
   ensureWorkDetail(workId),
   api('/api/reader/works/'+encodeURIComponent(workId)+
    '/chapters/'+encodeURIComponent(chapter)+'/pages')
    .then(function(res){return res.pages||[];})
  ]).then(function(parts){
   if(!still())return false;
   var detail=CATALOG_DETAIL[workId];
   r.chapters=(detail&&detail.chapters)||[];
   var byNum={};
   downloaded.forEach(function(p){byNum[p.pageNumber]=p;});
   var pages=(parts[1]||[]).map(function(p){
    var local=byNum[p.pageNumber];
    return local?{pageNumber:p.pageNumber,url:local.url,downloaded:true}:p;
   });
   return applyPages(pages,downloaded.length>0);
  }).catch(function(e){
   if(!still())return false;
   if(downloaded.length)
    return applyPages(downloadedAsPages(downloaded),true);
   r.state='error';r.pages=[];r.error=e;r.offline=false;
   if(view==='reader')render();
   return false;
  });
 });
}
function readerSign(){return S.settings.readDir==='ltr'?1:-1;}
function currentReaderPage(){
 var sc=$('#readerScroll');if(!sc)return ui.reader?ui.reader.page||1:1;
 var offsets=readerPageOffsets(sc);
 if(!offsets.length)return ui.reader?ui.reader.page||1:1;
 if(S.settings.readerMode==='horizontal'){
  var pw=offsets[0].width+14;
  var curH=Math.round(Math.abs(sc.scrollLeft)/pw)+1;
  return Math.max(1,Math.min(offsets.length,curH));
 }
 /* بحث ثنائي في المواضع المخزّنة: بلا قراءة تخطيط لكل صفحة */
 var mid=sc.scrollTop+sc.clientHeight*0.45;
 var lo=0,hi=offsets.length-1,cur=1;
 while(lo<=hi){
  var m=(lo+hi)>>1;
  if(offsets[m].top-70<=mid){cur=offsets[m].page;lo=m+1;}
  else hi=m-1;
 }
 return cur;
}
function openChapter(workId,chapter,opts){
 opts=opts||{};
 chapter=Math.max(1,parseInt(chapter,10)||1);
 var pr=S.progress[workId];
 var sameChapter=pr&&pr.chapter===chapter;
 var page=opts.page?Math.max(1,parseInt(opts.page,10)||1)
  :(sameChapter?Math.max(1,pr.page||1):1);
 var scrollRatio=opts.page?0:(sameChapter?num(pr.scrollRatio):0);
 ui.reader={workId:workId,chapter:chapter,page:page,scrollRatio:scrollRatio,
  auto:false,actId:newId('act-'),state:'loading',pages:[],chapters:[],
  zoom:{scale:1,tx:0,ty:0,page:page}};
 /* جلسة نشاط حقيقية: تُحتسب ثوانيها أثناء القراءة فقط */
 S.activityLog.push({id:ui.reader.actId,workId:workId,chapter:chapter,
  seconds:0,day:dayKey(now()),at:now()});
 if(S.activityLog.length>2000)S.activityLog=S.activityLog.slice(-2000);
 if(!(S.history[0]&&S.history[0].workId===workId&&S.history[0].chapter===chapter))
  S.history.unshift({id:newId('h-'),workId:workId,chapter:chapter,at:now()});
 else S.history[0].at=now();
 S.history=S.history.slice(0,60);
 saveReaderProgress();
 save();
 if(view==='reader'){
  stopTimers();closeModal();
  if(opts.history!=='none')
   writeHistory(currentRoute(),opts.history==='replace'?'replace':'push',null,0);
  render();window.scrollTo(0,0);
 }else{
  go('reader',null,opts.navPush,{history:opts.history||'push'});
 }
 loadReaderChapter();
 /* المرحلة ب: جلسة قراءة خادمية عند دخول القارئ (نبضات أثناء
    القراءة فقط) — بلا حساب/باكند لا جلسة ولا أرقام رسمية */
 startReadingSession(workId,chapter);
 return true;
}

