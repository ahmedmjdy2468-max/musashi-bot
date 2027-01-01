/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ suggestions ============ */
function vSuggestions(){
 fetchCatalogGenres();
 var genreNames=CATALOG_GENRES.list.map(function(g){return g.genre;});
 catalogWorks().forEach(function(w){w.genres.forEach(function(g){
  if(genreNames.indexOf(g)<0)genreNames.push(g);});});
 var genres=[['__all__',t('all')]].concat(genreNames.map(function(g){return[g,g];}));
 var sources=[['__all__',t('all')],['catalog',t('siteCatalog')]]
  .concat(S.sources.filter(function(s){return s.enabled;})
   .map(function(s){return[s.id,sourceDisplayName(s)];}));
 var readGenres={};
 ensureWorks(S.history.map(function(en){return en.workId;}));
 S.history.forEach(function(en){var hw=work(en.workId);
  if(hw)hw.genres.forEach(function(g){readGenres[g]=(readGenres[g]||0)+1;});});
 var h=pageHead(t('suggestions'));
 h+=t('suggestedTitlesBasedOnWhatYou_18323');
 h+=t('text_0b006')+genres.map(function(g){return '<button class="chip '+(ui.suggGenre===g[0]?'on':'')+'" data-action="sugg-genre" data-id="'+esc(g[0])+'" aria-pressed="'+(ui.suggGenre===g[0])+'">'+esc(g[1])+'</button>';}).join('')+'</div>';
 h+=t('text_611bd')+sources.map(function(s){return '<button class="chip '+(ui.suggSource===s[0]?'on':'')+'" data-action="sugg-source" data-id="'+esc(s[0])+'" aria-pressed="'+(ui.suggSource===s[0])+'">'+esc(s[1])+'</button>';}).join('')+'</div>';
 if(ui.suggSource!=='__all__'&&ui.suggSource!=='catalog'){
  var src=S.sources.filter(function(s){return s.id===ui.suggSource;})[0];
  h+=emptyHTML('globe',t('noSuggestionsFromThisSourceYet'),
   t('contentFrom_86d1a')+(src?sourceDisplayName(src):t('thisSource'))+t('isNotConnectedThroughALicensed_58d58'));
  return h;
 }
 var list=catalogList('sugg');
 fetchCatalogList('sugg',{
  genre:ui.suggGenre==='__all__'?'':ui.suggGenre,sort:'updated',limit:24});
 var items=list.items.filter(function(w){
  return S.hiddenSugg.indexOf(w.id)<0;});
 if(items.length){
  h+=items.map(function(w){
   var topGenre=w.genres.slice().sort(function(a,b){
    return (readGenres[b]||0)-(readGenres[a]||0);})[0];
   var reason=!topGenre?t('fromTheLicensedSiteCatalog')
    :(readGenres[topGenre]
     ?t('becauseYouReadTitlesInThe_9ccca')+topGenre
     :t('fromTitlesInTheGenre_904ad')+topGenre+t('inTheSiteCatalog_c8934'));
   return '<div class="card sugg-card"><button data-action="open-work" data-id="'+esc(w.id)+'" style="padding:0;flex:none">'+coverHTML(w,false)+'</button>'+
    '<div style="flex:1;min-width:0"><button data-action="open-work" data-id="'+esc(w.id)+'" style="text-align:right;padding:0"><span style="font-weight:900;font-size:17px;direction:ltr;display:block;text-align:right">'+esc(w.title)+'</span></button>'+
    '<div class="sub" style="margin:4px 0">'+esc(sourceNameForWork(w))+' · '+num(w.chapters)+t('chapter_87032')+esc(statusLabel(w))+'</div>'+
    '<div class="genre-chips">'+w.genres.map(function(g){return '<span class="chip" style="min-height:30px;padding:4px 10px;font-size:12.5px">'+esc(g)+'</span>';}).join('')+'</div>'+
    '<div class="reason" style="margin-top:9px">'+ic('sparkles','sm')+' '+esc(reason)+'</div></div>'+
    '<button class="icon-btn hide-btn" data-action="hide-sugg" data-id="'+esc(w.id)+t('ariaLabelHideSuggestion_ef73d')+ic('eyeOff')+'</button></div>';
  }).join('');
  h+=catalogLoadMoreHTML(list,'sugg');
 }else if(list.state==='ok'){
  h+=emptyHTML('sparkles',t('noSuggestions'),
   list.items.length?t('allSuggestionsAreHiddenUnhideThem_29b33')
    :t('theCatalogIsEmptyYetOr_faa11'));
 }else{
  h+=catalogStateHTML(list,t('noSuggestions'),t('theCatalogIsEmptyYet'));
 }
 if(S.hiddenSugg.length)h+=t('unhideHiddenSuggestions_db001')+S.hiddenSugg.length+')</button>';
 return h;
}

