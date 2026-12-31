/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ home ============ */
function popularWorks(){
 return catalogList('home').items.slice(0,6);
}
function slideHTML(){
 var pop=popularWorks();if(!pop.length)return'';
 var w=pop[ui.carousel%pop.length];
 return '<button class="slide" style="--slidebg:'+grad(w.c)+';width:100%;text-align:right" data-action="open-work" data-id="'+esc(w.id)+'">'+
   coverHTML(w,false)+
   '<div class="slide-info"><span class="pop-badge">'+ic('flame','sm')+t('fromTheSiteCatalog_62fb6')+
   '<div class="slide-rank">#'+(ui.carousel%pop.length+1)+'</div>'+
   '<div class="slide-title">'+esc(w.title)+'</div>'+
   '<div class="sub" style="margin-top:6px">'+esc(sourceNameForWork(w))+
   (w.chapters?t('chapter_2d506')+num(w.latestChapter||w.chapters):'')+
   ' · '+esc(statusLabel(w))+'</div></div></button>';
}
function dotsHTML(){
 var pop=popularWorks();
 return pop.map(function(_,i){return '<button class="'+(i===ui.carousel%pop.length?'on':'')+'" data-action="carousel" data-id="'+esc(i)+t('ariaLabelSlice_4ab97')+(i+1)+'"></button>';}).join('');
}
function updateCarousel(){
 var box=$('#carouselBox'),dots=$('#carouselDots');
 if(box)box.innerHTML=slideHTML();
 if(dots)dots.innerHTML=dotsHTML();
}
function vHome(){
 var list=catalogList('home');
 fetchCatalogList('home',{sort:'updated',limit:24});
 var unread=unreadCount();
 var h='<div class="topbar">'+
  t('text_6e93b')+ic('menu')+'</button>'+
  '<div class="logo"><img class="logo-img" src="assets/musashi-logo.jpg" alt="'+esc(t('musashiLogoAlt'))+'" width="42" height="42">Musashi</div><div class="spacer"></div>'+
  t('text_590f7')+ic('bell')+(unread?'<span class="dot"></span>':'')+'</button>'+
  t('text_eda32')+ic('heart')+'</button>'+
  t('text_1601a')+ic('search')+'</button>'+
  t('text_ccb58')+ic('refresh')+'</button></div>';
 h+=installBannerHTML();
 var pinnedBlock=(typeof homePinnedBlockHTML==='function')?homePinnedBlockHTML():'';
 if(pinnedBlock){h+=pinnedBlock;return h;}
 if(list.items.length){
  h+='<div class="carousel" id="carouselBox">'+slideHTML()+'</div>';
  h+='<div class="dots" id="carouselDots">'+dotsHTML()+'</div>';
 }
 /* continue reading */
 var lastId=null,lastAt=0;
 for(var id in S.progress){if(S.progress[id].at>lastAt){lastAt=S.progress[id].at;lastId=id;}}
 var cw=lastId?work(lastId):null;
 if(lastId&&!cw)ensureWorks([lastId]);
 if(S.settings.continueHome&&!S.continueDismissed&&cw){
  var pr=S.progress[lastId];
  var pct=pr.pages?Math.round(pr.page/pr.pages*100):0;
  h+=t('text_3aacb')+ic('x','sm')+'</button>'+
   '<button data-action="open-work" data-id="'+esc(cw.id)+'" style="padding:0">'+coverHTML(cw,false)+'</button>'+
   t('continueReading_42ef6')+esc(cw.title)+'</div>'+
   '<div class="sub">'+tt('الفصل ','Chapter ')+pr.chapter+'</div><div class="progress"><i style="width:'+pct+'%"></i></div>'+
   t('page_52175')+pr.page+t('from_5b41f')+pr.pages+' ('+pct+t('text_d17c2')+
   '<button class="play-btn" data-action="read" data-id="'+esc(cw.id)+'" data-ch="'+esc(pr.chapter)+t('ariaLabelPlay_e1a5d')+ic('play')+'</button></div>';
 }
 if((S.favorites||[]).length){
  ensureWorks(S.favorites);
  var homeFavs=validWorks(S.favorites).slice(0,6);
  if(homeFavs.length){
   h+='<div class="section-head"><h2>'+ic('heart')+t('favorites')+'</h2>'+
    '<button class="btn ghost sm" data-action="nav" data-id="library">'+t('library')+'</button></div>';
   h+='<div class="grid">'+homeFavs.map(workCard).join('')+'</div>';
  }
 }
 h+='<div class="section-head"><h2>'+ic('zap')+t('latestUpdates_72b27')+list.total+t('title_52bcf');
 if(list.items.length){
  h+='<div class="grid">'+list.items.map(workCard).join('')+'</div>';
  h+=catalogLoadMoreHTML(list,'home');
 }else{
  h+=catalogStateHTML(list,t('theCatalogIsEmptyYet'),
   t('theSiteOwnerHasNotAdded_f4f9a'));
 }
 return h;
}
function startCarousel(){
 if(timers.carousel)clearInterval(timers.carousel);
 if(prefersReducedMotion())return; /* لا تقدّم تلقائي مع تقليل الحركة */
 timers.carousel=setInterval(function(){
  if(view!=='home'||!popularWorks().length){clearInterval(timers.carousel);return;}
  ui.carousel=(ui.carousel+1)%popularWorks().length;updateCarousel();
 },5000);
}

