/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ notifications: server (account) + local (guest) ============
   المرحلة ج: صفحة منفصلة بتبويبين (فصول جديدة/تفاعلات). المسجّل
   يرى إشعارات حسابه الخادمية (تُنشأ عند نشر فصل للمشتركين وعند
   رد/إعجاب على تعليقه) مدمجة مع أي إشعارات محلية سابقة بلا
   تكرار لنفس الفصل، بحالات قراءة/غير مقروءة وعدّادات. الضيف
   إشعاراته محلية على جهازه فقط (فحص دوري + أجراس محفوظة محليًا)
   بلا ادعاء Push أو مزامنة. */
function notifyLocal(kind,text,workId,extra){
 var entry={id:newId('n-'),kind:kind,
  workId:workId||null,text:text,at:now(),read:false};
 if(extra&&extra.textKey){entry.textKey=extra.textKey;
  entry.textParams=extra.textParams||{};}
 S.notifications.unshift(entry);
 save();
}
function notifText(n){
 if(n&&n.server){
  if(n.type==='new_chapter')
   return t('notif.newChapter',{title:n.workTitle||'',chapter:n.chapter});
  if(n.type==='comment_reply')
   return t('notifReplyText',{name:n.actorName||t('reader')});
  if(n.type==='comment_like')
   return t('notifLikeText',{name:n.actorName||t('reader')});
  return '';
 }
 if(n&&n.textKey)return t(n.textKey,n.textParams||{});
 return (n&&n.text)||'';
}
function mergedNotifications(){
 var server=(isLoggedIn()&&ui.serverNotifs?ui.serverNotifs.list:[]).map(
  function(n){
   return {id:n.id,server:true,kind:n.kind,type:n.type,workId:n.workId,
    workTitle:n.workTitle,chapter:n.chapter,commentId:n.commentId,
    actorName:n.actorName,read:!!n.read,at:n.createdAt};
  });
 var serverChapters={};
 server.forEach(function(n){
  if(n.type==='new_chapter')
   serverChapters[n.workId+':'+n.chapter]=1;
 });
 var local=(S.notifications||[]).filter(function(n){
  /* لا تكرار: فصل وصل خادميًا لا يظهر بنسخته المحلية أيضًا */
  if(n.textKey==='notif.newChapter'&&n.textParams&&
     serverChapters[n.workId+':'+n.textParams.chapter])return false;
  return true;
 }).map(function(n){
  return {id:n.id,server:false,kind:n.kind||'chapters',type:'local',
   workId:n.workId,text:n.text,textKey:n.textKey,
   textParams:n.textParams,read:!!n.read,at:n.at};
 });
 return server.concat(local).sort(function(a,b){return b.at-a.at;});
}
function unreadNotificationsCount(){
 var merged=mergedNotifications();
 var localUnread=merged.filter(function(n){
  return !n.server&&!n.read;}).length;
 var counts=isLoggedIn()&&ui.serverNotifs?ui.serverNotifs.counts:null;
 var serverUnread=counts?num(counts.unread)
  :merged.filter(function(n){return n.server&&!n.read;}).length;
 return localUnread+serverUnread;
}
function markNotificationRead(n){
 if(!n||n.read)return;
 n.read=true;
 if(n.server){
  if(ui.serverNotifs&&ui.serverNotifs.counts)
   ui.serverNotifs.counts.unread=Math.max(0,
    num(ui.serverNotifs.counts.unread)-1);
  api('/api/notifications/'+encodeURIComponent(n.id)+'/read',
   {method:'POST',body:{}}).then(function(res){
    if(res.counts)ui.serverNotifs.counts=res.counts;
   }).catch(function(){});
 }else{
  var local=S.notifications.filter(function(x){return x.id===n.id;})[0];
  if(local)local.read=true;
  save();
 }
}
function deleteNotificationById(id){
 var n=mergedNotifications().filter(function(x){return x.id===id;})[0];
 if(n&&n.server){
  ui.serverNotifs.list=ui.serverNotifs.list.filter(
   function(x){return x.id!==id;});
  render(true);
  api('/api/notifications/'+encodeURIComponent(id),{method:'DELETE'})
   .then(function(res){
    if(res.counts)ui.serverNotifs.counts=res.counts;
    render(true);
   }).catch(apiErrToast);
  return;
 }
 S.notifications=S.notifications.filter(function(x){return x.id!==id;});
 save();render(true);
}
function markAllNotificationsRead(){
 S.notifications.forEach(function(n){n.read=true;});
 save();
 if(isLoggedIn()&&backendUrl()){
  ui.serverNotifs.list.forEach(function(n){n.read=true;});
  if(ui.serverNotifs.counts)ui.serverNotifs.counts.unread=0;
  api('/api/notifications/read-all',{method:'POST',body:{}})
   .then(function(res){
    if(res.counts)ui.serverNotifs.counts=res.counts;
    render(true);
   }).catch(function(){});
 }
 render(true);
 toast(t('allMarkedAsRead'));
}
function vNotifications(){
 fetchServerNotifications();
 var merged=mergedNotifications();
 ui.notifMerged=merged;
 ensureWorks(merged.map(function(n){return n.workId;}));
 var tab=ui.notifTab||'chapters';
 function tabCounts(kind){
  var list=merged.filter(function(n){return n.kind===kind;});
  return {total:list.length,
   unread:list.filter(function(n){return !n.read;}).length};
 }
 var counts={interactions:tabCounts('interactions'),
             chapters:tabCounts('chapters')};
 var h=pageHead(t('alertsAndNotifications'),
  merged.length?t('markAllAsRead_83149'):'');
 h+='<div class="sub" style="line-height:1.8;margin-bottom:10px">'+
  esc(isLoggedIn()?t('notifServerNote'):t('notifGuestNote'))+'</div>';
 if(typeof notifSettingsHTML==='function')h+=notifSettingsHTML();
 h+=t('text_fb792')+
  '<button role="tab" aria-selected="'+(tab==='interactions')+'" class="'+(tab==='interactions'?'on':'')+'" data-action="notif-tab" data-id="interactions">'+ic('message','sm')+t('commentInteractions_2b3a5')+counts.interactions.total+'</span>'+(counts.interactions.unread?' <span class="badge blue">'+esc(t('notifUnreadCount',{n:counts.interactions.unread}))+'</span>':'')+'</button>'+
  '<button role="tab" aria-selected="'+(tab==='chapters')+'" class="'+(tab==='chapters'?'on':'')+'" data-action="notif-tab" data-id="chapters">'+ic('book','sm')+t('chapterUpdates_0d2d6')+counts.chapters.total+'</span>'+(counts.chapters.unread?' <span class="badge blue">'+esc(t('notifUnreadCount',{n:counts.chapters.unread}))+'</span>':'')+'</button></div>';
 if(tab==='chapters'){
  h+='<div class="card" style="margin-top:14px;display:flex;align-items:center;gap:13px">'+
   '<span class="set-icon">'+ic('bell')+'</span>'+
   t('newChapterNotifications_0bc65')+
   '<div class="sub">'+esc(pushStatusText())+'</div></div>'+
   pushButtonHTML()+'</div>'+
   '<button class="btn ghost block" data-action="check-chapters-now" style="margin-top:10px">'+
   ic('refresh','sm')+t('checkForNewChaptersNow_ffbe7');
 }
 var list=merged.filter(function(n){return n.kind===tab;});
 if(!list.length){
  h+='<div class="notif-empty"><div class="bell-wrap">'+ic('bell')+'</div>'+
   t('noNotificationsRightNow_389c9')+
   '<div class="small">'+(tab==='chapters'
     ?t('instantAlertsWillAppearHereWhen_67535')
     :t('repliesAndLikesOnYourComments_faeed'))+'</div></div>';
 }else{
  h+='<div style="margin-top:14px">'+list.map(function(n){
   var w=n.workId?work(n.workId):null;
   return '<div class="card '+(n.read?'':'notif-unread')+'" style="margin-bottom:12px;display:flex;gap:13px;align-items:center">'+
    (w?'<button data-action="open-work" data-id="'+esc(w.id)+'" style="padding:0;flex:none;width:52px">'+coverHTML(w,false)+'</button>'
      :'<span class="set-icon">'+ic(n.kind==='interactions'?'message':'bell')+'</span>')+
    '<button class="info" data-action="open-notif" data-id="'+esc(n.id)+'" style="flex:1;text-align:start;padding:0;min-width:0"><span style="font-weight:800;line-height:1.6;display:block">'+esc(notifText(n))+'</span><span class="sub">'+dayLabel(n.at)+' · '+fmtTime(n.at)+'</span></button>'+
    '<button class="icon-btn" data-action="del-notif" data-id="'+esc(n.id)+t('ariaLabelDeleteNotification_77055')+ic('x')+'</button></div>';
  }).join('')+'</div>';
 }
 return h;
};
ACTIONS['notif-tab']=function(id){ui.notifTab=id;render(true);};
ACTIONS['open-notif']=function(id){
 var n=mergedNotifications().filter(function(x){return x.id===id;})[0];
 if(!n)return;
 markNotificationRead(n);
 if(n.workId)go(n.kind==='interactions'?'comments':'detail',n.workId);
 else render(true);
};
ACTIONS['toggle-bell']=function(id){
 if(!isLoggedIn()){
  /* ضيف: حفظ محلي موثّق على الجهاز فقط، بلا Push ولا مزامنة */
  if(!Array.isArray(S.bellLocal))S.bellLocal=[];
  var i=S.bellLocal.indexOf(id);
  if(i>=0){S.bellLocal.splice(i,1);toast(t('bellGuestDisabledToast'));}
  else{
   S.bellLocal.push(id);
   var gw=work(id);
   if(gw&&gw.latestChapter!=null){
    if(!S.notifSeen||typeof S.notifSeen!=='object')S.notifSeen={};
    if(S.notifSeen[id]===undefined)S.notifSeen[id]=gw.latestChapter;
   }
   toast(t('bellGuestEnabledToast'));
  }
  save();render(true);
  return;
 }
 if(!backendUrl()){toast(t('bellNeedsBackend'));return;}
 var st=bellStateFor(id);
 var next=st.subscribed!==true;
 api('/api/works/'+encodeURIComponent(id)+'/notification-subscription',
  {method:'PUT',body:{subscribed:next}}).then(function(res){
   var sub=res.subscription||{};
   ui.bellState[id]={state:'ok',at:now(),subscribed:!!sub.subscribed,
    source:sub.source||'none',explicit:!!sub.explicit};
   toast(next?t('bellEnabledToast'):t('bellDisabledToast'));
   render(true);
   /* تفعيل الجرس مع إعداد الفصول العام: جرّب Push للجهاز أيضًا
      (إشعار داخل الموقع يعمل حتى لو Push غير مهيأ) */
   if(next&&S.settings.notifChapters&&ui.pushState!=='subscribed')
    enablePush();
  }).catch(apiErrToast);
};

/* ============ comments: real backend comments ============ */
function commentTreeHTML(list,parentId,depth){
 var children=list.filter(function(c){return (c.parentId||null)===(parentId||null);});
 return children.map(function(c){
  var author=c.author||{displayName:t('reader'),username:'',avatarGrad:0};
  var canDelete=c.mine||(AUTH&&AUTH.user&&AUTH.user.role==='admin');
  var h='<div class="comment'+(depth?' reply':'')+'">'+
   (c.mine?myAvatarHTML('sm'):avatarHTML(author.displayName,author.avatarGrad,'sm'))+
   '<div class="bubble2"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b>'+esc(author.displayName)+
   (author.role==='admin'?t('admin_7ad8c'):'')+
   badgesHTML(author.badges)+levelBadgeHTML(author.level)+
   (author.username?' <span class="sub" dir="ltr">@'+esc(author.username)+'</span>':'')+'</b>'+
   '<span class="sub">'+dayLabel(c.createdAt)+' · '+fmtTime(c.createdAt)+'</span></div>'+
   (c.chapter?t('chapter_4a0fe')+c.chapter+'</div>':'');
  if(c.deleted){
   h+=t('thisCommentWasDeleted_8671c');
  }else{
   h+=(c.spoiler?t('spoiler_77963'):'')+
    '<div class="'+(c.spoiler?'spoiler-text':'')+'" '+(c.spoiler?t('dataActionRevealSpoilerTitleTap_fc463'):'')+
    ' style="line-height:1.8;margin-top:4px">'+esc(c.text)+'</div>'+
    '<div class="cmt-actions">'+
    '<button class="like-btn '+(c.liked?'on':'')+'" data-action="like-comment" data-id="'+esc(c.id)+'" aria-pressed="'+!!c.liked+t('ariaLabelLike_153aa')+ic('heart','sm')+num(c.likes)+'</button>'+
    '<button class="dislike-btn '+(c.disliked?'on':'')+'" data-action="dislike-comment" data-id="'+esc(c.id)+'" aria-pressed="'+!!c.disliked+'" aria-label="'+esc(t('dislike'))+'">'+ic('thumbDown','sm')+num(c.dislikes)+'</button>'+
    '<button class="cmt-act" data-action="reply-comment" data-id="'+esc(c.id)+'">'+ic('message','sm')+t('reply_09f13')+
    (!c.mine?'<button class="cmt-act" data-action="report-comment" data-id="'+esc(c.id)+'">'+ic('alert','sm')+t('report_efe78'):'')+
    (canDelete?'<button class="cmt-act danger" data-action="delete-comment" data-id="'+esc(c.id)+'">'+ic('trash','sm')+t('delete_24676'):'')+
    '</div>';
  }
  h+='</div></div>';
  h+=commentTreeHTML(list,c.id,depth+1);
  return h;
 }).join('');
}
function vComments(id){
 var w=work(id);
 if(!w){
  ensureWorkDetail(id);
  var d0=CATALOG_DETAIL[id];
  if(d0&&d0.state==='notfound')return workNotFoundHTML();
  if(d0&&d0.state==='nobackend')
   return pageHead(t('comments'))+emptyHTML('message',t('commentsNeedTheBackend'),
    t('realReaderCommentsAreStoredIn_83906'))+
    t('setBackendURL_4d2c3');
  return pageHead(t('comments'))+'<div style="margin-top:16px">'+skeletonGridHTML(2)+
   t('loadingTitle_29938');
 }
 ensureWorkDetail(id);
 var tab=ui.commentTab||'chapters';
 var selCh=(ui.commentWork===id)?ui.commentChapter:null;
 if(ui.commentWork!==id){ui.commentWork=id;ui.commentChapter=null;selCh=null;ui.commentSpoiler=false;ui.replyTo=null;}
 fetchComments(id,false,{sort:ui.commentSort||'newest',scope:tab,
  chapter:tab==='chapters'?selCh:null});
 var cache=ui.commentsCache[id]||{state:'loading',list:[],counts:{work:0,chapters:0,all:0}};
 var list=cache.list||[];
 var counts=cache.counts||{work:0,chapters:0,all:0};
 var h=t('text_44891')+ic('back')+'</button>'+
  t('comments_afb02')+
  '<div class="sub" dir="ltr" style="text-align:start;color:var(--blue);font-weight:800">'+esc(w.title)+'</div></div>'+
  t('text_6464a')+ic('refresh')+'</button>'+
  '<span class="set-icon">'+ic('message')+'</span></div>';
 h+=t('text_9da18')+
  '<button role="tab" aria-selected="'+(tab==='work')+'" class="'+(tab==='work'?'on':'')+'" data-action="comment-tab" data-id="work">'+ic('book','sm')+t('manhwaComments_076c4')+counts.work+'</span></button>'+
  '<button role="tab" aria-selected="'+(tab==='chapters')+'" class="'+(tab==='chapters'?'on':'')+'" data-action="comment-tab" data-id="chapters">'+ic('bookmark','sm')+t('chapterComments_e4249')+counts.chapters+'</span></button></div>';
 var sortMode=ui.commentSort||'newest';
 h+='<div class="cmt-sort" role="group" aria-label="'+esc(t('commentSortNewest'))+'">'+
  '<button class="chip '+(sortMode==='newest'?'on':'')+'" data-action="comment-sort" data-id="newest" aria-pressed="'+(sortMode==='newest')+'">'+ic('clock','sm')+esc(t('commentSortNewest'))+'</button>'+
  '<button class="chip '+(sortMode==='top'?'on':'')+'" data-action="comment-sort" data-id="top" aria-pressed="'+(sortMode==='top')+'" title="'+esc(t('commentSortTopHint'))+'">'+ic('flame','sm')+esc(t('commentSortTop'))+'</button>'+
  (sortMode==='top'?'<span class="sub">'+esc(t('commentSortTopHint'))+'</span>':'')+
  '</div>';
 var shownRoots;
 if(tab==='chapters'){
  h+=t('pickAChapterToCommentOn_1c9b8');
  var chips='<button class="chip '+(selCh===null?'on':'')+t('dataActionCommentChapterDataId_a41a3')+counts.chapters+')</button>';
  var detailCh=((CATALOG_DETAIL[id]||{}).chapters||[])
   .map(function(c){return c.number;}).sort(function(a,b){return b-a;});
  if(!detailCh.length&&w.latestChapter)detailCh=[w.latestChapter];
  detailCh.slice(0,3).forEach(function(ch){
   chips+='<button class="chip '+(selCh===ch?'on':'')+'" data-action="comment-chapter" data-id="'+esc(ch)+t('chapter_a438f')+ch+'</button>';});
  h+='<div class="chip-row">'+chips+'</div>';
  shownRoots=list.filter(function(c){return !c.parentId&&c.chapter&&(selCh===null||c.chapter===selCh);});
 }else{
  shownRoots=list.filter(function(c){return !c.parentId&&!c.chapter;});
 }
 if(cache.state==='nobackend'){
  h+='<div class="notif-empty"><div class="bell-wrap">'+ic('message')+'</div>'+
   t('commentsNeedTheBackend_cadc9')+
   t('realReaderCommentsAreStoredIn_6f269')+
   t('setBackendURL_5b509');
  return h;
 }
 if(cache.state==='error'){
  h+='<div class="notif-empty"><div class="bell-wrap">'+ic('message')+'</div>'+
   t('couldNotLoadComments_541b2')+
   t('theBackendIsNotRespondingMake_86949')+
   t('retry_60ea5');
  return h;
 }
 if(cache.state==='loading'&&!list.length){
  h+=skeletonRowsHTML(3);
 }else if(!shownRoots.length){
  h+='<div class="notif-empty"><div class="bell-wrap">'+ic('message')+'</div>'+
   '<div class="big">'+(tab==='chapters'?t('noCommentsOnThisManhwaS_8ddec'):t('noCommentsOnThisManhwaYet'))+'</div>'+
   t('beTheFirstToCommentEvery_8ca71');
 }else{
  /* الشجرة من الجذور المعروضة فقط، والردود تتبع أصلها */
  var rootIds={};shownRoots.forEach(function(c){rootIds[c.id]=1;});
  var visible=list.filter(function(c){
   var cur=c,guard=0;
   while(cur&&cur.parentId&&guard++<20){
    cur=list.filter(function(x){return x.id===cur.parentId;})[0];
   }
   return cur&&rootIds[cur.id];
  });
  h+='<div>'+commentTreeHTML(visible,null,0)+'</div>';
  if(cache.pagination&&cache.pagination.page<cache.pagination.totalPages)
   h+='<button class="btn ghost block" data-action="comments-more" style="margin-top:10px">'+esc(t('loadMoreComments'))+'</button>';
 }
 var targetCh=tab==='chapters'?(selCh||w.latestChapter||null):null;
 var replyTarget=ui.replyTo?list.filter(function(c){return c.id===ui.replyTo;})[0]:null;
 if(ui.replyTo&&!replyTarget)ui.replyTo=null;
 h+='<div class="cmt-editor">';
 if(!isLoggedIn()){
  h+='<div class="cmt-note">'+ic('user','sm')+t('logInToCommentReplyAnd_43963')+
   t('logInCreateAccount_be452');
  return h;
 }
 h+='<div class="cmt-note">'+ic('bookmark','sm')+(replyTarget
   ?t('yourReplyTo_aa6c6')+(replyTarget.author?replyTarget.author.displayName:t('reader'))
   :(targetCh
    ?t('yourCommentWillBePostedOn_6297f')+targetCh+' - '+tt('الفصل ','Chapter ')+targetCh
    :t('yourCommentWillBePostedOn_b51e5')))+
  (replyTarget?t('cancelReply_de183'):'')+'</div>'+
  '<button class="spoiler-chip '+(ui.commentSpoiler?'on':'')+t('dataActionToggleSpoilerSpoiler_9f298')+
  '<form class="cmt-form" id="commentsForm2">'+myAvatarHTML('sm')+
  '<input id="commentInput2" maxlength="1000" placeholder="'+(replyTarget?t('writeYourReply'):(targetCh?t('writeACommentOnChapter_9c57b')+targetCh+'...':t('writeACommentOnTheManhwa')))+'">'+
  t('text_1cb21')+ic('send')+'</button></form></div>';
 return h;
};
function currentCommentOpts(){
 var tab=ui.commentTab||'chapters';
 return {sort:ui.commentSort||'newest',scope:tab,
  chapter:tab==='chapters'?ui.commentChapter:null};
}
ACTIONS['comment-tab']=function(id){ui.commentTab=id;ui.replyTo=null;render(true);};
ACTIONS['comment-sort']=function(id){
 ui.commentSort=id==='top'?'top':'newest';ui.replyTo=null;render(true);};