/* ============ sources ============ */
function activeSources(){return S.sources.filter(function(s){return s.enabled;}).length;}
function officialSourcesHTML(){
 if(!backendUrl())return'';
 if(!ui.interfaceSources){
  ui.interfaceSources={state:'loading',list:[]};
  api('/api/interface').then(function(res){
   ui.interfaceSources={state:'ok',list:res.sources||[]};
   if(view==='sources')render(true);
  }).catch(function(){
   ui.interfaceSources={state:'error',list:[]};
  });
 }
 var list=(ui.interfaceSources&&ui.interfaceSources.list)||[];
 var official=list.filter(function(s){return s.id==='mangadex'||s.id==='owner';});
 if(!official.length)return'';
 return official.map(function(s){
  var ok=!!s.available;
  return '<div class="card src-card"><div class="src-head"><span class="src-name">'+
   esc(s.id==='mangadex'?t('mangaDexOfficial'):t('ownerSource'))+'</span></div>'+
   '<div class="api-detail">'+esc(ok?(s.id==='mangadex'?t('mangaDexOfficial'):t('ownerSource')):
    (s.unavailableDetail||t('sourceUnavailableDetail')))+'</div>'+
   '<div class="src-foot"><span class="'+(ok?'status-ok':'status-warn')+'"><span class="status-dot"></span>'+
   esc(ok?t('connectedToTheBackend'):t('sourceUnavailable'))+'</span></div></div>';
 }).join('');
}
function vSources(){
 var list=S.sources.filter(function(s){return arabicSearchMatch(sourceDisplayName(s)+' '+s.name+' '+s.url,ui.srcQ);});
 var h=pageHead(t('sourcesAndExtensions'));
 if(typeof sourcesPlusHTML==='function')h+=sourcesPlusHTML();
 h+='<button class="btn block" id="checkAllBtn" data-action="check-all-sources" style="padding:16px;font-size:17px">'+ic('refresh')+t('checkForExtensionUpdates_5a6dc');
 h+=t('lastUpdated_1f908')+fmtTime(S.sourcesUpdatedAt)+'</span><span class="count-blue">'+activeSources()+t('activeSource_d3a05');
 h+='<div class="chips"><button class="chip '+(ui.srcTab==='sources'?'on':'')+'" data-action="src-tab" data-id="sources" aria-pressed="'+(ui.srcTab==='sources')+'">'+ic('globe','sm')+t('sources_7b7e5')+S.sources.length+')</button>'+
  '<button class="chip '+(ui.srcTab==='installed'?'on':'')+'" data-action="src-tab" data-id="installed" aria-pressed="'+(ui.srcTab==='installed')+'">'+ic('puzzle','sm')+t('installedExtensions')+S.sources.length+')</button></div>';
 h+='<div class="searchbox">'+ic('search')+t('inputIdSrcSearchTypeSearchPlaceholder_8c15f')+esc(ui.srcQ)+'" autocomplete="off"></div>';
 h+=t('siteCatalogAR_ac235')+
  t('theImplementedLicensedSourceTitlesThe_37afb')+
  '<div class="api-line"><span class="api-badge api">'+ic('checkCircle','sm')+t('licensedAdapterWorkingViaTheBackend_cbc75')+
  t('realSearchChaptersAndPagesFrom_1ab90')+
  '<div class="src-foot"><span class="'+(backendUrl()?'status-ok':'status-warn')+'"><span class="status-dot"></span>'+(backendUrl()?t('connectedToTheBackend'):t('backendNotConnected'))+'</span>'+
  '<button class="ping-btn" data-action="ping-catalog">'+ic('refresh','sm')+t('checkCatalog_e3176');
 h+=officialSourcesHTML();
 h+='<div id="srcList">'+sourcesListHTML(list)+'</div>';
 h+='<button class="btn ghost block" data-action="add-source" style="margin-top:6px">'+ic('plus','sm')+t('addANewSource_5a4b4');
 return h;
}
function sourcesListHTML(list){
 if(!list.length)return emptyHTML('globe',S.sources.length?t('noMatchingSources'):t('noSources'),t('tryAnotherSearchTermOrAdd_3c86b'))+(S.sources.length?'':t('restoreDefaultSources_dca1f'));
 var h='<div class="section-head"><h2><span class="set-icon" style="width:40px;height:40px">'+ic('lang')+t('arabicSources_534bb')+list.length+'</span></div>';
 h+=list.map(function(s){
  var health=s.healthState||(s.status==='ok'?'confirmed':s.status==='unconfirmed'?'unconfirmed':s.checkedAt?'down':'unknown');
  var statusCls=health==='confirmed'?'status-ok':health==='unconfirmed'||health==='unknown'?'status-warn':'status-bad';
  var statusTxt=health==='confirmed'?t('connectedConfirmed'):health==='unconfirmed'?t('unconfirmed'):health==='unknown'?t('notCheckedYet'):t('offline');
  if(s.ms!=null&&health!=='unknown')statusTxt+=' · '+num(s.ms)+tt(' مللي ث',' ms');
  return '<div class="card src-card" id="src-'+esc(s.id)+'"><div class="src-head"><span class="src-name">'+esc(sourceDisplayName(s))+'</span><span class="ar-badge">'+tt('عربي','AR')+'</span>'+
   switchHTML(s.enabled,'toggle-source','data-id="'+esc(s.id)+'"',sourceDisplayName(s))+'</div>'+
   '<div class="src-url">'+(s.url
    ?esc(tt('رابط المصدر محفوظ لفحص الصحة فقط، ولا يُجلب منه محتوى.','The source link is kept for health checks only. No content is fetched from it.'))
    :t('noLinkAddItFromSettings_0834a'))+'</div>'+
   (ui.srcTab==='installed'?t('extensionInstalledVersion_e9b51')+(Math.max(1,SOURCES_SEED.findIndex(function(x){return x.id===s.id;})+1))+'</div>':'')+
   (s.checkedAt
    ?'<div class="api-line"><span class="api-badge '+(['api','none','blocked','down','nourl','unknown'].indexOf(s.apiKind)>=0?s.apiKind:'unknown')+'">'+ic(s.apiKind==='api'?'checkCircle':s.apiKind==='none'?'alert':'shield','sm')+esc(sourceApiLabel(s))+'</span>'+
     (sourceApiDetail(s)?'<div class="api-detail">'+esc(sourceApiDetail(s))+'</div>':'')+
     t('converterStatus_1075d')+esc(sourceStatusLabel(s.adapterStatus||'partial'))+'</div>'
    :'<div class="api-line"><span class="api-badge unknown">'+ic('alert','sm')+esc(t('notCheckedYet'))+'</span>'+
     '<div class="api-detail">'+esc(tt('حالة المصدر تظهر بعد فحص الاستجابة. لا يُجلب محتوى من المصادر غير المرخّصة.','Source status appears after a response check. Unlicensed sources are not used for content.'))+'</div>')+
   t('lastCheckedAPI_ec8b7')+(s.checkedAt?dayLabel(s.checkedAt)+' · '+fmtTime(s.checkedAt):esc(t('notCheckedYet')))+'</div></div>'+
   '<div class="src-foot"><span class="'+statusCls+'"><span class="status-dot"></span>'+esc(statusTxt)+'</span>'+
   '<button class="icon-btn" data-action="source-shield" data-id="'+esc(s.id)+t('ariaLabelSecurityStatusStyleColor_e0b6c')+ic('shield')+'</button>'+
   '<button class="icon-btn" data-action="edit-source" data-id="'+esc(s.id)+t('ariaLabelSourceSettingsStyleColor_06f94')+ic('gear')+'</button>'+
   '<button class="icon-btn" data-action="del-source" data-id="'+esc(s.id)+t('ariaLabelDeleteSourceStyleColor_c85f5')+ic('trash')+'</button>'+
   '<button class="ping-btn" data-action="ping-source" data-id="'+esc(s.id)+'">'+ic('refresh','sm')+tt('فحص الاستجابة','Check response')+'</button></div>'+
   ((typeof sourceDomainHTML==='function')?sourceDomainHTML(s):'')+'</div>';
 }).join('');
 return h;
}
/* الفحص: نقطة API أولًا بوضع cors (يمكن قراءة رمز الحالة فعليًا)،
   ثم الصفحة الرئيسية بوضع no-cors كاحتياط — وno-cors ردّه معتم (opaque):
   يثبت أن الموقع ردّ فقط، ولا يمكن قراءة رمز الحالة أو المحتوى منه. */