/* ============ search ============ */
function workSourceId(w){
 if(!w)return null;
 if(w.source==='mangadex'||w.source==='owner'||w.source==='catalog')return w.source;
 return 'catalog';
}
function enabledSourceIds(){return S.sources.filter(function(s){return s.enabled;}).map(function(s){return s.id;});}
function enabledSourceNames(){return S.sources.filter(function(s){return s.enabled;}).map(function(s){return s.name;});}
function sourceNameForWork(w){
 if(w&&w.source==='mangadex')return t('mangaDexOfficial');
 if(w&&w.source==='owner')return t('ownerSource');
 if(w&&w.source==='catalog')return t('siteCatalog');
 return (w&&w.sourceName)||t('siteCatalog');
}
var DEFAULT_SOURCE_NAMES={lek:'مانجا ليك',asq:'مانجا العاشق'};
function sourceDisplayName(src){
 if(!src)return '';
 if(DEFAULT_SOURCE_NAMES[src.id]&&src.name===DEFAULT_SOURCE_NAMES[src.id])
  return src.id==='lek'?t('mangaLek'):t('mangaAlAshiq');
 return src.name;
}
function sourceApiLabel(src){
 if(src&&src.apiLabelKey)return t(src.apiLabelKey);
 return (src&&src.apiLabel)||t('statusAPINotCheckedYet');
}
function sourceApiDetail(src){
 if(src&&src.apiDetailKey)return t(src.apiDetailKey);
 return (src&&src.apiDetail)||'';
}
function fmtApiChecked(src){
 var v=src&&src.apiChecked;
 if(!v)return '—';
 var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
 if(!m)return v;
 var months=[t('january'),t('february'),t('march'),t('april'),t('may'),t('june'),t('july'),t('august'),t('september'),t('october'),t('november'),t('december')];
 return Number(m[3])+' '+months[Number(m[2])-1]+' '+m[1];
}
function workSourceEnabled(w){
 return !!w&&(w.source==='catalog'||w.source==='mangadex'||w.source==='owner'||!w.source);
}
function searchFiltersActive(){
 return !!(ui.searchGenre||ui.searchStatus||ui.searchYear||
  (ui.searchSort&&ui.searchSort!=='updated'));
}
function applyLocalSearchFilters(works){
 var out=works.filter(function(w){
  if(ui.searchGenre&&!w.genres.some(function(g){
   return normalizeArabicSearch(g)===normalizeArabicSearch(ui.searchGenre);}))
   return false;
  if(ui.searchStatus&&w.status!==ui.searchStatus)return false;
  if(ui.searchYear&&String(w.year||'')!==String(ui.searchYear))return false;
  return true;
 });
 var sort=ui.searchSort||'updated';
 out.sort(function(a,b){
  if(sort==='title')return normalizeArabicSearch(a.title)
   .localeCompare(normalizeArabicSearch(b.title));
  if(sort==='newest')return (b.createdAt||0)-(a.createdAt||0);
  if(sort==='oldest')return (a.createdAt||0)-(b.createdAt||0);
  if(sort==='chapters')return (b.chapters||0)-(a.chapters||0);
  return (b.updatedAt||0)-(a.updatedAt||0);
 });
 return out;
}
function searchDownloadedResults(){
 var dl={};S.downloads.forEach(function(d){dl[d.workId]=1;});
 ensureWorks(Object.keys(dl));
 var q=ui.searchQ.trim();
 return applyLocalSearchFilters(validWorks(Object.keys(dl)).filter(function(w){
  return arabicSearchMatch([w.title,w.author||''].concat(w.genres).join(' '),q);
 }));
}
function searchResultsHTML(){
 var chip=ui.searchChip;
 if(!ui.searchQ.trim()&&chip==='all'&&!searchFiltersActive())return'';
 if(chip==='downloaded'){
  var dlList=searchDownloadedResults();
  if(!dlList.length)
   return emptyHTML('search',t('noResults'),t('noDownloadedTitlesMatchYourSearch'));
  return t('results_a7a76')+dlList.length+t('title_6eaf8')+dlList.map(workCard).join('')+'</div>';
 }
 if(chip!=='all'&&chip!=='catalog'&&chip!=='mangadex'&&chip!=='owner'){
  var src=S.sources.filter(function(s){return s.id===chip;})[0];
  return emptyHTML('globe',t('noTitlesFromThisSourceYet'),
   t('contentFrom_86d1a')+(src?sourceDisplayName(src):t('thisSource'))+t('isNotConnectedContentIsOnly_eedc1'));
 }
 var list=catalogList('search');
 fetchCatalogList('search',{q:ui.searchQ.trim(),genre:ui.searchGenre,
  status:ui.searchStatus,year:ui.searchYear,sort:ui.searchSort||'updated',
  limit:24,source:chip==='all'?'all':chip});
 if(list.state==='error'&&list.error&&(list.error.status===503||list.error.error==='source_key_missing'||list.error.error==='mangadex_disabled')){
  return emptyHTML('globe',t('sourceUnavailable'),
   (list.error.detail||list.error.message||t('sourceUnavailableDetail')));
 }
 if(list.items.length){
  var note='';
  if(chip==='all'&&list.unavailable&&list.unavailable.length){
   note='<div class="catalog-state">'+esc(t('someSourcesUnavailable'))+'</div>';
  }
  return note+t('results_a7a76')+list.total+t('title_52bcf')+
   '<div class="grid">'+list.items.map(workCard).join('')+'</div>'+
   catalogLoadMoreHTML(list,'search');
 }
 if(list.state==='ok'){
  if(chip==='mangadex'||chip==='owner'){
   var st=(list.sources||[]).filter(function(s){return s.id===chip;})[0];
   if(st&&!st.available)
    return emptyHTML('globe',t('sourceUnavailable'),st.unavailableDetail||t('sourceUnavailableDetail'));
  }
  return emptyHTML('search',t('noResults'),t('tryAnotherWordOrGenre'));
 }
 return catalogStateHTML(list,t('noResults'),t('theCatalogIsEmptyYet'));
}
function searchFiltersHTML(){
 fetchCatalogGenres();
 var genreNames=CATALOG_GENRES.list.map(function(g){return g.genre;});
 catalogWorks().forEach(function(w){w.genres.forEach(function(g){
  if(genreNames.indexOf(g)<0)genreNames.push(g);});});
 if(ui.searchGenre&&genreNames.indexOf(ui.searchGenre)<0)
  genreNames.push(ui.searchGenre);
 var years={};
 catalogWorks().forEach(function(w){if(w.year)years[w.year]=1;});
 if(ui.searchYear)years[ui.searchYear]=1;
 var yearList=Object.keys(years).sort(function(a,b){return b-a;});
 var statuses=[['',t('allStatuses')],['ongoing',t('ongoing')],['completed',t('completed')],
  ['hiatus',t('onHiatus')],['cancelled',t('cancelled')]];
 var sorts=[['updated',t('recentlyUpdated')],['newest',t('newestAdded')],
  ['oldest',t('oldestAdded')],['title',t('titleAZ')],['chapters',t('mostChapters')]];
 function opts(list,current){
  return list.map(function(o){
   return '<option value="'+esc(o[0])+'"'+(String(current)===String(o[0])?' selected':'')+'>'+esc(o[1])+'</option>';
  }).join('');
 }
 var h=t('text_bf6ed');
 h+=t('genres_073ef')+
  opts([['',t('allGenres')]].concat(genreNames.map(function(g){return[g,g];})),
   ui.searchGenre)+'</select></label>';
 h+=t('status_600da')+
  opts(statuses,ui.searchStatus)+'</select></label>';
 h+=t('year_64cda')+
  opts([['',t('allYears')]].concat(yearList.map(function(y){return[y,y];})),
   ui.searchYear)+'</select></label>';
 h+=t('sortResults_20ee3')+
  opts(sorts,ui.searchSort)+'</select></label>';
 h+='</div>';
 if(searchFiltersActive())
  h+=t('clearFilters_63413');
 return h;
}
function vSearch(){
 var chips=[['all',t('allSources')],['catalog',t('siteCatalog')],
  ['mangadex',t('mangaDexOfficial')],['owner',t('ownerSource')],
  ['downloaded',t('downloadedLibrary')]]
  .concat(S.sources.filter(function(s){return s.enabled;}).map(function(s){return[s.id,sourceDisplayName(s)];}));
 var h=pageHead(t('searchTheCatalog'));
 h+='<form id="searchForm"><div class="searchbox">'+ic('search')+t('searchTheCatalogInputIdSearchInput_fba52')+esc(ui.searchQ)+'" autocomplete="off" enterkeyhint="search"></div></form>';
 h+=t('text_bac7f')+chips.map(function(c){
   return '<button class="chip '+(ui.searchChip===c[0]?'on':'')+'" data-action="search-chip" data-id="'+esc(c[0])+'" aria-pressed="'+(ui.searchChip===c[0])+'">'+(ui.searchChip===c[0]?ic('check','sm'):'')+(c[0]==='downloaded'?ic('folder','sm'):'')+esc(c[1])+'</button>';}).join('')+'</div>';
 h+=searchFiltersHTML();
 h+='<div id="searchResults">'+searchResultsHTML()+'</div>';
 if(!ui.searchQ.trim()&&ui.searchChip==='all'&&!searchFiltersActive()){
  h+=t('recentSearches_ddcea')+(S.searchHistory.length?t('clearHistory_531a1'):'')+'</div>';
  if(!S.searchHistory.length)h+=emptyHTML('history',t('noSearchHistoryYet'),t('searchForATitleAndYour_d6301'));
  else h+='<div>'+S.searchHistory.map(function(q,i){
   return '<div class="row"><button class="info" data-action="search-again" data-id="'+esc(q)+'" style="text-align:right;display:flex;align-items:center;gap:12px;padding:0">'+ic('history')+'<span class="t" dir="auto">'+esc(q)+'</span></button>'+
   '<button class="icon-btn" data-action="del-search-history" data-id="'+esc(i)+t('ariaLabelDelete_82ea7')+ic('x')+'</button></div>';}).join('')+'</div>';
  h+='</div>';
 }
 return h;
}
function submitSearch(q){
 q=q.trim();if(!q)return;
 var lower=normalizeArabicSearch(q);
 S.searchHistory=S.searchHistory.filter(function(h){var hl=normalizeArabicSearch(h);return !(lower.indexOf(hl)===0||hl.indexOf(lower)===0);});
 S.searchHistory.unshift(q);S.searchHistory=S.searchHistory.slice(0,12);save();
}