ACTIONS['comments-more']=function(){
 var cache=ui.commentsCache[viewParam];
 if(!cache||!cache.pagination)return;
 var opts=currentCommentOpts();
 opts.page=cache.pagination.page+1;opts.append=true;
 fetchComments(viewParam,true,opts);render(true);
};
ACTIONS['comment-chapter']=function(id){
 ui.commentChapter=(id==='all')?null:parseInt(id,10);
 ui.replyTo=null;
 render(true);
};
ACTIONS['toggle-spoiler']=function(){ui.commentSpoiler=!ui.commentSpoiler;render(true);
 var inp=$('#commentInput2');if(inp)inp.focus();};
ACTIONS['reveal-spoiler']=function(id,el){el.classList.add('revealed');};
ACTIONS['refresh-comments']=function(){fetchComments(viewParam,true,currentCommentOpts());render(true);};
ACTIONS['reply-comment']=function(id){
 if(!isLoggedIn()){toast(t('logInFirstToReply'));go('auth');return;}
 ui.replyTo=id;render(true);
 var inp=$('#commentInput2');if(inp)inp.focus();
};
ACTIONS['cancel-reply']=function(){ui.replyTo=null;render(true);};
function voteComment(id,mode){
 if(!isLoggedIn()){toast(t('logInFirstToLike'));go('auth');return;}
 api('/api/comments/'+encodeURIComponent(id)+'/'+mode,
  {method:'POST',body:{}}).then(function(res){
   /* العدّادات والحالة من رد السيرفر وحده (تبديل/إلغاء متنافيان) */
   var cache=ui.commentsCache[viewParam];
   if(cache)cache.list=cache.list.map(function(c){
    return c.id===id?res.comment:c;});
   Object.keys(ui.rpComments||{}).forEach(function(k){
    var entry=ui.rpComments[k];
    if(entry&&entry.list)entry.list=entry.list.map(function(c){
     return c.id===id?res.comment:c;});
   });
   render(true);
   if($('#modalBox')&&ui.rpIdx!=null&&
      document.querySelector('#modalWrap')&&
      document.querySelector('#modalWrap').classList.contains('open'))
    $('#modalBox').innerHTML=readerProfileHTML(ui.rpIdx);
  }).catch(apiErrToast);
}
ACTIONS['like-comment']=function(id){voteComment(id,'like');};
ACTIONS['dislike-comment']=function(id){voteComment(id,'dislike');};
ACTIONS['report-comment']=function(id){
 if(!isLoggedIn()){toast(t('logInFirstToReport'));go('auth');return;}
 ui.modal={reportId:id};
 openModal(t('reportComment_185c1')+
  t('reportReason_6c2be')+
  t('text_e5117')+
  t('cancel_d4b3d')+
  t('sendReport_408f6'));
};
ACTIONS['report-comment-save']=function(){
 var id=ui.modal&&ui.modal.reportId;if(!id)return;
 var reason=($('#reportReason')||{}).value||'';
 api('/api/comments/'+encodeURIComponent(id)+'/report',
  {method:'POST',body:{reason:reason.trim()}}).then(function(res){
   closeModal();
   toast(res.alreadyReported?t('youAlreadyReportedThisComment'):t('yourReportReachedTheAdminThank_92e26'));
  }).catch(apiErrToast);
};
ACTIONS['delete-comment']=function(id){
 confirmModal(t('deleteComment'),t('thisCommentWillBePermanentlyDeleted'),t('delete'),function(){
  api('/api/comments/'+encodeURIComponent(id),{method:'DELETE'})
   .then(function(){toast(t('commentDeleted'));fetchComments(viewParam,true,currentCommentOpts());})
   .catch(apiErrToast);
 });
};
document.addEventListener('submit',function(e){
 if(e.target.id!=='commentsForm2')return;
 e.preventDefault();
 var input=$('#commentInput2');var text=input.value.trim();if(!text)return;
 if(!isLoggedIn()){toast(t('logInFirstToComment'));go('auth');return;}
 var w=work(viewParam);if(!w){toast(t('titleNotFound'));return;}
 var tab=ui.commentTab||'chapters';
 var body={text:text,spoiler:!!ui.commentSpoiler,
  chapter:tab==='chapters'?(ui.commentChapter||w.latestChapter||null):null,
  parentId:ui.replyTo||null};
 api('/api/works/'+encodeURIComponent(viewParam)+'/comments',
  {method:'POST',body:body}).then(function(){
   ui.commentSpoiler=false;ui.replyTo=null;
   toast(body.parentId?t('yourReplyWasPosted'):t('yourCommentWasPosted'));
   fetchComments(viewParam,true,currentCommentOpts());
   render();
  }).catch(apiErrToast);
});