/* فحص الاستجابة يمر عبر محوّل المصدر وطبقة الطلبات المشتركة
   (كاش TTL 5 دقائق + حد معدل + إعادة محاولة). force=true عند ضغط
   المستخدم الزر بنفسه لتجاوز الكاش. */
function pingSource(s,force){
 return getSourceAdapter(s).healthCheck(force);
}
function pingToast(s,res){
 var cachedNote=res.cached?t('fromCache_31da5'):'';
 if(res.state==='unconfirmed'||res.via==='root')
  return t('unconfirmed_110ea')+s.name+t('respondedToTheOpaqueNoCors_9072e')+num(res.ms)+t('msCanTReadStatusCode')+cachedNote;
 if(!res.ok)return t('couldnTConnectTo_0d519')+s.name;
 if(res.via==='api')return s.name+t('respondsConfirmed_1311c')+num(res.code)+') · '+num(res.ms)+tt(' مللي ث',' ms')+cachedNote;
 if(res.via==='backend')return s.name+t('respondsViaTheBackend_a57fb')+(res.code?' ('+num(res.code)+')':'')+' · '+num(res.ms)+tt(' مللي ث',' ms')+cachedNote;
 return s.name+t('respondsConfirmed_86883')+num(res.ms)+tt(' مللي ث',' ms')+cachedNote;
}


/* ============ recommendations ============ */
function recScore(r){return num(r.votes);}
function recTrendScore(r){var ageH=Math.max(0,(now()-r.createdAt)/3600000);
 return Math.max(0,recScore(r))/Math.pow(ageH+2,1.2);}
function sortedRecs(){
 var list=(ui.recs.list||[]).slice();
 if(ui.recFilter==='top')list.sort(function(a,b){return recScore(b)-recScore(a)||b.createdAt-a.createdAt;});
 else if(ui.recFilter==='trend')list.sort(function(a,b){return recTrendScore(b)-recTrendScore(a)||b.createdAt-a.createdAt;});
 else list.sort(function(a,b){return b.createdAt-a.createdAt;});
 return list;
}
function recColHTML(workId,label){
 var w=work(workId);
 if(!w)return '<div class="rec-col"><div class="lbl">'+esc(label)+'</div>'+
  t('titleNotFound_dbd08');
 return '<div class="rec-col"><div class="lbl">'+label+'</div>'+
  '<button class="cover-btn" data-action="open-work" data-id="'+esc(w.id)+'" aria-label="'+esc(w.title)+'">'+coverHTML(w,false)+'</button>'+
  '<div class="rec-title">'+esc(w.title)+'</div></div>';
}
function recCardHTML(r){
 var my=r.myVote||0;
 var canDelete=r.mine||(AUTH&&AUTH.user&&AUTH.user.role==='admin');
 return '<div class="card rec-card"><div class="rec-cols">'+
  recColHTML(r.from,t('ifYouLikedIt'))+
  '<div class="rec-swap">'+ic('swap')+'</div>'+
  recColHTML(r.to,t('youMayLike'))+'</div>'+
  '<p class="rec-text">'+esc(r.text)+'</p>'+
  '<div class="rec-foot"><span class="rec-author">'+esc(r.author)+
  (r.authorUsername?' <span dir="ltr">@'+esc(r.authorUsername)+'</span>':'')+'</span>'+
  '<span class="rec-votes">'+
   '<button class="vote-btn '+(my===-1?'on':'')+'" data-action="rec-vote" data-id="'+esc(r.id)+t('ariaLabelDownvote_26766')+ic('arrowDown')+'</button>'+
   '<span class="score">'+recScore(r)+'</span>'+
   '<button class="vote-btn '+(my===1?'on':'')+'" data-action="rec-vote" data-id="'+esc(r.id)+t('ariaLabelUpvote_ef69d')+ic('arrowUp')+'</button>'+
  '</span></div>'+
  (canDelete?'<button class="cmt-act danger" data-action="rec-delete" data-id="'+esc(r.id)+'">'+ic('trash','sm')+t('deleteRecommendation_d4834'):'')+
  '</div>';
}
function vRecommendations(){
 fetchRecs();
 var recIds=[];
 (ui.recs.list||[]).forEach(function(r){recIds.push(r.from);recIds.push(r.to);});
 ensureWorks(recIds);
 var filters=[['new',t('latest')],['top',t('highestRated')],['trend',t('trending')]];
 var h=pageHead(t('recommendations'));
 h+='<div class="rec-filters">'+filters.map(function(f){
   var on=ui.recFilter===f[0];
   return '<button class="rec-chip '+(on?'on':'')+'" data-action="rec-filter" data-id="'+esc(f[0])+'" aria-pressed="'+on+'">'+f[1]+(on?' ✓':'')+'</button>';
  }).join('')+'</div>';
 if(ui.recs.state==='nobackend')
  h+=emptyHTML('swap',t('recommendationsNeedTheBackend'),t('realReaderRecommendationsAreStoredIn_f7724'));
 else if(ui.recs.state==='error')
  h+=emptyHTML('swap',t('couldNotLoadRecommendations'),t('theBackendIsNotRespondingMake_251b4'))+
   t('retry_00977');
 else if(ui.recs.state==='loading'&&!ui.recs.list.length)
  h+=skeletonRowsHTML(4);
 else{
  var list=sortedRecs();
  if(!list.length)h+=emptyHTML('swap',t('noRecommendationsYet'),t('beTheFirstToAddA_e8214'));
  else h+=list.map(recCardHTML).join('');
 }
 h+='<div style="height:84px"></div>';
 h+=t('text_86ba7')+ic('plus')+'</button>';
 return h;
}