/* ============ library ============ */
function vLibrary(){
 var h=t('text_44891')+ic('back')+t('library_2474d')+
  t('text_1601a')+ic('search')+'</button>'+
  (ui.libTab==='history'&&S.history.length?t('text_bb639')+ic('trash')+'</button>':'')+'</div>';
 var tabs=[['favorites',t('favorites'),'heart',S.favorites.length],['lists',t('lists'),'bookmark',S.lists.length],['history',t('history'),'history',S.history.length]];
 h+=t('text_929c2')+tabs.map(function(tabItem){return '<button role="tab" aria-selected="'+(ui.libTab===tabItem[0])+'" class="'+(ui.libTab===tabItem[0]?'on':'')+'" data-action="lib-tab" data-id="'+esc(tabItem[0])+'">'+ic(tabItem[2],'sm')+tabItem[1]+' ('+tabItem[3]+')</button>';}).join('')+'</div>';
 if(ui.libTab==='favorites'){
  ensureWorks(S.favorites);
  var favs=validWorks(S.favorites);
  var missingFavs=S.favorites.filter(function(id){return !work(id);});
  if(!S.favorites.length)h+=emptyHTML('heart',t('favoritesAreEmpty'),t('tapTheHeartOnAnyTitle_49ec5'));
  else if(!favs.length&&backendUrl()&&missingFavs.some(function(id){return !CATALOG_MISSING[id];}))
   h+='<div style="margin-top:16px">'+skeletonGridHTML(4)+'</div>';
  else{
   if(favs.length)h+='<div class="grid" style="margin-top:16px">'+favs.map(workCard).join('')+'</div>';
   missingFavs.forEach(function(id){
    h+=t('titleUnavailableInTheCatalog_b4400')+
     t('itMayHaveBeenRemovedFrom_7af84')+
     '<button class="icon-btn" data-action="toggle-fav" data-id="'+esc(id)+t('ariaLabelRemoveFromFavoritesStyle_d4e0b')+ic('trash')+'</button></div>';
   });
  }
 }else if(ui.libTab==='lists'){
  h+=listsHTML();
 }else{
  ensureWorks(S.history.map(function(en){return en.workId;}));
  if(!S.history.length)h+=emptyHTML('history',t('historyIsEmpty'),t('titlesYouReReadingWillAppear_e217e'));
  else if(backendUrl()&&S.history.some(function(en){
    return !work(en.workId)&&!CATALOG_MISSING[en.workId];})&&
   !S.history.some(function(en){return work(en.workId);}))
   h+='<div style="margin-top:16px">'+skeletonRowsHTML(4)+'</div>';
  else{
   var groups={},order=[];
   S.history.slice().sort(function(a,b){return b.at-a.at;}).forEach(function(en){
     var lbl=dayLabel(en.at);if(!groups[lbl]){groups[lbl]=[];order.push(lbl);}groups[lbl].push(en);});
   order.forEach(function(lbl){
    h+='<div class="group-label">'+esc(lbl)+'</div>';
    groups[lbl].forEach(function(en){
     var w=work(en.workId);var idx=S.history.indexOf(en);
     if(!w){
      h+=t('titleUnavailableInTheCatalog_b4400')+
       t('chapter_c1f71')+en.chapter+' - '+fmtTime(en.at)+'</span></span>'+
       '<button class="icon-btn" data-action="del-history" data-id="'+esc(idx)+t('ariaLabelDelete_82ea7')+ic('trash')+'</button></div>';
      return;
     }
     h+='<div class="row"><button data-action="open-work" data-id="'+esc(w.id)+'" style="padding:0">'+coverHTML(w,false)+'</button>'+
      '<button class="info" data-action="read" data-id="'+esc(w.id)+'" data-ch="'+esc(en.chapter)+'" style="text-align:right;padding:0"><div class="t ltr">'+esc(w.title)+t('chapter_4e865')+en.chapter+' - '+fmtTime(en.at)+'</div></button>'+
      '<button class="icon-btn" data-action="add-to-list" data-id="'+esc(w.id)+t('ariaLabelAddToList_feac2')+ic('bookmarkPlus')+'</button>'+
      '<button class="icon-btn" data-action="del-history" data-id="'+esc(idx)+t('ariaLabelDelete_82ea7')+ic('trash')+'</button></div>';
    });
   });
  }
 }
 return h;
}
function listsHTML(){
 var allItems=[];
 S.lists.forEach(function(l){allItems=allItems.concat(l.items||[]);});
 ensureWorks(allItems);
 var h='<div style="margin:16px 0"><button class="btn block" data-action="create-list">'+ic('plus','sm')+t('createANewList_12c96');
 if(!S.lists.length)return h+emptyHTML('list',t('noLists'),t('createYourFirstListToOrganize_90e06'));
 h+=S.lists.map(function(l){
  var covers=validWorks(l.items).slice(0,3).map(function(w){return '<div style="width:44px;flex:none">'+coverHTML(w,false)+'</div>';}).join('');
  return '<div class="card" style="margin-bottom:12px;display:flex;align-items:center;gap:13px">'+
   '<button class="info" data-action="open-list" data-id="'+esc(l.id)+'" style="flex:1;text-align:right;padding:0;min-width:0"><div style="font-weight:900;font-size:17px">'+esc(l.name)+'</div><div class="sub">'+l.items.length+t('title_4b65f')+
   '<div style="display:flex;gap:6px">'+covers+'</div>'+
   '<button class="icon-btn" data-action="del-list" data-id="'+esc(l.id)+t('ariaLabelDeleteListStyleColor_b5b54')+ic('trash')+'</button></div>';
 }).join('');
 return h;
}
function vLists(){return pageHead(t('customLists'))+listsHTML();}