/* ============ my profile: privacy, banner, logout/guest ============ */
function privacy(){if(!S.privacy)S.privacy={showEmail:false,showLibrary:true,showComments:true};return S.privacy;}
function levelProgressHTML(level){
 if(!level)return '';
 var nextRankLine=level.nextRank
  ?t('toNextRank',{hours:Math.max(0,Math.ceil(
      (level.secondsToNextRank||0)/360)/10),rank:level.nextRank})
  :t('maxRankReached');
 return '<div class="card" style="margin-top:14px">'+
  '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">'+
  '<b>'+esc(t('levelRankLine',{level:level.level,rank:level.rank}))+'</b>'+
  levelBadgeHTML(level)+'</div>'+
  '<div class="xp-bar" style="margin:11px 0 8px" role="progressbar" aria-valuenow="'+
   num(level.levelProgressPct)+'" aria-valuemin="0" aria-valuemax="100">'+
   '<i style="width:'+num(level.levelProgressPct)+'%"></i></div>'+
  '<div class="sub">'+esc(t('toNextLevel',{
    pct:num(level.levelProgressPct),level:level.level+1}))+
   ' · '+esc(nextRankLine)+'</div>'+
  '<div class="sub" style="margin-top:4px">'+esc(t('serverStatsNote'))+'</div></div>';
}
function vProfile(){
 fetchLeaderboard();
 var p=S.profile,pr=privacy();
 if(!isLoggedIn()){
  return pageHead(t('myProfile'))+
   '<div class="notif-empty"><div class="bell-wrap">'+ic('user')+'</div>'+
   t('youAreBrowsingAsAGuest_27575')+
   t('yourDataIsSavedOnThis_2a683')+(effectiveLang()==='en'?fmtHM(totalReadMin()):t('hoursMinutesHM',{h:Math.floor(totalReadMin()/60),m:totalReadMin()%60}))+t('reading_ef023')+completedChapters()+t('completedChapterStreak_1fe6d')+streakDays()+t('daysLogInToSyncIt_a0c96')+
   '<div class="sub" style="margin-top:10px;line-height:1.8">'+esc(t('guestLocalStatsNote'))+'</div>'+
   '<button class="btn block" data-action="nav" data-id="auth" style="margin-top:22px;padding:15px">'+ic('user','sm')+t('logInCreateAccount_a99d1')+
   '<button class="btn ghost block" data-action="nav" data-id="stats" style="margin-top:12px">'+ic('chart','sm')+t('readingStats_fa6f0');
 }
 fetchMyStats();
 var cg=gradAt(PROFILE_GRADS,p.coverGrad);
 var stats=ui.serverStats.data;
 var badges=(stats&&stats.badges)||(AUTH.user&&AUTH.user.badges)||null;
 var level=(stats&&stats.level)||(AUTH.user&&AUTH.user.level)||null;
 var h='<div class="profile-cover" style="background:'+grad(cg)+'">'+(profileImageSrc('cover')?'<img class="cover-img" src="'+esc(profileImageSrc('cover'))+'" alt="'+esc(t('coverImage'))+'" width="1200" height="480" loading="lazy" decoding="async">':'')+
  t('text_cdfeb')+ic('back')+'</button>'+
  t('myProfile_9834b')+
  t('text_eaa7e')+ic('refresh')+'</button>'+
  t('text_82048')+ic('trophy')+'</button></div></div>';
 h+='<div class="profile-head">'+myAvatarHTML('lg')+
  '<div style="display:flex;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap"><h1 style="margin:0;font-size:26px;font-weight:900">'+esc(p.name)+'</h1>'+
  levelBadgeHTML(level)+badgesHTML(badges)+
  (AUTH.user.role==='admin'?t('admin_bdb55'):'')+'</div>'+
  '<div class="sub" dir="ltr" style="text-align:start">@'+esc(p.username)+'</div>'+
  (p.bio?'<p style="line-height:1.8;margin:10px 0 0">'+esc(p.bio)+'</p>':'')+
  '<button class="btn" data-action="nav" data-id="editProfile" style="margin-top:14px">'+ic('edit','sm')+esc(t('editAccount'))+'</button>'+
  syncLineHTML()+
  (offlineQueueCount()
   ?'<div class="sub" style="margin-top:6px">'+esc(t('offlineQueuePending',{n:offlineQueueCount()}))+'</div>':'')+
  '</div>';
 /* ثلاث بطاقات خادمية: ستريك/فصول مكتملة/وقت قراءة — لا أرقام
    محلية هنا أبدًا؛ أثناء الجلب هيكل، وعند الفشل رسالة صادقة */
 if(stats){
  h+='<div class="stat-grid">'+
   '<div class="stat-box">'+ic('flame')+'<div class="v">'+num(stats.streak)+'</div><div class="l">'+esc(t('streakCard'))+'<br>'+esc(t('streakDaysUnit'))+'</div></div>'+
   '<div class="stat-box">'+ic('checkCircle')+'<div class="v">'+num(stats.completedChapters)+'</div><div class="l">'+esc(t('completedChaptersCard'))+'</div></div>'+
   '<div class="stat-box">'+ic('clock')+'<div class="v">'+esc(fmtServerHM(stats.readSeconds))+'</div><div class="l">'+esc(t('readingTimeCard'))+'</div></div>'+
   '</div>';
  h+=levelProgressHTML(level);
 }else if(ui.serverStats.state==='error'){
  h+='<div class="card" style="margin-top:14px"><div class="sub" style="line-height:1.8">'+
   esc(t('statsUnavailable'))+'</div>'+
   '<button class="btn ghost block" data-action="retry-stats" style="margin-top:10px">'+
   ic('refresh','sm')+esc(t('retryStats'))+'</button></div>';
 }else{
  h+='<div class="sub" style="margin-top:14px">'+esc(t('statsLoading'))+'</div>'+
   skeletonRowsHTML(2);
 }
 var tabs=[['about','user',t('profile')],['favs','heart',t('favoriteManhwa')]];
 h+='<div class="profile-tabs">'+tabs.map(function(tabItem){
  return '<button role="tab" aria-selected="'+(ui.profileTab===tabItem[0])+'" class="'+(ui.profileTab===tabItem[0]?'on':'')+'" data-action="profile-tab" data-id="'+esc(tabItem[0])+'">'+ic(tabItem[1],'sm')+tabItem[2]+'</button>';
 }).join('')+'</div>';
 if(ui.profileTab==='favs'){
  ensureWorks(S.favorites);
  if(!pr.showLibrary)h+='<div class="private-box">'+ic('shield')+t('private_69dad');
  else if(!validWorks(S.favorites).length)h+=emptyHTML('heart',t('noFavoriteManhwaYet'),t('addTitlesToFavoritesAndThey_70f4f'));
  else h+='<div class="grid" style="margin-top:6px">'+validWorks(S.favorites).map(workCard).join('')+'</div>';
  return h;
 }
 h+=t('privacy_3c71e')+
  t('showMyEmailOnMyProfile_5007e')+switchHTML(pr.showEmail,'toggle-privacy','data-id="showEmail"',t('showMyEmailOnMyProfile'))+'</div>'+
  t('showMyLibrary_ac569')+switchHTML(pr.showLibrary,'toggle-privacy','data-id="showLibrary"',t('showMyLibrary'))+'</div>'+
  t('showMyComments_82490')+switchHTML(pr.showComments,'toggle-privacy','data-id="showComments"',t('showMyComments'))+'</div>'+
  (pr.showEmail?t('email_61375')+esc(AUTH.user.email||'—')+'</span></div>':'')+
  '</div>';
 h+='<button class="lb-banner" data-action="nav" data-id="leaderboard"><span class="ic-wrap">'+ic('trophy')+'</span>'+
  t('topReadersRanking_0c2fa')+
  '<span class="s" style="display:block">'+esc(t('topReadersCardSub'))+'</span></span></button>';
 h+='<button class="btn ghost block" data-action="nav" data-id="stats" style="margin-top:12px">'+ic('chart','sm')+t('readingStats_a9daf');
 h+='<button class="btn ghost block" data-action="sync-now" style="margin-top:12px">'+ic('refresh','sm')+t('syncNow_b2537');
 h+='<button class="logout-btn" data-action="logout">'+ic('back','sm')+t('logOut_9e8b6');
 return h;
};
ACTIONS['retry-stats']=function(){fetchMyStats(true);render(true);};
ACTIONS['toggle-privacy']=function(id){
 var pr=privacy();pr[id]=!pr[id];save();render(true);
 toast(pr[id]?t('nowVisibleOnYourProfile'):t('nowPrivate'));
 if(isLoggedIn()&&backendUrl())
  api('/api/me/profile',{method:'PATCH',body:{privacy:pr}}).catch(function(){});
};
ACTIONS['logout']=function(){
 confirmModal(t('logOut'),t('youWillBrowseAsAGuest_d409d'),t('logOut'),function(){
  doLogout();
 });
};
ACTIONS['login']=function(){go('auth');};
ACTIONS['sync-now']=function(){
 if(!isLoggedIn()){toast(t('logInFirstToSync'));go('auth');return;}
 toast(t('syncing'));
 syncNow({toast:true}).then(function(ok){
  toast(ok?t('syncComplete'):t('syncFailedYourDataIsSaved_7bfd8'));
  ui.leaderboard.state='idle';
  render(true);
 });
};
ACTIONS['save-backend']=function(){
 var inp=$('#backendUrlInput');
 var url=inp?inp.value.trim():'';
 if(url&&!/^https?:\/\//i.test(url))url='http://'+url;
 setBackendUrl(url);
 if(!backendUrl()){
  ui.backendMsg=t('localGuestModeNoBackendConnected');
  save();render(true);toast(t('savedLocalGuestMode'));
  return;
 }
 ui.backendMsg=t('testingTheBackend');render(true);
 api('/api/developer-card').then(function(res){
  ui.backendMsg=t('backendResponds_f1788')+(res.service||'ok')+t('on_ef753')+backendUrl();
  toast(t('backendConnected'));
  validateSession();
  render(true);
 }).catch(function(e){
  ui.backendMsg=t('couldNotReachTheBackendAt_59d45')+backendUrl()+t('makeSureItIsRunningNpm_54b45');
  apiErrToast(e);
  render(true);
 });
};
ACTIONS['refresh-profile']=function(id,el){el.classList.add('spin');setTimeout(function(){render(true);toast(t('profileUpdated'));},500);};

/* ============ other reader profile ============ */
/* تعليقات قارئ في ملفه من السيرفر (محكومة بخصوصيته خادميًا)؛
   السبويلر محجوب حتى الضغط هنا أيضًا كما في صفحة العمل */
function rpCommentsHTML(r){
 var username=r.username;
 var entry=ui.rpComments[username];
 if(!backendUrl())return t('theirCommentsAppearOnThePages_9d797');
 if(!entry||entry.state==='idle'){
  ui.rpComments[username]={state:'loading',list:[],at:now()};
  api('/api/users/'+encodeURIComponent(username)+'/comments?limit=50')
   .then(function(res){
    ui.rpComments[username]={state:res.private?'private':'ok',
     list:res.comments||[],at:now()};
    if($('#modalWrap')&&$('#modalWrap').classList.contains('open'))
     $('#modalBox').innerHTML=readerProfileHTML(ui.rpIdx);
   }).catch(function(){
    ui.rpComments[username]={state:'error',list:[],at:now()};
    if($('#modalWrap')&&$('#modalWrap').classList.contains('open'))
     $('#modalBox').innerHTML=readerProfileHTML(ui.rpIdx);
   });
  return skeletonRowsHTML(2);
 }
 if(entry.state==='loading')return skeletonRowsHTML(2);
 if(entry.state==='private')
  return '<div class="private-box">'+ic('shield')+t('private_69dad')+'</div>';
 if(entry.state==='error')return t('theirCommentsAppearOnThePages_9d797');
 if(!entry.list.length)return t('noVisibleCommentsYet_d5160');
 ensureWorks(entry.list.map(function(c){return c.workId;}));
 return '<div style="font-weight:900;margin:12px 0 4px">'+
  esc(t('theirCommentsList'))+'</div>'+entry.list.map(function(c){
   var w=work(c.workId);
   return '<div class="comment"><div class="bubble2">'+
    '<div class="sub">'+esc(t('commentOnWork'))+' '+
    esc(w?w.title:c.workId)+
    (c.chapter?' · '+esc(t('chapter_4a0fe').replace(/<[^>]*>/g,''))+c.chapter:'')+
    ' · '+dayLabel(c.createdAt)+'</div>'+
    (c.spoiler?t('spoiler_77963'):'')+
    '<div class="'+(c.spoiler?'spoiler-text':'')+'" '+
    (c.spoiler?t('dataActionRevealSpoilerTitleTap_fc463'):'')+
    ' style="line-height:1.8;margin-top:4px">'+esc(c.text)+'</div>'+
    '<div class="cmt-actions">'+
    '<button class="like-btn '+(c.liked?'on':'')+'" data-action="like-comment" data-id="'+esc(c.id)+'" aria-pressed="'+!!c.liked+t('ariaLabelLike_153aa')+ic('heart','sm')+num(c.likes)+'</button>'+
    '<button class="dislike-btn '+(c.disliked?'on':'')+'" data-action="dislike-comment" data-id="'+esc(c.id)+'" aria-pressed="'+!!c.disliked+'" aria-label="'+esc(t('dislike'))+'">'+ic('thumbDown','sm')+num(c.dislikes)+'</button>'+
    '<button class="cmt-act" data-action="open-comments" data-id="'+esc(c.workId)+'">'+ic('message','sm')+esc(t('openWorkComments'))+'</button>'+
    '</div></div></div>';
  }).join('');
}
function readerProfileHTML(idx){
 var r=readers()[idx];if(!r)return'';
 var raw=r.raw||{};
 var tab=ui.rpTab||'about';
 var pr=raw.privacy||{showEmail:false,showLibrary:true,showComments:true};
 /* خصوصية خادمية: لغير الصاحب، null من السيرفر تعني مخفي أصلًا
    فلا نعرض صفرًا كاذبًا ولا قيمة لم تصل */
 var showLib=r.me?privacy().showLibrary:(pr.showLibrary&&raw.favorites!=null);
 var showCom=r.me?privacy().showComments:(pr.showComments&&raw.comments!=null);
 var showEmail=r.me?privacy().showEmail:(pr.showEmail&&raw.email!=null);
 var cg=gradAt(PROFILE_GRADS,raw.coverGrad||r.grad);
 var h='<div class="rp-cover" style="background:'+grad(cg)+'">'+
  t('text_782dc')+ic('x')+'</button></div>';
 h+='<div class="rp-head">'+avatarHTML(r.name,r.grad,'lg',r.frame,r.img)+
  '<h3 style="margin:12px 0 2px;font-size:24px">'+esc(r.name)+(r.me?t('you_c2a9a'):'')+
  (raw.role==='admin'?t('admin_7ad8c'):'')+badgesHTML(raw.badges)+'</h3>'+
  '<div class="sub" dir="ltr">@'+esc(r.username)+'</div>'+
  (raw.bio?'<p class="sub" style="line-height:1.8;margin:8px 0 0">'+esc(raw.bio)+'</p>':'')+
  '<div style="margin:11px 0"><span class="rank-badge '+badgeClass(r.rank)+'">'+esc(r.badge)+'</span></div></div>';
 /* مستوى/تقدم خادميان كما أرسلهما السيرفر في الترتيب */
 h+=levelProgressHTML(raw.level||r.level);
 var favIds=raw.favorites||[];
 ensureWorks(favIds);
 var tabs=[['about','user',t('profile')],
           ['library','heart',t('library_6b5d7')+(showLib?favIds.length:'—')+')'],
           ['comments','message',t('comments_eff5d')+(showCom?num(raw.comments):'—')+')']];
 h+='<div class="profile-tabs">'+tabs.map(function(tabItem){
  return '<button role="tab" aria-selected="'+(tab===tabItem[0])+'" class="'+(tab===tabItem[0]?'on':'')+'" data-action="rp-tab" data-id="'+esc(tabItem[0])+'">'+ic(tabItem[1],'sm')+tabItem[2]+'</button>';
 }).join('')+'</div>';
 if(tab==='library'){
  if(!showLib)h+='<div class="private-box">'+ic('shield')+t('private_69dad');
  else if(!validWorks(favIds).length)
   h+=t('noVisibleFavoritesYet_1118c');
  else{
   h+=t('favorites_20d9f')+
    validWorks(favIds).map(function(fw){
      return '<button class="fm" data-action="open-work" data-id="'+esc(fw.id)+'">'+coverHTML(fw,false)+
      '<span style="min-width:0"><span class="t" dir="ltr" style="text-align:start">'+esc(fw.title)+'</span>'+
      '<span class="s" style="display:block">'+esc(sourceNameForWork(fw))+'</span></span></button>';
    }).join('')+'</div>';
  }
 }else if(tab==='comments'){
  if(!showCom){
   h+='<div class="private-box">'+ic('shield')+t('private_69dad')+
    '<div class="sub" style="margin-top:6px">'+esc(t('privateCommentsNote'))+'</div></div>';
  }else{
   h+='<div class="rp-stats" style="grid-template-columns:repeat(3,1fr)">'+
    '<div class="rp-stat"><div><div class="v">'+num(raw.comments)+t('totalComments_87cb9')+
    '<div class="rp-stat"><div><div class="v">'+num(raw.likes)+t('likes_4871a')+
    '<div class="rp-stat"><div><div class="v">'+num(raw.replies)+t('replies_ce9fd');
   h+=rpCommentsHTML(r);
  }
 }else{
  h+='<div class="rp-stats">'+
   '<div class="rp-stat"><span class="ic-wrap">'+ic('clock')+'</span><div><div class="v">'+fmtHours(r.hours)+t('readingHours_eb85e')+
   '<div class="rp-stat"><span class="ic-wrap">'+ic('book')+'</span><div><div class="v">'+num(raw.completedChapters)+t('chapterChaptersRead_e299a')+
   '<div class="rp-stat"><span class="ic-wrap">'+ic('flame')+'</span><div><div class="v">'+num(raw.streak)+t('daysStreak_affd0')+
   '<div class="rp-stat"><span class="ic-wrap">'+ic('message')+'</span><div><div class="v">'+(showCom?num(raw.comments):'—')+t('totalComments_87cb9')+
   '<div class="rp-stat"><span class="ic-wrap">'+ic('heart')+'</span><div><div class="v">'+(showCom?num(raw.likes):'—')+t('likes_4871a')+
   '<div class="rp-stat"><span class="ic-wrap">'+ic('send')+'</span><div><div class="v">'+(showCom?num(raw.replies):'—')+t('replies_ce9fd');
  h+='<div class="priv-row"><span class="k">'+ic('shield','sm')+t('email_0fc99')+(showEmail?esc(r.me?(AUTH&&AUTH.user.email||'—'):(raw.email||t('visible'))):t('private'))+'</span></div>'+
     '<div class="priv-row"><span class="k">'+ic('shield','sm')+t('comments_79247')+(showCom?t('visible'):t('private'))+'</span></div>'+
     '<div class="priv-row"><span class="k">'+ic('shield','sm')+t('library_b33c3')+(showLib?t('visible'):t('private'))+'</span></div>';
 }
 h+=t('close_1ba8f');
 return h;
}
ACTIONS['reader-profile']=function(id){
 ui.rpIdx=parseInt(id,10);ui.rpTab='about';
 openModal(readerProfileHTML(ui.rpIdx));
};
ACTIONS['rp-tab']=function(id){
 ui.rpTab=id;
 $('#modalBox').innerHTML=readerProfileHTML(ui.rpIdx);
};


/* ============ auth view: login / register / verify / reset ============
   المرحلة أ — حساب سحابي: صورة شخصية بقصّ دائري، اسم مستخدم فريد
   بفحص حي من السيرفر، بريد باقتراح نطاقات ورمز تحقق قبل التفعيل،
   كلمة مرور بمعايير 0-4 وإظهار/إخفاء، جنس وتاريخ ميلاد (13+).
   الواجهة تعرض وتسهّل فقط؛ السيرفر مرجع كل تحقق. */
function authErrorText(e){
 var map={
  invalid_email:'errInvalidEmail',email_taken:'errEmailTaken',
  username_taken:'errUsernameTaken',invalid_username:'usernameInvalidRule',
  weak_password:'errWeakPassword',invalid_gender:'errInvalidGender',
  invalid_birth:'errInvalidBirth',underage:'errUnderage',
  invalid_code:'errInvalidCode',code_expired:'errCodeExpired',
  too_many_attempts:'errTooManyAttempts',resend_too_soon:'errResendTooSoon',
  resend_limit:'errResendLimit',invalid_credentials:'errInvalidCredentials',
  email_already_verified:'errEmailAlreadyVerified',
  email_not_verified:'errEmailNotVerified',rate_limited:'errRateLimited'
 };
 if(e&&e.error==='login_locked')
  return t('errLoginLocked',{sec:(e.data&&e.data.retryAfterSec)||60});
 if(e&&map[e.error])return t(map[e.error]);
 return backendText(e&&e.detail)||t('somethingWentWrongTryAgain');
}
function passwordFieldHTML(id,label,autocomplete,withCriteria){
 var h='<div class="field"><label for="'+id+'">'+esc(label)+'</label>'+
  '<div class="pass-wrap"><input id="'+id+'" type="password" dir="ltr" '+
  'style="text-align:left" autocomplete="'+autocomplete+'">'+
  '<button type="button" class="pass-toggle" data-action="toggle-password" '+
  'data-id="'+id+'" aria-label="'+esc(t('showPassword'))+'">'+ic('eye','sm')+
  '</button></div>';
 if(withCriteria){
  h+='<div class="pass-criteria" id="'+id+'Criteria">'+
   '<div class="pass-count" id="'+id+'Count">'+esc(t('passwordCriteriaCount',{score:0}))+'</div>'+
   '<ul>'+
   '<li data-crit="length">'+ic('check','sm')+esc(t('critLength'))+'</li>'+
   '<li data-crit="letter">'+ic('check','sm')+esc(t('critLetter'))+'</li>'+
   '<li data-crit="digit">'+ic('check','sm')+esc(t('critDigit'))+'</li>'+
   '<li data-crit="special">'+ic('check','sm')+esc(t('critSpecial'))+'</li>'+
   '</ul></div>';
 }
 return h+'</div>';
}
function refreshPasswordCriteria(inputId,submitId){
 var inp=$('#'+inputId);if(!inp)return null;
 var c=passwordCriteria(inp.value);
 var box=$('#'+inputId+'Criteria');
 if(box){
  var count=$('#'+inputId+'Count');
  if(count)count.textContent=t('passwordCriteriaCount',{score:c.score});
  $$('li[data-crit]',box).forEach(function(li){
   li.classList.toggle('ok',!!c[li.getAttribute('data-crit')]);
  });
 }
 if(submitId){
  var btn=$('#'+submitId);
  if(btn)btn.disabled=!c.ok; /* لا إرسال قبل اكتمال 4/4 */
 }
 return c;
}
function emailDomainChipsHTML(inputId){
 return '<div class="domain-chips"><span class="hint">'+
  esc(t('emailDomainSuggestions'))+'</span>'+
  EMAIL_DOMAIN_SUGGESTIONS.map(function(d){
   return '<button type="button" class="domain-chip" '+
    'data-action="email-domain" data-id="'+esc(d[1])+'" '+
    'data-input="'+inputId+'">'+esc(d[0])+'</button>';
  }).join('')+'</div>';
}

/* ===== حركة تسجيل موساشي الأصلية =====
   نقاط كلمة المرور تتمدد وتتحول لخانات رمز من 6 أرقام، ثم علامة
   صح متحركة عند نجاح التحقق فقط. كود أصلي بالكامل: إدخال ولصق
   كامل وحذف وأسهم وتنقل تلقائي وإرسال تلقائي عند الاكتمال، وخطأ
   يهزّ الخانات ويحمّرها دون فقدان الأرقام المدخلة. */
function otpDigits(str){
 return String(str||'').replace(/[٠-٩]/g,function(ch){
  return String(ch.charCodeAt(0)-0x660);
 }).replace(/\D/g,'');
}
function otpBoxes(){return $$('.otp-box');}
function otpValue(){
 return otpBoxes().map(function(b){return b.value;}).join('');
}
function otpSync(){
 var boxes=otpBoxes();
 boxes.forEach(function(b){
  b.classList.toggle('filled',!!b.value);
 });
 var hidden=$('#verifyCode');
 if(hidden)hidden.value=otpValue();
 if(ui.pendingVerify)ui.pendingVerify.codeDraft=otpValue();
}
function otpFocus(i){
 var boxes=otpBoxes();
 var b=boxes[Math.max(0,Math.min(5,i))];
 if(b){b.focus();try{b.select();}catch(e){}}
}
function otpFocusSoon(){
 var reduced=window.matchMedia&&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 setTimeout(function(){otpFocus(0);},reduced?30:640);
}
var _otpSubmitting=false;
function otpAutoSubmit(){
 if(_otpSubmitting)return;
 var btn=$('#verifySubmit');
 if(btn)btn.click();
}
function otpSetFrom(start,str){
 var boxes=otpBoxes(),digits=otpDigits(str),i;
 for(i=0;i<digits.length&&start+i<6;i++)
  boxes[start+i].value=digits[i];
 otpSync();
 if(/^\d{6}$/.test(otpValue()))otpAutoSubmit();
 else otpFocus(Math.min(5,start+digits.length));
}
function otpShake(msg){
 var wrap=$('#otpWrap');if(!wrap)return;
 wrap.classList.remove('otp-done');
 wrap.classList.add('otp-error');
 wrap.classList.remove('otp-shake');
 void wrap.offsetWidth;
 wrap.classList.add('otp-shake');
 otpBoxes().forEach(function(b){
  b.setAttribute('aria-invalid','true');
 });
 var st=$('#otpStatus');
 if(st)st.textContent=msg||'';
}
function otpClearError(){
 var wrap=$('#otpWrap');if(!wrap)return;
 wrap.classList.remove('otp-error','otp-shake');
 otpBoxes().forEach(function(b){
  b.removeAttribute('aria-invalid');
 });
 var st=$('#otpStatus');if(st)st.textContent='';
}
function otpPlaySuccess(){
 var wrap=$('#otpWrap');
 var st=$('#otpStatus');
 if(st)st.textContent=tt('تم التحقق بنجاح','Verified successfully');
 if(!wrap)return Promise.resolve();
 wrap.classList.remove('otp-error','otp-shake');
 wrap.classList.add('otp-done');
 var reduced=window.matchMedia&&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 return new Promise(function(resolve){
  setTimeout(resolve,reduced?80:980);
 });
}
function otpBoxesHTML(draft,morph){
 var h='<div class="otp-wrap'+(morph?' otp-morph':'')+'" id="otpWrap" '+
  'dir="ltr" role="group" aria-labelledby="verifyCodeLabel">';
 for(var i=0;i<6;i++){
  var d=(draft||'')[i]||'';
  h+='<input class="otp-box'+(d?' filled':'')+'" id="verifyCode'+i+'" '+
   'data-otp-i="'+i+'" style="--i:'+i+'" inputmode="numeric" '+
   'autocomplete="'+(i===0?'one-time-code':'off')+'" maxlength="1" '+
   'aria-label="'+esc(tt('الرقم '+(i+1)+' من 6',
     'Digit '+(i+1)+' of 6'))+'" value="'+esc(d)+'">';
 }
 h+='<span class="otp-check" aria-hidden="true">'+
  '<svg viewBox="0 0 52 52">'+
  '<circle class="otp-check-ring" cx="26" cy="26" r="24" fill="none"/>'+
  '<path class="otp-check-mark" d="M15 27l7.5 7.5L37 19" fill="none"/>'+
  '</svg></span></div>';
 return h;
}
function otpIsBox(el){
 return !!(el&&el.classList&&el.classList.contains('otp-box'));
}
document.addEventListener('input',function(e){
 if(!otpIsBox(e.target))return;
 otpClearError();
 var i=parseInt(e.target.getAttribute('data-otp-i'),10)||0;
 var digits=otpDigits(e.target.value);
 if(!digits){e.target.value='';otpSync();return;}
 if(digits.length>1){otpSetFrom(i,digits);return;}
 e.target.value=digits;
 otpSync();
 if(/^\d{6}$/.test(otpValue()))otpAutoSubmit();
 else if(i<5)otpFocus(i+1);
});
document.addEventListener('keydown',function(e){
 if(!otpIsBox(e.target))return;
 var i=parseInt(e.target.getAttribute('data-otp-i'),10)||0;
 var boxes=otpBoxes();
 if(e.key==='Backspace'){
  e.preventDefault();otpClearError();
  if(e.target.value){e.target.value='';otpSync();}
  else if(i>0){boxes[i-1].value='';otpSync();otpFocus(i-1);}
 }else if(e.key==='Delete'){
  e.preventDefault();otpClearError();
  e.target.value='';otpSync();
 }else if(e.key==='ArrowRight'){
  e.preventDefault();otpFocus(i+1);
 }else if(e.key==='ArrowLeft'){
  e.preventDefault();otpFocus(i-1);
 }else if(e.key==='Home'){
  e.preventDefault();otpFocus(0);
 }else if(e.key==='End'){
  e.preventDefault();otpFocus(5);
 }
});
document.addEventListener('paste',function(e){
 if(!otpIsBox(e.target))return;
 var clip=e.clipboardData||window.clipboardData;
 var digits=otpDigits(clip&&clip.getData?clip.getData('text'):'');
 if(!digits)return;
 e.preventDefault();otpClearError();
 var i=parseInt(e.target.getAttribute('data-otp-i'),10)||0;
 /* لصق رمز كامل يبدأ من أول خانة دائمًا */
 otpSetFrom(digits.length>=6?0:i,digits);
});
document.addEventListener('focusin',function(e){
 if(otpIsBox(e.target)){
  try{e.target.select();}catch(err){}
 }
});
function verifyPanelHTML(){
 var pv=ui.pendingVerify||{email:'',devCode:'',resendAfterSec:0};
 var morph=!!ui.otpMorph;ui.otpMorph=false;
 var h='<form id="verifyForm" novalidate>'+
  '<h2 class="verify-title">'+esc(t('verifyTitle'))+'</h2>'+
  '<p class="sub" style="line-height:1.85">'+
  esc(t('verifyHint',{email:pv.email}))+'</p>';
 if(pv.devCode)
  h+='<div class="auth-note"><b>'+esc(t('devVerifyCode'))+'</b><br>'+
   '<span dir="ltr" id="devVerifyCode">'+esc(pv.devCode)+'</span></div>';
 h+='<div class="field"><label for="verifyEmail">'+esc(t('emailLabel'))+'</label>'+
  '<input id="verifyEmail" type="email" dir="ltr" style="text-align:left" '+
  'autocomplete="email" value="'+esc(pv.email||'')+'"></div>'+
  '<div class="field"><label id="verifyCodeLabel" for="verifyCode0">'+
  esc(t('verifyCodeLabel'))+'</label>'+
  otpBoxesHTML(pv.codeDraft||'',morph)+
  '<input type="hidden" id="verifyCode" value="'+
  esc(pv.codeDraft||'')+'">'+
  '<p class="otp-status" id="otpStatus" role="status" '+
  'aria-live="polite"></p></div>'+
  '<button class="btn block" type="submit" id="verifySubmit" '+
  'style="padding:15px;font-size:16px">'+
  esc(t('verifyButton'))+'</button></form>'+
  '<button type="button" class="btn ghost block" id="resendCodeBtn" '+
  'data-action="resend-code" style="margin-top:12px">'+
  esc(t('resendCode'))+'</button>';
 return h;
}
var _resendTimer=null;
function startResendCountdown(sec){
 var btn=$('#resendCodeBtn');if(!btn)return;
 if(_resendTimer){clearInterval(_resendTimer);_resendTimer=null;}
 var left=Math.max(0,Math.ceil(sec||0));
 function paint(){
  if(!document.contains||!document.contains(btn)){
   if(_resendTimer)clearInterval(_resendTimer);_resendTimer=null;return;
  }
  if(left>0){
   btn.disabled=true;
   btn.textContent=t('resendInSec',{sec:left});
  }else{
   btn.disabled=false;
   btn.textContent=t('resendCode');
   if(_resendTimer){clearInterval(_resendTimer);_resendTimer=null;}
  }
 }
 paint();
 if(left>0)_resendTimer=setInterval(function(){left--;paint();},1000);
}
function vAuth(){
 if(isLoggedIn()){
  return pageHead(t('account'))+
   '<div class="auth-card"><div class="card">'+
   '<div style="display:flex;align-items:center;gap:13px">'+myAvatarHTML('')+
   '<div style="flex:1;min-width:0"><div style="font-weight:900;font-size:19px">'+esc(S.profile.name)+'</div>'+
   '<div class="sub" dir="ltr" style="text-align:start">@'+esc(AUTH.user.username)+' · '+esc(AUTH.user.email)+'</div></div></div>'+
   syncLineHTML()+
   t('myProfile_872bd')+
   '<button class="btn ghost block" data-action="sync-now" style="margin-top:12px">'+ic('refresh','sm')+t('syncNow_b2537')+
   '<button class="logout-btn" data-action="logout" style="margin-top:12px">'+ic('back','sm')+t('logOut_9e8b6')+
   '</div></div>';
 }
 var tab=ui.authTab||'login';
 var h=pageHead(t('account'));
 h+='<div class="auth-hero"><img src="assets/musashi-display.jpg" alt="'+esc(t('musashiLogoAlt'))+'" width="720" height="1280" loading="lazy" decoding="async"><div class="auth-hero-name">Musashi</div></div>';
 h+='<div class="auth-card">';
 if(!backendUrl()){
  h+=t('theBackendIsNotConnectedYet_f32c0')+
   t('backendURL_92ff2')+
   '<input id="authBackendUrl" dir="ltr" style="text-align:left" placeholder="'+tt('الصق رابط الخادم هنا','Paste the server URL here')+'" value="">'+
   t('localExampleHttpLocalhostOrYour_64396')+
   t('saveURLAndTestIt_46ed9');
  return h+'</div>';
 }
 h+='<div class="auth-tabs">'+
  [['login',t('logIn')],['register',t('createAccount')],['forgot',t('resetPassword')]]
  .map(function(tabItem){
   return '<button class="'+(tab===tabItem[0]?'on':'')+'" data-action="auth-tab" data-id="'+tabItem[0]+'">'+tabItem[1]+'</button>';
  }).join('')+'</div>';
 if(tab==='verify'){
  h+=verifyPanelHTML();
 }else if(tab==='register'){
  h+='<form id="registerForm" novalidate>'+
   '<div class="reg-avatar">'+
   '<div class="reg-avatar-pic">'+
   '<span id="regAvatarPreview">'+myAvatarHTML('lg')+'</span>'+
   '<button type="button" class="reg-avatar-cam" data-action="reg-avatar-pick" '+
   'aria-label="'+esc(t('chooseProfilePicture'))+'">'+ic('camera','sm')+'</button>'+
   '</div>'+
   '<input type="file" id="regAvatarFile" accept="image/*" hidden>'+
   '<div class="hint">'+esc(t('profilePictureOptionalHint'))+'</div></div>'+
   '<div class="field"><label for="regName">'+esc(t('displayNameLabel'))+'</label>'+
   '<input id="regName" maxlength="40" placeholder="'+esc(t('displayNamePlaceholder'))+'" value="'+esc(S.profile.name||'')+'"></div>'+
   '<div class="field"><label for="regUser">'+esc(t('usernameLabel'))+'</label>'+
   '<input id="regUser" dir="ltr" style="text-align:left" maxlength="32" autocapitalize="none" autocomplete="username" placeholder="reader.1">'+
   '<div class="hint">'+esc(t('toCharactersLowercaseEnglishLettersAnd_fa9b3').replace(/<[^>]*>/g,''))+'</div>'+
   '<div class="user-status" id="regUserStatus"></div></div>'+
   '<div class="field"><label for="regEmail">'+esc(t('emailLabel'))+'</label>'+
   '<input id="regEmail" type="email" dir="ltr" style="text-align:left" autocomplete="email" placeholder="'+tt('اكتب بريدك هنا','you@example.com')+'">'+
   emailDomainChipsHTML('regEmail')+'</div>'+
   passwordFieldHTML('regPass',t('passwordLabel'),'new-password',true)+
   '<div class="field"><label>'+esc(t('gender'))+'</label>'+
   '<div class="gender-seg" role="radiogroup" aria-label="'+esc(t('gender'))+'">'+
   '<label><input type="radio" name="regGender" value="male"'+(S.profile.gender==='male'?' checked':'')+'><span>'+esc(t('male'))+'</span></label>'+
   '<label><input type="radio" name="regGender" value="female"'+(S.profile.gender==='female'?' checked':'')+'><span>'+esc(t('female'))+'</span></label>'+
   '</div></div>'+
   '<div class="field"><label for="regBirth">'+esc(t('birthDate'))+'</label>'+
   '<input id="regBirth" type="date" max="'+maxBirthDate()+'" value="'+esc(S.profile.birth||'')+'">'+
   '<div class="hint">'+esc(t('minAge13Hint'))+'</div></div>'+
   /* رمز إعداد المشرف يظهر للمالك فقط عند فتح التسجيل مع setup=1 */
   (ownerSetupVisible()
    ?'<details class="field"><summary>'+
     esc(tt('رمز إعداد المشرف (للمالك فقط، اختياري)','Admin setup code (owner only, optional)'))+
     '</summary><input id="regAdminSetup" type="password" dir="ltr" '+
     'style="text-align:left" autocomplete="off" '+
     'placeholder="'+esc(tt('رمز المالك','Owner code'))+'"></details>'
    :'')+
   registerConsentHTML()+
   '<button class="btn block" type="submit" id="regSubmit" disabled style="padding:15px;font-size:16px">'+
   esc(t('createAccountSubmit'))+'</button></form>'+
   t('whenYouCreateAnAccountYour_beb35');
 }else if(tab==='forgot'){
  h+='<form id="forgotForm" novalidate>'+
   t('email_c93e1')+
   t('sendResetCode_d4ac3');
  if(ui.devToken)
   h+=t('developmentModeNoSMTPEmailConfigured_c76e2')+esc(ui.devToken)+'</span></div>';
  h+='<form id="resetForm" novalidate style="margin-top:20px">'+
   t('resetCodeInputIdResetTokenDir_59efd')+esc(ui.devToken||'')+'"></div>'+
   passwordFieldHTML('resetPass',t('newPasswordLabel'),'new-password',true)+
   '<button class="btn block" type="submit" id="resetSubmit" disabled style="padding:15px;font-size:16px">'+
   esc(t('setNewPassword_bd868').replace(/<[^>]*>/g,''))+'</button></form>';
 }else{
  h+='<form id="loginForm" novalidate>'+
   t('emailOrUsername_252b0')+
   passwordFieldHTML('loginPass',t('passwordLabel'),'current-password',false)+
   t('logInAndMergeMyLocal_9580d')+
   t('guestDataOnThisDeviceMerges_e46ff');
 }
 h+='<div class="auth-note">'+esc(tt(
  'الحساب يُحفظ على خادم الموقع. رابط الخادم يظهر في الإعدادات.',
  'The account is saved on the site server. The server URL is in Settings.'))+'</div>';
 return h+'</div>';
}
function ownerSetupVisible(){
 try{
  var q=String((typeof location!=='undefined'&&location.search)||'');
  return /(?:^|[?&])setup=1(?:&|$)/.test(q);
 }catch(e){return false;}
}
ACTIONS['auth-tab']=function(id){ui.authTab=id;render(true);};
ACTIONS['reg-avatar-pick']=function(){
 var inp=$('#regAvatarFile');if(inp)inp.click();
};
ACTIONS['crop-zoom-in']=function(){setCropZoom(1.25);};
ACTIONS['crop-zoom-out']=function(){setCropZoom(0.8);};
ACTIONS['crop-cancel']=function(){closeAvatarCropper();};
ACTIONS['crop-save']=function(){saveAvatarCrop();};
ACTIONS['toggle-password']=function(id,el){
 var inp=$('#'+id);if(!inp)return;
 var show=inp.type==='password';
 inp.type=show?'text':'password';
 el.innerHTML=ic(show?'eyeOff':'eye','sm');
 el.setAttribute('aria-label',t(show?'hidePassword':'showPassword'));
 inp.focus();
};
ACTIONS['email-domain']=function(domain,el){
 var inp=$('#'+(el.getAttribute('data-input')||'regEmail'));
 if(!inp)return;
 inp.value=emailWithDomain(inp.value,domain);
 inp.focus();
};
ACTIONS['resend-code']=function(){
 var emailInp=$('#verifyEmail');
 var pv=ui.pendingVerify||(ui.pendingVerify={email:'',devCode:'',resendAfterSec:0});
 if(emailInp&&emailInp.value.trim())pv.email=emailInp.value.trim();
 if(!pv.email){toast(t('enterYourEmail'));return;}
 api('/api/auth/resend-verification',{method:'POST',body:{email:pv.email}})
  .then(function(res){
   pv.devCode=res.devCode||'';
   pv.resendAfterSec=res.resendAfterSec||0;
   toast(t('codeResent'));
   render(true);
   startResendCountdown(pv.resendAfterSec);
  }).catch(function(e){
   toast(authErrorText(e));
   if(e&&e.data&&e.data.retryAfterSec)startResendCountdown(e.data.retryAfterSec);
  });
};
ACTIONS['save-backend-auth']=function(){
 var inp=$('#authBackendUrl');
 var url=inp?inp.value.trim():'';
 if(url&&!/^https?:\/\//i.test(url))url='http://'+url;
 setBackendUrl(url);
 if(!backendUrl()){toast(t('enterTheBackendURLFirst'));return;}
 api('/api/developer-card').then(function(){toast(t('backendConnected'));render(true);})
  .catch(function(e){apiErrToast(e);render(true);});
};
document.addEventListener('input',function(e){
 if(e.target.id==='regUser')refreshUserStatus('#regUser','#regUserStatus');
 if(e.target.id==='regPass')refreshPasswordCriteria('regPass','regSubmit');
 if(e.target.id==='resetPass')refreshPasswordCriteria('resetPass','resetSubmit');
});
document.addEventListener('submit',function(e){
 var guestProfile={name:S.profile.name,username:S.profile.username,bio:S.profile.bio};
 if(e.target.id==='loginForm'){
  e.preventDefault();
  var identifier=$('#loginId').value.trim(),pass=$('#loginPass').value;
  if(!identifier||!pass){toast(t('enterYourEmailUsernameAndPassword'));return;}
  api('/api/auth/login',{method:'POST',body:{email:identifier,password:pass}})
   .then(function(data){return afterAuth(data,guestProfile);})
   .then(function(){toast(t('welcomeBack_fd745')+S.profile.name);go('profile');})
   .catch(function(err){
    if(err&&err.error==='email_not_verified'){
     ui.pendingVerify={email:(err.data&&err.data.email)||identifier,
      devCode:'',resendAfterSec:0};
     ui.authTab='verify';ui.otpMorph=true;
     toast(authErrorText(err));
     render(true);
     otpFocusSoon();
     return;
    }
    toast(authErrorText(err));
   });
 }
 if(e.target.id==='registerForm'){
  e.preventDefault();
  var name=$('#regName').value.trim(),
      user=$('#regUser').value.trim().toLowerCase(),
      email=$('#regEmail').value.trim(),rpass=$('#regPass').value,
      genderEl=document.querySelector('input[name="regGender"]:checked'),
      gender=genderEl?genderEl.value:'',
      birth=$('#regBirth').value;
  if(!name){toast(t('enterDisplayName'));$('#regName').focus();return;}
  if(!isValidUsername(user)){toast(t('usernameInvalidRule'));return;}
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){toast(t('errInvalidEmail'));return;}
  if(!passwordCriteria(rpass).ok){toast(t('passwordMustMeetAll'));return;}
  if(gender!=='male'&&gender!=='female'){toast(t('chooseGender'));return;}
  if(!birth){toast(t('enterBirthDate'));return;}
  if(!birthAgeOk(birth)){toast(t('underageError'));return;}
  if(!registerConsentOk())return;
  /* احفظ بيانات الضيف محليًا حتى تندمج بعد التفعيل بلا فقد */
  S.profile.name=name;S.profile.gender=gender;S.profile.birth=birth;save();
  var setupEl=$('#regAdminSetup');
  var regBody={email:email,username:user,password:rpass,displayName:name,
    gender:gender,birth:birth};
  if(setupEl&&setupEl.value.trim())
   regBody.adminSetupToken=setupEl.value.trim();
  api('/api/auth/register',{method:'POST',body:regBody})
   .then(function(res){
    ui.pendingVerify={email:res.email||email,devCode:res.devCode||'',
     resendAfterSec:res.resendAfterSec||0};
    ui.authTab='verify';ui.otpMorph=true;
    toast(t('accountCreatedVerify'));
    render(true);
    startResendCountdown(ui.pendingVerify.resendAfterSec);
    otpFocusSoon();
   }).catch(function(err){
    if(err&&err.error==='email_taken'&&err.data&&err.data.verificationRequired){
     ui.pendingVerify={email:email,devCode:'',resendAfterSec:0};
     ui.authTab='verify';ui.otpMorph=true;
     toast(authErrorText(err));
     render(true);
     otpFocusSoon();
     return;
    }
    toast(authErrorText(err));
   });
 }
 if(e.target.id==='verifyForm'){
  e.preventDefault();
  var pv=ui.pendingVerify||{};
  var vEmail=$('#verifyEmail');
  if(vEmail&&vEmail.value.trim())pv.email=vEmail.value.trim();
  var code=$('#verifyCode').value.trim();
  if(!/^\d{6}$/.test(code)){
   toast(t('enterVerifyCode'));
   otpShake(t('enterVerifyCode'));
   otpFocus(otpValue().length);
   return;
  }
  if(_otpSubmitting)return;
  _otpSubmitting=true;
  var submitBtn=$('#verifySubmit');
  if(submitBtn)submitBtn.disabled=true;
  api('/api/auth/verify-email',{method:'POST',
   body:{email:pv.email,code:code}})
   .then(function(data){
    /* علامة الصح بعد نجاح التحقق من السيرفر فقط */
    return otpPlaySuccess().then(function(){return data;});
   })
   .then(function(data){
    ui.pendingVerify=null;ui.authTab='login';
    return afterAuth(data,guestProfile);
   })
   .then(function(){
    _otpSubmitting=false;
    toast(t('welcome_1d262')+S.profile.name+t('yourAccountWasCreatedAndYour_29722'));
    go('profile');
   }).catch(function(err){
    _otpSubmitting=false;
    var btn=$('#verifySubmit');
    if(btn)btn.disabled=false;
    var msg=authErrorText(err);
    if(err&&err.data&&typeof err.data.attemptsLeft==='number'&&err.data.attemptsLeft>0)
     msg+=' — '+t('attemptsLeft',{n:err.data.attemptsLeft});
    toast(msg);
    otpShake(msg);
   });
 }
 if(e.target.id==='forgotForm'){
  e.preventDefault();
  var femail=$('#forgotEmail').value.trim();
  if(!femail){toast(t('enterYourEmail'));return;}
  api('/api/auth/forgot',{method:'POST',body:{email:femail}})
   .then(function(res){
    ui.devToken=res.devToken||'';
    toast(res.detail||t('ifTheEmailIsRegisteredA_23a10'));
    render(true);
   }).catch(apiErrToast);
 }
 if(e.target.id==='resetForm'){
  e.preventDefault();
  var token=$('#resetToken').value.trim(),npass=$('#resetPass').value;
  if(!token){toast(t('pasteTheResetCode'));return;}
  if(!passwordCriteria(npass).ok){toast(t('passwordMustMeetAll'));return;}
  api('/api/auth/reset',{method:'POST',body:{token:token,newPassword:npass}})
   .then(function(){
    ui.devToken='';ui.authTab='login';
    toast(t('passwordChangedLogInAgain'));
    render(true);
   }).catch(function(err){toast(authErrorText(err));});
 }
});



/* ============ المرحلة 3: إدارة كتالوج المشرف ============
   صفحة إدخال المحتوى المرخّص: أعمال وفصول وصفحات (رفع صور أو
   روابط يملك المالك حقها) وبلاغات الصفحات المعطوبة. للمشرف فقط؛
   الباكند يفرض الصلاحية فعليًا على كل نقطة إدارة. */
function isAdminUser(){
 return !!(isLoggedIn()&&AUTH.user&&AUTH.user.role==='admin');
}
function fetchAdminCatalog(force,append){
 if(!backendUrl()||!isAdminUser())return Promise.resolve();
 var a=ui.admin;
 if(a.state==='loading')return Promise.resolve();
 if(!force&&a.state==='ok')return Promise.resolve();
 a.state='loading';a.error=null;
 var page=append?(a.page||1)+1:1;
 return Promise.all([
  api('/api/admin/catalog/works?page='+page+'&limit=30&sort=updated'),
  api('/api/admin/page-reports?status=open')
 ]).then(function(parts){
  var works=(parts[0].works||[]).map(function(raw){
   normalizeWork(raw);return raw;});
  a.works=append?(a.works||[]).concat(works):works;
  a.page=parts[0].page||page;a.total=parts[0].total||a.works.length;
  a.hasMore=!!parts[0].hasMore;
  a.reports=parts[1].reports||[];
  a.state='ok';
  if(a.selectedId)return fetchAdminChapters(a.selectedId,true);
  if(view==='adminCatalog')render(true);
 }).catch(function(e){
  a.state='error';a.error=e;
  if(view==='adminCatalog')render(true);
 });
}
function fetchAdminChapters(workId,skipRender){
 return api('/api/admin/catalog/works/'+encodeURIComponent(workId))
 .then(function(res){
  ui.admin.selectedId=workId;
  ui.admin.chapters=res.chapters||[];
  if(res.work)normalizeWork(res.work);
  if(view==='adminCatalog'&&!skipRender)render(true);
  if(view==='adminCatalog'&&skipRender)render(true);
 }).catch(apiErrToast);
}
function readFileDataUrl(file){
 return new Promise(function(resolve,reject){
  var reader=new FileReader();
  reader.onload=function(){resolve(reader.result);};
  reader.onerror=function(){reject(new Error(t('couldNotReadTheFile')));};
  reader.readAsDataURL(file);
 });
}
function adminWorkFormHTML(){
 var a=ui.admin;
 var editing=a.editingId
  ?(a.works||[]).filter(function(w){return w.id===a.editingId;})[0]:null;
 var v=editing||{};
 return '<form id="adminWorkForm" class="card" style="margin-top:14px">'+
  '<b style="font-size:17px">'+(editing?t('editTitle'):t('addANewTitle'))+'</b>'+
  '<div class="admin-form-grid" style="margin-top:14px">'+
  t('titleInputIdAwTitleMaxlengthRequired_f7437')+esc(v.title||'')+t('placeholderTitleAsReadersWillSee_cb726')+
  t('urlIdOptionalInputIdAwSlug_3a592')+esc(editing?v.id:'')+'" '+(editing?'disabled':'')+' placeholder="my-work">'+
  t('lowercaseLettersNumbersAndDashesGenerated_2f61d')+
  t('authorInputIdAwAuthorMaxlengthValue_8e1c4')+esc(v.author||'')+'"></div>'+
  t('genresInputIdAwGenresValue_230d4')+esc((v.genres||[]).join(t('text_8715d')))+t('placeholderActionFantasyDrama_cdb41')+
  t('separateWithCommasUpTo_97174')+
  t('status_38688')+
   [['ongoing',t('ongoing')],['completed',t('completed')],['hiatus',t('onHiatus')],['cancelled',t('cancelled')]]
   .map(function(o){return '<option value="'+o[0]+'" '+((v.status||'ongoing')===o[0]?'selected':'')+'>'+o[1]+'</option>';}).join('')+
  '</select></div>'+
  t('yearInputIdAwYearTypeNumber_02d57')+esc(v.year||'')+'"></div>'+
  t('coverURLInputIdAwCoverUrlDir_13629')+esc(v.coverUrl&&v.coverUrl.indexOf('/uploads/')!==0?v.coverUrl:'')+'" placeholder="https://...">'+
  t('aLinkYouHaveRightsTo_dda8d')+
  t('uploadACoverFromYourDevice_3024a')+
  t('pngJPEGWebPGIFAVIFType_2c131')+
  '</div>'+
  t('description_4e764')+esc(v.description||'')+'</textarea></div>'+
  '<label class="check-row"><input id="awPublished" type="checkbox" '+((!editing||v.published)?'checked':'')+t('publishedForReaders_78492')+
  '<div style="display:flex;gap:10px;flex-wrap:wrap">'+
  '<button class="btn" type="submit">'+(editing?t('saveChanges'):t('addTitle'))+'</button>'+
  (editing?t('newTitle_a566c'):'')+
  '</div></form>';
}
function adminChapterFormHTML(){
 var a=ui.admin;
 if(!a.selectedId)return'';
 var w=(a.works||[]).filter(function(x){return x.id===a.selectedId;})[0];
 var chapters=a.chapters||[];
 var nextNum=chapters.length
  ?Math.max.apply(null,chapters.map(function(c){return c.number;}))+1:1;
 var h=t('chaptersOf_0b357')+esc(w?w.title:a.selectedId)+'»</h2>'+
  '<span class="count-blue">'+chapters.length+t('chapter_0b8e5');
 if(chapters.length){
  h+='<div class="card" style="padding-top:6px;padding-bottom:6px">'+
   chapters.slice().sort(function(x,y){return y.number-x.number;})
   .map(function(ch){
    return '<div class="row"><span class="num badge">'+ch.number+'</span>'+
     t('chapter_5f2bd')+ch.number+
     (ch.title?' · '+esc(ch.title):'')+'</span>'+
     '<span class="m">'+ch.pageCount+t('page_f72ec')+(ch.published?t('published'):t('draft'))+'</span></span>'+
     '<button class="btn ghost" data-action="admin-add-pages" data-id="'+esc(ch.id)+t('addPages_181d3')+
     '<button class="icon-btn" data-action="admin-del-chapter" data-id="'+esc(ch.id)+t('ariaLabelDeleteChapterStyleColor_58058')+ic('trash')+'</button></div>';
   }).join('')+'</div>';
 }else{
  h+=emptyHTML('book',t('noChaptersYet'),t('addTheFirstChapterWithIts_52289'));
 }
 h+='<form id="adminChapterForm" class="card" style="margin-top:14px">'+
  t('addAChapter_488e2')+
  '<div class="admin-form-grid" style="margin-top:14px">'+
  t('chapterNumberInputIdAcNumberType_63acb')+nextNum+'"></div>'+
  t('chapterTitle_54a50')+
  '</div>'+
  t('pageURLs_f70e7')+
  t('oneURLPerLineInOrder_dee9c')+
  t('orUploadPageImagesFromYour_b42e6')+
  '<input id="acPageFiles" class="admin-file" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,image/avif">'+
  t('addedAfterTheURLsInSelection_beca0')+
  t('publishedForReaders_d4076')+
  t('addChapterAndPages_ca82a');
 return h;
}
function vAdminCatalog(){
 var h=pageHead(t('catalogAdmin'));
 if(!backendUrl()){
  return h+emptyHTML('book',t('adminNeedsTheBackend'),
   t('theSiteCatalogIsEnteredAnd_07b94'))+
   t('setBackendURL_4d2c3');
 }
 if(!isLoggedIn()){
  return h+emptyHTML('user',t('logInAsAdmin'),
   t('addingTitlesAndChaptersIsAdmin_787fa'))+
   t('logIn_9793c');
 }
 if(!isAdminUser()){
  return h+emptyHTML('shield',t('thisPageIsAdminOnly'),
   t('yourCurrentAccountIsNotAn_1c5b9'));
 }
 fetchAdminCatalog();
 var a=ui.admin;
 h+=t('hereTheSiteOwnerAddsLicensed_d01c7');
 h+='<button class="btn ghost block" data-action="admin-refresh">'+ic('refresh','sm')+t('refreshListAndReports_dd677');
 if(a.state==='loading'&&!(a.works||[]).length){
  h+='<div style="margin-top:16px">'+skeletonGridHTML(4)+
   t('loadingTheCatalog_81a74');
  return h;
 }
 if(a.state==='error'){
  h+=emptyHTML('alert',t('couldNotLoadCatalogAdmin'),
   t('theBackendIsNotRespondingOr_213ec'))+
   t('retry_66116');
  return h;
 }
 h+=adminWorkFormHTML();
 h+=t('catalogTitles_c0b94')+(a.total||0)+t('title_52bcf');
 if(!(a.works||[]).length){
  h+=emptyHTML('book',t('theCatalogIsEmptyYet'),
   t('addYourFirstLicensedTitleFrom_8ba31'));
 }else{
  h+='<div class="card" style="padding-top:6px;padding-bottom:6px">'+
   a.works.map(function(raw){
    var w=work(raw.id)||normalizeWork(raw);
    return '<div class="row"><button class="admin-work-row" data-action="admin-select-work" data-id="'+esc(raw.id)+'" style="flex:1;min-width:0;padding:0">'+
     coverHTML(w,false)+
     '<span class="info"><span class="t ltr" style="display:block">'+esc(raw.title)+'</span>'+
     '<span class="m">'+esc(statusLabel(w))+' · '+(raw.chapterCount||0)+t('chapter_87032')+
     (raw.published?t('published'):t('draft'))+'</span></span></button>'+
     '<button class="btn ghost" data-action="admin-edit-work" data-id="'+esc(raw.id)+t('edit_eceb4')+
     '<button class="icon-btn" data-action="admin-del-work" data-id="'+esc(raw.id)+t('ariaLabelDeleteTitleStyleColor_72a76')+ic('trash')+'</button></div>';
   }).join('')+'</div>';
  if(a.hasMore)
   h+=t('loadMoreTitles_e6063');
 }
 h+=adminChapterFormHTML();
 h+=t('brokenPageReports_fe1b0')+
  '<span class="count-blue">'+(a.reports||[]).length+t('openReports_4f95b');
 if(!(a.reports||[]).length){
  h+=emptyHTML('checkCircle',t('noOpenReports'),t('readerReportsAboutBrokenPagesWill_3a331'));
 }else{
  h+=a.reports.map(function(r){
   return '<div class="card" style="margin-bottom:12px">'+
    '<b>'+esc(r.workTitle||r.workId)+'</b>'+
    t('chapter_c0658')+r.chapterNumber+t('page_91e92')+r.pageNumber+
    ' · '+(r.guest?t('guest'):'@'+esc(r.reporter||''))+' · '+dayLabel(r.createdAt)+' '+fmtTime(r.createdAt)+'</div>'+
    (r.reason?'<p style="line-height:1.8;margin:6px 0">'+esc(r.reason)+'</p>':'')+
    '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">'+
    '<button class="btn" data-action="admin-report-status" data-id="'+esc(r.id)+t('resolvedFixed_5193d')+
    '<button class="btn ghost" data-action="admin-report-status" data-id="'+esc(r.id)+t('dismissedDismiss_57467')+
    '<button class="btn ghost" data-action="read" data-id="'+esc(r.workId)+'" data-ch="'+esc(r.chapterNumber)+t('openChapter_e31dd')+
    '</div></div>';
  }).join('');
 }
 return h;
}
function afterAdminMutation(msg){
 resetCatalogCache();
 ui.admin.state='idle';
 fetchAdminCatalog(true).then(function(){
  if(view==='adminCatalog')render(true);
 });
 toast(msg);
}
ACTIONS['admin-refresh']=function(){
 ui.admin.state='idle';fetchAdminCatalog(true);render(true);
};
ACTIONS['admin-more-works']=function(){fetchAdminCatalog(true,true);};
ACTIONS['admin-new-work']=function(){
 ui.admin.editingId=null;render(true);window.scrollTo(0,0);
};
ACTIONS['admin-edit-work']=function(id){
 ui.admin.editingId=id;render(true);window.scrollTo(0,0);
};
ACTIONS['admin-select-work']=function(id){
 fetchAdminChapters(id);
};
ACTIONS['admin-del-work']=function(id){
 var raw=(ui.admin.works||[]).filter(function(w){return w.id===id;})[0];
 confirmModal(t('deleteTitle'),
  t('willDelete')+(raw?raw.title:id)+t('andItsChaptersAndUploadedPages_73d63'),
  t('deleteTitle'),function(){
   api('/api/admin/catalog/works/'+encodeURIComponent(id),
    {method:'DELETE'}).then(function(){
     if(ui.admin.selectedId===id){ui.admin.selectedId=null;ui.admin.chapters=[];}
     if(ui.admin.editingId===id)ui.admin.editingId=null;
     afterAdminMutation(t('titleDeletedFromTheCatalog'));
    }).catch(apiErrToast);
  });
};
ACTIONS['admin-del-chapter']=function(id){
 confirmModal(t('deleteChapter'),t('thisChapterAndItsUploadedPages_2eef9'),
  t('deleteChapter'),function(){
   api('/api/admin/catalog/chapters/'+encodeURIComponent(id),
    {method:'DELETE'}).then(function(){
     afterAdminMutation(t('chapterDeleted'));
    }).catch(apiErrToast);
  });
};
ACTIONS['admin-add-pages']=function(id){
 ui.modal={adminChapterId:id};
 openModal(t('addPagesToTheChapter_c671d')+
  t('pageURLs_fa600')+
  '<textarea id="apPageUrls" rows="4" dir="ltr" style="text-align:left" placeholder="https://.../page.jpg"></textarea>'+
  t('oneURLPerLineInOrder_dee9c')+
  t('orUploadImagesFromYourDevice_c0adf')+
  '<input id="apPageFiles" class="admin-file" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,image/avif"></div>'+
  t('cancel_d4b3d')+
  t('addPages_c2536'));
};
function collectAdminPages(urlsText,fileInput){
 var pages=String(urlsText||'').split(/\r?\n/)
  .map(function(u){return u.trim();}).filter(Boolean)
  .map(function(u){return {url:u};});
 var files=fileInput&&fileInput.files
  ?Array.prototype.slice.call(fileInput.files):[];
 return Promise.all(files.map(readFileDataUrl)).then(function(dataUrls){
  return pages.concat(dataUrls.map(function(d){return {dataUrl:d};}));
 });
}
ACTIONS['admin-add-pages-save']=function(){
 var chapterId=ui.modal&&ui.modal.adminChapterId;if(!chapterId)return;
 collectAdminPages(($('#apPageUrls')||{}).value,$('#apPageFiles'))
 .then(function(pages){
  if(!pages.length){toast(t('addAPageURLOrChoose_09ddf'));return null;}
  return api('/api/admin/catalog/chapters/'+
   encodeURIComponent(chapterId)+'/pages',
   {method:'POST',body:{pages:pages},timeout:120000});
 }).then(function(res){
  if(!res)return;
  closeModal();
  afterAdminMutation(t('pagesAddedToTheChapter'));
 }).catch(apiErrToast);
};
ACTIONS['admin-report-status']=function(id){
 var parts=String(id).split(':');
 api('/api/admin/page-reports/'+encodeURIComponent(parts[0]),
  {method:'PATCH',body:{status:parts[1]}}).then(function(){
   afterAdminMutation(parts[1]==='resolved'
    ?t('reportMarkedFixed'):t('reportDismissed'));
  }).catch(apiErrToast);
};
document.addEventListener('submit',function(e){
 if(e.target.id==='adminWorkForm'){
  e.preventDefault();
  var editingId=ui.admin.editingId;
  var body={
   title:$('#awTitle').value.trim(),
   author:$('#awAuthor').value.trim(),
   genres:$('#awGenres').value,
   status:$('#awStatus').value,
   year:$('#awYear').value?Number($('#awYear').value):'',
   description:$('#awDesc').value.trim(),
   published:$('#awPublished').checked
  };
  if(!editingId&&$('#awSlug').value.trim())
   body.id=$('#awSlug').value.trim().toLowerCase();
  var coverFile=$('#awCoverFile').files&&$('#awCoverFile').files[0];
  var coverUrl=$('#awCoverUrl').value.trim();
  var prepare=coverFile?readFileDataUrl(coverFile)
   .then(function(d){body.coverDataUrl=d;})
   :Promise.resolve().then(function(){
     var editingRaw=editingId?(ui.admin.works||[])
      .filter(function(w){return w.id===editingId;})[0]:null;
     var hadUploadedCover=editingRaw&&editingRaw.coverUrl&&
      editingRaw.coverUrl.indexOf('/uploads/')===0;
     /* لا نمسح غلافًا مرفوعًا لمجرد أن حقل الرابط فارغ */
     if(coverUrl||(editingId&&!hadUploadedCover))body.coverUrl=coverUrl;
    });
  prepare.then(function(){
   return api(editingId
    ?'/api/admin/catalog/works/'+encodeURIComponent(editingId)
    :'/api/admin/catalog/works',
    {method:editingId?'PATCH':'POST',body:body,timeout:120000});
  }).then(function(res){
   ui.admin.editingId=null;
   ui.admin.selectedId=res.work.id;
   afterAdminMutation(editingId?t('titleChangesSaved'):t('titleAddedToTheCatalogSelect_26a6e'));
  }).catch(apiErrToast);
 }
 if(e.target.id==='adminChapterForm'){
  e.preventDefault();
  var workId=ui.admin.selectedId;if(!workId)return;
  collectAdminPages($('#acPageUrls').value,$('#acPageFiles'))
  .then(function(pages){
   return api('/api/admin/catalog/works/'+encodeURIComponent(workId)+
    '/chapters',{method:'POST',timeout:180000,body:{
     number:Number($('#acNumber').value),
     title:$('#acTitle').value.trim(),
     published:$('#acPublished').checked,
     pages:pages
    }});
  }).then(function(){
   afterAdminMutation(t('chapterAndPagesAdded'));
  }).catch(apiErrToast);
 }
});

/* ============ المرحلة 4: PWA + تحميل دون إنترنت + Push + مشاركة ============
   - تثبيت التطبيق (beforeinstallprompt) وتسجيل Service Worker في
     سياق آمن فقط، مع تدهور رشيق على file:// أو بلا دعم.
   - الحفظ الأساسي بضغطة واحدة: صور الصفحات Blob في IndexedDB
     عند المستخدم فقط للقراءة داخل الموقع دون نت (الحجم من
     البايتات الفعلية، حذف/استئناف لكل صفحة). تصدير ملف الفصل واختيار
     مجلد (95-plus) خياران ثانويان بعد الحفظ أو في التخزين.
   - إشعارات فصول جديدة: Web Push عبر الباكند إن هُيئت مفاتيح VAPID،
     وفحص دوري داخل التطبيق (عند الفتح وكل 15 دقيقة وعند العودة
     للواجهة) ينشئ إشعارًا داخليًا حقيقيًا — بديل موثّق فعلي. */
ui.downloadsActive={};
ui.installPrompt=null;
ui.pushState='unknown';
ui.pushEndpoint='';
ui.swReg=null;

function dlKey(workId,chapter){return String(workId)+':'+chapter;}
function downloadEntry(workId,chapter){
 return (S.downloads||[]).filter(function(d){
  return d.workId===workId&&d.chapter===chapter;})[0]||null;
}
function upsertDownloadEntry(meta){
 var e=downloadEntry(meta.workId,meta.chapter);
 if(!e){
  e={workId:meta.workId,chapter:meta.chapter,at:meta.at||now()};
  S.downloads.unshift(e);
 }
 e.title=meta.title||e.title||'';
 e.sizeBytes=meta.sizeBytes;
 e.pageCount=meta.pageCount;
 e.totalPages=meta.totalPages;
 e.status=meta.status;
 if(meta.imported)e.imported=true;
 if(meta.at)e.at=meta.at;
 save();
 return e;
}

/* --- مخزن التحميلات: واجهة واحدة، تنفيذ IndexedDB وآخر ذاكري للاختبار --- */
function createMemoryDownloadStore(){
 var pages={},metas={},handles={};
 return {
  putPage:function(rec){pages[rec.key]=rec;return Promise.resolve(rec);},
  getPages:function(workId,chapter){
   var prefix=dlKey(workId,chapter)+':';
   return Promise.resolve(Object.keys(pages)
    .filter(function(k){return k.indexOf(prefix)===0;})
    .map(function(k){return pages[k];})
    .sort(function(a,b){return a.pageNumber-b.pageNumber;}));
  },
  deleteChapter:function(workId,chapter){
   var prefix=dlKey(workId,chapter)+':',count=0,bytes=0;
   Object.keys(pages).forEach(function(k){
    if(k.indexOf(prefix)===0){count++;bytes+=pages[k].size||0;delete pages[k];}
   });
   delete metas[dlKey(workId,chapter)];
   return Promise.resolve({pages:count,bytes:bytes});
  },
  putMeta:function(meta){metas[meta.key]=meta;return Promise.resolve(meta);},
  getMeta:function(workId,chapter){
   return Promise.resolve(metas[dlKey(workId,chapter)]||null);},
  listMetas:function(){
   return Promise.resolve(Object.keys(metas).map(function(k){return metas[k];}));},
  putHandle:function(key,handle){handles[key]=handle;
   return Promise.resolve(handle);},
  getHandle:function(key){return Promise.resolve(handles[key]||null);},
  deleteHandle:function(key){delete handles[key];
   return Promise.resolve(true);}
 };
}
var DL_DB_NAME='regressor_downloads_v1';
var _dlDbPromise=null,_dlStore=null;
function dlDbOpen(){
 if(_dlDbPromise)return _dlDbPromise;
 _dlDbPromise=new Promise(function(resolve,reject){
  if(typeof indexedDB==='undefined'||!indexedDB){
   reject(new Error('indexeddb_unavailable'));return;}
  var req=indexedDB.open(DL_DB_NAME,2);
  req.onupgradeneeded=function(){
   var db=req.result;
   if(!db.objectStoreNames.contains('chapters'))
    db.createObjectStore('chapters',{keyPath:'key'});
   if(!db.objectStoreNames.contains('pages'))
    db.createObjectStore('pages',{keyPath:'key'});
   if(!db.objectStoreNames.contains('handles'))
    db.createObjectStore('handles');
  };
  req.onsuccess=function(){resolve(req.result);};
  req.onerror=function(){reject(req.error||new Error('indexeddb_open_failed'));};
  req.onblocked=function(){reject(new Error('indexeddb_blocked'));};
 });
 return _dlDbPromise;
}
function dlTx(storeName,mode,makeRequest){
 return dlDbOpen().then(function(db){
  return new Promise(function(resolve,reject){
   var tx=db.transaction(storeName,mode);
   var req=makeRequest(tx.objectStore(storeName));
   var result;
   if(req){
    req.onsuccess=function(){result=req.result;};
    req.onerror=function(){reject(req.error||new Error('indexeddb_request_failed'));};
   }
   tx.oncomplete=function(){resolve(result);};
   tx.onerror=function(){reject(tx.error||new Error('indexeddb_tx_failed'));};
   tx.onabort=function(){reject(tx.error||new Error('indexeddb_tx_aborted'));};
  });
 });
}
function createIdbDownloadStore(){
 return {
  putPage:function(rec){
   return dlTx('pages','readwrite',function(st){return st.put(rec);})
    .then(function(){return rec;});},
  getPages:function(workId,chapter){
   var prefix=dlKey(workId,chapter)+':';
   return dlTx('pages','readonly',function(st){
    return st.getAll(IDBKeyRange.bound(prefix,prefix+'\uffff'));
   }).then(function(rows){
    return (rows||[]).sort(function(a,b){return a.pageNumber-b.pageNumber;});
   });},
  deleteChapter:function(workId,chapter){
   var self=this;
   return self.getPages(workId,chapter).then(function(rows){
    var bytes=rows.reduce(function(a,p){return a+(p.size||0);},0);
    return dlTx('pages','readwrite',function(st){
     rows.forEach(function(p){st.delete(p.key);});return null;
    }).then(function(){
     return dlTx('chapters','readwrite',function(st){
      return st.delete(dlKey(workId,chapter));});
    }).then(function(){return{pages:rows.length,bytes:bytes};});
   });},
  putMeta:function(meta){
   return dlTx('chapters','readwrite',function(st){return st.put(meta);})
    .then(function(){return meta;});},
  getMeta:function(workId,chapter){
   return dlTx('chapters','readonly',function(st){
    return st.get(dlKey(workId,chapter));})
    .then(function(m){return m||null;});},
  listMetas:function(){
   return dlTx('chapters','readonly',function(st){return st.getAll();})
    .then(function(rows){return rows||[];});},
  /* مقابض File System Access (مجلد حفظ اختياري) تُحفظ هنا */
  putHandle:function(key,handle){
   return dlTx('handles','readwrite',function(st){
    return st.put(handle,key);}).then(function(){return handle;});},
  getHandle:function(key){
   return dlTx('handles','readonly',function(st){return st.get(key);})
    .then(function(h){return h||null;});},
  deleteHandle:function(key){
   return dlTx('handles','readwrite',function(st){
    return st.delete(key);}).then(function(){return true;});}
 };
}
function downloadStore(){
 if(!_dlStore)_dlStore=createIdbDownloadStore();
 return _dlStore;
}

/* --- محرك تحميل فصل: جلب فعلي، تقدم، إلغاء، إعادة محاولة، استئناف --- */
function downloadChapter(workId,chapter,opts){
 opts=opts||{};
 var store=opts.store||downloadStore();
 var fetchImpl=opts.fetchImpl||function(u,o){return fetch(u,o);};
 var attempts=Math.max(1,opts.attempts||3);
 var retryDelayMs=opts.retryDelayMs==null?600:opts.retryDelayMs;
 var signal=opts.signal||null;
 var pagesPromise=opts.pages?Promise.resolve(opts.pages)
  :api('/api/reader/works/'+encodeURIComponent(workId)+
    '/chapters/'+encodeURIComponent(chapter)+'/pages')
    .then(function(res){return res.pages||[];});
 function aborted(){return !!(signal&&signal.aborted);}
 function progress(meta,pageNumber){
  if(opts.onProgress)opts.onProgress({
   workId:workId,chapter:chapter,done:meta.pageCount,
   total:meta.totalPages,bytes:meta.sizeBytes,
   pageNumber:pageNumber||null,status:meta.status});
 }
 return pagesPromise.then(function(pages){
  pages=(pages||[]).slice()
   .sort(function(a,b){return a.pageNumber-b.pageNumber;});
  if(!pages.length){
   var e=new Error('no_pages');
   e.detail=t('noPagesInThisChapterYet_7680f');
   throw e;
  }
  return Promise.all([
   store.getPages(workId,chapter),store.getMeta(workId,chapter)
  ]).then(function(parts){
   var have={};
   parts[0].forEach(function(p){have[p.pageNumber]=p;});
   var meta={
    key:dlKey(workId,chapter),workId:workId,chapter:chapter,
    title:opts.title||(work(workId)?work(workId).title:'')||workId,
    totalPages:pages.length,pageCount:0,sizeBytes:0,
    status:'partial',failedPages:[],
    at:(parts[1]&&parts[1].at)||now(),updatedAt:now()
   };
   pages.forEach(function(p){
    var old=have[p.pageNumber];
    if(old&&old.size>0){meta.pageCount++;meta.sizeBytes+=old.size;}
   });
   if(meta.pageCount>=meta.totalPages)meta.status='complete';
   return store.putMeta(meta).then(function(){
    upsertDownloadEntry(meta);
    progress(meta,null);
    var chain=Promise.resolve();
    pages.forEach(function(p){
     chain=chain.then(function(){
      if(aborted()||(have[p.pageNumber]&&have[p.pageNumber].size>0))
       return null;
      var url=absoluteCatalogUrl(p.url);
      var attempt=0;
      function tryOnce(){
       attempt++;
       return fetchImpl(url,signal?{signal:signal}:undefined)
       .then(function(res){
        if(!res||!res.ok){
         var e=new Error('http_'+(res?res.status:0));
         e.status=res?res.status:0;throw e;
        }
        return res.blob();
       }).then(function(blob){
        if(!blob||!blob.size)throw new Error('empty_page');
        if(blob.type&&!/^image\//.test(blob.type)&&
           blob.type!=='application/octet-stream')
         throw new Error('not_an_image');
        var rec={
         key:dlKey(workId,chapter)+':'+p.pageNumber,
         workId:workId,chapter:chapter,pageNumber:p.pageNumber,
         blob:blob,size:blob.size,type:blob.type||'',
         sourceUrl:url,at:now()
        };
        return store.putPage(rec).then(function(){
         have[p.pageNumber]=rec;
         meta.pageCount++;meta.sizeBytes+=blob.size;
         meta.updatedAt=now();
         if(meta.pageCount>=meta.totalPages)meta.status='complete';
         return store.putMeta(meta).then(function(){
          upsertDownloadEntry(meta);
          progress(meta,p.pageNumber);
         });
        });
       }).catch(function(e){
        if(aborted()||(e&&e.name==='AbortError'))throw e;
        if(attempt<attempts){
         return new Promise(function(res){
          setTimeout(res,retryDelayMs*attempt);
         }).then(tryOnce);
        }
        meta.failedPages.push(p.pageNumber);
        return store.putMeta(meta).then(function(){
         upsertDownloadEntry(meta);progress(meta,p.pageNumber);
        });
       });
      }
      return tryOnce().catch(function(e){
       if(aborted()||(e&&e.name==='AbortError'))return null;
       throw e;
      });
     });
    });
    return chain.then(function(){
     meta.updatedAt=now();
     meta.status=meta.pageCount>=meta.totalPages?'complete':'partial';
     var cancelled=aborted()&&meta.status!=='complete';
     if(cancelled&&meta.pageCount===0){
      return store.deleteChapter(workId,chapter).then(function(){
       S.downloads=S.downloads.filter(function(d){
        return !(d.workId===workId&&d.chapter===chapter);});
       save();
       return{status:'cancelled',cancelled:true,done:0,
        total:meta.totalPages,sizeBytes:0,failedPages:[]};
      });
     }
     return store.putMeta(meta).then(function(){
      upsertDownloadEntry(meta);
      progress(meta,null);
      return{status:cancelled?'cancelled':meta.status,
       cancelled:cancelled,done:meta.pageCount,total:meta.totalPages,
       sizeBytes:meta.sizeBytes,failedPages:meta.failedPages.slice()};
     });
    });
   });
  });
 });
}
function getDownloadedPages(workId,chapter,opts){
 opts=opts||{};
 var store=opts.store||downloadStore();
 return store.getPages(workId,chapter).then(function(rows){
  return rows.filter(function(p){return p.blob&&p.size>0;})
   .map(function(p){
    return{pageNumber:p.pageNumber,blob:p.blob,size:p.size,
     type:p.type||'',downloaded:true,
     url:(typeof URL!=='undefined'&&URL.createObjectURL)
      ?URL.createObjectURL(p.blob):''};
   });
 });
}
function deleteChapterDownload(workId,chapter,opts){
 opts=opts||{};
 var store=opts.store||downloadStore();
 return store.deleteChapter(workId,chapter).then(function(out){
  S.downloads=S.downloads.filter(function(d){
   return !(d.workId===workId&&d.chapter===chapter);});
  save();
  return out.bytes;
 });
}
/* مطابقة سجل التحميلات مع التخزين الفعلي عند الفتح: الحجم من
   البايتات المخزّنة، والتحميلات القديمة بلا صفحات تُعلَّم بصراحة. */
function reconcileDownloads(opts){
 opts=opts||{};
 var store=opts.store||downloadStore();
 return store.listMetas().then(function(metas){
  var seen={};
  return Promise.all(metas.map(function(meta){
   seen[dlKey(meta.workId,meta.chapter)]=1;
   return store.getPages(meta.workId,meta.chapter).then(function(rows){
    var bytes=rows.reduce(function(a,p){return a+(p.size||0);},0);
    meta.pageCount=rows.length;
    meta.sizeBytes=bytes;
    meta.status=(meta.totalPages&&rows.length>=meta.totalPages)
     ?'complete':'partial';
    return store.putMeta(meta).then(function(){upsertDownloadEntry(meta);});
   });
  })).then(function(){
   (S.downloads||[]).forEach(function(d){
    if(!seen[dlKey(d.workId,d.chapter)]&&d.status!=='legacy'){
     d.status='legacy';d.sizeBytes=null;d.pageCount=0;
    }
   });
   save();
   return metas.length;
  });
 });
}
function updateDownloadProgressDOM(workId,chapter,p){
 var key=dlKey(workId,chapter);
 var pct=p.total?Math.round(p.done/p.total*100):0;
 $$('[data-dl-bar]').forEach(function(el){
  if(el.getAttribute('data-dl-bar')===key)el.style.width=pct+'%';});
 $$('[data-dl-label]').forEach(function(el){
  if(el.getAttribute('data-dl-label')===key)
   el.textContent=t('downloading_790fa')+p.done+t('from_5b41f')+p.total+
    t('page_f72ec')+fmtBytes(p.bytes)+' ('+pct+t('text_f903e');});
}
function startChapterDownload(workId,chapter){
 var key=dlKey(workId,chapter);
 if(ui.downloadsActive[key]){toast(t('downloadAlreadyInProgress'));return null;}
 var entry=downloadEntry(workId,chapter);
 if(entry&&entry.status==='complete'){
  toast(tt('محفوظ ✓ — اقرأ بدون نت','Saved ✓ — read offline'));
  return null;
 }
 var controller=(typeof AbortController!=='undefined')
  ?new AbortController():null;
 ui.downloadsActive[key]={
  controller:controller,
  done:entry?num(entry.pageCount):0,
  total:entry?num(entry.totalPages):0,
  bytes:entry?num(entry.sizeBytes):0
 };
 if(view!=='reader')render(true);
 var w=work(workId);
 return downloadChapter(workId,chapter,{
  title:w?w.title:'',
  signal:controller?controller.signal:null,
  onProgress:function(p){
   var active=ui.downloadsActive[key];
   if(active){active.done=p.done;active.total=p.total;active.bytes=p.bytes;}
   updateDownloadProgressDOM(workId,chapter,p);
  }
 }).then(function(res){
  delete ui.downloadsActive[key];
  if(res.status==='complete')
   toast(tt('محفوظ ✓ — اقرأ بدون نت','Saved ✓ — read offline')+' ('+fmtBytes(res.sizeBytes)+') · '+tt('يُحفظ على جهازك — لا يُرفع إلى الخادم','Saved on your device — not uploaded to the server'));
  else if(res.cancelled)
   toast(res.done
    ?t('downloadCancelledSaved_1b1cf')+res.done+t('pagesYouCanResumeTheRest_f2f35')
    :t('downloadCancelled'));
  else
   toast(t('downloadStoppedAt_56d50')+res.done+t('from_5b41f')+res.total+
    t('pageTapResumeDownloadToTry_aa90e'));
  render(true);
  return res;
 }).catch(function(e){
  delete ui.downloadsActive[key];
  if(e&&e.detail)toast(e.detail);
  else if(!backendUrl())
   toast(t('downloadingNeedsTheBackendConnectedTo_fdd5e'));
  else toast(t('couldNotDownloadTheChapterCheck_20d26'));
  render(true);
  return null;
 });
}
function cancelChapterDownload(workId,chapter){
 var active=ui.downloadsActive[dlKey(workId,chapter)];
 if(active&&active.controller)active.controller.abort();
}
function downloadProgressHTML(workId,chapter){
 var key=dlKey(workId,chapter);
 var active=ui.downloadsActive[key];
 var entry=downloadEntry(workId,chapter);
 if(active){
  var pct=active.total?Math.round(active.done/active.total*100):0;
  return '<div class="dl-line"><div class="progress" style="flex:1;margin:0">'+
   '<i data-dl-bar="'+esc(key)+'" style="width:'+pct+'%"></i></div>'+
   '<span class="sub" data-dl-label="'+esc(key)+t('downloading_09eb4')+
   active.done+t('from_5b41f')+active.total+t('page_f72ec')+fmtBytes(active.bytes)+
   ' ('+pct+t('text_f7ee0')+
   '<button class="count-blue" data-action="cancel-download" data-id="'+
   esc(workId)+'" data-ch="'+esc(chapter)+t('cancelDownload_79100');
 }
 if(entry&&entry.status==='partial'){
  var ppct=entry.totalPages
   ?Math.round(num(entry.pageCount)/entry.totalPages*100):0;
  return '<div class="dl-line"><div class="progress" style="flex:1;margin:0">'+
   '<i style="width:'+ppct+'%"></i></div>'+
   t('incompleteDownload_950c1')+num(entry.pageCount)+t('from_5b41f')+
   num(entry.totalPages)+t('page_f72ec')+fmtBytes(num(entry.sizeBytes))+'</span>'+
   '<button class="count-blue" data-action="download" data-id="'+
   esc(workId)+'" data-ch="'+esc(chapter)+'">'+
   tt('استئناف الحفظ','Resume saving')+'</button>';
 }
 return '';
}
function savedChapterMenuHTML(workId,chapter){
 if(ui.savedMenuKey!==dlKey(workId,chapter))return '';
 return '<div class="saved-menu" role="menu">'+
  '<button data-action="read" data-id="'+esc(workId)+'" data-ch="'+esc(chapter)+'">'+ic('play','sm')+tt('اقرأ','Read')+'</button>'+
  '<button data-action="export-chapter" data-id="'+esc(workId)+'" data-ch="'+esc(chapter)+'">'+ic('download','sm')+tt('تصدير ملف الفصل','Export CBZ')+'</button>'+
  '<button class="danger" data-action="del-download" data-id="'+esc(workId)+'" data-ch="'+esc(chapter)+'">'+ic('trash','sm')+tt('حذف','Delete')+'</button></div>';
}
function downloadButtonHTML(workId,chapter,cls){
 /* زر واحد افتراضي: ضغطة واحدة تحفظ في IndexedDB مباشرة،
    بلا ورقة خيارات. التصدير/المجلد ثانويان بعد الحفظ. */
 var active=ui.downloadsActive[dlKey(workId,chapter)];
 var entry=downloadEntry(workId,chapter);
 var base='save-chapter-btn '+(cls||'');
 if(active)
  return '<button class="'+base+'saving" data-action="cancel-download" data-id="'+esc(workId)+'" data-ch="'+esc(chapter)+'" aria-label="'+tt('إلغاء الحفظ','Cancel saving')+'">'+ic('x','sm')+tt('جارٍ الحفظ…','Saving…')+'</button>';
 if(entry&&entry.status==='complete')
  return '<span class="saved-wrap"><button class="'+base+'saved" data-action="saved-menu" data-id="'+esc(workId)+'" data-ch="'+esc(chapter)+'" aria-haspopup="menu" aria-expanded="'+(ui.savedMenuKey===dlKey(workId,chapter))+'">'+tt('محفوظ ✓ — اقرأ بدون نت','Saved ✓ — read offline')+'</button>'+savedChapterMenuHTML(workId,chapter)+'</span>';
 if(entry&&(entry.status==='partial'||entry.status==='legacy'))
  return '<button class="'+base+'partial" data-action="download" data-id="'+esc(workId)+'" data-ch="'+esc(chapter)+'">'+ic('download','sm')+tt('استئناف الحفظ','Resume saving')+'</button>';
 return '<button class="'+base+'" data-action="download" data-id="'+esc(workId)+'" data-ch="'+esc(chapter)+'">'+ic('download','sm')+tt('احفظ للقراءة','Save to read')+'</button>';
}
function readerSaveButtonHTML(r){
 if(!r)return '';
 var entry=downloadEntry(r.workId,r.chapter);
 if(entry&&entry.status==='complete')return '';
 var active=ui.downloadsActive[dlKey(r.workId,r.chapter)];
 if(active)
  return '<button class="reader-save-float saving" data-action="cancel-download" data-id="'+esc(r.workId)+'" data-ch="'+esc(r.chapter)+'">'+ic('x','sm')+tt('جارٍ الحفظ…','Saving…')+'</button>';
 return '<button class="reader-save-float" data-action="download" data-id="'+esc(r.workId)+'" data-ch="'+esc(r.chapter)+'">'+ic('download','sm')+tt('احفظ هذا الفصل على جهازك','Save this chapter on your device')+'<small>'+tt('يُحفظ على جهازك — لا يُرفع إلى الخادم','Saved on your device — not uploaded to the server')+'</small></button>';
}

/* --- PWA: تسجيل SW + تثبيت + تحديث آمن (المرحلة د) ---
   كشف SW منتظر عند التسجيل أو updatefound يعرض شريط التحديث
   (35-updates.js) مع احترام التأجيل/التجاهل، والتطبيق يفعّله
   ويعيد التحميل مرة واحدة عند controllerchange. */
function isStandaloneApp(){
 try{
  return (window.matchMedia&&
   window.matchMedia('(display-mode: standalone)').matches)||
   navigator.standalone===true;
 }catch(e){return false;}
}
/* هل المستخدم وسط إدخال يُفقد بإعادة التحميل؟ حقل مركّز فيه نص، أو
   أي حقل كلمة مرور/بريد/نص طويل فيه قيمة. البحث وحده لا يمنع. */
function swFormDirty(){
 try{
  if(typeof document==='undefined')return false;
  var ae=document.activeElement;
  if(ae&&(ae.tagName==='TEXTAREA'||ae.isContentEditable))return true;
  if(ae&&ae.tagName==='INPUT'&&ae.value&&
     /^(text|email|password|tel|url)$/.test(ae.type||'text'))return true;
  var fields=document.querySelectorAll(
   'textarea,input[type="password"],input[type="email"]');
  for(var i=0;i<fields.length;i++)if(fields[i].value)return true;
 }catch(e){}
 return false;
}
function swAutoApply(){
 /* تحديث جاهز: طبّقه فورًا إلا وسط نموذج — حينها شريط التحديث */
 if(swFormDirty()){
  ui._swWaiting=true;
  if(typeof showUpdateBanner==='function')showUpdateBanner();
  else maybeShowUpdateBanner();
  return;
 }
 if(typeof applyAppUpdate==='function')applyAppUpdate();
}
function registerServiceWorker(){
 if(typeof navigator==='undefined'||!('serviceWorker' in navigator))
  return Promise.resolve(null);
 if(typeof location==='undefined'||!/^https?:$/.test(location.protocol||''))
  return Promise.resolve(null); /* file://: تدهور رشيق بلا SW */
 if(typeof window!=='undefined'&&window.isSecureContext===false)
  return Promise.resolve(null);
 /* مسار مطلق + نطاق صريح: داخل البوت /manga/sw.js بنطاق /manga/
    (النسبي 'sw.js' كان يحل إلى /sw.js بنطاق الجذر من /manga، و404
    من /manga/). التشغيل المستقل من الجذر يبقى /sw.js بنطاق /. */
 var inManga=/^\/manga(\/|$)/.test(location.pathname||'');
 var swUrl=inManga?'/manga/sw.js':'/sw.js';
 var scope=inManga?'/manga/':'/';
 /* تنظيف تسجيل قديم بنطاق الجذر سمّم أجهزة: ألغه عند فتح المانجا */
 if(inManga&&navigator.serviceWorker.getRegistrations){
  navigator.serviceWorker.getRegistrations().then(function(regs){
   regs.forEach(function(r){
    try{
     if(new URL(r.scope).pathname==='/')r.unregister();
    }catch(e){}
   });
  }).catch(function(){});
 }
 return navigator.serviceWorker.register(swUrl,{
  scope:scope,updateViaCache:'none'
 }).then(function(reg){
  ui.swReg=reg;
  var checkUpdate=function(){
   try{var pr=reg.update();if(pr&&pr.catch)pr.catch(function(){});}
   catch(e){}
  };
  checkUpdate();
  if(typeof document!=='undefined'&&document.addEventListener){
   document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='visible')checkUpdate();
   });
  }
  var timer=setInterval(checkUpdate,60*60*1000);
  if(timer&&timer.unref)timer.unref();
  if(reg.waiting&&navigator.serviceWorker.controller)swAutoApply();
  reg.addEventListener('updatefound',function(){
   var worker=reg.installing;
   if(!worker)return;
   worker.addEventListener('statechange',function(){
    if(worker.state==='installed'&&navigator.serviceWorker.controller)
     swAutoApply();
   });
  });
  return reg;
 }).catch(function(){return null;});
}
if(typeof navigator!=='undefined'&&'serviceWorker' in navigator&&
   navigator.serviceWorker.addEventListener){
 var swHadController=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener('controllerchange',function(){
  /* تحديث فوري: إعادة تحميل واحدة عند تبدّل المتحكم، إلا وسط نموذج
     (شريط تحديث بدل فقدان الإدخال). التثبيت الأول لا يعيد التحميل. */
  if(ui._swUpdating){ui._swUpdating=false;reloadAppOnce();return;}
  if(!swHadController)return;
  if(swFormDirty()){
   ui._swWaiting=true;
   if(typeof showUpdateBanner==='function')showUpdateBanner();
   return;
  }
  try{
   if(typeof view!=='undefined'&&view==='reader'&&ui.reader&&
      typeof captureReaderPosition==='function')captureReaderPosition();
   if(typeof save==='function')save();
  }catch(e){}
  reloadAppOnce();
 });
 navigator.serviceWorker.addEventListener('message',function(e){
  var data=e&&e.data;
  if(data&&data.type==='push-subscription-changed'&&data.subscription){
   api('/api/push/subscribe',{method:'POST',body:{
    subscription:data.subscription,favorites:S.favorites.slice()
   }}).catch(function(){});
   if(data.oldEndpoint&&data.oldEndpoint!==data.subscription.endpoint)
    api('/api/push/unsubscribe',{method:'POST',
     body:{endpoint:data.oldEndpoint}}).catch(function(){});
  }
 });
}
if(typeof window!=='undefined'&&window.addEventListener){
 window.addEventListener('beforeinstallprompt',function(e){
  e.preventDefault();
  ui.installPrompt=e;
  if(view==='home'||view==='settings')render(true);
 });
 window.addEventListener('appinstalled',function(){
  ui.installPrompt=null;
  toast(t('appInstalledOnYourDevice'));
  if(view==='home'||view==='settings')render(true);
 });
}
function installDismissed(){
 try{return localStorage.getItem('regressor_install_dismissed')==='1';}
 catch(e){return false;}
}
function installBannerHTML(){
 if(isStandaloneApp()||!ui.installPrompt||installDismissed())return '';
 return '<div class="card install-banner"><span class="set-icon">'+
  ic('download')+'</span><div style="flex:1;min-width:0">'+
  t('installTheMusashiApp_f13d2')+
  t('fasterAccessFromYourHomeScreen_481a2')+
  t('installApp_fe38c')+
  t('text_8d1fd')+
  ic('x','sm')+'</button></div>';
}
function appSectionHTML(){
 var status;
 if(isStandaloneApp())status=t('theAppIsInstalledAndRunning_9aa41');
 else if(ui.installPrompt)status=t('theAppCanBeInstalledOn_0c06f');
 else if(typeof location!=='undefined'&&location.protocol==='file:')
  status=t('installingRequiresOpeningTheSiteOver_f9849');
 else status=t('ifNoInstallButtonAppearsChoose_ea501');
 var h=setRow('download',t('installApp'),status,
  ui.installPrompt&&!isStandaloneApp()
   ?t('install_a0476'):'');
 h+='<div class="sub" style="padding:4px 2px 8px;line-height:1.9">'+
  t('downloadedChaptersAreStoredOnYour_ec388')+
  t('isCachedLocallySoItOpens_ed697');
 h+='<button class="set-row" data-action="nav" data-id="whatsNew" '+
  'style="width:100%;text-align:right"><span class="set-icon">'+
  ic('sparkles')+'</span><div class="info"><div class="t">'+
  esc(t('whatsNew'))+
  (whatsNewUnread()?' <span class="badge">'+esc(t('newBadge'))+
   '</span>':'')+
  '</div><div class="m">'+
  esc(t('appVersionRowDesc',{version:APP_VERSION}))+
  '</div></div>'+ic('chevL')+'</button>';
 h+='<button class="set-row" data-action="nav" data-id="developers" style="width:100%;text-align:right"><span class="set-icon">'+ic('user')+'</span><div class="info"><div class="t">'+esc(t('developers'))+'</div><div class="m">Musashi</div></div>'+ic('chevL')+'</button>';
 return h;
}
ACTIONS['install-app']=function(){
 var promptEvent=ui.installPrompt;
 if(!promptEvent){toast(t('installingIsNotAvailableInThis_abd78'));return;}
 ui.installPrompt=null;
 promptEvent.prompt();
 if(promptEvent.userChoice)promptEvent.userChoice.then(function(choice){
  if(choice&&choice.outcome==='accepted')
   toast(t('installingTheApp'));
  render(true);
 }).catch(function(){render(true);});
};
ACTIONS['dismiss-install']=function(){
 try{localStorage.setItem('regressor_install_dismissed','1');}catch(e){}
 render(true);
};
ACTIONS['check-updates']=function(){
 checkForAppUpdate({force:true}).then(function(res){
  if(res.status==='uptodate')
   toast(t('upToDate',{version:APP_VERSION}));
  else if(res.status==='available')
   toast(t('updateAvailableTitle',{version:res.version}));
  else if(res.status==='unsupported')
   toast(t('updateCheckUnsupported'));
  else toast(t('updateCheckFailed'));
  render(true);
 });
};
ACTIONS['apply-update']=function(){applyAppUpdate();};