/* ============ leaderboard ============ */
function fmtHours(h){var hh=Math.floor(h),m=Math.round((h-hh)*60);if(m===60){hh++;m=0;}return hh+t('h_09228')+(m<10?'0':'')+m+t('m');}
function badgeClass(rank){return rank===1?'gold':rank===2?'silver':rank===3?'bronze':'';}
function vLeaderboard(){
 fetchLeaderboard();
 var h=pageHead(t('topReadersRanking'));
 if(ui.leaderboard.state==='nobackend')
  return h+emptyHTML('trophy',t('rankingNeedsTheBackend'),t('readerRankingIsComputedFromReal_f767b'));
 if(ui.leaderboard.state==='error')
  return h+emptyHTML('trophy',t('couldNotLoadTheRanking'),t('theBackendIsNotRespondingMake_251b4'))+
   t('retry_6a6bf');
 if(ui.leaderboard.state==='loading'&&!(ui.leaderboard.list||[]).length)
  return h+skeletonRowsHTML(5);
 var list=readers();
 if(!list.length)
  return h+emptyHTML('trophy',t('noReadersInTheRankingYet'),t('readersWhoCreatedAnAccountAnd_03672'));
 var top=list.slice(0,3);
 var podOrder=top.length===3?[top[1],top[0],top[2]]:top;
 h+='<div class="section-head" style="margin-top:6px"><h2>'+ic('crown')+t('top_8c11c');
 h+='<div class="podium">'+podOrder.map(function(r){
  return '<button class="pod '+(r.rank===1?'first':'')+'" data-action="reader-profile" data-id="'+esc((r.rank-1))+'">'+
   (r.rank===1?'<span class="crown">'+ic('crown')+'</span>':'')+
   avatarHTML(r.name,r.grad,r.rank===1?'lg':'',r.frame,r.img)+
   '<div class="nm">'+esc(r.name)+(r.verified?' <span style="color:#b388ff">'+ic('checkCircle','sm')+'</span>':'')+'</div>'+badgesHTML(r.badges)+'<div class="un">@'+esc(r.username)+'</div>'+
   '<span class="rank-badge '+badgeClass(r.rank)+'">'+esc(r.badge)+'</span>'+
   '<div class="tm">'+fmtHours(r.hours)+t('rank_682e9')+r.rank+'</div></button>';
 }).join('')+'</div>';
 h+='<div class="section-head"><h2>'+ic('trophy')+t('top_4c10e');
 h+=list.slice(0,10).map(lbRow).join('');
 if(list.length>10){
  h+=t('restOfTheRankingUntil_f7fcf')+list.length+'</span></div>';
  h+=list.slice(10).map(lbRow).join('');
 }
 if(!isLoggedIn())
  h+=t('logInToAppearInThe_a52a5');
 return h;
}
function lbRow(r){
 return '<button class="lb-row '+(r.me?'me':'')+'" data-action="reader-profile" data-id="'+esc((r.rank-1))+'">'+
  '<span class="lb-rank r'+r.rank+'">'+r.rank+'</span>'+avatarHTML(r.name,r.grad,'sm',r.frame,r.img)+
  '<span style="flex:1;min-width:0"><span class="lb-name" style="font-weight:900;display:block">'+esc(r.name)+(r.verified?'<span style="color:#b388ff;flex:none">'+ic('checkCircle','sm')+'</span>':'')+(r.me?t('you_bf62a'):'')+badgesHTML(r.badges)+'</span>'+
  '<span class="sub" dir="ltr" style="display:block;text-align:right">@'+esc(r.username)+'</span></span>'+
  '<span style="display:flex;flex-direction:column;align-items:flex-end;flex:none"><span class="rank-badge '+badgeClass(r.rank)+'">'+esc(r.badge)+'</span>'+
  '<span class="lb-time">'+fmtHours(r.hours)+'</span></span></button>';
}

/* ============ profile ============ */
function vEditProfile(){
 var p=S.profile;
 var h=pageHead(t('editProfileDetails'));
 h+='<form id="editProfileForm" novalidate>';
 var cg2=gradAt(PROFILE_GRADS,p.coverGrad);
 h+=t('profilePicture_8ca0e')+
  '<div class="img-picker"><span id="avatarPreview">'+myAvatarHTML('')+'</span>'+
  t('chooseFromDevice_0bbec')+
  '<button type="button" class="btn ghost" id="removeAvatarBtn" data-action="remove-avatar" style="display:'+(hasProfileImage('avatar')?'':'none')+t('removeImage_96e38')+
  '<input type="file" id="avatarFile" accept="image/*">'+
  t('croppedSquareAndCompressedAutomaticallyBefore_cc505')+
  '<div class="swatches" id="avatarSwatches" style="margin-top:8px">'+
  PROFILE_GRADS.map(function(g,i){return '<button type="button" class="swatch '+(p.avatarGrad===i?'on':'')+'" data-action="pick-avatar" data-id="'+esc(i)+'" style="background:'+grad(g)+t('ariaLabelAvatarColor_752b1')+(i+1)+'"></button>';}).join('')+'</div></div>';
 h+=t('coverImage_5a31d')+
  '<div class="img-picker"><span class="img-preview-cover" id="coverPreview" style="background:'+grad(cg2)+'">'+(profileImageSrc('cover')?'<img src="'+esc(profileImageSrc('cover'))+'" alt="'+esc(t('coverImage'))+'" width="300" height="120" loading="lazy" decoding="async">':'')+'</span>'+
  t('chooseFromDevice_bfbd1')+
  '<button type="button" class="btn ghost" id="removeCoverBtn" data-action="remove-cover" style="display:'+(hasProfileImage('cover')?'':'none')+t('removeImage_96e38')+
  '<input type="file" id="coverFile" accept="image/*">'+
  t('croppedWideAndCompressedAutomaticallyBefore_4b1b4')+
  '<div class="swatches" id="coverSwatches" style="margin-top:8px">'+
  PROFILE_GRADS.map(function(g,i){return '<button type="button" class="swatch wide '+(p.coverGrad===i?'on':'')+'" data-action="pick-cover" data-id="'+esc(i)+'" style="background:'+grad(g)+t('ariaLabelCoverGradient_ab46d')+(i+1)+'"></button>';}).join('')+'</div></div>';
 h+=t('displayNameInputIdEpNameValue_ad94b')+esc(p.name)+t('maxlengthNameIsRequired_f39fc');
 h+=t('usernameInputIdEpUserDirLtr_c5ac1')+esc(p.username)+t('maxlengthAutocapitalizeNoneToCharactersLowercase_e8fba');
 h+=t('genderNotSpecifiedOptionValueMale_812a0')+(p.gender==='male'?'selected':'')+t('maleOptionValueFemale_be2b6')+(p.gender==='female'?'selected':'')+t('female_5fa5a');
 h+=t('dateOfBirthInputIdEpBirth_2d342')+esc(p.birth||'')+t('enterAValidDateInThe_035c1');
 h+=t('aboutMe_65d47')+esc(p.bio)+'</textarea><div class="hint"><span id="bioCount">'+p.bio.length+'</span> / 300</div></div>';
 h+=t('saveChanges_23829');
 return h;
}

