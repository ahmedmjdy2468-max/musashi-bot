/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ modal ============ */
function openModal(html){
 var wasOpen=$('#modalWrap').classList.contains('open');
 if(!wasOpen)rememberFocus();
 $('#modalBox').innerHTML=html;$('#modalWrap').classList.add('open');
 var heading=$('#modalBox').querySelector('h3,h2');
 $('#modalBox').setAttribute('aria-label',
  heading?heading.textContent:t('dialog'));
 if(!wasOpen)pushOverlayHistory('modal');
 var items=focusableIn($('#modalBox'));
 var target=items.filter(function(el){
  return el.tagName==='INPUT'||el.tagName==='TEXTAREA'||el.tagName==='SELECT';
 })[0]||items[0];
 if(target)target.focus();
}
function closeModal(fromPop){
 if(typeof _crop!=='undefined'&&_crop){
  if(_crop.url)URL.revokeObjectURL(_crop.url);_crop=null;
 }
 if(!$('#modalWrap').classList.contains('open')){ui.modal=null;return;}
 $('#modalWrap').classList.remove('open');ui.modal=null;
 clearOverlayHistory('modal',fromPop);
 restoreFocus();
}
function confirmModal(title,body,confirmLabel,onConfirm){
 ui.modal={onConfirm:onConfirm};
 openModal('<h3>'+esc(title)+'</h3><p class="sub" style="line-height:1.8;margin:0">'+esc(body)+'</p>'+
  t('cancel_54844')+esc(confirmLabel)+'</button></div>');
}
function copyText(text,msg){
 function done(){toast(msg);}
 if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(done).catch(function(){fallback();});}
 else fallback();
 function fallback(){var ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);if(ta.select)ta.select();
  try{if(document.execCommand&&document.execCommand('copy'))done();else toast(text);}
  catch(e){toast(text);}ta.remove();}
}