/* --- مشاركة: navigator.share مع بديل نسخ الرابط --- */
function appUrl(hash){
 return String(location.href||'').split('#')[0]+hash;
}
function shareContent(data){
 data=data||{};
 var text=data.text||'',url=data.url||'';
 var copyMsg=data.copyMsg||t('linkCopied');
 function copyFallback(){
  copyText(text?(text+'\n'+url):url,copyMsg);
  return 'copied';
 }
 if(typeof navigator!=='undefined'&&navigator.share){
  return navigator.share({title:data.title||'Musashi',text:text,url:url})
   .then(function(){return 'shared';})
   .catch(function(e){
    if(e&&e.name==='AbortError')return 'cancelled';
    return copyFallback();
   });
 }
 return Promise.resolve(copyFallback());
}

/* --- إشعارات الفصول الجديدة: Push + فحص دوري داخلي --- */
function pushSupported(){
 return typeof navigator!=='undefined'&&'serviceWorker' in navigator&&
  typeof window!=='undefined'&&'PushManager' in window&&
  'Notification' in window&&
  typeof location!=='undefined'&&/^https?:$/.test(location.protocol||'')&&
  window.isSecureContext!==false;
}
function pushStatusText(){
 if(!pushSupported())
  return t('pushIsNotSupportedInThis_b0b02');
 if(ui.pushState==='subscribed')
  return t('subscribedToPushNewChaptersReach_df02c');
 if(ui.pushState==='denied')
  return t('notificationPermissionIsDeniedInThe_82c5c');
 if(ui.pushState==='unconfigured')
  return t('pushIsNotConfiguredOnThe_7277c');
 if(!backendUrl())
  return t('connectTheBackendToEnablePush_89d08');
 return t('enablePushToGetNewChapter_f7fe2');
}
function pushButtonHTML(){
 if(ui.pushState==='subscribed')
  return t('unsubscribeFromPush_4e723');
 return t('enablePushNotifications_7d086');
}
function refreshPushState(){
 if(!pushSupported()){ui.pushState='unsupported';return Promise.resolve(false);}
 if(Notification.permission==='denied'){
  ui.pushState='denied';return Promise.resolve(false);}
 return navigator.serviceWorker.ready.then(function(reg){
  return reg.pushManager.getSubscription();
 }).then(function(sub){
  ui.pushState=sub?'subscribed':'unsubscribed';
  ui.pushEndpoint=sub?sub.endpoint:'';
  return !!sub;
 }).catch(function(){return false;});
}
function urlBase64ToUint8Array(base64String){
 var padding='='.repeat((4-base64String.length%4)%4);
 var base64=(base64String+padding).replace(/-/g,'+').replace(/_/g,'/');
 var raw=atob(base64);
 var out=new Uint8Array(raw.length);
 for(var i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
 return out;
}
function postPushSubscription(sub){
 return api('/api/push/subscribe',{method:'POST',body:{
  subscription:sub&&sub.toJSON?sub.toJSON():sub,
  favorites:S.favorites.slice()
 }});
}
function enablePush(){
 if(!pushSupported()){
  ui.pushState='unsupported';
  toast(t('pushNotificationsAreNotSupportedIn_347d0'));
  if(view==='settings'||view==='notifications')render(true);
  return Promise.resolve(false);
 }
 if(!backendUrl()){
  toast(t('pushNotificationsNeedTheBackendConnected'));
  return Promise.resolve(false);
 }
 return api('/api/push/config').then(function(cfg){
  if(!cfg||!cfg.configured||!cfg.publicKey){
   ui.pushState='unconfigured';
   toast(t('pushNotificationsAreNotConfiguredOn_9a797'));
   if(view==='settings'||view==='notifications')render(true);
   return false;
  }
  return Notification.requestPermission().then(function(perm){
   if(perm!=='granted'){
    ui.pushState=perm==='denied'?'denied':'unsubscribed';
    toast(t('notificationPermissionWasNotGranted'));
    if(view==='settings'||view==='notifications')render(true);
    return false;
   }
   return navigator.serviceWorker.ready.then(function(reg){
    return reg.pushManager.subscribe({
     userVisibleOnly:true,
     applicationServerKey:urlBase64ToUint8Array(cfg.publicKey)
    });
   }).then(function(sub){
    return postPushSubscription(sub).then(function(){
     ui.pushState='subscribed';
     ui.pushEndpoint=sub.endpoint;
     toast(t('newChapterNotificationsEnabled'));
     if(view==='settings'||view==='notifications')render(true);
     return true;
    });
   });
  });
 }).catch(function(e){
  apiErrToast(e);
  return false;
 });
}
function disablePush(){
 if(!pushSupported())return Promise.resolve(false);
 return navigator.serviceWorker.ready.then(function(reg){
  return reg.pushManager.getSubscription();
 }).then(function(sub){
  if(!sub){ui.pushState='unsubscribed';return false;}
  var endpoint=sub.endpoint;
  var server=backendUrl()
   ?api('/api/push/unsubscribe',{method:'POST',body:{endpoint:endpoint}})
     .catch(function(){})
   :Promise.resolve();
  return server.then(function(){return sub.unsubscribe();})
   .then(function(){
    ui.pushState='unsubscribed';ui.pushEndpoint='';
    toast(t('pushSubscriptionCancelled'));
    if(view==='settings'||view==='notifications')render(true);
    return true;
   });
 }).catch(function(){return false;});
}
/* إعادة تسجيل الاشتراك الحالي في الباكند (تحديث المفضلة/ربط الحساب)
   دون طلب إذن جديد — فقط إن كان الإذن ممنوحًا والاشتراك قائمًا. */
function syncPushSubscription(){
 if(!pushSupported()||!backendUrl())return Promise.resolve(false);
 if(Notification.permission!=='granted')return Promise.resolve(false);
 return navigator.serviceWorker.ready.then(function(reg){
  return reg.pushManager.getSubscription();
 }).then(function(sub){
  if(!sub)return false;
  ui.pushState='subscribed';ui.pushEndpoint=sub.endpoint;
  return postPushSubscription(sub).then(function(){return true;});
 }).catch(function(){return false;});
}
var _pushSyncTimer=null;
function schedulePushSync(){
 if(_pushSyncTimer)clearTimeout(_pushSyncTimer);
 _pushSyncTimer=setTimeout(function(){syncPushSubscription();},1500);
 if(_pushSyncTimer&&_pushSyncTimer.unref)_pushSyncTimer.unref();
}
ACTIONS['push-enable']=function(){enablePush();};
ACTIONS['push-disable']=function(){disablePush();};
ACTIONS['check-chapters-now']=function(){
 checkNewChapters({force:true}).then(function(created){
  if(!created)toast(t('noNewChaptersForYourFavorites_b1803'));
  render(true);
 });
};
var _lastChapterCheck=0;
function checkNewChapters(opts){
 opts=opts||{};
 if(!S.settings.notifChapters&&!opts.force)return Promise.resolve(0);
 /* أعمال الفحص المحلي: المفضلة + أجراس محفوظة محليًا (ضيف) */
 var checkIds=S.favorites.slice();
 (S.bellLocal||[]).forEach(function(id){
  if(checkIds.indexOf(id)<0)checkIds.push(id);});
 if(!backendUrl()||!checkIds.length)return Promise.resolve(0);
 var nowMs=now();
 if(!opts.force&&nowMs-_lastChapterCheck<60*1000)return Promise.resolve(0);
 _lastChapterCheck=nowMs;
 if(!S.notifSeen||typeof S.notifSeen!=='object')S.notifSeen={};
 return api('/api/catalog/works?ids='+
  checkIds.map(encodeURIComponent).join(','))
 .then(function(res){
  var created=0;
  ((res&&res.works)||[]).forEach(function(raw){
   var w=normalizeWork(raw);
   if(!w||w.latestChapter==null)return;
   var seen=S.notifSeen[w.id];
   if(seen===undefined){S.notifSeen[w.id]=w.latestChapter;return;}
   if(w.latestChapter>seen){
    S.notifSeen[w.id]=w.latestChapter;
    var text=t('newChapterOf_7c90f')+w.title+t('chapter_320e3')+w.latestChapter;
    var dup=S.notifications.some(function(n){
     return n.workId===w.id&&(n.text===text||
      (n.textKey==='notif.newChapter'&&n.textParams&&
       String(n.textParams.chapter)===String(w.latestChapter)));});
    if(!dup){notifyLocal('chapters',text,w.id,
     {textKey:'notif.newChapter',
      textParams:{title:w.title,chapter:w.latestChapter}});created++;}
   }
  });
  save();
  if(created){
   toast(created===1?t('aNewChapterArrivedForA_82c03')
    :t('newChaptersArrivedForYourFavorites')+created+')');
   if(view!=='reader')render(true);
  }
  return created;
 }).catch(function(){return 0;});
}
function initPhase4(){
 registerServiceWorker();
 /* فحص version.json عند فتح الموقع (مرة واحدة، صامت عند الفشل) */
 checkForAppUpdate();
 refreshPushState().then(function(){
  if(view==='settings'||view==='notifications')render(true);
 });
 reconcileDownloads().then(function(){
  if(view==='downloads'||view==='detail'||view==='storage')render(true);
 }).catch(function(){/* IndexedDB غير متاح: التحميلات تبقى كما هي */});
 syncPushSubscription();
 checkNewChapters();
 var timer=setInterval(function(){checkNewChapters();},15*60*1000);
 if(timer&&timer.unref)timer.unref();
}

/* ============ الإقلاع ============ */
initRouting();
initProfileImages();
render();
validateSession();
initPhase4();
document.addEventListener('visibilitychange',function(){
 if(!document.hidden){syncNow();checkNewChapters();}
});