/* ============ stats ============ */
function vStats(){
 /* المرحلة ب: للمسجّل كل رقم من السيرفر (نبضات موثقة)؛ للضيف
    أرقام جهازه المحلية موسومة بذلك. لا خلط بين المصدرين. */
 var server=isLoggedIn()?ui.serverStats.data:null;
 if(isLoggedIn())fetchMyStats();
 var goal=20;
 var today=server?num(server.todayMinutes):todayReadMin();
 var pct=Math.min(100,Math.round(today/goal*100));
 var week;
 if(server){
  var dayNames=[t('sun'),t('mon'),t('tue'),t('wed'),t('thu'),t('fri'),t('sat')];
  week=[];
  for(var wi=6;wi>=0;wi--){
   var wd=new Date();wd.setHours(12,0,0,0);wd.setDate(wd.getDate()-wi);
   week.push([dayNames[wd.getDay()],
    Math.floor(num((server.weekSeconds||{})[dayKey(wd.getTime())])/60)]);
  }
 }else week=weekActivity();
 var max=Math.max.apply(null,week.map(function(d){return d[1];}).concat([goal]));
 var most=server
  ?Object.keys(server.byWorkMinutes||{}).map(function(id){
     return[id,num(server.byWorkMinutes[id])];})
    .filter(function(x){return x[1]>0;})
    .sort(function(a,b){return b[1]-a[1];}).slice(0,5)
  :mostReadWorks();
 ensureWorks(most.map(function(x){return x[0];}));
 var streak=server?num(server.streak):streakDays();
 var totalMin=server?num(server.readMinutes):totalReadMin();
 var completed=server?num(server.completedChapters):completedChapters();
 var longest=server?num(server.longestSessionMinutes):longestSessionMin();
 var h=pageHead(t('readingStats'));
 if(isLoggedIn()&&!server){
  h+='<div class="sub" style="margin:10px 0">'+esc(
   ui.serverStats.state==='error'?t('statsUnavailable'):t('statsLoading'))+'</div>';
  if(ui.serverStats.state==='error')
   h+='<button class="btn ghost block" data-action="retry-stats">'+
    ic('refresh','sm')+esc(t('retryStats'))+'</button>';
  return h;
 }
 if(!isLoggedIn())
  h+='<div class="sub" style="margin:10px 0;line-height:1.8">'+esc(t('guestLocalStatsNote'))+'</div>';
 if(server)h+=levelProgressHTML(server.level);
 if(!totalMin&&!completed)
  h+=t('noActivityRecordedYetYourStats_7a827');
 h+=t('dailyReadingGoal_394b4')+today+' / '+goal+t('min_0adeb')+
  '<div class="goal-bar" style="margin:13px 0 8px"><i style="width:'+pct+'%"></i></div>'+
  '<div class="sub">'+pct+t('ofYourDailyGoal')+(pct>=100?t('wellDoneGoalComplete_57895'):t('left_1964b')+(goal-today)+t('min_77fa5'))+'</div></div>';
 h+='<div class="card" style="margin-top:14px;display:flex;align-items:center;gap:14px"><span class="set-icon" style="color:#ffb04d;background:#3a2a12">'+ic('flame')+'</span>'+
  t('streak_d6826')+streak+t('days_794e5')+(streak?t('actualConsecutiveReadingDaysKeepGoing'):t('readTodayToStartYourStreak'))+'</div></div></div>';
 h+='<div class="stat-grid">'+
  '<div class="stat-box">'+ic('clock')+'<div class="v"'+(effectiveLang()==='en'?' dir="ltr"':'')+'>'+(effectiveLang()==='en'?fmtHM_en(totalMin):t('hoursMinutesHM',{h:Math.floor(totalMin/60),m:totalMin%60}))+t('totalReadingTime_634d4')+
  '<div class="stat-box">'+ic('book')+'<div class="v">'+completed+t('completedChapters_ae13d')+
  '<div class="stat-box">'+ic('timer')+'<div class="v"'+(effectiveLang()==='en'?' dir="ltr"':'')+'>'+(effectiveLang()==='en'?fmtHM_en(longest):t('hoursMinutesHM',{h:Math.floor(longest/60),m:longest%60}))+t('longestSession_a6d9e');
 h+=t('weeklyActivity_2ad25')+
  (effectiveLang()==='en'?week:week.slice().reverse()).map(function(d,i,arr){var height=Math.max(5,Math.round(d[1]/max*104));
   return '<div class="bar-col"><span class="bv">'+d[1]+t('minDivClassBar_d4e1a')+(((effectiveLang()==='en'&&i===arr.length-1)||(effectiveLang()!=='en'&&i===0))?'today':'')+'" style="height:'+height+'px"></div><span class="bl">'+d[0]+'</span></div>';}).join('')+'</div></div>';
 h+=t('mostReadTitles_37302');
 if(!most.length)
  h+=emptyHTML('book',t('noReadingRecordedYet'),t('titlesYouActuallyReadWillAppear_50e70'));
 else
  h+='<div class="card" style="padding-top:6px;padding-bottom:6px">'+
   most.filter(function(m){return !!work(m[0]);}).map(function(m){var w=work(m[0]);
    return '<div class="row"><button data-action="open-work" data-id="'+esc(w.id)+'" style="padding:0">'+coverHTML(w,false)+'</button>'+
    '<div class="info"><div class="t ltr">'+esc(w.title)+'</div><div class="m">'+esc(sourceNameForWork(w))+'</div></div>'+
    '<b style="color:var(--blue)"'+(effectiveLang()==='en'?' dir="ltr"':'')+'>'+(effectiveLang()==='en'?fmtHM(m[1]):t('hoursMinutesHM',{h:Math.floor(m[1]/60),m:m[1]%60}))+'</b></div>';}).join('')+'</div>';
 h+='<button class="btn block" data-action="share-stats" style="margin-top:18px">'+ic('share','sm')+t('shareReadingSummary_edbff');
 return h;
}