/* ============ actions ============ */
var ACTIONS={
 'nav':function(id){navStack=[];go(id,null,false,id==='library'?{libTab:'history'}:null);},
 'copy-developer-key':function(id){if(id)copyText(id,t('searchKeyCopied'));},
 'drawer':function(id){
   if(id==='history')go('library',null,true,{libTab:'history'});
   else if(id==='favorites')go('library',null,true,{libTab:'favorites'});
   else if(id==='lists')go('library',null,true,{libTab:'lists'});
   else go(id);
 },
 'back':function(){goBack();},
 'open-drawer':function(){openDrawer();},
 'close-drawer':function(){closeDrawer();},
 'modal-cancel':function(){closeModal();},
 'error-reload':function(){hideAppError();if(window.location&&location.reload)location.reload();},
 'error-home':function(){hideAppError();go('home');},
 'error-dismiss':function(){hideAppError();},
 'modal-confirm':function(){var fn=ui.modal&&ui.modal.onConfirm;closeModal();if(fn)fn();},
 'carousel':function(id){ui.carousel=parseInt(id,10);updateCarousel();},
 'refresh-home':function(id,el){
   el.classList.add('spin');
   resetCatalogCache();
   fetchCatalogList('home',{sort:'updated',limit:24},{force:true})
    .then(function(list){
     el.classList.remove('spin');
     toast(list.state==='error'?t('couldNotUpdateTheCatalog'):t('catalogUpdated'));
     render(true);
    });
  },
 'catalog-retry':function(){
   resetCatalogCache();render(true);
  },
 'catalog-more':function(id){loadMoreCatalog(id);},
 'catalog-detail-retry':function(id){
   delete CATALOG_DETAIL[id];ensureWorkDetail(id,true);render(true);
  },
 'ping-catalog':function(id,el){
   if(!backendUrl()){toast(t('backendIsNotConnectedYet'));return;}
   el.disabled=true;
   SOURCE_ADAPTER.get('catalog')&&LICENSED_ADAPTERS.catalog.healthCheck(true)
    .then(function(res){
     el.disabled=false;
     toast(backendText(res.detail)||t('siteCatalogIsWorking'));
    }).catch(function(e){el.disabled=false;apiErrToast(e);});
  },
 'dismiss-continue':function(){S.continueDismissed=true;save();render(true);toast(t('continueReadingCardHidden'));},
 'open-work':function(id){go('detail',id);},
 'open-comments':function(id){go('comments',id);},
 'toggle-desc':function(){ui.detailExpanded=!ui.detailExpanded;render(true);},
 'all-chapters':function(){ui.detailAllChapters=true;render(true);},
 'genre-sugg':function(id){ui.suggGenre=id;ui.suggSource='__all__';go('suggestions');},
 'toggle-fav':function(id,el){
   var i=S.favorites.indexOf(id);
   if(i>=0){S.favorites.splice(i,1);toast(t('removedFromFavorites'));}
   else{
    S.favorites.push(id);toast(t('addedToFavorites'));
    var favWork=work(id);
    if(favWork&&favWork.latestChapter!=null){
     if(!S.notifSeen||typeof S.notifSeen!=='object')S.notifSeen={};
     if(S.notifSeen[id]===undefined)S.notifSeen[id]=favWork.latestChapter;
    }
   }
   save();schedulePushSync();
   if(typeof pushLibraryFavorite==='function')pushLibraryFavorite(id,i<0);
   if(view==='reader'&&el){el.style.color=isFav(id)?'var(--red)':'inherit';return;}
   render(true);
 },
 'share-work':function(id){var w=work(id);if(!w){toast(t('titleNotFound'));return;}
   shareContent({title:w.title,
    text:w.title+(w.latestChapter?t('chapter_75836')+w.latestChapter:'')+
     t('on_ef753')+sourceNameForWork(w),
    url:appUrl(routeToHash({view:'detail',param:w.id})),
    copyMsg:t('titleInfoAndLinkCopied')});},
 'read':function(id,el){S.continueDismissed=false;save();openChapter(id,parseInt(el.getAttribute('data-ch'),10)||1);},
 'download':function(id,el){
   /* ضغطة واحدة: حفظ مباشر في IndexedDB، بلا ورقة خيارات */
   var ch=parseInt(el.getAttribute('data-ch'),10)||1;
   closeModal();
   startChapterDownload(id,ch);
 },
 'saved-menu':function(id,el){
   var ch=parseInt(el.getAttribute('data-ch'),10)||1;
   var key=dlKey(id,ch);
   ui.savedMenuKey=ui.savedMenuKey===key?null:key;
   render(true);
 },
 'download-site':function(id,el){
   var ch=parseInt(el.getAttribute('data-ch'),10)||1;
   closeModal();
   startChapterDownload(id,ch);
 },
 'cancel-download':function(id,el){
   cancelChapterDownload(id,parseInt(el.getAttribute('data-ch'),10)||1);
   if(view==='reader')closeModal();
 },
 'del-download':function(id,el){
   var ch=parseInt(el.getAttribute('data-ch'),10)||1;
   deleteChapterDownload(id,ch).then(function(freed){
    render(true);
    toast(freed?t('downloadDeletedFreed_e0ca1')+fmtBytes(freed):t('downloadDeleted'));
   }).catch(function(){
    S.downloads=S.downloads.filter(function(d){
     return !(d.workId===id&&d.chapter===ch);});
    save();render(true);toast(t('downloadDeleted'));
   });
 },
 'clear-downloads':function(){confirmModal(t('deleteAllDownloads'),t('allDownloadedChaptersWillBeDeleted_bff97'),t('deleteAll'),function(){
   var list=S.downloads.slice();
   Promise.all(list.map(function(d){
    return deleteChapterDownload(d.workId,d.chapter)
     .catch(function(){return 0;});
   })).then(function(freedList){
    var freed=freedList.reduce(function(a,b){return a+b;},0);
    S.downloads=[];save();render();
    toast(freed?t('allDownloadsDeletedFreed_a1086')+fmtBytes(freed)
     :t('allDownloadsDeleted'));
   });
  });},
 'clear-cache':function(){SOURCE_ADAPTER.requestLayer.clearCache();render(true);toast(t('sourceCheckCacheCleared'));},
 /* search */
 'search-chip':function(id){ui.searchChip=id;render();var inp=$('#searchInput');if(inp&&ui.searchQ)inp.focus();},
 'clear-search-filters':function(){ui.searchGenre='';ui.searchStatus='';ui.searchYear='';ui.searchSort='updated';render(true);},
 'search-again':function(id){ui.searchQ=id;ui.searchChip='all';submitSearch(id);render();},
 'del-search-history':function(id){S.searchHistory.splice(parseInt(id,10),1);save();render(true);},
 'clear-search-history':function(){S.searchHistory=[];save();render();toast(t('searchHistoryCleared'));},
 /* library */
 'lib-tab':function(id){ui.libTab=id;writeHistory(currentRoute(),'replace',null,window.scrollY);render(true);},
 'del-history':function(id){S.history.splice(parseInt(id,10),1);save();render(true);},
 'clear-history':function(){confirmModal(t('clearReadingHistory'),t('allReadingHistoryWillBeDeleted'),t('clearHistory'),function(){S.history=[];save();render();toast(t('historyCleared'));});},
 'add-to-list':function(id){
   ui.modal={workId:id};
   var rows=S.lists.map(function(l){
     var has=l.items.indexOf(id)>=0;
     return '<button class="row" data-action="toggle-in-list" data-id="'+esc(l.id)+'"><span class="info"><span class="t" style="display:block">'+esc(l.name)+'</span><span class="m">'+l.items.length+t('title_0b6a3')+(has?'<span style="color:var(--green)">'+ic('checkCircle')+'</span>':ic('plus'))+'</button>';
   }).join('');
   openModal(t('saveToList_c6820')+(rows||t('noListsYet_11e0b'))+
    t('newListDone_9b2dc'));
 },
 'toggle-in-list':function(id){
   var wid=ui.modal&&ui.modal.workId;if(!wid)return;
   var l=S.lists.filter(function(x){return x.id===id;})[0];if(!l)return;
   var i=l.items.indexOf(wid);
   if(i>=0){l.items.splice(i,1);toast(t('removedFrom')+l.name+'»');}else{l.items.push(wid);toast(t('addedTo')+l.name+'»');}
   save();ACTIONS['add-to-list'](wid);
 },
 'create-list':function(){
   ui._pendingWork=ui.modal&&ui.modal.workId;
   openModal(t('createANewList_8d47e')+
    t('cancelCreate_6e39a'));
   setTimeout(function(){var i=$('#newListName');if(i)i.focus();},60);
 },
 'create-list-save':function(){
   var name=($('#newListName').value||'').trim();if(!name){toast(t('enterListName'));return;}
   var nl={id:newId('l-'),name:name,items:[]};S.lists.unshift(nl);
   if(ui._pendingWork){nl.items.push(ui._pendingWork);}
   save();closeModal();render(true);toast(t('listCreated')+name+'»'+(ui._pendingWork?t('andTheTitleWasAddedTo_b6bbe'):''));ui._pendingWork=null;
 },
 'del-list':function(id){
   var l=S.lists.filter(function(x){return x.id===id;})[0];
   confirmModal(t('deleteList'),t('listToBeDeleted')+(l?l.name:'')+t('permanently'),t('delete'),function(){
     S.lists=S.lists.filter(function(x){return x.id!==id;});save();render();toast(t('listDeleted'));});
 },
 'open-list':function(id){
   var l=S.lists.filter(function(x){return x.id===id;})[0];if(!l)return;
   if(!l.items.length){toast(t('listIsEmpty'));return;}
    openModal('<h3>'+esc(l.name)+'</h3><div>'+l.items.map(function(wid){var w=work(wid);
      if(!w)return t('titleNotFound_dfa6f')+
       '<button class="icon-btn" data-action="remove-from-list" data-id="'+esc(l.id)+':'+esc(wid)+t('ariaLabelRemoveStyleColorVar_aa9ce')+ic('trash')+'</button></div>';
     return '<div class="row"><button data-action="open-work" data-id="'+esc(w.id)+'" style="padding:0;width:46px;flex:none">'+coverHTML(w,false)+'</button>'+
     '<button class="info" data-action="open-work" data-id="'+esc(w.id)+'" style="text-align:right;padding:0"><span class="t ltr" style="display:block">'+esc(w.title)+t('chapter_72275')+w.chapters+'</span></button>'+
     '<button class="icon-btn" data-action="remove-from-list" data-id="'+l.id+':'+w.id+t('ariaLabelRemoveStyleColorVar_aa9ce')+ic('trash')+'</button></div>';
   }).join('')+t('close_aac9d'));
 },
 'remove-from-list':function(id){
   var parts=id.split(':');var l=S.lists.filter(function(x){return x.id===parts[0];})[0];if(!l)return;
   l.items=l.items.filter(function(x){return x!==parts[1];});save();render();ACTIONS['open-list'](parts[0]);
 },
 /* reader */
 'reader-close':function(){if(ui.reader){ui.reader.auto=false;captureReaderPosition();}save();goBack();},
 'reader-comments':function(id){if(ui.reader){ui.reader.auto=false;captureReaderPosition();}save();go('comments',id);},
 'reader-prev':function(){var r=ui.reader;var n=readerNeighborChapter(-1);
   if(r&&n!=null)openChapter(r.workId,n);else toast(t('noPreviousChapter'));},
 'reader-next':function(){var r=ui.reader;var n=readerNeighborChapter(1);
   if(r&&n!=null)openChapter(r.workId,n);else toast(t('noNextChapterYet'));},
 'reader-auto':function(){var r=ui.reader;if(!r)return;if(!r.auto&&prefersReducedMotion()){toast(t('autoScrollIsOffToRespect_a2e26'));return;}r.auto=!r.auto;updateReaderUI();startAutoScroll();toast(r.auto?t('autoScrollIsOn'):t('autoScrollStopped'));},
 'speed-up':function(){S.settings.autoSpeed=Math.min(5,Math.round((S.settings.autoSpeed+0.5)*10)/10);save();updateReaderUI();startAutoScroll();},
 'speed-down':function(){S.settings.autoSpeed=Math.max(0.5,Math.round((S.settings.autoSpeed-0.5)*10)/10);save();updateReaderUI();startAutoScroll();},
 /* recommendations */
 'rec-filter':function(id){ui.recFilter=id;render(true);},
 'recs-retry':function(){ui.recs.state='idle';fetchRecs(true);render(true);},
 'rec-vote':function(id){
   if(!isLoggedIn()){toast(t('logInFirstToVote'));go('auth');return;}
   var parts=id.split(':');var rid=parts[0],dir=parseInt(parts[1],10);
   var rec=(ui.recs.list||[]).filter(function(r){return r.id===rid;})[0];
   var value=(rec&&rec.myVote===dir)?0:dir;
   api('/api/recommendations/'+encodeURIComponent(rid)+'/vote',
    {method:'POST',body:{value:value}}).then(function(res){
     ui.recs.list=ui.recs.list.map(function(r){
      return r.id===rid?res.recommendation:r;});
     render(true);
    }).catch(apiErrToast);
 },
 'rec-delete':function(id){
   confirmModal(t('deleteRecommendation'),t('thisRecommendationWillBePermanentlyDeleted'),t('delete'),function(){
    api('/api/recommendations/'+encodeURIComponent(id),{method:'DELETE'})
     .then(function(){toast(t('recommendationDeleted'));fetchRecs(true);})
     .catch(apiErrToast);
   });
 },
 'add-rec':function(){
   if(!backendUrl()){toast(t('recommendationsNeedTheBackendConnectedFirst'));return;}
   if(!isLoggedIn()){toast(t('logInFirstToAddA_d713d'));go('auth');return;}
   var catalogOpts=catalogWorks();
   if(catalogOpts.length<2){
    fetchCatalogList('home',{sort:'updated',limit:24});
    toast(t('theCatalogIsEmptyOrHas_9770e'));
    return;
   }
   var opts=catalogOpts.map(function(w){return '<option value="'+esc(w.id)+'">'+esc(w.title)+'</option>';}).join('');
   openModal(t('addRecommendation_276eb')+
    t('ifYouLikedIt_e59cb')+opts+'</select></div>'+
    t('youMayLike_35cca')+opts+'</select></div>'+
    t('recommendationText_bce17')+
    t('cancelPostRecommendation_34870'));
   var to=$('#recTo');if(to&&to.options.length>1)to.selectedIndex=1;
 },
 'add-rec-save':function(){
   var from=$('#recFrom').value,to=$('#recTo').value;
   var text=$('#recText').value.trim();
   if(from===to){toast(t('chooseTwoDifferentTitles'));return;}
   if(!text){toast(t('writeYourRecommendation'));return;}
   api('/api/recommendations',{method:'POST',body:{from:from,to:to,text:text}})
    .then(function(){
     ui.recFilter='new';closeModal();toast(t('yourRecommendationWasPostedInLatest'));
     fetchRecs(true);render();window.scrollTo(0,0);
    }).catch(apiErrToast);
 },
 /* suggestions */
 'sugg-genre':function(id){ui.suggGenre=id;render(true);},
 'sugg-source':function(id){ui.suggSource=id;render(true);},
 'hide-sugg':function(id){S.hiddenSugg.push(id);save();render(true);toast(t('suggestionHidden'));},
 'unhide-sugg':function(){S.hiddenSugg=[];save();render(true);toast(t('allSuggestionsUnhidden'));},
 /* sources */
 'src-tab':function(id){ui.srcTab=id;render(true);},
 'toggle-source':function(id){
   var s=S.sources.filter(function(x){return x.id===id;})[0];if(!s)return;
   s.enabled=!s.enabled;save();render(true);toast(s.enabled?t('enabled_96a0c')+sourceDisplayName(s):t('disabled_1c5eb')+sourceDisplayName(s)+t('andWonTAppearInSearch_a4c37'));
 },
 'source-shield':function(id){
   var s=S.sources.filter(function(x){return x.id===id;})[0];if(!s)return;
   openModal(t('sourceStatusName_21267')+esc(sourceDisplayName(s))+'</span></div>'+
    t('link_27dd1')+esc(s.url||'—')+'</span></div>'+
    t('statusSpanClassVStyleColor_72b43')+(s.healthState==='confirmed'?'var(--green)':s.healthState==='down'?'var(--red)':'var(--gold)')+'">'+(s.healthState==='confirmed'?t('connectedConfirmed'):s.healthState==='unconfirmed'?t('unconfirmed'):s.healthState==='down'?t('offline'):t('notCheckedYet'))+'</span></div>'+
    t('responseTime_29f5b')+(s.ms!=null?num(s.ms)+'ms':t('notCheckedYet'))+'</span></div>'+
    t('lastChecked_8fba8')+(s.checkedAt?dayLabel(s.checkedAt)+' · '+fmtTime(s.checkedAt):'—')+'</span></div>'+
    t('statusAPI_01cc5')+esc(sourceApiLabel(s))+'</span></div>'+
    (sourceApiDetail(s)?'<p class="sub" style="line-height:1.8;margin:10px 0 0">'+esc(sourceApiDetail(s))+'</p>':'')+
    t('close_1ba8f'));
 },
 'edit-source':function(id){
   var s=S.sources.filter(function(x){return x.id===id;})[0];if(!s)return;
   ui.modal={sourceId:id};
   openModal(t('sourceSettings_f2938')+
    t('sourceNameInputIdSrcEditNameValue_16071')+esc(s.name)+'"></div>'+
    t('websiteLinkInputIdSrcEditUrlDir_45854')+esc(s.url)+'" placeholder="https://example.com"></div>'+
    t('cancelSave_4ef65'));
 },
 'edit-source-save':function(){
   var id=ui.modal&&ui.modal.sourceId;var s=S.sources.filter(function(x){return x.id===id;})[0];if(!s)return;
   var name=$('#srcEditName').value.trim(),url=$('#srcEditUrl').value.trim();
   if(!name){toast(t('sourceNameIsRequired'));return;}
   if(url&&!/^https?:\/\//i.test(url))url='https://'+url;
   if(url!==s.url){var seed=SOURCES_SEED.filter(function(x){return x.url===url;})[0];
     if(seed){s.apiKind=seed.apiKind;s.apiPath=seed.apiPath;s.apiLabel='';s.apiLabelKey=seed.apiLabelKey;s.apiDetail='';s.apiDetailKey=seed.apiDetailKey;s.apiChecked=API_CHECKED;s.adapterStatus=seed.adapterStatus;}
     else{s.apiKind='unknown';s.apiPath=null;s.apiLabel='';s.apiLabelKey='statusAPINotCheckedYet';s.apiDetail='';s.apiDetailKey='theLinkChangedCheckTheResponse_5636a';s.apiChecked=null;s.adapterStatus='partial';}}
    if(url!==s.url){s.status='unknown';s.healthState='unknown';s.checkedAt=null;}
    s.name=name;s.url=url;s.ms=null;save();closeModal();render(true);toast(t('sourceSettingsSaved'));
 },
 'del-source':function(id){
   var s=S.sources.filter(function(x){return x.id===id;})[0];if(!s)return;
   confirmModal(t('deleteSource'),t('willBeDeleted')+sourceDisplayName(s)+t('fromTheSourcesList'),t('delete'),function(){
     S.sources=S.sources.filter(function(x){return x.id!==id;});save();render();toast(t('sourceDeleted'));});
 },
 'ping-source':function(id,el){
   var s=S.sources.filter(function(x){return x.id===id;})[0];if(!s)return;
   if(!s.url){toast(t('thisSourceHasNoLinkAdd_b6371'));return;}
   el.disabled=true;el.classList.add('busy');el.innerHTML='<span class="spin" style="display:inline-flex">'+ic('refresh','sm')+t('checking_6066f');
   pingSource(s,true).then(function(res){
     s.ms=res.ms;s.checkedAt=now();save();render(true);
     toast(pingToast(s,res));
   });
 },
 'add-source':function(){
   openModal(t('addANewSource_b5c7e')+
    t('sourceName_ef4c2')+
    t('websiteLink_67acb')+
    t('cancelAdd_7bc95'));
 },
 'add-source-save':function(){
   var name=$('#newSrcName').value.trim(),url=$('#newSrcUrl').value.trim();
   if(!name){toast(t('sourceNameIsRequired'));return;}
   if(url&&!/^https?:\/\//i.test(url))url='https://'+url;
   S.sources.push({id:newId('src-'),name:name,url:url,enabled:true,status:'unknown',healthState:'unknown',ms:null,checkedAt:null,apiKind:'unknown',apiPath:null,apiLabel:'',apiLabelKey:'statusAPINotCheckedYet',apiDetail:'',apiDetailKey:'checkTheResponseToVerifyThe_f631f',apiChecked:null,adapterStatus:'partial',lastChecked:null});
   save();closeModal();render(true);toast(t('sourceAdded_6e649')+name);
 },
 'restore-sources':function(){
   S.sources=SOURCES_SEED.map(sourceFromSeed);
   save();render(true);toast(t('defaultSourcesRestored'));
 },
 'check-all-sources':function(id,el){
   var enabled=S.sources.filter(function(s){return s.enabled&&s.url;});
   el.disabled=true;el.innerHTML='<span class="spin" style="display:inline-flex">'+ic('refresh')+t('checking_e35bd')+enabled.length+t('source_97c7f');
   var apiOk=0,unconfirmed=0;
   Promise.all(enabled.map(function(s){return pingSource(s,true).then(function(res){
     s.ms=res.ms;s.checkedAt=now();
     if(res.ok&&res.confirmed&&res.via==='api')apiOk++;
     if(res.state==='unconfirmed')unconfirmed++;});})).then(function(){
     S.sourcesUpdatedAt=now();save();render(true);
     var ok=S.sources.filter(function(s){return s.enabled&&s.healthState==='confirmed';}).length;
     var noUrl=S.sources.filter(function(x){return x.enabled&&!x.url;}).length;
     toast(t('checkComplete_a03c7')+ok+t('from_5b41f')+enabled.length+t('confirmedSources_aef17')+(apiOk?t('including_05a25')+apiOk+t('viaAPIActual_cd431'):'')+(unconfirmed?' · '+unconfirmed+t('unconfirmedNoCors_cff73'):'')+(noUrl?' · '+noUrl+t('noLinkUnchecked_bc12b'):''));
   });
 },
 /* leaderboard / profile */
 'profile-tab':function(id){ui.profileTab=id;render(true);},
 'pick-avatar':function(id){S.profile.avatarGrad=parseInt(id,10);save();clearProfileImage('avatar');
   $$('#avatarSwatches .swatch').forEach(function(b,i){b.classList.toggle('on',i===S.profile.avatarGrad);});},
 'pick-cover':function(id){S.profile.coverGrad=parseInt(id,10);save();clearProfileImage('cover');
   $$('#coverSwatches .swatch').forEach(function(b,i){b.classList.toggle('on',i===S.profile.coverGrad);});},
 'pick-avatar-file':function(){var f=$('#avatarFile');if(f)f.click();},
 'pick-cover-file':function(){var f=$('#coverFile');if(f)f.click();},
 'remove-avatar':function(){clearProfileImage('avatar');toast(t('profilePictureRemovedDefaultColorRestored_d2031'));},
 'remove-cover':function(){clearProfileImage('cover');toast(t('coverImageRemovedDefaultGradientRestored'));},
 /* stats */
 'leaderboard-retry':function(){ui.leaderboard.state='idle';fetchLeaderboard(true);render(true);},
 'share-stats':function(){
   var sv=isLoggedIn()?ui.serverStats.data:null;
   var hm=function(min){min=Math.max(0,Math.floor(Number(min)||0));return effectiveLang()==='en'?fmtHM_en(min):t('hoursMinutesHM',{h:Math.floor(min/60),m:min%60});};
   var txt=t('myReadingStatsInMusashiTotal_51a36')+hm(sv?num(sv.readMinutes):totalReadMin())+t('text_8715d')+(sv?num(sv.completedChapters):completedChapters())+t('chapterCompleteStreak_e8a82')+(sv?num(sv.streak):streakDays())+t('daysLongestSession_2d514')+hm(sv?num(sv.longestSessionMinutes):longestSessionMin())+t('andRanking_22043')+(myRank()?'#'+myRank():'—')+t('amongReaders_c7aae');
   shareContent({title:t('myReadingStatsInMusashi'),text:txt,
    url:appUrl(routeToHash({view:'stats'})),
    copyMsg:t('readingSummaryCopied')});
 },
 /* settings */
 'toggle-setting':function(id){
   S.settings[id]=!S.settings[id];
   if(id==='continueHome'&&S.settings[id])S.continueDismissed=false;
   save();render(true);
   if(id==='notifChapters'||id==='notifInteractions'){
    /* إعداد عام خادمي أيضًا: السيرفر يحترمه في الإشعار وPush */
    if(isLoggedIn()&&backendUrl()){
     var body={};
     body[id==='notifChapters'?'chapters':'interactions']=!!S.settings[id];
     api('/api/me/notification-settings',{method:'PATCH',body:body})
      .catch(function(){});
    }
    if(id==='notifChapters'){
     if(S.settings[id]){enablePush();checkNewChapters({force:true});}
     else disablePush();
    }else toast(t('saved'));
    return;
   }
   toast((id==='pip'||id==='pipAuto')&&S.settings[id]?t('savedPictureInPictureWorksWhen_b6b9c'):t('saved'));
 },
 'set-cols':function(id){S.settings.cols=parseInt(id,10);save();render(true);toast(t('coverGrid_5deef')+(id==='2'?t('twoColumns'):t('columns')));},
 /* notifications */
 'del-notif':function(id){deleteNotificationById(id);},
 'read-all-notif':function(){markAllNotificationsRead();}
};
document.addEventListener('click',function(e){
 var el=e.target.closest('[data-action]');
 if(e.target.id==='modalWrap'){closeModal();return;}
 if(!el)return;
 var fn=ACTIONS[el.getAttribute('data-action')];
 if(fn)fn(el.getAttribute('data-id'),el,e);
});
document.addEventListener('change',function(e){
 if(e.target.id==='avatarFile'||e.target.id==='regAvatarFile'){
  var avatarFile=e.target.files&&e.target.files[0];e.target.value='';
  openAvatarCropper(avatarFile); /* قصّ دائري تفاعلي قبل الحفظ */
  return;
 }
 if(e.target.id==='coverFile'){
  var coverFile=e.target.files&&e.target.files[0];e.target.value='';
  processProfileImage(coverFile,'cover',function(blob){setProfileImage('cover',blob);});
  return;
 }
 var sel=e.target.closest('[data-setting]');
 if(sel){S.settings[sel.getAttribute('data-setting')]=sel.value;save();render(true);toast(t('savedAndApplied'));}
 var filt=e.target.closest&&e.target.closest('[data-search-filter]');
 if(filt){
  var kind=filt.getAttribute('data-search-filter');
  if(kind==='genre')ui.searchGenre=filt.value;
  else if(kind==='status')ui.searchStatus=filt.value;
  else if(kind==='year')ui.searchYear=filt.value;
  else if(kind==='sort')ui.searchSort=filt.value;
  render(true);
 }
});
document.addEventListener('input',function(e){
 if(e.target.id==='searchInput'){
  ui.searchQ=e.target.value;
  var hb=$('#searchHistoryBox');if(hb)hb.style.display=ui.searchQ.trim()?'none':'';
  if(ui.searchTimer)clearTimeout(ui.searchTimer);
  if(!ui.searchQ.trim()&&ui.searchChip==='all'&&!searchFiltersActive()){
   render();var inp=$('#searchInput');if(inp)inp.focus();
  }else{
   var box=$('#searchResults');
   if(box)box.innerHTML=skeletonGridHTML(4);
   ui.searchTimer=setTimeout(function(){
    var box2=$('#searchResults');
    if(box2){box2.innerHTML=searchResultsHTML();bindCatalogSentinels();}
   },300);
  }
 }
 if(e.target.id==='srcSearch'){
  ui.srcQ=e.target.value;
  var list=S.sources.filter(function(s){return arabicSearchMatch(sourceDisplayName(s)+' '+s.name+' '+s.url,ui.srcQ);});
  var box2=$('#srcList');if(box2)box2.innerHTML=sourcesListHTML(list);
 }
 if(e.target.id==='epBio'){var c=$('#bioCount');if(c)c.textContent=e.target.value.length;}
 if(e.target.id==='epUser')refreshUserStatus();
});
document.addEventListener('submit',function(e){
 e.preventDefault();
 if(e.target.id==='searchForm'){
  var q=$('#searchInput').value;ui.searchQ=q;submitSearch(q);render();
  var inp=$('#searchInput');if(inp)inp.blur();
 }
 if(e.target.id==='editProfileForm'){
  var name=$('#epName').value.trim(),user=$('#epUser').value.trim(),birth=$('#epBirth').value;
  var ok=true;
  $('#errName').style.display=name?'none':'block';if(!name)ok=false;
  var ucheck=checkUsernameLocal(user);user=ucheck.username;
  var userOk=ucheck.state==='available'||ucheck.state==='current';
  $('#errUser').textContent=ucheck.state==='taken'?t('usernameTakenBySomeoneElseChoose_1f303'):t('usernameInvalidRule');
  $('#errUser').style.display=userOk?'none':'block';if(!userOk)ok=false;
  var birthOk=true;
  if(birth)birthOk=birthAgeOk(birth); /* 13 سنة على الأقل، والسيرفر يفرض أيضًا */
  $('#errBirth').style.display=birthOk?'none':'block';if(!birthOk)ok=false;
  if(!ok){toast(t('checkTheHighlightedFields'));return;}
  var applyLocal=function(){
   S.profile.name=name;S.profile.username=user;S.profile.gender=$('#epGender').value;
   S.profile.birth=birth;S.profile.bio=$('#epBio').value.slice(0,300);
   save();toast(t('profileSaved'));goBack();
  };
  if(isLoggedIn()&&backendUrl()){
   /* التفرّد والحفظ من السيرفر */
   api('/api/me/profile',{method:'PATCH',body:{
    displayName:name,username:user,gender:$('#epGender').value,
    birth:birth,bio:$('#epBio').value.slice(0,300),
    avatarGrad:S.profile.avatarGrad,coverGrad:S.profile.coverGrad,
    privacy:S.privacy}}).then(function(res){
     AUTH.user=res.user;saveAuth();
     applyLocal();
     syncNow();
    }).catch(function(e){
     if(e&&e.status===409){
      setUserStatus('bad',t('nameTakenBySomeoneElse'));
      toast(t('usernameTakenChooseAnother'));
     }else apiErrToast(e);
    });
  }else applyLocal();
 }
});
document.addEventListener('keydown',function(e){
 if(e.key==='Escape'){
  if($('#modalWrap').classList.contains('open'))closeModal();
  else if($('#drawer').classList.contains('open'))closeDrawer();
  return;
 }
 if(e.key==='Tab'){
  if($('#modalWrap').classList.contains('open'))trapTab($('#modalBox'),e);
  else if($('#drawer').classList.contains('open'))trapTab($('#drawer'),e);
 }
});

/* ============ reader flipping / rotation / direction ============ */
function goToReaderPage(n){
 var r=ui.reader,sc=$('#readerScroll');if(!r||!sc)return;
 var total=readerPageCount();if(!total)return;
 n=Math.max(1,Math.min(total,n));
 var target=sc.querySelector('[data-page="'+n+'"]');if(!target)return;
 resetReaderZoom();
 var rtl=S.settings.readDir!=='ltr';
 target.style.setProperty('--flip-from',(n>=r.page?(rtl?'-7deg':'7deg'):(rtl?'7deg':'-7deg')));
 target.classList.remove('flipping');void target.offsetWidth;target.classList.add('flipping');
 if(S.settings.readerMode==='horizontal'){
  sc.scrollTo({left:readerSign()*((n-1)*(target.offsetWidth+14)),behavior:scrollBehavior()});
 }else{
  sc.scrollTo({top:target.offsetTop-70,behavior:scrollBehavior()});
 }
 r.page=n;r.scrollRatio=0;updateReaderUI();replaceReaderRoute();
 saveReaderProgress();save();
 preloadReaderPages(n);
}
function flipReader(delta){ /* delta: +1 next page, -1 previous */
 var r=ui.reader;if(!r)return;
 var total=readerPageCount();if(!total)return;
 if(delta>0&&r.page>=total){toast(t('youAreOnTheLastPage_05b84'));return;}
 if(delta<0&&r.page<=1){toast(t('youAreOnTheFirstPage_cfa58'));return;}
 goToReaderPage(r.page+delta);
}
/* تكبير بالقرص ونقر مزدوج على صورة الصفحة الحالية، مع سحب للتحريك */
function applyReaderZoom(){
 var r=ui.reader;if(!r||!r.zoom)return;
 var z=r.zoom;
 var img=document.querySelector('[data-page-img="'+z.page+'"]');
 var wrap=document.querySelector('[data-wrap="'+z.page+'"]');
 if(img)img.style.transform=z.scale>1
  ?'translate('+z.tx+'px,'+z.ty+'px) scale('+z.scale+')':'';
 if(wrap)wrap.classList.toggle('zoomed',z.scale>1);
 var sc=$('#readerScroll');
 if(sc)sc.style.overflow=z.scale>1?'hidden':'';
}
function resetReaderZoom(){
 var r=ui.reader;if(!r)return;
 r.zoom={scale:1,tx:0,ty:0,page:r.page};
 $$('.page-img').forEach(function(img){img.style.transform='';});
 $$('.page-img-wrap.zoomed').forEach(function(w){w.classList.remove('zoomed');});
 var sc=$('#readerScroll');if(sc)sc.style.overflow='';
}
function toggleReaderZoom(page,x,y){
 var r=ui.reader;if(!r)return;
 if(r.zoom&&r.zoom.scale>1&&r.zoom.page===page){resetReaderZoom();return;}
 r.zoom={scale:2,tx:0,ty:0,page:page};
 applyReaderZoom();
}
function bindReaderFlip(sc,el){
 var start=null;
 var pointers={};
 var pinch=null;
 var panStart=null;
 var lastTap={t:0,x:0,y:0};
 var pendingTap=null;
 sc.addEventListener('pointerdown',function(e){
  pointers[e.pointerId]={x:e.clientX,y:e.clientY};
  var ids=Object.keys(pointers);
  if(ids.length===2){
   /* بداية قرص: ألغِ التقليب وابدأ التكبير من المسافة الحالية */
   start=null;panStart=null;
   if(pendingTap){clearTimeout(pendingTap);pendingTap=null;}
   var a=pointers[ids[0]],b=pointers[ids[1]];
   var r=ui.reader;
   pinch={dist:Math.hypot(a.x-b.x,a.y-b.y)||1,
    scale:r&&r.zoom?r.zoom.scale:1,page:currentReaderPage()};
   return;
  }
  start={x:e.clientX,y:e.clientY,t:Date.now(),id:e.pointerId};
  var r2=ui.reader;
  if(r2&&r2.zoom&&r2.zoom.scale>1)
   panStart={x:e.clientX,y:e.clientY,tx:r2.zoom.tx,ty:r2.zoom.ty,id:e.pointerId};
 },{passive:true});
 sc.addEventListener('pointermove',function(e){
  if(pointers[e.pointerId])pointers[e.pointerId]={x:e.clientX,y:e.clientY};
  var ids=Object.keys(pointers);
  if(pinch&&ids.length>=2){
   var a=pointers[ids[0]],b=pointers[ids[1]];
   var dist=Math.hypot(a.x-b.x,a.y-b.y)||1;
   var r=ui.reader;if(!r)return;
   var scale=Math.max(1,Math.min(4,pinch.scale*dist/pinch.dist));
   r.zoom={scale:scale,tx:scale>1?(r.zoom?r.zoom.tx:0):0,
    ty:scale>1?(r.zoom?r.zoom.ty:0):0,page:pinch.page};
   applyReaderZoom();
   return;
  }
  if(panStart&&e.pointerId===panStart.id){
   var r3=ui.reader;if(!r3||!r3.zoom)return;
   r3.zoom.tx=panStart.tx+(e.clientX-panStart.x);
   r3.zoom.ty=panStart.ty+(e.clientY-panStart.y);
   applyReaderZoom();
  }
 },{passive:true});
 function endPointer(e){
  delete pointers[e.pointerId];
  if(pinch&&Object.keys(pointers).length<2){
   pinch=null;
   var r=ui.reader;
   if(r&&r.zoom&&r.zoom.scale<=1.02)resetReaderZoom();
  }
  if(panStart&&e.pointerId===panStart.id)panStart=null;
 }
 sc.addEventListener('pointerup',function(e){
  var wasPinch=!!pinch;
  endPointer(e);
  if(wasPinch){start=null;return;}
  if(!start||e.pointerId!==start.id)return;
  var dx=e.clientX-start.x,dy=e.clientY-start.y,dt=Date.now()-start.t;
  start=null;
  if(e.target.closest('button,input,a,select,textarea'))return;
  var r=ui.reader;
  if(r&&r.zoom&&r.zoom.scale>1){
   /* أثناء التكبير: نقر مزدوج يعيد الحجم، والسحب للتحريك فقط */
   if(Math.abs(dx)<9&&Math.abs(dy)<9&&dt<400){
    var nowT=Date.now();
    if(nowT-lastTap.t<380){
     lastTap={t:0,x:0,y:0};
     toggleReaderZoom(currentReaderPage(),e.clientX,e.clientY);
    }else lastTap={t:nowT,x:e.clientX,y:e.clientY};
   }
   return;
  }
  var rtl=S.settings.readDir!=='ltr';
  /* swipe: horizontal-dominant drag flips a page; vertical scroll untouched */
  if(Math.abs(dx)>=52&&Math.abs(dx)>Math.abs(dy)*1.35&&dt<900){
   var next=rtl?dx>0:dx<0;
   flipReader(next?1:-1);return;
  }
  /* tap zones: sides flip, middle toggles chrome.
     نؤجل النقرة قليلًا لالتقاط النقر المزدوج للتكبير. */
  if(Math.abs(dx)<9&&Math.abs(dy)<9&&dt<400){
   var nowTap=Date.now();
   if(nowTap-lastTap.t<380&&
      Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<60){
    if(pendingTap){clearTimeout(pendingTap);pendingTap=null;}
    lastTap={t:0,x:0,y:0};
    toggleReaderZoom(currentReaderPage(),e.clientX,e.clientY);
    return;
   }
   lastTap={t:nowTap,x:e.clientX,y:e.clientY};
   var rect=sc.getBoundingClientRect();
   var rel=(e.clientX-rect.left)/rect.width;
   pendingTap=setTimeout(function(){
    pendingTap=null;
    if(rel<0.28)flipReader(rtl?1:-1);
    else if(rel>0.72)flipReader(rtl?-1:1);
    else el.classList.toggle('chrome-hidden');
   },300);
  }
 },{passive:true});
 sc.addEventListener('pointercancel',function(e){
  endPointer(e);start=null;
 },{passive:true});
 sc.addEventListener('dblclick',function(e){
  if(e.target.closest('button,input,a,select,textarea'))return;
  e.preventDefault();
  toggleReaderZoom(currentReaderPage(),e.clientX,e.clientY);
 });
}
document.addEventListener('keydown',function(e){
 if(view!=='reader'||!ui.reader)return;
 if(/INPUT|TEXTAREA|SELECT/.test(document.activeElement&&document.activeElement.tagName||''))return;
 var rtl=S.settings.readDir!=='ltr';
 if(e.key==='ArrowLeft'){e.preventDefault();flipReader(rtl?1:-1);}
 else if(e.key==='ArrowRight'){e.preventDefault();flipReader(rtl?-1:1);}
 else if(e.key==='PageDown'||e.key===' '){e.preventDefault();flipReader(1);}
 else if(e.key==='PageUp'){e.preventDefault();flipReader(-1);}
 else if(e.key==='Home'){e.preventDefault();goToReaderPage(1);}
 else if(e.key==='End'){e.preventDefault();goToReaderPage(readerPageCount());}
});
ACTIONS['reader-rotate']=function(){
 var o=screen.orientation;
 if(!o||!o.lock){toast(t('screenRotationIsNotSupportedIn_6e3f9'));return;}
 var target=/landscape/.test(o.type||'')?'portrait':'landscape';
 var p;
 try{p=o.lock(target);}catch(err){toast(t('couldNotRotateHereTryFullscreen_c59d4'));return;}
 if(p&&p.catch)p.catch(function(){toast(t('couldNotRotateHereTryFullscreen_c59d4'));});
 else toast(target==='landscape'?t('rotatedToLandscape'):t('rotatedToPortrait'));
};
ACTIONS['reader-dir']=function(){
 S.settings.readDir=S.settings.readDir==='ltr'?'rtl':'ltr';save();
 toast(S.settings.readDir==='ltr'?t('readingDirectionLeftToRight'):t('readingDirectionRightToLeft'));
 render(true);
};
ACTIONS['set-accent']=function(id){S.settings.accent=id;save();render(true);toast(t('accentColorApplied'));};
ACTIONS['set-theme']=function(id){S.settings.theme=id;if(id!=='light')S.settings.night=true;save();render(true);toast(t('themeApplied'));};
/* معاينة حية للوحات الفاخرة: تمرير/تركيز يطبق مؤقتًا، والمغادرة تعيد
   التفضيل المحفوظ؛ الضغط وحده يحفظ عبر set-theme. */
document.addEventListener('mouseover',function(e){
 var card=e.target.closest&&e.target.closest('[data-lux-preview]');
 if(card)applySettings(card.getAttribute('data-lux-preview'));
});
document.addEventListener('mouseout',function(e){
 var card=e.target.closest&&e.target.closest('[data-lux-preview]');
 if(card&&!(e.relatedTarget&&card.contains(e.relatedTarget)))applySettings();
});
document.addEventListener('focusin',function(e){
 var card=e.target.closest&&e.target.closest('[data-lux-preview]');
 if(card)applySettings(card.getAttribute('data-lux-preview'));
});
document.addEventListener('focusout',function(e){
 var card=e.target.closest&&e.target.closest('[data-lux-preview]');
 if(card)applySettings();
});
document.addEventListener('input',function(e){
 if(e.target.id==='accentCustom'){
  S.settings.accent='custom';S.settings.accentCustom=e.target.value;save();applySettings();
 }
});
document.addEventListener('change',function(e){
 if(e.target.id==='accentCustom'){render(true);toast(t('yourCustomColorWasApplied'));}
});


/* ============ smooth auto-scroll engine (rAF, delta-time) ============
   سبب الاهتزاز القديم: setInterval كل 40ms يضيف 1.6px×السرعة بخطوات
   شبه صحيحة متقطعة، مع scroll-snap في وضع الصفحات يشدّ الموضع راجعًا.
   الجديد: requestAnimationFrame بزمن دلتا حقيقي، سرعة بكسل/ثانية
   مستمرة مع موضع كسري متراكم، تسارع/تباطؤ ناعم، بلا إعادة رسم DOM
   كل إطار، وإيقاف مؤقت عند اللمس/العجلة ثم استئناف متدرج. */
var autoEngine={raf:null,last:0,vel:0,pos:0,hold:false,resumeAt:0,running:false,maxCache:0,maxAt:0};
function autoTargetSpeed(){return 42*Math.max(1,Math.min(3,S.settings.autoSpeed||2));}
function stopAutoScroll(instant){
 var e=autoEngine;
 if(instant){e.running=false;e.vel=0;if(e.raf)cancelAnimationFrame(e.raf);e.raf=null;}
 else e.stopping=true;
}
function startAutoScroll(){
 var r=ui.reader,e=autoEngine;
 if(prefersReducedMotion()){
  if(r&&r.auto){r.auto=false;
   toast(t('autoScrollIsOffToRespect_a2e26'));}
  stopAutoScroll(true);return;
 }
 if(!r||!r.auto){stopAutoScroll(false);return;}
 var sc=$('#readerScroll');if(!sc)return;
 sc.classList.add('no-snap');
 e.pos=(S.settings.readerMode==='horizontal')?sc.scrollLeft:sc.scrollTop;
 e.vel=0;e.last=0;e.hold=false;e.stopping=false;e.running=true;
 e.maxAt=0;e.maxCache=0;
 if(e.raf)cancelAnimationFrame(e.raf);
 var step=function(ts){
  e.raf=null;
  var sc2=$('#readerScroll');
  if(!e.running||!ui.reader||!sc2)return;
  if(!e.last)e.last=ts;
  var dt=Math.min(0.05,(ts-e.last)/1000);e.last=ts;
  var horiz=S.settings.readerMode==='horizontal';
  /* حد التمرير الأقصى مخزّن ويُحدّث كل نصف ثانية فقط: قراءة
     scrollHeight/Width كل إطار تفرض إعادة تخطيط أثناء الحركة. */
  if(!e.maxAt||ts-e.maxAt>500){
   e.maxAt=ts;
   e.maxCache=horiz?(sc2.scrollWidth-sc2.clientWidth)
    :(sc2.scrollHeight-sc2.clientHeight);
  }
  var max=e.maxCache;
  var cur=horiz?sc2.scrollLeft:sc2.scrollTop;
  /* إن حرّك المستخدم الموضع بنفسه أثناء الإمساك، نتبنّى موضعه الجديد */
  if(e.hold||ts<e.resumeAt){e.pos=cur;e.vel=0;}
  else{
   var target=(ui.reader.auto&&!e.stopping)?autoTargetSpeed()*(horiz?readerSign():1):0;
   /* تنعيم أسي للسرعة: تسارع وتباطؤ بلا قفزات */
   e.vel+=(target-e.vel)*(1-Math.exp(-dt*3.2));
   if(Math.abs(e.vel)<0.4&&target===0){e.vel=0;e.running=false;return;}
   e.pos+=e.vel*dt;
   if(horiz){
    var lim=readerSign()<0?-max:max;
    if((readerSign()<0&&e.pos<=lim)||(readerSign()>0&&e.pos>=lim)){
     e.pos=lim;sc2.scrollLeft=e.pos;
     if(ui.reader.auto){ui.reader.auto=false;updateReaderUI();}
     e.running=false;e.vel=0;return;
    }
    sc2.scrollLeft=e.pos;
   }else{
    if(e.pos>=max){e.pos=max;sc2.scrollTop=e.pos;
     if(ui.reader.auto){ui.reader.auto=false;updateReaderUI();}
     e.running=false;e.vel=0;return;}
    if(e.pos<0)e.pos=0;
    sc2.scrollTop=e.pos;
   }
  }
  e.raf=requestAnimationFrame(step);
 };
 e.raf=requestAnimationFrame(step);
}
/* عدّاد الصفحة: تحديث عند تغيّر الصفحة فقط، بثروتل rAF، وحفظ متباعد */
var _scrollRaf=null,_saveThrottle=0,_lastScrollPos=null;
function onReaderScroll(){
 if(_scrollRaf)return;
 _scrollRaf=requestAnimationFrame(function(){
  _scrollRaf=null;
  /* لا عمل إن لم يتغير الموضع فعليًا منذ الإطار السابق */
  var scEl=$('#readerScroll');
  var pos=scEl?(S.settings.readerMode==='horizontal'
   ?scEl.scrollLeft:scEl.scrollTop):null;
  if(pos!==null&&pos===_lastScrollPos)return;
  _lastScrollPos=pos;
  var r=ui.reader;if(!r||!r.pages||!r.pages.length)return;
  var prevPage=r.page;
  captureReaderPosition();
  if(r.page!==prevPage){
   updateReaderUI();replaceReaderRoute();
   preloadReaderPages(r.page);
   if(r.page>=readerPageCount()&&readerPageCount()>0){
    var key=r.workId+':'+r.chapter;
    if(!S.completedKeys[key]){
     queueChapterCompletion(r.workId,r.chapter);
     toast(t('youFinishedTheChapter_afceb')+r.chapter);
    }
   }
  }
  var nowMs=now();
  if(nowMs-_saveThrottle>800){_saveThrottle=nowMs;save();}
 });
};

/* ============ reader chrome: top icons + speed slider 1–3 ============ */
function openReaderDOM(){
 var r=ui.reader;if(!r)return;
 var w=work(r.workId);
 var total=readerPageCount();
 var prevCh=readerNeighborChapter(-1);
 var nextCh=readerNeighborChapter(1);
 var el=document.createElement('div');el.id='reader';
 el.innerHTML=t('text_82bbe')+ic('back')+'</button>'+
  '<div class="t"><span dir="ltr">'+esc(w?w.title:'')+'</span>'+
  t('chapter_0d981')+r.chapter+(r.offline?t('offline_ddbc8'):'')+'</span></div>'+
  t('text_fa60b')+ic('globe','sm')+(effectiveLang()==='ar'?t('english'):t('arabic'))+'</button>'+
  t('text_c7119')+ic('list')+'</button>'+
  t('text_d3253')+ic('alert')+'</button>'+
  t('text_43ae7')+ic('menu')+'</button>'+
  '<button class="icon-btn" data-action="reader-comments" data-id="'+esc(r.workId)+t('ariaLabelComments_b498f')+ic('message')+'</button></div>'+
  readerSaveButtonHTML(r)+
  '<div id="readerScroll" class="'+(S.settings.readerMode==='paged'?'paged':S.settings.readerMode==='horizontal'?'horizontal':'')+'">'+readerPageImagesHTML(r)+'</div>'+
  '<div class="reader-bottom">'+
   '<div class="reader-controls" style="margin-bottom:9px">'+
   t('text_02210')+
   t('speed_c268e')+
   '<span class="sub" style="font-weight:900">3</span>'+
   '<input type="range" class="speed-slider" id="speedRange" min="1" max="3" step="0.1" value="'+Math.max(1,Math.min(3,S.settings.autoSpeed||2))+t('ariaLabelAutoScrollSpeed_4fe14')+
   '<span class="sub" style="font-weight:900">1</span>'+
   '<span class="sp" id="speedLbl" style="font-weight:900;white-space:nowrap"></span></div>'+
   '<div class="reader-controls">'+
   '<button class="btn ghost" data-action="reader-prev" '+(prevCh==null?'disabled':'')+'>'+ic('chevL','sm')+t('previousChapter_88805')+
   '<span class="page-count-chip" id="pageCounter"></span>'+
   '<input type="range" dir="'+(S.settings.readDir==='ltr'?'ltr':'rtl')+'" id="pageRange" min="1" max="'+Math.max(1,total)+'" step="1" value="'+r.page+t('ariaLabelPageProgressStyleFlex_63bb9')+
   '<button class="btn" data-action="reader-next" '+(nextCh==null&&r.chapters&&r.chapters.length?'disabled':'')+t('nextChapter_75e19')+ic('play','sm')+'</button>'+
   t('swipeOrTapTheSidesTo_804ee');
 document.body.appendChild(el);
 updateReaderUI();
 var sc=$('#readerScroll');
 sc.style.direction=S.settings.readDir==='ltr'?'ltr':'rtl';
 /* حالة كل صورة: إخفاء مؤشر التحميل عند النجاح، وزر إعادة عند الفشل */
 $$('.page-img',sc).forEach(function(img){
  var n=img.getAttribute('data-page-img');
  var loading=sc.querySelector('[data-loading="'+n+'"]');
  var errorBox=sc.querySelector('[data-error="'+n+'"]');
  function onLoad(){
   if(loading)loading.hidden=true;
   if(errorBox)errorBox.hidden=true;
   img.style.visibility='visible';
   /* نسبة الأبعاد الفعلية: تُحجز لهذه الصفحة بدقة، وأول نسبة
      معروفة تصبح تقدير بقية صفحات الفصل (--page-ratio)، ومواضع
      الصفحات المخزّنة تُبطل لأن الارتفاعات قد تغيّرت. */
   if(img.naturalWidth>0&&img.naturalHeight>0&&ui.reader){
    var ratio=img.naturalWidth/img.naturalHeight;
    if(!ui.reader.pageRatios)ui.reader.pageRatios={};
    ui.reader.pageRatios[parseInt(n,10)]=ratio;
    var wrap=sc.querySelector('[data-wrap="'+n+'"]');
    if(wrap)wrap.style.aspectRatio=String(ratio);
    if(!ui.reader._ratioSeeded){
     ui.reader._ratioSeeded=true;
     sc.style.setProperty('--page-ratio',String(ratio));
    }
    invalidateReaderOffsets();
   }
   /* استعادة الموضع بعد تحميل صورة الصفحة المستهدفة */
   if(ui.reader&&parseInt(n,10)===ui.reader.page&&
      !ui.reader._restored){
    ui.reader._restored=true;
    restoreReaderPosition();
   }
  }
  function onError(){
   if(loading)loading.hidden=true;
   if(errorBox)errorBox.hidden=false;
   img.style.visibility='hidden';
  }
  if(img.complete&&img.naturalWidth>0)onLoad();
  else if(img.complete&&img.src)onError();
  img.addEventListener('load',onLoad);
  img.addEventListener('error',onError);
 });
 if(r.pages&&r.pages.length){
  r._restored=false;
  restoreReaderPosition();
  preloadReaderPages(r.page);
 }
 sc.addEventListener('scroll',onReaderScroll,{passive:true});
 _lastScrollPos=null;
 if(window.addEventListener)
  window.addEventListener('resize',invalidateReaderOffsets,{passive:true});
 bindReaderFlip(sc,el);
 /* إيقاف مؤقت للتمرير التلقائي عند اللمس/العجلة واستئناف سلس بعدها */
 var holdOn=function(){autoEngine.hold=true;};
 var holdOff=function(){autoEngine.hold=false;autoEngine.resumeAt=performance.now()+650;autoEngine.last=0;};
 sc.addEventListener('pointerdown',holdOn,{passive:true});
 sc.addEventListener('pointerup',holdOff,{passive:true});
 sc.addEventListener('pointercancel',holdOff,{passive:true});
 sc.addEventListener('touchstart',holdOn,{passive:true});
 sc.addEventListener('touchend',holdOff,{passive:true});
 sc.addEventListener('wheel',function(){autoEngine.resumeAt=performance.now()+900;autoEngine.last=0;},{passive:true});
 var pageRange=$('#pageRange');
 if(pageRange)pageRange.addEventListener('input',function(e){
  goToReaderPage(parseInt(e.target.value,10)||1);
 });
 var speedRange=$('#speedRange');
 if(speedRange)speedRange.addEventListener('input',function(e){
  S.settings.autoSpeed=Math.max(1,Math.min(3,parseFloat(e.target.value)||2));
  save();updateReaderUI();
 });
 if(timers.readerTick)clearInterval(timers.readerTick);
 timers.readerTick=setInterval(function(){
  var rec=(S.activityLog||[]).filter(function(x){return x.id===(ui.reader&&ui.reader.actId);})[0];
  if(rec){rec.seconds=num(rec.seconds)+5;rec.day=dayKey(now());
   captureReaderPosition();
   if(rec.seconds%15===0)save();}
 },5000);
 if(r.auto)startAutoScroll();
}
function updateReaderUI(){
 var r=ui.reader;if(!r)return;
 var total=readerPageCount();
 var pc=$('#pageCounter');
 if(pc)pc.innerHTML='<span dir="ltr">'+r.page+' / '+(total||'—')+'</span>';
 var rg=$('#pageRange');
 if(rg){rg.max=Math.max(1,total);rg.value=r.page;}
 var sl=$('#speedLbl');if(sl)sl.textContent=(Math.max(1,Math.min(3,S.settings.autoSpeed||2))).toFixed(1)+'x';
 var sr=$('#speedRange');if(sr&&document.activeElement!==sr)sr.value=Math.max(1,Math.min(3,S.settings.autoSpeed||2));
 var ab=$('#autoBtn');if(ab)ab.innerHTML=ic(r.auto?'pause':'play','sm')+t('autoScroll');
 var scEl=$('#readerScroll');if(scEl)scEl.classList.toggle('no-snap',!!r.auto);
}

/* ============ quick chapter jump ============ */
function chapterJumpListHTML(q){
 var r=ui.reader;if(!r)return'';
 q=String(q||'').trim().toLowerCase();
 var chapters=(r.chapters&&r.chapters.length)?r.chapters
  :(((CATALOG_DETAIL[r.workId]||{}).chapters)||[]);
 if(!chapters.length)
  return t('noPublishedChaptersYet_12d6a');
 var rows='';
 chapters.slice().sort(function(a,b){return b.number-a.number;})
 .forEach(function(ch){
  var title=t('chapter_cdab7')+ch.number+(ch.title?' · '+ch.title:'');
  if(q&&String(ch.number).indexOf(q)<0&&
     title.toLowerCase().indexOf(q)<0&&
     ('chapter '+ch.number).indexOf(q)<0)return;
  var cur=ch.number===r.chapter;
  rows+='<button class="jump-row '+(cur?'cur':'')+'" data-action="jump-chapter" data-id="'+esc(ch.number)+'">'+
   (cur?'<span class="play-ic">'+ic('play')+'</span>':ic('book'))+esc(title)+
   (cur?t('current_be2c2'):'')+'</button>';
 });
 return rows||t('noMatchingChapters_24333');
}
function openChapterJump(){
 var r=ui.reader;if(!r)return;
 var chapters=(r.chapters&&r.chapters.length)?r.chapters
  :(((CATALOG_DETAIL[r.workId]||{}).chapters)||[]);
 ui.jumpQ='';
 openModal('<div class="sheet-head"><span class="ic-wrap">'+ic('list')+'</span><div>'+
  t('quickChapterJump_c243a')+chapters.length+t('chaptersAvailable_a8c58')+
  '<div class="jump-search">'+ic('search')+t('text_b9bb2')+
  '<div class="jump-list" id="jumpList">'+chapterJumpListHTML('')+'</div>'+
  t('close_273c5'));
 var cur=$('#jumpList .jump-row.cur');
 if(cur)cur.scrollIntoView({block:'center',behavior:scrollBehavior()});
}
ACTIONS['reader-chapters']=function(){openChapterJump();};
ACTIONS['jump-chapter']=function(id){
 var r=ui.reader;if(!r)return;
 closeModal();
 openChapter(r.workId,parseInt(id,10)||1);
};
ACTIONS['reader-lang']=function(){
 S.settings.lang=effectiveLang()==='ar'?'en':'ar';
 save();render(true);
 toast(S.settings.lang==='en'?'Language: English':t('languageArabic'));
};
ACTIONS['reader-retry']=function(){
 var r=ui.reader;if(!r)return;
 r.state='loading';render();
 loadReaderChapter();
};
ACTIONS['page-retry']=function(id){
 var r=ui.reader;if(!r||!r.pages)return;
 var n=parseInt(id,10);
 var p=r.pages[n-1];if(!p)return;
 var img=document.querySelector('[data-page-img="'+n+'"]');
 var loading=document.querySelector('[data-loading="'+n+'"]');
 var errorBox=document.querySelector('[data-error="'+n+'"]');
 if(loading)loading.hidden=false;
 if(errorBox)errorBox.hidden=true;
 if(img){
  img.style.visibility='visible';
  var url=absoluteCatalogUrl(p.url);
  img.src=/^(blob:|data:)/.test(url)?url
   :url+(url.indexOf('?')>=0?'&':'?')+'retry='+Date.now();
 }
};
ACTIONS['report-page']=function(id){
 var r=ui.reader;if(!r)return;
 var page=id?parseInt(id,10):r.page;
 if(!r.pages||!r.pages.length){toast(t('noPageToReportYet'));return;}
 ui.modal={reportPage:page};
 openModal(t('reportABrokenPage_f79c4')+
  t('chapter_eed17')+r.chapter+t('page_91e92')+page+
  t('yourReportWillReachTheAdmin_7e659')+
  t('reportReasonOptional_f32f5')+
  t('text_960de')+
  t('cancel_d4b3d')+
  t('sendReport_a61e7'));
};
ACTIONS['report-page-save']=function(){
 var r=ui.reader;if(!r)return;
 var page=(ui.modal&&ui.modal.reportPage)||r.page;
 var reasonEl=$('#pageReportReason');
 var reason=reasonEl?reasonEl.value.trim():'';
 if(!backendUrl()){toast(t('reportingNeedsTheBackendConnected'));return;}
 api('/api/catalog/page-reports',{method:'POST',body:{
  workId:r.workId,chapterNumber:r.chapter,pageNumber:page,reason:reason
 }}).then(function(res){
  closeModal();
  toast(res.alreadyReported
   ?t('youAlreadyReportedThisPageYour_4c99a')
   :t('yourReportReachedTheAdminThank_92e26'));
 }).catch(apiErrToast);
};
ACTIONS['reader-shield']=function(){
 openModal(t('sourceStatus_977c3')+
  t('sourceSiteCatalog_cd953')+
  t('statusLicensedAdapterWorking_95fd3')+
  t('thisChapterComesFromTheSite_17e74')+
  t('close_1ba8f'));
};
function readerDownloadRowHTML(r){
 var entry=downloadEntry(r.workId,r.chapter);
 var active=ui.downloadsActive[dlKey(r.workId,r.chapter)];
 if(active)
  return '<button class="row" data-action="cancel-download" data-id="'+esc(r.workId)+'" data-ch="'+esc(r.chapter)+'"><span class="info"><span class="t" style="display:block">'+tt('إلغاء الحفظ','Cancel saving')+'</span><span class="m">'+tt('جارٍ الحفظ على جهازك…','Saving on your device…')+'</span></span>'+ic('x')+'</button>';
 if(entry&&entry.status==='complete')
  return '<div class="row"><span class="info"><span class="t" style="display:block">'+tt('محفوظ ✓ — اقرأ بدون نت','Saved ✓ — read offline')+'</span><span class="m">'+num(entry.pageCount)+' '+tt('صفحة','pages')+' · '+fmtBytes(num(entry.sizeBytes))+' · '+tt('يُحفظ على جهازك — لا يُرفع إلى الخادم','Saved on your device — not uploaded to the server')+'</span></span>'+ic('checkCircle')+'</div>'+
   '<button class="row" data-action="export-chapter" data-id="'+esc(r.workId)+'" data-ch="'+esc(r.chapter)+'"><span class="info"><span class="t" style="display:block">'+tt('تصدير ملف الفصل','Export CBZ')+'</span><span class="m">'+tt('خيار اختياري: ملف في مجلد التنزيلات','Secondary: a file in Downloads')+'</span></span>'+ic('download')+'</button>'+
   '<button class="row" data-action="del-download" data-id="'+esc(r.workId)+'" data-ch="'+esc(r.chapter)+'"><span class="info"><span class="t" style="display:block">'+tt('حذف المحفوظ','Delete saved chapter')+'</span></span>'+ic('trash')+'</button>';
 return '<button class="row" data-action="download" data-id="'+esc(r.workId)+'" data-ch="'+esc(r.chapter)+'"><span class="info"><span class="t" style="display:block">'+tt('احفظ هذا الفصل على جهازك','Save this chapter on your device')+'</span><span class="m">'+tt('يُحفظ على جهازك — لا يُرفع إلى الخادم','Saved on your device — not uploaded to the server')+'</span></span>'+ic('download')+'</button>';
}
ACTIONS['reader-more']=function(){
 var r=ui.reader;if(!r)return;
 var w=work(r.workId);
 openModal(t('readerOptions_18927')+
  t('rotateScreen_e9ed5')+ic('refresh')+'</button>'+
  t('flipReadingDirection_49899')+ic('swap')+'</button>'+
  (w?'<button class="row" data-action="toggle-fav" data-id="'+esc(w.id)+t('favorites_28459')+ic('heart')+'</button>':'')+
  readerDownloadRowHTML(r)+
  t('quickChapterJump_1ec5e')+ic('list')+'</button>'+
  t('reportABrokenPage_631f7')+ic('alert')+'</button>'+
  t('close_1ba8f'));
};
document.addEventListener('input',function(e){
 if(e.target.id==='jumpSearch'){
  ui.jumpQ=e.target.value;
  var box=$('#jumpList');if(box)box.innerHTML=chapterJumpListHTML(ui.jumpQ);
 }
});