/* ============ settings ============ */
function setRow(icon,title,desc,control){
 return '<div class="set-row"><span class="set-icon">'+ic(icon)+'</span><div class="info"><div class="t">'+esc(title)+'</div>'+(desc?'<div class="m">'+esc(desc)+'</div>':'')+'</div>'+control+'</div>';
}
function syncLineHTML(){
 if(!backendUrl())return t('localGuestModeBackendNotConnected_b2047');
 if(!isLoggedIn())return t('backendConnectedLogInToSync_26682');
 if(ui.syncState==='syncing')return t('syncing_2c4c5');
 if(ui.syncState==='error')return t('lastSyncFailedYourDataIs_47315');
 return t('syncIsOnForYourAccount_05977');
}
function accountSectionHTML(){
 var h=t('accountSync_7346d');
 if(isLoggedIn()){
  h+=t('account_38128')+esc(AUTH.user.email)+'</span></div>'+
   t('username_59308')+esc(AUTH.user.username)+'</span></div>'+
   (AUTH.user.role==='admin'?t('roleAdmin_740b3'):'')+
   syncLineHTML()+
   (AUTH.user.role==='admin'
    ?'<button class="btn block" data-action="nav" data-id="adminCatalog" style="margin-top:14px">'+ic('book','sm')+t('catalogAdminAddTitlesAndChapters_b3438')
    :'')+
   '<button class="btn block" data-action="sync-now" style="margin-top:14px">'+ic('refresh','sm')+t('syncNow_b2537')+
   '<button class="logout-btn" data-action="logout" style="margin-top:12px">'+ic('back','sm')+t('logOut_9e8b6');
 }else{
  h+=t('youAreAGuestFavoritesProgress_ad636')+
   syncLineHTML()+
   '<button class="btn block" data-action="nav" data-id="auth" style="margin-top:14px">'+ic('user','sm')+t('logInCreateAccount_a99d1');
 }
 h+=t('backendURL_f6072')+
  '<input id="backendUrlInput" dir="ltr" style="text-align:left" placeholder="'+tt('الصق رابط الخادم هنا','Paste the server URL here')+'" value="'+esc(backendUrl())+'">'+
  t('accountsSyncServerURLSOURCEBACKEND_6b7ff')+
  t('saveBackendURLAndTestIt_68e59')+
  (ui.backendMsg?'<div class="sync-line">'+esc(ui.backendMsg)+'</div>':'')+
  '</div>';
 return h;
}
function vSettings(){
 fetchLeaderboard();

/* بطاقات اللوحات الفاخرة: معاينة مصغرة (خلفية/بطاقة/زر صارخ) قبل الاختيار،
   والتمرير أو التركيز يعاين الثيم حيًا على الصفحة كلها دون حفظ. */
function luxPalettesHTML(st){
 var cards=[
  ['lux-cream',t('luxCream'),'#f5eddc','#fffaf0','#1a140d','#c2410c','#ffffff'],
  ['lux-navy',t('luxNavy'),'#071633','#0e2a5c','#ffffff','#ff2e7e','#1c0010'],
  ['lux-charcoal',t('luxCharcoal'),'#1b1d21','#262a31','#f0e7d3','#1e6bff','#ffffff']];
 return '<div class="set-row" style="border-bottom:0;padding-bottom:4px"><span class="set-icon">'+ic('palette')+
  '</span><div class="info"><div class="t">'+t('luxPalettes')+'</div><div class="m">'+t('luxPalettesHint')+'</div></div></div>'+
  '<div class="lux-grid">'+cards.map(function(c){
   return '<button class="lux-card '+(st.theme===c[0]?'on':'')+'" data-action="set-theme" data-id="'+c[0]+
    '" data-lux-preview="'+c[0]+'" aria-pressed="'+(st.theme===c[0])+'" aria-label="'+esc(c[1])+
    '" style="background:'+c[2]+';color:'+c[4]+'">'+
    '<span class="lux-swatches"><i style="background:'+c[2]+'"></i><i style="background:'+c[3]+'"></i><i style="background:'+c[5]+'"></i></span>'+
    '<span class="lux-name">'+esc(c[1])+'</span>'+
    '<span class="lux-demo-btn" style="background:'+c[5]+';color:'+c[6]+'">'+t('luxPreviewBtn')+'</span></button>';
  }).join('')+'</div>';
}
 var st=S.settings,p=S.profile;
 var h=pageHead(t('settings'));
 h+='<div class="card"><button class="account-card" data-action="nav" data-id="'+(isLoggedIn()?'profile':'auth')+'">'+
  myAvatarHTML('')+
  '<div style="flex:1;min-width:0"><div style="font-weight:900;font-size:19px">'+esc(isLoggedIn()?p.name:t('guest'))+'</div>'+
  '<div class="sub">'+(effectiveLang()==='en'?fmtHM(totalReadMin()):t('hoursMinutesHM',{h:Math.floor(totalReadMin()/60),m:totalReadMin()%60}))+String(t('reading_ef023')).replace(/\s*·\s*$/,'')+'</div>'+
  '<div class="sub">'+completedChapters()+t('chapterStreak_56b99')+streakDays()+String(t('days_37dcf')).replace(/<[^>]+>/g,'')+'</div></div>'+ic('chevL')+'</button>'+
  '<button class="btn block" data-action="nav" data-id="leaderboard" style="margin-top:14px">'+ic('trophy','sm')+t('topRankedYourRank_2c678')+(myRank()?'#'+myRank():'—')+'</button></div>';
 h+=accountSectionHTML();
 h+=t('appearanceAndDesign_688a5')+
  setRow('palette',t('appColors'),t('trueBlackSavesBatteryOnAMOLED'),
   '<select class="sel" data-setting="theme">'+[['amoled',t('trueBlackAMOLED')],['gray',t('darkGray')],['navy',t('midnightBlue')],['violet',t('midnightViolet')],['forest',t('midnightGreen')],['warm',t('warmBrown')],['light',t('cleanLight')],['lux-cream',t('luxCream')],['lux-navy',t('luxNavy')],['lux-charcoal',t('luxCharcoal')]].map(function(tabItem){return '<option value="'+tabItem[0]+'" '+(st.theme===tabItem[0]?'selected':'')+'>'+tabItem[1]+'</option>';}).join('')+'</select>')+
  '<div class="theme-preview">'+[['amoled','#000'],['gray','#111418'],['navy','#050b16'],['violet','#0d0716'],['forest','#04120c'],['warm','#140d08'],['light','#f4f6f9']].map(function(tabItem){return '<button class="theme-dot '+(st.theme===tabItem[0]?'on':'')+'" data-action="set-theme" data-id="'+esc(tabItem[0])+'" style="background:'+tabItem[1]+t('ariaLabelTheme_15e9f')+tabItem[0]+'"></button>';}).join('')+'</div>'+
  luxPalettesHTML(st)+
  '<div class="set-row" style="border-bottom:0;padding-bottom:4px"><span class="set-icon">'+ic('palette')+t('accentColorColorOfButtonsSwitches_33e1a')+
  '<div class="accent-row">'+Object.keys(ACCENTS).map(function(k){return '<button class="accent-dot '+(st.accent===k?'on':'')+'" data-action="set-accent" data-id="'+esc(k)+'" style="background:'+ACCENTS[k][0]+t('ariaLabelColor_1875f')+k+'"></button>';}).join('')+
  '<label class="accent-custom"><input type="color" id="accentCustom" value="'+esc(st.accentCustom||'#63b3f7')+t('customColor_90516')+
  setRow('moon',t('darkMode'),t('thisThemeIsDesignedForNight_3725d'),switchHTML(st.night,'toggle-setting','data-id="night"',t('darkMode')))+
  setRow('font',t('fonts'),t('appInterfaceFont'),
   '<select class="sel" data-setting="font"><option value="plex" '+(st.font==='plex'?'selected':'')+'>IBM Plex Arabic</option><option value="cairo" '+(st.font==='cairo'?'selected':'')+t('classicArabicFontOptionValueSystem_9bd6b')+(st.font==='system'?'selected':'')+t('systemFont_c1bb1'))+
  '<div class="set-row"><span class="set-icon">'+ic('grid')+t('coverGridColumnsAreAddedAutomatically_44d7c')+
  '<div class="seg" style="margin:4px 0 12px"><button class="'+(st.cols===2?'on':'')+'" data-action="set-cols" data-id="2">'+(st.cols===2?'✓ ':'')+t('twoColumnsButtonClass_c03b2')+(st.cols===3?'on':'')+'" data-action="set-cols" data-id="3">'+(st.cols===3?'✓ ':'')+t('columns_331da')+
  '</div>';
 h+='<div class="card" style="margin-top:14px">'+
  setRow('globe',t('appLanguage'),t('setTheAppInterfaceLanguage'),
   '<select class="sel" data-setting="lang"><option value="device" '+(st.lang==='device'?'selected':'')+t('followDeviceLanguageOptionValueAr_1600d')+(st.lang==='ar'?'selected':'')+t('arabicOptionValueEn_4903d')+(st.lang==='en'?'selected':'')+'>English</option></select>')+'</div>';
 h+=t('readerSettings_29302')+
  setRow('book',t('defaultReadingMode'),'',
   '<select class="sel" data-setting="readerMode"><option value="vertical" '+(st.readerMode==='vertical'?'selected':'')+t('continuousVerticalScrollOptionValuePaged_5edac')+(st.readerMode==='paged'?'selected':'')+t('pageByPageOptionValueHorizontal_39495')+(st.readerMode==='horizontal'?'selected':'')+t('horizontalScroll_0353a'))+
  setRow('swap',t('pageTurningDirection'),t('swipeTapTheScreenEdgesOr_ce829'),
   '<select class="sel" data-setting="readDir"><option value="rtl" '+(st.readDir!=='ltr'?'selected':'')+t('rightToLeftMangaOptionValue_94ca6')+(st.readDir==='ltr'?'selected':'')+t('leftToRight_3bf03'))+
  setRow('history',t('continueReadingOnTheHomePage'),t('showTheContinueReadingCardAt_63d20'),switchHTML(st.continueHome,'toggle-setting','data-id="continueHome"',t('continueReadingOnTheHomePage')))+
  setRow('pip',t('pictureInPictureModeInThe_c47ff'),'',switchHTML(st.pip,'toggle-setting','data-id="pip"',t('pictureInPictureModeInThe_c47ff')))+
  setRow('play',t('autoScrollInsideThePictureIn_7551c'),'',switchHTML(st.pipAuto,'toggle-setting','data-id="pipAuto"',t('autoScrollInsideThePictureIn_7551c')))+
  '</div>';
 h+=t('alertsAndNotifications_c952f')+
  setRow('bell',t('enableNewChapterNotifications'),t('getInstantAlertsWhenNewChapters_cf4d8'),switchHTML(st.notifChapters,'toggle-setting','data-id="notifChapters"',t('enableNewChapterNotifications')))+
  setRow('message',t('interactionsNotifications'),t('interactionsNotificationsSub'),switchHTML(st.notifInteractions!==false,'toggle-setting','data-id="notifInteractions"',t('interactionsNotifications')))+
  '<div class="set-row"><span class="set-icon">'+ic('bell')+t('pushNotifications_b10de')+esc(pushStatusText())+'</div></div>'+pushButtonHTML()+'</div>'+
  '<button class="set-row" data-action="check-chapters-now" style="width:100%;text-align:right"><span class="set-icon">'+ic('refresh')+t('checkForNewChaptersNowChecked_bee9b')+ic('chevL')+'</button>'+
  '<button class="set-row" data-action="nav" data-id="notifications" style="width:100%;text-align:right"><span class="set-icon">'+ic('bell')+t('viewAlertAndNotificationHistory_555ef')+ic('chevL')+'</button>'+
  '</div>';
 h+=t('appOnThisDevice_9244d')+appSectionHTML()+'</div>';
 h+=t('contentAndStorage_8d030')+
  '<button class="set-row" data-action="nav" data-id="sources" style="width:100%;text-align:right"><span class="set-icon">'+ic('globe')+t('sourcesAndExtensions_1a57f')+activeSources()+t('activeSourcesOf_cceb2')+S.sources.length+'</div></div>'+ic('chevL')+'</button>'+
  '<button class="set-row" data-action="nav" data-id="stats" style="width:100%;text-align:right"><span class="set-icon">'+ic('chart')+t('readingStatsDailyGoalStreakAnd_b786d')+ic('chevL')+'</button>'+
  '<button class="set-row" data-action="nav" data-id="storage" style="width:100%;text-align:right"><span class="set-icon">'+ic('database')+t('storage_93ae5')+S.downloads.length+t('downloadedChapter_42b31')+ic('chevL')+'</button>'+
  '</div>';
 if(typeof plusSettingsHTML==='function')h+=plusSettingsHTML();
 if(typeof legalSettingsHTML==='function')h+=legalSettingsHTML();
 return h;
}

/* ============ downloads / storage / notifications / updates ============ */
function fmtBytes(bytes){
 if(bytes==null||!isFinite(bytes))return t('unknown');
 var ar=typeof effectiveLang==='function'&&effectiveLang()!=='en';
 if(bytes<1024)return Math.round(bytes)+(ar?' بايت':' B');
 if(bytes<1024*1024)return (bytes/1024).toFixed(1)+(ar?' كيلوبايت':' KB');
 if(bytes<1024*1024*1024)return (bytes/1048576).toFixed(2)+(ar?' ميغابايت':' MB');
 return (bytes/1073741824).toFixed(2)+(ar?' غيغابايت':' GB');
}
function textBytes(str){
 try{return new Blob([str||'']).size;}
 catch(e){return (str||'').length*2;}
}
function localStorageBytes(key){
 try{var v=localStorage.getItem(key);return v==null?0:textBytes(key)+textBytes(v);}
 catch(e){return 0;}
}
function downloadsSizeInfo(){
 var known=0,legacy=0,complete=0,partial=0;
 S.downloads.forEach(function(d){
  if(d.status==='legacy'||typeof d.sizeBytes!=='number'||
     !isFinite(d.sizeBytes))legacy++;
  else{
   known+=d.sizeBytes;
   if(d.status==='partial')partial++;else complete++;
  }
 });
 return{known:known,legacy:legacy,unknown:legacy,
  complete:complete,partial:partial};
}
function downloadsSizeText(){
 var info=downloadsSizeInfo();
 if(!S.downloads.length)return t('noDownloadedChapters');
 var parts=[t('totalSize_806d8')+fmtBytes(info.known)];
 if(info.partial)parts.push(info.partial+t('incompleteDownload_21228'));
 if(info.legacy)
  parts.push(info.legacy+t('oldDownloadsWithNoStoredPages_282d8'));
 return parts.join(' · ');
}
function vDownloads(){
 ensureWorks((S.downloads||[]).map(function(d){return d.workId;})
  .concat((S.deviceExports||[]).map(function(d){return d.workId;})));
 /* التخزين عندي: المحفوظة أولًا، والتصدير ثانوي، في
    downloadsPageHTML بوحدة 95-plus */
 if(typeof downloadsPageHTML==='function')return downloadsPageHTML();
 return pageHead(t('downloads'));
}
function storageSnapshot(){
 var dl=downloadsSizeInfo();
 return{
  downloadsKnown:dl.known,downloadsUnknown:dl.unknown,
  appBytes:localStorageBytes(LS_KEY),
  sourceCacheBytes:localStorageBytes('regressor_source_cache_v1'),
  fallbackImgBytes:localStorageBytes(PROFILE_IMG_FALLBACK_KEY)
 };
}
function updateStorageAsync(){
 var estEl=$('#storageEstimate'),imgEl=$('#storageProfileImages'),
     totalEl=$('#storageKnownTotal'),barEl=$('#storageBar'),noteEl=$('#storageQuotaNote');
 var snap=storageSnapshot();
 profileImagesBytes().then(function(imgBytes){
  if(imgEl)imgEl.textContent=fmtBytes(imgBytes);
  var known=snap.downloadsKnown+snap.appBytes+snap.sourceCacheBytes+snap.fallbackImgBytes+imgBytes;
  if(totalEl)totalEl.textContent=fmtBytes(known)+(snap.downloadsUnknown?t('oldDownloadsWithNoPages_0d602'):'');
  if(navigator.storage&&navigator.storage.estimate){
   return navigator.storage.estimate().then(function(est){
    if(estEl)estEl.textContent=fmtBytes(est.usage)+(est.quota?t('from_5b41f')+fmtBytes(est.quota):'');
    if(barEl&&est.quota)barEl.style.width=Math.min(100,est.usage/est.quota*100)+'%';
    if(noteEl)noteEl.textContent=est.quota
     ?t('browserEstimateOfThisSiteS_dab53')
     :t('browserEstimateOfThisSiteS_f99f0');
   });
  }
  if(estEl)estEl.textContent=t('notAvailableInThisBrowser');
  if(noteEl)noteEl.textContent=t('theTotalAboveIsCalculatedFrom_a2f8d');
 }).catch(function(){
  if(imgEl)imgEl.textContent=t('unknown');
  if(estEl)estEl.textContent=t('unavailable');
 });
}
function vStorage(){
 var snap=storageSnapshot();
 var cacheBytes=snap.sourceCacheBytes;
 var known=snap.downloadsKnown+snap.appBytes+snap.sourceCacheBytes+snap.fallbackImgBytes;
 var h=pageHead(t('storage'))+'<div class="sub" style="line-height:1.8;margin-bottom:12px">'+tt('يُحفظ على جهازك — لا يُرفع إلى الخادم','Saved on your device — not uploaded to the server')+'</div>';
 h+=t('knownSpaceActuallyUsed_9100f')+esc(fmtBytes(known))+'</span></div>'+
  '<div class="progress" style="height:12px;margin:13px 0 8px"><i id="storageBar" style="width:0%"></i></div>'+
  t('calculatingBrowserEstimate_fbfbc')+
  t('browserEstimateForThisSiteCalculating_609ab');
 h+='<div class="card" style="margin-top:14px;padding-top:6px;padding-bottom:6px">'+
  t('downloadedChapters_17958')+S.downloads.length+')</span><span class="v">'+esc(downloadsSizeText())+'</span></div>'+
  t('profileImagesIndexedDBCalculating_bcb5e')+
  t('sourceCheckCache_39366')+esc(fmtBytes(cacheBytes))+'</span></div>'+
  t('appDataAndHistory_f0ce2')+esc(fmtBytes(snap.appBytes))+'</span></div></div>';
 h+='<button class="btn ghost block" data-action="clear-cache" style="margin-top:16px" '+(cacheBytes===0?'disabled':'')+'>'+ic('trash','sm')+(cacheBytes===0?t('sourceCheckCacheIsEmpty'):t('clearSourceCheckCache'))+'</button>';
 if(S.downloads.length)h+=t('deleteAllDownloads_3e2eb');
 if(typeof plusStorageHTML==='function')h+=plusStorageHTML();
 setTimeout(updateStorageAsync,0);
 return h;
}
function vUpdates(){
 var list=catalogList('home');
 fetchCatalogList('home',{sort:'updated',limit:24});
 var h=pageHead(t('updates'));
 h+=t('latestTitlesAndChaptersFromThe_94508');
 if(list.items.length){
  h+='<div>'+list.items.map(function(w){
   return '<div class="row"><button data-action="open-work" data-id="'+esc(w.id)+'" style="padding:0">'+coverHTML(w,false)+'</button>'+
    '<button class="info" data-action="open-work" data-id="'+esc(w.id)+'" style="text-align:right;padding:0"><div class="t ltr">'+esc(w.title)+'</div><div class="m">'+esc(sourceNameForWork(w))+(w.updated?' · '+esc(w.updated):'')+'</div></button>'+
    (w.latestChapter?t('chapter_35a26')+w.latestChapter+'</span>':t('noChaptersYet_68f35'))+'</div>';
  }).join('')+'</div>';
  h+=catalogLoadMoreHTML(list,'home');
 }else{
  h+=catalogStateHTML(list,t('noUpdatesYet'),
   t('theCatalogIsEmptyYetUpdates_f1da6'));
 }
 return h;
}

