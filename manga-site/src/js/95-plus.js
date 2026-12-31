/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ إضافات 8.2.0: نسخ احتياطي/رسائل مهمة/تثبيت/استيراد ============
   حدود ثابتة: لا جلب محتوى من أي مصدر خارجي هنا؛ نطاقات المصادر
   لإعداد فحص الصحة فقط، والمحتوى إما كتالوج الموقع المرخّص أو
   ملفات يملكها المستخدم يستوردها بنفسه (ZIP/CBZ) على جهازه. */
function tt(ar,en){return currentLang()==='en'?en:ar;}
function ensurePlusState(){
 if(!S.settings)S.settings={};
 var st=S.settings;
 if(st.homeSourceMode!=='pinned')st.homeSourceMode='all';
 if(st.pinnedSourceId===undefined)st.pinnedSourceId='catalog';
 if(st.autoUpdateSources===undefined)st.autoUpdateSources=false;
 if(st.autoBackup===undefined)st.autoBackup=false;
 if(!Array.isArray(S.localWorks))S.localWorks=[];
 if(!Array.isArray(S.deviceExports))S.deviceExports=[];
 if(!S.annRead||typeof S.annRead!=='object')S.annRead={};
 if(!S.annDeleted||typeof S.annDeleted!=='object')S.annDeleted={};
 /* دوال هذه الوحدة مرفوعة (hoisted) وقد تُستدعى من أول render في
    90-features-init قبل تنفيذ أسطر التهيئة أسفل الملف — تهيئة كسولة */
 /* ثوابت الوحدة var لم تُسند بعد عند أول render مرفوع */
 if(typeof SOURCE_DOMAINS==='undefined')
  SOURCE_DOMAINS={lek:['mangaleknet.com','lekmanga.online',
   'like-manga.net','lekmanga.site','manga-leko.site']};
 if(typeof BACKUP_SCHEMA==='undefined')BACKUP_SCHEMA='musashi-manga-backup';
 if(typeof BACKUP_VERSION==='undefined')BACKUP_VERSION=1;
 if(typeof AUTO_BACKUP_KEY==='undefined')
  AUTO_BACKUP_KEY='musashi_auto_backups_v1';
 if(typeof AUTO_BACKUP_INTERVAL_MS==='undefined')
  AUTO_BACKUP_INTERVAL_MS=2*24*60*60*1000;
 if(typeof AUTO_BACKUP_KEEP==='undefined')AUTO_BACKUP_KEEP=3;
 if(typeof ZIP_IMAGE_EXT==='undefined')
  ZIP_IMAGE_EXT=/\.(jpe?g|png|webp|gif|avif|bmp)$/i;
 if(typeof ui!=='undefined'){
  if(!ui.announcements)ui.announcements={state:'idle',list:[],at:0};
  if(ui.dlQ===undefined)ui.dlQ='';
  if(!ui.dlSort)ui.dlSort='date';
  if(!ui.deviceActive)ui.deviceActive={};
  if(ui.saveFolderName===undefined)ui.saveFolderName='';
 }
 return st;
}
ensurePlusState();
ui.dlQ=ui.dlQ||'';ui.dlSort=ui.dlSort||'date';
ui.announcements=ui.announcements||{state:'idle',list:[],at:0};
ui.pendingRestore=null;
ui.deviceActive=ui.deviceActive||{};
ui.saveFolderName=ui.saveFolderName||'';

/* ---------- أعمال محلية مستوردة (ملفات المستخدم) ---------- */
function localWorkById(id){
 return (S.localWorks||[]).filter(function(w){return w.id===id;})[0]||null;
}
function registerLocalWorks(){
 (S.localWorks||[]).forEach(function(lw){
  CATALOG_BY_ID[lw.id]={
   id:lw.id,title:lw.title,author:'',desc:tt('عمل مستورد من ملفك على هذا الجهاز فقط.','Imported from your own file on this device only.'),
   genres:[],status:'ongoing',year:null,coverUrl:'',source:'local',
   sourceName:tt('ملفاتي','My files'),
   chapters:(lw.chapters||[]).length,
   latestChapter:(lw.chapters||[]).length?Math.max.apply(null,lw.chapters):null,
   updatedAt:lw.updatedAt||lw.createdAt||0,createdAt:lw.createdAt||0,
   updated:workDateLabel(lw.updatedAt||lw.createdAt),published:true,
   pinned:false,c:catalogGradient(lw.id),
   sym:(String(lw.title||'?').trim().charAt(0)||'?').toUpperCase(),rating:null};
  CATALOG_DETAIL[lw.id]={state:'ok',chapters:(lw.chapters||[]).slice()
   .sort(function(a,b){return a-b;})
   .map(function(n){return{number:n,title:tt('الفصل ','Chapter ')+n};})};
  delete CATALOG_MISSING[lw.id];
 });
}

/* ---------- النسخ الاحتياطي والاستعادة ---------- */
var BACKUP_SCHEMA='musashi-manga-backup';
var BACKUP_VERSION=1;
var AUTO_BACKUP_KEY='musashi_auto_backups_v1';
var AUTO_BACKUP_INTERVAL_MS=2*24*60*60*1000;
var AUTO_BACKUP_KEEP=3;
function backupCounts(data){
 data=data||{};
 return{
  favorites:Array.isArray(data.favorites)?data.favorites.length:0,
  lists:Array.isArray(data.lists)?data.lists.length:0,
  history:Array.isArray(data.history)?data.history.length:0,
  progress:data.progress&&typeof data.progress==='object'
   ?Object.keys(data.progress).length:0,
  localWorks:Array.isArray(data.localWorks)?data.localWorks.length:0};
}
function makeBackup(){
 ensurePlusState();
 return{
  schema:BACKUP_SCHEMA,version:BACKUP_VERSION,app:'Musashi',
  exportedAt:new Date().toISOString(),
  data:{
   favorites:(S.favorites||[]).slice(),
   lists:JSON.parse(JSON.stringify(S.lists||[])),
   history:JSON.parse(JSON.stringify(S.history||[])),
   progress:JSON.parse(JSON.stringify(S.progress||{})),
   completedKeys:JSON.parse(JSON.stringify(S.completedKeys||{})),
   settings:JSON.parse(JSON.stringify(S.settings||{})),
   sources:(S.sources||[]).map(function(s){
    return{id:s.id,name:s.name,url:s.url,enabled:!!s.enabled,
     preferredDomain:s.preferredDomain||''};}),
   bellLocal:(S.bellLocal||[]).slice(),
   localWorks:JSON.parse(JSON.stringify(S.localWorks||[])),
   annRead:Object.assign({},S.annRead||{}),
   annDeleted:Object.assign({},S.annDeleted||{})
  }};
}
function validateBackup(obj){
 function bad(msg){return{ok:false,error:msg};}
 if(!obj||typeof obj!=='object'||Array.isArray(obj))
  return bad(tt('الملف ليس نسخة احتياطية صالحة.','This file is not a valid backup.'));
 if(obj.schema!==BACKUP_SCHEMA)
  return bad(tt('صيغة الملف غير معروفة (schema لا يطابق نسخ Musashi).','Unknown file format (schema does not match a Musashi backup).'));
 if(obj.version!==BACKUP_VERSION)
  return bad(tt('إصدار النسخة غير مدعوم: ','Unsupported backup version: ')+String(obj.version));
 var d=obj.data;
 if(!d||typeof d!=='object'||Array.isArray(d))
  return bad(tt('النسخة بلا بيانات.','The backup has no data.'));
 var arrFields=['favorites','lists','history','sources','bellLocal','localWorks'];
 for(var i=0;i<arrFields.length;i++){
  if(d[arrFields[i]]!==undefined&&!Array.isArray(d[arrFields[i]]))
   return bad(tt('حقل تالف في النسخة: ','Corrupt field in backup: ')+arrFields[i]);
  if(Array.isArray(d[arrFields[i]])&&d[arrFields[i]].length>5000)
   return bad(tt('النسخة كبيرة بشكل غير معتاد.','The backup is unusually large.'));
 }
 if(d.progress!==undefined&&(typeof d.progress!=='object'||!d.progress||Array.isArray(d.progress)))
  return bad(tt('حقل التقدم تالف.','Progress field is corrupt.'));
 if(d.settings!==undefined&&(typeof d.settings!=='object'||!d.settings||Array.isArray(d.settings)))
  return bad(tt('حقل الإعدادات تالف.','Settings field is corrupt.'));
 (d.lists||[]).forEach(function(l){
  if(!l||typeof l!=='object'||!Array.isArray(l.items))
   throw new Error('bad_list');});
 return{ok:true,data:d,exportedAt:obj.exportedAt||null,
  counts:backupCounts(d)};
}
function validateBackupSafe(obj){
 try{return validateBackup(obj);}
 catch(e){return{ok:false,error:tt('قائمة تالفة داخل النسخة.','A list inside the backup is corrupt.')};}
}
function applyBackup(data,mode){
 ensurePlusState();
 var d=data||{};
 if(mode==='replace'){
  S.favorites=(d.favorites||[]).slice();
  S.lists=JSON.parse(JSON.stringify(d.lists||[]));
  S.history=JSON.parse(JSON.stringify(d.history||[]));
  S.progress=JSON.parse(JSON.stringify(d.progress||{}));
  if(d.completedKeys)S.completedKeys=JSON.parse(JSON.stringify(d.completedKeys));
  if(d.settings)S.settings=Object.assign({},S.settings,d.settings);
  if(Array.isArray(d.bellLocal))S.bellLocal=d.bellLocal.slice();
  if(Array.isArray(d.localWorks))S.localWorks=JSON.parse(JSON.stringify(d.localWorks));
 }else{ /* merge */
  (d.favorites||[]).forEach(function(id){
   if(S.favorites.indexOf(id)<0)S.favorites.push(id);});
  (d.lists||[]).forEach(function(l){
   var mine=S.lists.filter(function(x){return x.id===l.id;})[0];
   if(!mine)S.lists.push(JSON.parse(JSON.stringify(l)));
   else (l.items||[]).forEach(function(id){
    if(mine.items.indexOf(id)<0)mine.items.push(id);});});
  var seen={};
  S.history.concat(d.history||[]).forEach(function(h){
   if(h&&h.workId)seen[h.id||(h.workId+':'+h.chapter+':'+h.at)]=h;});
  S.history=Object.keys(seen).map(function(k){return seen[k];})
   .sort(function(a,b){return num(b.at)-num(a.at);}).slice(0,200);
  Object.keys(d.progress||{}).forEach(function(id){
   var incoming=d.progress[id],mine=S.progress[id];
   if(!mine||num(incoming&&incoming.at)>=num(mine.at))
    S.progress[id]=JSON.parse(JSON.stringify(incoming));});
  if(d.completedKeys)Object.assign(S.completedKeys||(S.completedKeys={}),d.completedKeys);
  if(d.settings)S.settings=Object.assign({},S.settings,d.settings);
  (d.bellLocal||[]).forEach(function(id){
   if(S.bellLocal.indexOf(id)<0)S.bellLocal.push(id);});
  (d.localWorks||[]).forEach(function(lw){
   var mine=localWorkById(lw.id);
   if(!mine)S.localWorks.push(JSON.parse(JSON.stringify(lw)));
   else (lw.chapters||[]).forEach(function(n){
    if(mine.chapters.indexOf(n)<0)mine.chapters.push(n);});});
 }
 /* تفضيلات المصادر: تفعيل/نطاق مفضّل فقط، لا تُستبدل القائمة كلها */
 (d.sources||[]).forEach(function(bs){
  var s=(S.sources||[]).filter(function(x){return x.id===bs.id;})[0];
  if(s){s.enabled=!!bs.enabled;
   if(bs.preferredDomain)s.preferredDomain=bs.preferredDomain;}});
 if(d.annRead)Object.assign(S.annRead,d.annRead);
 if(d.annDeleted)Object.assign(S.annDeleted,d.annDeleted);
 ensurePlusState();registerLocalWorks();save();
 return backupCounts(makeBackup().data);
}
function downloadBlobFile(blob,filename){
 /* داخل تطبيق الأندرويد: روابط blob لا يعرفها DownloadManager فيفشل
    التنزيل بصمت — نمرّر الملف لجسر التطبيق ليحفظه في التنزيلات. */
 if(typeof window!=='undefined'&&window.MusashiAndroid&&
    typeof window.MusashiAndroid.saveBase64File==='function'&&
    typeof FileReader!=='undefined'){
  var reader=new FileReader();
  reader.onload=function(){
   var data=String(reader.result||'');
   var comma=data.indexOf(',');
   window.MusashiAndroid.saveBase64File(filename,
    comma>=0?data.slice(comma+1):data,blob.type||'application/octet-stream');
  };
  reader.readAsDataURL(blob);
  return;
 }
 var url=URL.createObjectURL(blob);
 var a=document.createElement('a');
 a.href=url;a.download=filename;
 document.body.appendChild(a);a.click();a.remove();
 setTimeout(function(){URL.revokeObjectURL(url);},4000);
}
function backupFileName(){
 var d=new Date();
 function p(n){return(n<10?'0':'')+n;}
 return 'musashi-backup-'+d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+
  '-'+p(d.getHours())+p(d.getMinutes())+'.json';
}
function listAutoBackups(){
 try{
  var list=JSON.parse(localStorage.getItem(AUTO_BACKUP_KEY)||'[]');
  return Array.isArray(list)?list:[];
 }catch(e){return[];}
}
function pruneAutoBackups(list,keep){
 return (list||[]).slice()
  .sort(function(a,b){return num(b.at)-num(a.at);})
  .slice(0,keep==null?AUTO_BACKUP_KEEP:keep);
}
function storeAutoBackup(backup,at){
 var text=JSON.stringify(backup);
 var entry={id:newId('bk-'),at:at||now(),size:textBytes(text),
  counts:backupCounts(backup.data),data:backup};
 var list=pruneAutoBackups([entry].concat(listAutoBackups()));
 try{localStorage.setItem(AUTO_BACKUP_KEY,JSON.stringify(list));}
 catch(e){return null;}
 return entry;
}
function maybeAutoBackup(force){
 ensurePlusState();
 if(!S.settings.autoBackup&&!force)return null;
 var list=listAutoBackups();
 var last=list.length?Math.max.apply(null,list.map(function(b){return num(b.at);})):0;
 if(!force&&last&&now()-last<AUTO_BACKUP_INTERVAL_MS)return null;
 return storeAutoBackup(makeBackup());
}
function autoBackupsBytes(){
 try{return localStorageBytes(AUTO_BACKUP_KEY);}catch(e){return 0;}
}
function countsText(c){
 return tt('مفضلة ','Favorites ')+c.favorites+' · '+
  tt('قوائم ','Lists ')+c.lists+' · '+
  tt('سجل ','History ')+c.history+' · '+
  tt('تقدم ','Progress ')+c.progress+
  (c.localWorks?' · '+tt('أعمال محلية ','Local works ')+c.localWorks:'');
}
function vBackup(){
 ensurePlusState();
 var counts=backupCounts(makeBackup().data);
 var autos=listAutoBackups();
 var h=pageHead(tt('النسخ الاحتياطي والاستعادة','Backup & restore'));
 h+='<div class="card"><b>'+tt('نسخة مكتبتك الحالية','Your current library')+'</b>'+
  '<div class="sub" style="margin:6px 0 12px;line-height:1.8">'+esc(countsText(counts))+'<br>'+
  tt('تشمل المفضلة والقوائم وسجل القراءة والتقدم والإعدادات وتفضيلات المصادر. لا تشمل صفحات الفصول المحمّلة نفسها — صدّر الفصل ZIP من صفحة التخزين إن أردت نسخته.','Includes favorites, lists, reading history, progress, settings and source preferences. It does not include downloaded chapter pages themselves — export a chapter ZIP from Storage if you want that copy.')+'</div>'+
  '<button class="btn block" data-action="backup-download">'+ic('download','sm')+tt('إنشاء نسخة احتياطية وتنزيلها','Create & download backup')+'</button>'+
  '<button class="btn ghost block" data-action="backup-restore-pick" style="margin-top:10px">'+ic('folder','sm')+tt('استعادة من ملف نسخة…','Restore from a backup file…')+'</button>'+
  '<input type="file" id="backupFile" accept="application/json,.json" hidden></div>';
 h+='<div class="section-head"><h2>'+ic('refresh')+tt('النسخ التلقائي','Automatic backup')+'</h2></div><div class="card">'+
  setRow('clock',tt('نسخة تلقائية كل يومين','Automatic backup every 2 days'),
   tt('تُحفظ أحدث 3 نسخ في متصفح هذا الجهاز. تعمل عند فتح الموقع — المتصفح لا يستطيع تشغيلها والموقع مغلق.','Keeps the latest 3 backups in this device browser. It runs when you open the site — a browser cannot run it while the site is closed.'),
   switchHTML(!!S.settings.autoBackup,'plus-toggle','data-id="autoBackup"',tt('النسخ التلقائي','Automatic backup')))+
  '<button class="btn ghost block" data-action="backup-now" style="margin-top:10px">'+ic('check','sm')+tt('انسخ الآن داخل المتصفح','Back up now in this browser')+'</button>';
 if(!autos.length)
  h+='<div class="sub" style="margin-top:12px;line-height:1.8">'+tt('لا نسخ تلقائية محفوظة بعد.','No automatic backups saved yet.')+'</div>';
 else h+='<div style="margin-top:8px">'+autos.map(function(b){
  return '<div class="row"><span class="set-icon">'+ic('database')+'</span>'+
   '<div class="info"><div class="t">'+esc(dayLabel(b.at))+' · '+esc(fmtTime(b.at))+'</div>'+
   '<div class="m">'+esc(fmtBytes(b.size))+' · '+esc(countsText(b.counts||{}))+'</div></div>'+
   '<button class="icon-btn" data-action="backup-auto-restore" data-id="'+esc(b.id)+'" aria-label="'+tt('استعادة','Restore')+'">'+ic('refresh')+'</button>'+
   '<button class="icon-btn" data-action="backup-auto-delete" data-id="'+esc(b.id)+'" aria-label="'+tt('حذف','Delete')+'">'+ic('trash')+'</button></div>';
 }).join('')+'</div>';
 h+='</div>';
 return h;
}
function openRestoreConfirm(checked){
 ui.pendingRestore=checked;
 openModal('<h3>'+tt('استعادة النسخة الاحتياطية','Restore backup')+'</h3>'+
  '<p class="sub" style="line-height:1.9">'+
  (checked.exportedAt?tt('تاريخ النسخة: ','Backup date: ')+esc(String(checked.exportedAt).slice(0,10))+'<br>':'')+
  esc(countsText(checked.counts))+'<br>'+
  tt('«دمج» يضيف ما في النسخة إلى مكتبتك الحالية دون حذف شيء. «استبدال» يجعل المكتبة كما في النسخة تمامًا ويحذف ما ليس فيها.','“Merge” adds the backup to your current library without deleting anything. “Replace” makes the library exactly match the backup and removes what is not in it.')+'</p>'+
  '<div class="action-row" style="display:flex;gap:10px;margin-top:14px">'+
  '<button class="btn ghost" data-action="modal-cancel" style="flex:1">'+tt('إلغاء','Cancel')+'</button>'+
  '<button class="btn ghost" data-action="backup-restore-merge" style="flex:1">'+tt('دمج','Merge')+'</button>'+
  '<button class="btn" data-action="backup-restore-replace" style="flex:1">'+tt('استبدال','Replace')+'</button></div>');
}
ACTIONS['backup-download']=function(){
 var text=JSON.stringify(makeBackup(),null,2);
 downloadBlobFile(new Blob([text],{type:'application/json'}),backupFileName());
 toast(tt('نُزّلت النسخة الاحتياطية','Backup downloaded'));
};
ACTIONS['backup-restore-pick']=function(){
 var f=$('#backupFile');if(f)f.click();
};
ACTIONS['backup-now']=function(){
 var entry=storeAutoBackup(makeBackup());
 toast(entry?tt('حُفظت نسخة داخل المتصفح','Backup saved in this browser')
  :tt('تعذّر الحفظ — مساحة المتصفح ممتلئة','Could not save — browser storage is full'));
 render(true);
};
ACTIONS['backup-auto-restore']=function(id){
 var b=listAutoBackups().filter(function(x){return x.id===id;})[0];
 if(!b)return;
 var checked=validateBackupSafe(b.data);
 if(!checked.ok){toast(checked.error);return;}
 openRestoreConfirm(checked);
};
ACTIONS['backup-auto-delete']=function(id){
 confirmModal(tt('حذف النسخة التلقائية','Delete automatic backup'),
  tt('ستُحذف هذه النسخة من متصفح الجهاز فقط.','This backup will be deleted from this device browser only.'),
  tt('حذف','Delete'),function(){
   var list=listAutoBackups().filter(function(x){return x.id!==id;});
   try{localStorage.setItem(AUTO_BACKUP_KEY,JSON.stringify(list));}catch(e){}
   render(true);toast(tt('حُذفت النسخة','Backup deleted'));});
};
function finishRestore(mode){
 var pending=ui.pendingRestore;ui.pendingRestore=null;closeModal();
 if(!pending)return;
 applyBackup(pending.data,mode);
 toast(mode==='replace'?tt('استُبدلت المكتبة بالنسخة','Library replaced from backup')
  :tt('دُمجت النسخة في مكتبتك','Backup merged into your library'));
 render(true);
}
ACTIONS['backup-restore-merge']=function(){finishRestore('merge');};
ACTIONS['backup-restore-replace']=function(){finishRestore('replace');};
ACTIONS['plus-toggle']=function(id){
 ensurePlusState();
 S.settings[id]=!S.settings[id];save();render(true);
 if(id==='autoBackup'&&S.settings[id])maybeAutoBackup(false);
 if(id==='autoUpdateSources'&&S.settings[id])autoUpdateSourcesOnOpen(true);
 toast(t('saved'));
};

/* ---------- ZIP/CBZ: كتابة stored وقراءة stored/deflate بلا تبعيات ---------- */
var _crcTable=null;
function crc32(bytes){
 if(!_crcTable){
  _crcTable=[];
  for(var n=0;n<256;n++){var c=n;
   for(var k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);
   _crcTable[n]=c>>>0;}
 }
 var crc=0xFFFFFFFF;
 for(var i=0;i<bytes.length;i++)
  crc=_crcTable[(crc^bytes[i])&0xFF]^(crc>>>8);
 return (crc^0xFFFFFFFF)>>>0;
}
function zipEntryNameSafe(name){
 var base=String(name||'').replace(/\\/g,'/').split('/').pop();
 return base&&base!=='.'&&base!=='..'?base:'';
}
var ZIP_IMAGE_EXT=/\.(jpe?g|png|webp|gif|avif|bmp)$/i;
function validateZipEntries(entries){
 var images=(entries||[]).filter(function(e){
  return !e.isDirectory&&ZIP_IMAGE_EXT.test(e.name);});
 if(!entries||!entries.length)
  return{ok:false,error:tt('الأرشيف فارغ.','The archive is empty.')};
 if(!images.length)
  return{ok:false,error:tt('لا صور داخل الملف — ZIP/CBZ الفصل يجب أن يحتوي صور صفحات.','No images inside — a chapter ZIP/CBZ must contain page images.')};
 if(images.length>400)
  return{ok:false,error:tt('صور أكثر من 400 صفحة في فصل واحد غير مدعومة.','More than 400 pages in one chapter is not supported.')};
 var total=images.reduce(function(a,e){return a+num(e.uncompressedSize);},0);
 if(total>250*1024*1024)
  return{ok:false,error:tt('حجم الصور بعد الفك أكبر من 250MB.','Uncompressed images exceed 250MB.')};
 var bad=images.filter(function(e){return e.method!==0&&e.method!==8;})[0];
 if(bad)return{ok:false,error:tt('طريقة ضغط غير مدعومة داخل الأرشيف.','Unsupported compression method inside the archive.')};
 if(images.some(function(e){return e.encrypted;}))
  return{ok:false,error:tt('الأرشيف محمي بكلمة مرور.','The archive is password-protected.')};
 return{ok:true,images:images,totalBytes:total};
}
function parseZipEntries(buffer){
 var bytes=new Uint8Array(buffer);
 var view=new DataView(buffer);
 function u16(o){return view.getUint16(o,true);}
 function u32(o){return view.getUint32(o,true);}
 var eocd=-1;
 for(var i=bytes.length-22;i>=Math.max(0,bytes.length-22-65536);i--){
  if(u32(i)===0x06054b50){eocd=i;break;}
 }
 if(eocd<0)throw new Error('not_zip');
 var count=u16(eocd+10),cdOffset=u32(eocd+16);
 if(count===0xFFFF||cdOffset===0xFFFFFFFF)throw new Error('zip64_unsupported');
 var entries=[],pos=cdOffset;
 for(var n=0;n<count;n++){
  if(pos+46>bytes.length||u32(pos)!==0x02014b50)throw new Error('bad_zip');
  var flags=u16(pos+8),method=u16(pos+10);
  var compSize=u32(pos+20),uncompSize=u32(pos+24);
  var nameLen=u16(pos+28),extraLen=u16(pos+30),commentLen=u16(pos+32);
  var localOffset=u32(pos+42);
  if(compSize===0xFFFFFFFF||uncompSize===0xFFFFFFFF||localOffset===0xFFFFFFFF)
   throw new Error('zip64_unsupported');
  var nameBytes=bytes.subarray(pos+46,pos+46+nameLen);
  var name;
  try{name=new TextDecoder('utf-8').decode(nameBytes);}
  catch(e){name=String.fromCharCode.apply(null,nameBytes);}
  entries.push({name:name,method:method,compressedSize:compSize,
   uncompressedSize:uncompSize,localOffset:localOffset,
   encrypted:!!(flags&1),isDirectory:/\/$/.test(name)});
  pos+=46+nameLen+extraLen+commentLen;
 }
 return entries;
}
function zipEntryDataRange(buffer,entry){
 var view=new DataView(buffer);
 var pos=entry.localOffset;
 if(pos+30>buffer.byteLength||view.getUint32(pos,true)!==0x04034b50)
  throw new Error('bad_zip');
 var nameLen=view.getUint16(pos+26,true);
 var extraLen=view.getUint16(pos+28,true);
 var start=pos+30+nameLen+extraLen;
 return{start:start,end:start+entry.compressedSize};
}
function inflateRaw(bytes){
 if(typeof DecompressionStream==='undefined')
  return Promise.reject(new Error('inflate_unsupported'));
 var stream=new Blob([bytes]).stream()
  .pipeThrough(new DecompressionStream('deflate-raw'));
 return new Response(stream).arrayBuffer()
  .then(function(buf){return new Uint8Array(buf);});
}
function naturalNameCompare(a,b){
 return String(a).localeCompare(String(b),undefined,
  {numeric:true,sensitivity:'base'});
}
function extractZipImages(buffer){
 var entries;
 try{entries=parseZipEntries(buffer);}
 catch(e){
  return Promise.reject(new Error(
   e.message==='zip64_unsupported'
    ?tt('أرشيف ZIP64 غير مدعوم في المتصفح.','ZIP64 archives are not supported in the browser.')
    :tt('الملف ليس ZIP/CBZ صالحًا.','The file is not a valid ZIP/CBZ.')));}
 var checked=validateZipEntries(entries);
 if(!checked.ok)return Promise.reject(new Error(checked.error));
 var images=checked.images.slice().sort(function(a,b){
  return naturalNameCompare(zipEntryNameSafe(a.name),zipEntryNameSafe(b.name));});
 var bytes=new Uint8Array(buffer);
 var chain=Promise.resolve(),out=[];
 images.forEach(function(entry){
  chain=chain.then(function(){
   var range=zipEntryDataRange(buffer,entry);
   var raw=bytes.subarray(range.start,range.end);
   var dataPromise=entry.method===0?Promise.resolve(raw.slice()):inflateRaw(raw);
   return dataPromise.then(function(data){
    if(data.length!==entry.uncompressedSize&&entry.uncompressedSize)
     throw new Error(tt('صورة تالفة داخل الأرشيف: ','Corrupt image inside archive: ')+zipEntryNameSafe(entry.name));
    out.push({name:zipEntryNameSafe(entry.name),data:data});
   });
  });
 });
 return chain.then(function(){return out;});
}
function makeZipBlob(entries){
 /* entries: [{name, data:Uint8Array}] — stored بلا ضغط (صور مضغوطة أصلًا) */
 var encoder=new TextEncoder();
 var chunks=[],central=[],offset=0;
 function push(u8){chunks.push(u8);offset+=u8.length;}
 entries.forEach(function(entry){
  var nameBytes=encoder.encode(entry.name);
  var data=entry.data instanceof Uint8Array?entry.data:new Uint8Array(entry.data);
  var crc=crc32(data);
  var local=new DataView(new ArrayBuffer(30));
  local.setUint32(0,0x04034b50,true);
  local.setUint16(4,20,true);local.setUint16(6,0x0800,true);
  local.setUint16(8,0,true);
  local.setUint32(14,crc,true);
  local.setUint32(18,data.length,true);
  local.setUint32(22,data.length,true);
  local.setUint16(26,nameBytes.length,true);
  var localOffset=offset;
  push(new Uint8Array(local.buffer));push(nameBytes);push(data);
  var cen=new DataView(new ArrayBuffer(46));
  cen.setUint32(0,0x02014b50,true);
  cen.setUint16(4,20,true);cen.setUint16(6,20,true);
  cen.setUint16(8,0x0800,true);cen.setUint16(10,0,true);
  cen.setUint32(16,crc,true);
  cen.setUint32(20,data.length,true);
  cen.setUint32(24,data.length,true);
  cen.setUint16(28,nameBytes.length,true);
  cen.setUint32(42,localOffset,true);
  central.push(new Uint8Array(cen.buffer));central.push(nameBytes);
 });
 var cdStart=offset;
 central.forEach(push);
 var end=new DataView(new ArrayBuffer(22));
 end.setUint32(0,0x06054b50,true);
 end.setUint16(8,entries.length,true);
 end.setUint16(10,entries.length,true);
 end.setUint32(12,offset-cdStart,true);
 end.setUint32(16,cdStart,true);
 push(new Uint8Array(end.buffer));
 return new Blob(chunks,{type:'application/zip'});
}
function imageMimeFromName(name){
 var ext=String(name||'').split('.').pop().toLowerCase();
 return{jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',
  webp:'image/webp',gif:'image/gif',avif:'image/avif',
  bmp:'image/bmp'}[ext]||'application/octet-stream';
}
function importChapterFile(file,title,chapter){
 if(!file)return Promise.reject(new Error(tt('اختر ملفًا أولًا.','Choose a file first.')));
 if(file.size>300*1024*1024)
  return Promise.reject(new Error(tt('الملف أكبر من 300MB.','File is larger than 300MB.')));
 return file.arrayBuffer().then(function(buffer){
  return extractZipImages(buffer);
 }).then(function(images){
  var cleanTitle=String(title||'').trim()||
   String(file.name||'').replace(/\.(zip|cbz)$/i,'').trim()||
   tt('عمل مستورد','Imported work');
  var existing=(S.localWorks||[]).filter(function(w){
   return w.title===cleanTitle;})[0];
  var workId=existing?existing.id:newId('local-');
  var ch=parseInt(chapter,10);
  if(!ch||ch<1)
   ch=existing&&existing.chapters.length
    ?Math.max.apply(null,existing.chapters)+1:1;
  var store=downloadStore();
  var totalBytes=0,chain=Promise.resolve();
  images.forEach(function(img,idx){
   chain=chain.then(function(){
    var blob=new Blob([img.data],{type:imageMimeFromName(img.name)});
    totalBytes+=blob.size;
    return store.putPage({
     key:dlKey(workId,ch)+':'+(idx+1),workId:workId,chapter:ch,
     pageNumber:idx+1,blob:blob,size:blob.size,type:blob.type,
     sourceUrl:'',at:now(),imported:true});
   });
  });
  return chain.then(function(){
   var meta={key:dlKey(workId,ch),workId:workId,chapter:ch,
    title:cleanTitle,totalPages:images.length,
    pageCount:images.length,sizeBytes:totalBytes,status:'complete',
    failedPages:[],at:now(),updatedAt:now(),imported:true};
   return store.putMeta(meta).then(function(){
    upsertDownloadEntry(meta);
    if(!existing){
     existing={id:workId,title:cleanTitle,chapters:[],
      createdAt:now(),updatedAt:now()};
     S.localWorks.push(existing);
    }
    if(existing.chapters.indexOf(ch)<0)existing.chapters.push(ch);
    existing.updatedAt=now();
    registerLocalWorks();save();
    return{workId:workId,chapter:ch,pages:images.length,
     sizeBytes:totalBytes,title:cleanTitle};
   });
  });
 });
}
/* ---------- تصدير CBZ ثانوي + مجلد حفظ اختياري ----------
   الأساسي: «احفظ للقراءة» بضغطة واحدة إلى IndexedDB عند المستخدم.
   تصدير CBZ لتنزيلات المتصفح واختيار مجلد خياران ثانويان بعد الحفظ.
   مجلد مخصص: File System Access إن دعمه المتصفح (سطح مكتب غالبًا)؛
   كروم أندرويد لا يدعم showDirectoryPicker عادة، والمتصفح لا يستطيع
   الكتابة صامتًا في مجلد أندرويد عشوائي — الافتراضي Downloads. */
function sanitizeDeviceFileName(title,chapter){
 var safe=String(title||'')
  .replace(/[\\/:*?\"<>|\u0000-\u001f\u007f]/g,' ')
  .replace(/\s+/g,' ').replace(/^[.\s]+|[.\s]+$/g,'');
 if(!safe)safe=tt('عمل','Work');
 if(safe.length>110)safe=safe.slice(0,110).replace(/[.\s]+$/,'');
 var ch=String(chapter==null?'':chapter).replace(/[^\d.]/g,'')
  .replace(/^\.+|\.+$/g,'')||'1';
 return safe+' - '+tt('الفصل ','Chapter ')+ch+'.cbz';
}
function deviceExportEntry(workId,chapter){
 ensurePlusState();
 return (S.deviceExports||[]).filter(function(d){
  return d.workId===workId&&num(d.chapter)===num(chapter);})[0]||null;
}
function makeDeviceExportRecord(o){
 o=o||{};
 return{
  id:o.id||newId('dev-'),workId:o.workId,chapter:num(o.chapter),
  title:String(o.title||''),filename:String(o.filename||''),
  sizeBytes:num(o.sizeBytes),pages:num(o.pages),
  where:o.where==='folder'?'folder':'downloads',
  folderName:String(o.folderName||''),at:o.at||now()};
}
function upsertDeviceExport(record){
 ensurePlusState();
 S.deviceExports=(S.deviceExports||[]).filter(function(d){
  return !(d.workId===record.workId&&
   num(d.chapter)===num(record.chapter));});
 S.deviceExports.unshift(record);
 if(S.deviceExports.length>200)
  S.deviceExports=S.deviceExports.slice(0,200);
 save();
 return record;
}
function fsAccessSupported(env){
 var e=env||(typeof window!=='undefined'?window:null);
 return !!(e&&typeof e.showDirectoryPicker==='function');
}
/* خطة الحفظ النقية: مجلد مختار مدعوم وإلا تنزيل المتصفح المعتاد */
function deviceSavePlan(env,hasHandle){
 return (fsAccessSupported(env)&&hasHandle)
  ?'folder':'browser-download';
}
function isImportedDownload(d){
 return !!(d&&(d.imported||localWorkById(d.workId)));
}
function partitionDownloads(list){
 var imported=[],site=[];
 (list||[]).forEach(function(d){
  (isImportedDownload(d)?imported:site).push(d);});
 return{imported:imported,site:site};
}
var SAVE_FOLDER_KEY='saveFolderHandle';
function loadSaveFolderHandle(){
 try{
  return downloadStore().getHandle(SAVE_FOLDER_KEY)
   .catch(function(){return null;});
 }catch(e){return Promise.resolve(null);}
}
function rememberSaveFolder(handle){
 ui.saveFolderName=handle?String(handle.name||''):'';
 try{
  return downloadStore().putHandle(SAVE_FOLDER_KEY,handle)
   .catch(function(){return handle;});
 }catch(e){return Promise.resolve(handle);}
}
function forgetSaveFolder(){
 ui.saveFolderName='';
 try{
  return downloadStore().deleteHandle(SAVE_FOLDER_KEY)
   .catch(function(){return true;});
 }catch(e){return Promise.resolve(true);}
}
function ensureFolderPermission(handle){
 if(!handle)return Promise.resolve(false);
 var opts={mode:'readwrite'};
 function req(){
  if(typeof handle.requestPermission!=='function')
   return Promise.resolve(true);
  return handle.requestPermission(opts)
   .then(function(p){return p==='granted';})
   .catch(function(){return false;});
 }
 if(typeof handle.queryPermission!=='function')return req();
 return handle.queryPermission(opts).then(function(p){
  return p==='granted'?true:req();
 }).catch(function(){return req();});
}
/* يُستدعى فور نقرة المستخدم (قبل جلب الصفحات) حتى تبقى إذن
   المجلد ضمن إيماءة المستخدم قدر الإمكان. */
function prepareSaveFolder(){
 if(!fsAccessSupported())return Promise.resolve(null);
 return loadSaveFolderHandle().then(function(handle){
  if(!handle)return null;
  ui.saveFolderName=String(handle.name||'');
  return ensureFolderPermission(handle).then(function(ok){
   return ok?handle:null;});
 }).catch(function(){return null;});
}
function writeBlobToDirectory(handle,filename,blob){
 return handle.getFileHandle(filename,{create:true})
  .then(function(fh){return fh.createWritable();})
  .then(function(w){
   return w.write(blob).then(function(){return w.close();});
  });
}
function saveBlobToDevice(blob,filename,opts){
 opts=opts||{};
 var env=opts.env||(typeof window!=='undefined'?window:null);
 var downloadImpl=opts.downloadImpl||downloadBlobFile;
 if(deviceSavePlan(env,!!opts.handle)!=='folder'){
  downloadImpl(blob,filename);
  return Promise.resolve({where:'downloads',folderName:''});
 }
 return ensureFolderPermission(opts.handle).then(function(ok){
  if(!ok)throw new Error('folder_permission_denied');
  return writeBlobToDirectory(opts.handle,filename,blob);
 }).then(function(){
  return{where:'folder',
   folderName:String(opts.handle.name||'')};
 }).catch(function(){
  /* أي فشل مجلد/إذن: رجوع صريح لتنزيلات المتصفح، لا فقد للملف */
  downloadImpl(blob,filename);
  return{where:'downloads',folderName:'',folderFallback:true};
 });
}
function chooseSaveFolder(){
 if(!fsAccessSupported()){
  toast(tt('متصفحك لا يدعم اختيار مجلد حفظ — التنزيل يذهب لمجلد التنزيلات (Downloads). على أندرويد لا يستطيع المتصفح الكتابة صامتًا في مجلد عشوائي.','Your browser cannot pick a save folder — downloads go to the Downloads folder. On Android a browser cannot silently write to an arbitrary folder.'));
  return Promise.resolve(null);
 }
 return window.showDirectoryPicker({mode:'readwrite'})
  .then(function(handle){
   return rememberSaveFolder(handle).then(function(){
    toast(tt('سيُحفظ التنزيل القادم في مجلد: ','Next downloads will save into folder: ')+
     String(handle.name||''));
    render(true);
    return handle;
   });
  }).catch(function(e){
   if(e&&e.name==='AbortError')return null;
   toast(tt('تعذّر اختيار المجلد — سيُستخدم مجلد التنزيلات (Downloads).','Could not pick a folder — the Downloads folder will be used.'));
   return null;
  });
}
function pageExtFromTypeOrUrl(type,url){
 var ext=String(type||'').split('/')[1]||'';
 if(ext==='jpeg')ext='jpg';
 if(!/^(jpg|png|webp|gif|avif|bmp)$/.test(ext)){
  var m=String(url||'').split('?')[0]
   .match(/\.(jpe?g|png|webp|gif|avif|bmp)$/i);
  ext=m?m[1].toLowerCase().replace('jpeg','jpg'):'jpg';
 }
 return ext;
}
function fetchChapterPageBlobs(workId,chapter,opts){
 /* صفحات الكتالوج المرخّص فقط — لا مصادر خارجية هنا */
 var fetchImpl=opts.fetchImpl||function(u,o){return fetch(u,o);};
 var attempts=Math.max(1,opts.attempts||3);
 var signal=opts.signal||null;
 var pagesPromise=opts.pages?Promise.resolve(opts.pages)
  :api('/api/reader/works/'+encodeURIComponent(workId)+
    '/chapters/'+encodeURIComponent(chapter)+'/pages')
    .then(function(res){return res.pages||[];});
 function aborted(){return !!(signal&&signal.aborted);}
 return pagesPromise.then(function(pages){
  pages=(pages||[]).slice()
   .sort(function(a,b){return a.pageNumber-b.pageNumber;});
  if(!pages.length){
   var e=new Error('no_pages');
   e.detail=tt('لا صفحات في هذا الفصل بعد في الكتالوج المرخّص.','No pages in this chapter yet in the licensed catalog.');
   throw e;
  }
  var out=[],chain=Promise.resolve();
  pages.forEach(function(p,idx){
   chain=chain.then(function(){
    if(aborted()){
     var ae=new Error('cancelled');ae.name='AbortError';throw ae;}
    var url=absoluteCatalogUrl(p.url),attempt=0;
    function tryOnce(){
     attempt++;
     return fetchImpl(url,signal?{signal:signal}:undefined)
     .then(function(res){
      if(!res||!res.ok)throw new Error('http_'+(res?res.status:0));
      return res.blob();
     }).then(function(blob){
      if(!blob||!blob.size)throw new Error('empty_page');
      if(blob.type&&!/^image\//.test(blob.type)&&
         blob.type!=='application/octet-stream')
       throw new Error('not_an_image');
      out.push({pageNumber:p.pageNumber||idx+1,blob:blob,
       type:blob.type||'',url:url});
      if(opts.onProgress)opts.onProgress({
       done:out.length,total:pages.length});
     }).catch(function(e){
      if(aborted()||(e&&e.name==='AbortError'))throw e;
      if(attempt<attempts)
       return new Promise(function(res){
        setTimeout(res,400*attempt);}).then(tryOnce);
      throw e;
     });
    }
    return tryOnce();
   });
  });
  return chain.then(function(){return out;});
 });
}
function downloadChapterToDevice(workId,chapter,opts){
 opts=opts||{};
 var w=work(workId);
 var title=opts.title||(w?w.title:'')||workId;
 var entry=downloadEntry(workId,chapter);
 var blobsPromise;
 if(opts.pageBlobs){
  blobsPromise=Promise.resolve(opts.pageBlobs);
 }else if(opts.pages||opts.fetchImpl){
  blobsPromise=fetchChapterPageBlobs(workId,chapter,opts);
 }else{
  /* نسخة كاملة داخل الموقع/مستوردة تُصدَّر بلا شبكة؛ غير ذلك
     تُجلب الصفحات من الكتالوج المرخّص ولا تُحفظ داخل الموقع */
  blobsPromise=getDownloadedPages(workId,chapter)
   .catch(function(){return[];})
   .then(function(cached){
    var complete=cached.length&&entry&&
     (entry.status==='complete'||isImportedDownload(entry))&&
     (!entry.totalPages||cached.length>=entry.totalPages);
    if(complete)return cached;
    return fetchChapterPageBlobs(workId,chapter,opts);
   });
 }
 return blobsPromise.then(function(pageBlobs){
  if(!pageBlobs.length)throw new Error('no_pages');
  pageBlobs=pageBlobs.slice()
   .sort(function(a,b){return a.pageNumber-b.pageNumber;});
  return Promise.all(pageBlobs.map(function(p){
   return p.blob.arrayBuffer().then(function(buf){
    var numStr=String(p.pageNumber);
    while(numStr.length<3)numStr='0'+numStr;
    return{name:numStr+'.'+pageExtFromTypeOrUrl(p.type,p.url),
     data:new Uint8Array(buf)};
   });
  })).then(function(entries){
   var blob=makeZipBlob(entries);
   var filename=sanitizeDeviceFileName(title,chapter);
   var savePromise=opts.saveImpl
    ?opts.saveImpl(blob,filename)
    :saveBlobToDevice(blob,filename,{handle:opts.handle||null});
   return Promise.resolve(savePromise).then(function(saved){
    saved=saved||{where:'downloads'};
    var record=upsertDeviceExport(makeDeviceExportRecord({
     workId:workId,chapter:chapter,title:title,filename:filename,
     sizeBytes:blob.size,pages:entries.length,
     where:saved.where,folderName:saved.folderName||''}));
    return{pages:entries.length,sizeBytes:blob.size,
     filename:filename,where:record.where,
     folderName:record.folderName,
     folderFallback:!!saved.folderFallback,record:record};
   });
  });
 });
}
/* توافق خلفي: التصدير القديم أصبح تنزيل الجهاز الأساسي نفسه */
function exportChapterZip(workId,chapter){
 return downloadChapterToDevice(workId,chapter,{});
}
function startDeviceDownload(workId,chapter){
 ensurePlusState();
 var key=dlKey(workId,chapter);
 if(ui.deviceActive[key]){
  toast(tt('تنزيل هذا الفصل إلى الجهاز جارٍ أصلًا','This chapter is already downloading to your device'));
  return null;
 }
 var controller=(typeof AbortController!=='undefined')
  ?new AbortController():null;
 ui.deviceActive[key]={controller:controller,done:0,total:0};
 if(view!=='reader')render(true);
 toast(tt('جارٍ تجهيز ملف الفصل للتنزيل إلى الجهاز…','Preparing the chapter file for your device…'));
 return prepareSaveFolder().then(function(handle){
  return downloadChapterToDevice(workId,chapter,{
   handle:handle,
   signal:controller?controller.signal:null,
   onProgress:function(p){
    var active=ui.deviceActive[key];
    if(active){active.done=p.done;active.total=p.total;}
   }});
 }).then(function(res){
  delete ui.deviceActive[key];
  if(res.where==='folder')
   toast(tt('حُفظ على جهازك في مجلد «','Saved on your device in folder “')+
    res.folderName+tt('»: ','”: ')+res.filename);
  else
   toast(tt('نُزّل إلى جهازك: ','Downloaded to your device: ')+
    res.filename+tt(' — تجده في مجلد التنزيلات (Downloads)',' — find it in your Downloads folder')+
    (res.folderFallback
     ?tt(' (تعذّر المجلد المختار فاستُخدمت التنزيلات)',' (chosen folder failed, Downloads used)'):''));
  if(view!=='reader')render(true);
  return res;
 }).catch(function(e){
  delete ui.deviceActive[key];
  if(e&&(e.name==='AbortError'||e.message==='cancelled'))
   toast(tt('أُلغي التنزيل إلى الجهاز','Device download cancelled'));
  else if(e&&e.detail)toast(e.detail);
  else if(!backendUrl()&&!downloadEntry(workId,chapter))
   toast(tt('التنزيل يحتاج اتصال الباكند بالكتالوج المرخّص.','Downloading needs the backend connected to the licensed catalog.'));
  else toast(tt('تعذّر تنزيل الفصل إلى الجهاز — تحقق من الاتصال وحاول مجددًا.','Could not download the chapter to your device — check your connection and retry.'));
  if(view!=='reader')render(true);
  return null;
 });
}
function downloadOptionsHTML(workId,chapter){
 /* خيارات ثانوية بعد الحفظ فقط — لا تُفتح عند أول ضغط على
    «احفظ للقراءة» (ذاك يحفظ مباشرة في IndexedDB). */
 ensurePlusState();
 var w=work(workId);
 var title=w?w.title:workId;
 var exported=deviceExportEntry(workId,chapter);
 var entry=downloadEntry(workId,chapter);
 var supported=fsAccessSupported();
 var h='<h3>'+esc(title)+' — '+tt('الفصل ','Chapter ')+esc(chapter)+'</h3>';
 if(entry&&entry.status==='complete')
  h+='<div class="sub" style="line-height:1.8;margin-bottom:10px">'+tt('محفوظ ✓ — اقرأ بدون نت','Saved ✓ — read offline')+' ('+esc(fmtBytes(num(entry.sizeBytes)))+')<br>'+tt('يُحفظ على جهازك — لا يُرفع إلى السيرفر','Saved on your device — not uploaded to the server')+'</div>'+
   '<button class="btn block" data-action="read" data-id="'+esc(workId)+'" data-ch="'+esc(chapter)+'">'+ic('play','sm')+tt('اقرأ','Read')+'</button>';
 else
  h+='<button class="btn block" data-action="download" data-id="'+esc(workId)+'" data-ch="'+esc(chapter)+'">'+ic('download','sm')+tt('احفظ للقراءة','Save to read')+'</button>'+
   '<div class="sub" style="line-height:1.8;margin:8px 0 14px">'+tt('يُحفظ على جهازك — لا يُرفع إلى السيرفر','Saved on your device — not uploaded to the server')+'</div>';
 if(exported)
  h+='<div class="sub" style="line-height:1.8;margin:10px 0">'+tt('مصدّر أصلًا: ','Already exported: ')+esc(exported.filename)+' · '+esc(fmtBytes(num(exported.sizeBytes)))+'</div>';
 h+='<button class="btn ghost block" data-action="export-chapter" data-id="'+esc(workId)+'" data-ch="'+esc(chapter)+'" style="margin-top:10px">'+ic('download','sm')+tt('تصدير CBZ','Export CBZ')+'</button>'+
  '<div class="sub" style="line-height:1.8;margin:8px 0 14px">'+tt('خيار ثانوي: ملف CBZ في مجلد تنزيلات المتصفح (Downloads).','Secondary: a CBZ file in your browser Downloads folder.')+'</div>';
 if(supported)
  h+='<button class="btn ghost block" data-action="choose-save-folder">'+ic('folder','sm')+tt('اختر مجلد الحفظ','Choose save folder')+(ui.saveFolderName?' ('+esc(ui.saveFolderName)+')':'')+'</button>'+
   '<div class="sub" style="line-height:1.8;margin:8px 0 14px">'+tt('لتصدير CBZ فقط: يُتذكَّر المجلد ويُطلب إذنه عند الاستخدام.','For CBZ export only: the folder is remembered and permission is requested on use.')+'</div>';
 else
  h+='<div class="sub" style="line-height:1.8;margin-bottom:14px">'+tt('اختيار مجلد لتصدير CBZ غير مدعوم في هذا المتصفح — التصدير يذهب لمجلد التنزيلات (Downloads).','Choosing a folder for CBZ export is not supported in this browser — export goes to Downloads.')+'</div>';
 if(entry&&entry.status==='complete')
  h+='<button class="btn danger block" data-action="del-download" data-id="'+esc(workId)+'" data-ch="'+esc(chapter)+'">'+ic('trash','sm')+tt('حذف','Delete')+'</button>';
 h+='<button class="btn ghost block" data-action="modal-cancel" style="margin-top:8px">'+tt('إلغاء','Cancel')+'</button>';
 return h;
}
function openDownloadOptions(workId,chapter){
 openModal(downloadOptionsHTML(workId,chapter));
}
function deviceSaveInfoHTML(){
 var supported=fsAccessSupported();
 var h='<div class="card" style="margin-bottom:14px"><b>'+
  tt('تصدير CBZ والمجلد (ثانوي)','CBZ export & folder (secondary)')+'</b>'+
  '<div class="sub" style="line-height:1.8;margin:6px 0 10px">'+
  tt('الحفظ الأساسي بضغطة «احفظ للقراءة» على جهازك. تصدير CBZ واختيار مجلد خياران ثانويان بعد الحفظ أو من هنا. يُحفظ على جهازك — لا يُرفع إلى السيرفر.','Saving is one tap on “Save to read” on your device. CBZ export and folder choice are secondary, after saving or from here. Saved on your device — not uploaded to the server.')+
  '</div>';
 if(supported){
  h+='<button class="btn ghost block" data-action="choose-save-folder">'+
   ic('folder','sm')+tt('اختر مجلد الحفظ','Choose save folder')+
   (ui.saveFolderName?' ('+esc(ui.saveFolderName)+')':'')+'</button>'+
   (ui.saveFolderName
    ?'<button class="btn ghost block" data-action="forget-save-folder" style="margin-top:8px">'+
     tt('نسيان المجلد والعودة لمجلد التنزيلات','Forget folder, back to Downloads')+'</button>'
    :'')+
   '<div class="sub" style="line-height:1.8;margin-top:8px">'+
   tt('يُتذكَّر المجلد على هذا الجهاز ويُطلب إذنه عند كل استخدام؛ عند الرفض أو الفشل يذهب الملف لمجلد التنزيلات.','The folder is remembered on this device and permission is requested on each use; on denial or failure the file goes to Downloads.')+'</div>';
 }else{
  h+='<div class="sub" style="line-height:1.8">'+
   tt('هذا المتصفح لا يدعم اختيار مجلد حفظ (كروم أندرويد عادةً)، ولا يستطيع الكتابة صامتًا في مجلد أندرويد عشوائي — الافتراضي مجلد التنزيلات (Downloads)، وانقل الملف بعدها إن أردت.','This browser cannot pick a save folder (usually Android Chrome) and cannot silently write to an arbitrary Android folder — Downloads is the default; move the file afterwards if you like.')+'</div>';
 }
 return h+'</div>';
}
function downloadRowHTML(d,kind){
 var w=work(d.workId);
 var title=w?w.title:(d.title||tt('عمل','Work'));
 var active=ui.downloadsActive[dlKey(d.workId,d.chapter)];
 var devActive=ui.deviceActive&&ui.deviceActive[dlKey(d.workId,d.chapter)];
 var meta;
 if(active||devActive)meta=tt('جارٍ التنزيل…','Downloading…');
 else if(d.status==='legacy')
  meta=tt('حفظ قديم بلا صفحات مخزّنة — احفظه من جديد','Old save with no stored pages — save it again');
 else if(d.status==='partial')
  meta=tt('حفظ غير مكتمل: ','Incomplete save: ')+
   num(d.pageCount)+'/'+num(d.totalPages)+' · '+
   fmtBytes(num(d.sizeBytes));
 else meta=num(d.pageCount)+' '+tt('صفحة','pages')+' · '+
  fmtBytes(num(d.sizeBytes))+' · '+dayLabel(d.at);
 var canRead=d.status!=='legacy'&&num(d.pageCount)>0;
 var h='<div class="row">'+
  (w?'<button data-action="open-work" data-id="'+esc(w.id)+
    '" style="padding:0" aria-label="'+esc(title)+'">'+
    coverHTML(w,false)+'</button>'
    :'<span class="set-icon">'+ic('book')+'</span>')+
  '<div class="info" style="min-width:0"><div class="t ltr">'+
  esc(title)+'</div><div class="m">'+tt('الفصل ','Chapter ')+
  num(d.chapter)+' · '+esc(meta)+'</div>'+
  '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">';
 if(canRead)
  h+='<button class="btn" data-action="read" data-id="'+
   esc(d.workId)+'" data-ch="'+num(d.chapter)+
   '" style="min-height:44px;padding:8px 10px;font-size:13.5px;flex:1 1 42%">'+ic('play','sm')+
   tt('اقرأ','Read')+'</button>';
 if(kind==='site'&&d.status!=='complete'&&!active)
  h+='<button class="btn ghost" data-action="download-site" data-id="'+
   esc(d.workId)+'" data-ch="'+num(d.chapter)+
   '" style="min-height:44px;padding:8px 10px;font-size:13.5px;flex:1 1 42%">'+
   tt('استئناف الحفظ','Resume saving')+'</button>';
 h+='<button class="btn ghost" data-action="export-chapter" data-id="'+
  esc(d.workId)+'" data-ch="'+num(d.chapter)+
  '" style="min-height:44px;padding:8px 10px;font-size:13.5px;flex:1 1 42%">'+ic('download','sm')+
  tt('تصدير CBZ','Export CBZ')+'</button>'+
  '<button class="btn ghost" data-action="del-download" data-id="'+
  esc(d.workId)+'" data-ch="'+num(d.chapter)+
  '" style="min-height:44px;padding:8px 10px;font-size:13.5px;flex:1 1 42%" aria-label="'+
  tt('حذف','Delete')+'">'+ic('trash','sm')+tt('حذف','Delete')+'</button>'+
  '</div></div></div>';
 return h+downloadProgressHTML(d.workId,d.chapter);
}
function downloadsPageHTML(){
 ensurePlusState();
 var parts=partitionDownloads(S.downloads||[]);
 var saved=(parts.site||[]).concat(parts.imported||[])
  .sort(function(a,b){return num(b.at)-num(a.at);});
 var exported=(S.deviceExports||[]).slice()
  .sort(function(a,b){return num(b.at)-num(a.at);});
 var h=pageHead(tt('التخزين عندي','My storage'))+
  '<div class="card" style="margin-bottom:14px"><b>'+tt('الفصول المحفوظة على جهازك','Chapters saved on your device')+'</b>'+
  '<div class="sub" style="line-height:1.8;margin-top:6px">'+tt('يُحفظ على جهازك — لا يُرفع إلى السيرفر','Saved on your device — not uploaded to the server')+' · '+tt('المساحة المستخدمة تقريبًا: ','Approximate space used: ')+esc(downloadsSizeText())+'</div></div>';
 if(!saved.length)
  h+='<div class="card"><div class="sub" style="line-height:1.8">'+tt('لا فصول محفوظة بعد. افتح أي عمل واضغط «احفظ للقراءة» بجانب الفصل فيُحفظ على جهازك وتقرأه هنا دون نت.','No saved chapters yet. Open any title and tap “Save to read” beside a chapter to save it on your device and read it here offline.')+'</div></div>';
 else h+='<div class="card">'+saved.map(function(d){
   return downloadRowHTML(d,isImportedDownload(d)?'imported':'site');}).join('')+'</div>';
 h+=importSectionHTML();
 h+='<div class="section-head"><h2>'+ic('download')+tt('تصدير CBZ (ثانوي)','CBZ export (secondary)')+'</h2></div>'+deviceSaveInfoHTML();
 if(!exported.length)
  h+='<div class="card"><div class="sub" style="line-height:1.8">'+tt('لا ملفات CBZ مصدّرة بعد. التصدير خيار ثانوي من قائمة الفصل المحفوظ أو من هنا.','No exported CBZ files yet. Export is a secondary option from a saved chapter menu or here.')+'</div></div>';
 else h+='<div class="card">'+exported.map(function(d){
  var whereText=d.where==='folder'
   ?tt('في مجلدك «','In your folder “')+esc(d.folderName)+'»'
   :tt('في مجلد التنزيلات (Downloads)','In your Downloads folder');
  return '<div class="row"><span class="set-icon">'+ic('folder')+
   '</span><div class="info" style="min-width:0"><div class="t ltr">'+
   esc(d.title||d.filename)+'</div><div class="m">'+
   tt('الفصل ','Chapter ')+num(d.chapter)+' · '+
   esc(fmtBytes(num(d.sizeBytes)))+' · '+esc(dayLabel(d.at))+
   '<br><span dir="ltr">'+esc(d.filename)+'</span><br>'+whereText+
   '</div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">'+
   '<button class="btn ghost" data-action="export-chapter" data-id="'+esc(d.workId)+'" data-ch="'+num(d.chapter)+'" style="min-height:44px;padding:8px 10px;font-size:13.5px;flex:1 1 42%">'+ic('download','sm')+tt('تصدير CBZ','Export CBZ')+'</button>'+
   '<button class="btn ghost" data-action="import-device-export" data-id="'+esc(d.workId)+'" data-ch="'+num(d.chapter)+'" style="min-height:44px;padding:8px 10px;font-size:13.5px;flex:1 1 42%">'+ic('folder','sm')+tt('استيراد للقراءة هنا','Import to read here')+'</button>'+
   '<button class="btn ghost" data-action="del-device-export" data-id="'+esc(d.workId)+'" data-ch="'+num(d.chapter)+'" style="min-height:44px;padding:8px 10px;font-size:13.5px;flex:1 1 42%">'+ic('trash','sm')+tt('حذف السجل','Delete record')+'</button>'+
   '</div></div></div>';
 }).join('')+'</div>';
 return h;
}
function importSectionHTML(){
 return '<div class="card" style="margin-top:14px"><b>'+
  tt('استيراد فصل من ملفك (ZIP/CBZ)','Import a chapter from your file (ZIP/CBZ)')+'</b>'+
  '<div class="sub" style="margin:6px 0 12px;line-height:1.8">'+
  tt('لملفات تملكها أو مرخّصة لك فقط. يُحفظ على جهازك — لا يُرفع إلى السيرفر، وملفك الأصلي يبقى كما هو.','For files you own or are licensed to use only. Saved on your device — not uploaded to the server, and your original file stays as it is.')+'</div>'+
  '<div class="field"><label for="impTitle">'+tt('اسم العمل','Work title')+'</label>'+
  '<input id="impTitle" placeholder="'+tt('اتركه فارغًا لاستخدام اسم الملف','Leave empty to use the file name')+'"></div>'+
  '<div class="field"><label for="impChapter">'+tt('رقم الفصل','Chapter number')+'</label>'+
  '<input id="impChapter" type="number" min="1" inputmode="numeric" placeholder="1"></div>'+
  '<button class="btn block" data-action="import-pick">'+ic('folder','sm')+
  tt('اختيار ملف ZIP/CBZ واستيراده','Choose & import ZIP/CBZ file')+'</button>'+
  '<input type="file" id="importFile" accept=".zip,.cbz,application/zip" hidden></div>';
}
ACTIONS['import-pick']=function(){
 var f=$('#importFile');if(f)f.click();
};
ACTIONS['download-device']=function(id,el){
 var ch=parseInt(el.getAttribute('data-ch'),10)||1;
 closeModal();
 startDeviceDownload(id,ch);
};
ACTIONS['cancel-device-download']=function(id,el){
 var ch=parseInt(el.getAttribute('data-ch'),10)||1;
 var active=ui.deviceActive&&ui.deviceActive[dlKey(id,ch)];
 if(active&&active.controller)active.controller.abort();
 if(view==='reader')closeModal();
};
ACTIONS['choose-save-folder']=function(){chooseSaveFolder();};
ACTIONS['forget-save-folder']=function(){
 forgetSaveFolder().then(function(){
  toast(tt('نُسي المجلد — التنزيل القادم إلى مجلد التنزيلات (Downloads)','Folder forgotten — next download goes to Downloads'));
  render(true);
 });
};
ACTIONS['del-device-export']=function(id,el){
 var ch=parseInt(el.getAttribute('data-ch'),10)||1;
 ensurePlusState();
 S.deviceExports=(S.deviceExports||[]).filter(function(d){
  return !(d.workId===id&&num(d.chapter)===ch);});
 save();render(true);
 toast(tt('حُذف السجل فقط — ملف CBZ على جهازك لم يُمس','Record deleted only — the CBZ file on your device is untouched'));
};
ACTIONS['import-device-export']=function(id,el){
 var ch=parseInt(el.getAttribute('data-ch'),10)||1;
 var rec=deviceExportEntry(id,ch);
 var titleEl=$('#impTitle'),chEl=$('#impChapter');
 if(titleEl&&rec)titleEl.value=rec.title||'';
 if(chEl)chEl.value=ch;
 var f=$('#importFile');
 if(f)f.click();
 else toast(tt('اختر ملف CBZ من مجلد التنزيلات (Downloads) لاستيراده','Pick the CBZ file from Downloads to import it'));
};
ACTIONS['export-chapter']=function(id,el){
 var ch=parseInt(el.getAttribute('data-ch'),10)||1;
 startDeviceDownload(id,ch);
};

/* ---------- المصادر: عرض رئيسي/تحديث تلقائي/نطاق مفضّل ---------- */
var SOURCE_DOMAINS={
 lek:['mangaleknet.com','lekmanga.online','like-manga.net',
  'lekmanga.site','manga-leko.site']
};
function sourceDomains(s){
 if(SOURCE_DOMAINS[s.id])return SOURCE_DOMAINS[s.id].slice();
 var host='';
 try{host=new URL(s.url||'').hostname;}catch(e){}
 return host?[host]:[];
}
function sourceDomainHTML(s){
 var domains=sourceDomains(s);
 var current=s.preferredDomain||domains[0]||'';
 var h='<div style="margin-top:10px"><label class="sub" style="display:block;margin-bottom:6px">'+
  tt('السيرفر/النطاق المفضّل (لفحص الصحة والإعداد فقط — لا يُجلب أي محتوى منه)','Preferred server/domain (health-check & config only — no content is fetched from it)')+'</label>';
 if(domains.length>1){
  h+='<select class="sel" data-plus-change="source-domain" data-id="'+esc(s.id)+'" style="width:100%">'+
   domains.map(function(d){
    return '<option value="'+esc(d)+'"'+(d===current?' selected':'')+'>'+esc(d)+'</option>';
   }).join('')+'</select>';
 }else if(domains.length===1){
  h+='<div style="display:flex;gap:8px"><input dir="ltr" style="flex:1;text-align:left" id="srcDomain-'+esc(s.id)+'" value="'+esc(current)+'" aria-label="'+tt('النطاق','Domain')+'">'+
   '<button class="btn ghost" data-action="source-domain-save" data-id="'+esc(s.id)+'">'+tt('حفظ','Save')+'</button></div>';
 }else{
  h+='<div class="sub">'+tt('لا نطاق معروف لهذا المصدر بعد — أضف رابطه من إعدادات المصدر.','No known domain for this source yet — add its link from source settings.')+'</div>';
 }
 return h+'</div>';
}
function applySourceDomain(s,domain){
 domain=String(domain||'').trim().toLowerCase()
  .replace(/^https?:\/\//,'').replace(/\/.*$/,'');
 if(!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)){
  toast(tt('نطاق غير صالح','Invalid domain'));return false;}
 s.preferredDomain=domain;
 s.url='https://'+domain;
 s.status='unknown';s.healthState='unknown';s.checkedAt=null;s.ms=null;
 save();render(true);
 toast(tt('حُفظ النطاق المفضّل لفحص الصحة: ','Preferred health-check domain saved: ')+domain);
 return true;
}
ACTIONS['source-domain-save']=function(id){
 var s=S.sources.filter(function(x){return x.id===id;})[0];
 var input=document.getElementById('srcDomain-'+id);
 if(s&&input)applySourceDomain(s,input.value);
};
function sourcesPlusHTML(){
 ensurePlusState();
 var st=S.settings;
 var pinnedOpts=[['catalog',tt('كتالوج الموقع المرخّص','Licensed site catalog')]]
  .concat(S.sources.filter(function(s){return s.enabled;})
   .map(function(s){return[s.id,sourceDisplayName(s)];}));
 return (typeof sourceCatalogCardHTML==='function'?sourceCatalogCardHTML():'')+
  '<div class="card" style="margin-bottom:14px"><b>'+
  tt('إدارة عرض المصادر','Source display management')+'</b>'+
  '<div class="field" style="margin-top:12px"><label for="homeSourceMode">'+
  tt('عرض الصفحة الرئيسية','Home page display')+'</label>'+
  '<select class="sel" id="homeSourceMode" data-plus-change="home-source-mode" style="width:100%">'+
  '<option value="all"'+(st.homeSourceMode==='all'?' selected':'')+'>'+
  tt('كل المصادر (كتالوج الموقع)','All sources (site catalog)')+'</option>'+
  '<option value="pinned"'+(st.homeSourceMode==='pinned'?' selected':'')+'>'+
  tt('مصدر واحد مثبّت','One pinned source')+'</option></select></div>'+
  (st.homeSourceMode==='pinned'
   ?'<div class="field"><label for="pinnedSource">'+tt('المصدر المثبّت','Pinned source')+'</label>'+
    '<select class="sel" id="pinnedSource" data-plus-change="pinned-source" style="width:100%">'+
    pinnedOpts.map(function(o){
     return '<option value="'+esc(o[0])+'"'+
      (st.pinnedSourceId===o[0]?' selected':'')+'>'+esc(o[1])+'</option>';
    }).join('')+'</select>'+
    '<div class="hint">'+tt('المصادر الخارجية بلا محوّل مرخّص لا تعرض محتوى — تثبيتها يُظهر حالة فارغة صادقة في الرئيسية بدل جلب غير مرخّص.','External sources without a licensed adapter show no content — pinning one shows an honest empty state on Home instead of unlicensed fetching.')+'</div></div>'
   :'')+
  setRow('refresh',tt('تحديث المصادر تلقائيًا عند الفتح','Auto-update sources on open'),
   tt('فحص صحة المصادر المفعّلة فقط عند فتح الموقع، بلا جلب محتوى.','Health-checks enabled sources only when the site opens, with no content fetching.'),
   switchHTML(!!st.autoUpdateSources,'plus-toggle','data-id="autoUpdateSources"',
    tt('تحديث المصادر تلقائيًا','Auto-update sources')))+
  '</div>';
}
function homePinnedBlockHTML(){
 ensurePlusState();
 var st=S.settings;
 if(st.homeSourceMode!=='pinned'||st.pinnedSourceId==='catalog')return '';
 var s=S.sources.filter(function(x){return x.id===st.pinnedSourceId;})[0];
 var name=s?sourceDisplayName(s):st.pinnedSourceId;
 return '<div class="section-head"><h2>'+ic('globe')+esc(name)+'</h2></div>'+
  emptyHTML('globe',tt('لا محتوى مرخّص من هذا المصدر بعد','No licensed content from this source yet'),
   tt('المصدر مثبّت للعرض وفحص الصحة فقط. المحتوى يظهر هنا فقط إن سُجّل له مصدر مرخّص رسمي — بلا كشط ولا تجاوز حماية. غيّر العرض من صفحة المصادر.','This source is pinned for display and health-check only. Content appears here only if a licensed official source is registered for it — no scraping or protection bypass. Change the display from the Sources page.'))+
  '<button class="btn ghost block" data-action="nav" data-id="sources">'+
  tt('إدارة المصادر','Manage sources')+'</button>';
}
/* كتالوج المصادر البعيد: حفظ رابط/تحديث/فحص صحة تعريف */
ACTIONS['source-catalog-save']=function(){
 var input=document.getElementById('sourceCatalogUrl');
 var check=SourceCatalog.setUrl(input?input.value:'');
 if(!check.ok){toast(check.error);return;}
 toast(tt('حُفظ رابط كتالوج المصادر','Source catalog URL saved'));
 SourceCatalog.refresh(false).then(function(st){
  toast(tt('حُمّلت تعريفات المصادر: ','Source definitions loaded: ')+st.sources.length);
  render(true);
 }).catch(function(e){toast(e.message||String(e));render(true);});
};
ACTIONS['source-catalog-refresh']=function(){
 var input=document.getElementById('sourceCatalogUrl');
 if(input&&input.value.trim()){
  var check=SourceCatalog.setUrl(input.value);
  if(!check.ok){toast(check.error);return;}
 }
 toast(tt('جارٍ تحديث كتالوج المصادر…','Refreshing source catalog…'));
 SourceCatalog.refresh(true).then(function(st){
  toast(st.stale
   ?tt('فشل التحديث — يُعرض آخر كاش محفوظ','Refresh failed — showing last saved cache')
   :tt('حُدّث كتالوج المصادر: ','Source catalog updated: ')+st.sources.length);
  render(true);
 }).catch(function(e){toast(e.message||String(e));render(true);});
};
ACTIONS['source-catalog-health']=function(id){
 var def=SourceCatalog.getSource(id);
 if(!def){toast(tt('تعريف غير موجود','Definition not found'));return;}
 if(!backendUrl()){
  toast(tt('فحص الصحة الحقيقي يحتاج الباكند — الحالة المعروضة جزئي/غير مؤكدة، ولا يُجلب أي محتوى.',
   'Real health check needs the backend — shown status is partial/unconfirmed, and no content is fetched.'));
  return;
 }
 api('/api/sources/catalog/health',{method:'POST',
  body:{url:SourceCatalog.getUrl(),id:id}}).then(function(res){
  ui.sourceCatalogHealth=ui.sourceCatalogHealth||{};
  ui.sourceCatalogHealth[id]=res;
  toast(def.name+': '+(res.statusAr||SourceCatalog.statusLabel(res.status)));
  render(true);
 }).catch(function(e){toast(e.detail||e.message||String(e));});
};
var _autoSourcesDone=false;
function autoUpdateSourcesOnOpen(force){
 ensurePlusState();
 if(!S.settings.autoUpdateSources&&!force)return Promise.resolve(0);
 if(_autoSourcesDone&&!force)return Promise.resolve(0);
 _autoSourcesDone=true;
 var enabled=S.sources.filter(function(s){return s.enabled&&s.url;});
 return Promise.all(enabled.map(function(s){
  return pingSource(s,false).then(function(res){
   s.ms=res.ms;s.checkedAt=now();
  }).catch(function(){});
 })).then(function(){
  S.sourcesUpdatedAt=now();save();
  if(view==='sources')render(true);
  return enabled.length;
 });
}

/* ---------- التخزين: بحث/فرز/تنظيف ذكي ---------- */
function sortedDownloads(){
 var q=(ui.dlQ||'').trim().toLowerCase();
 var list=(S.downloads||[]).filter(function(d){
  if(!q)return true;
  var w=work(d.workId);
  var title=((w?w.title:'')+' '+(d.title||'')+' '+d.chapter).toLowerCase();
  return title.indexOf(q)>=0;
 });
 list=list.slice();
 if(ui.dlSort==='size')
  list.sort(function(a,b){return num(b.sizeBytes)-num(a.sizeBytes);});
 else if(ui.dlSort==='name')
  list.sort(function(a,b){
   var wa=work(a.workId),wb=work(b.workId);
   return String((wa?wa.title:a.title)||'')
    .localeCompare(String((wb?wb.title:b.title)||''));});
 else list.sort(function(a,b){return num(b.at)-num(a.at);});
 return list;
}
function plusStorageHTML(){
 var list=sortedDownloads();
 var h='<div class="section-head"><h2>'+ic('download')+
  tt('التخزين عندي — الفصول المحفوظة','My storage — saved chapters')+'</h2></div>';
 h+='<div class="card"><div class="sub" style="line-height:1.8;margin-bottom:10px">'+
  tt('نسخ تلقائية داخل المتصفح: ','Automatic in-browser backups: ')+
  listAutoBackups().length+' · '+esc(fmtBytes(autoBackupsBytes()))+
  ' · '+tt('أعمال محلية مستوردة: ','Imported local works: ')+
  (S.localWorks||[]).length+'</div>'+
  '<div class="searchbox">'+ic('search')+
  '<input id="dlSearch" type="search" placeholder="'+
  tt('ابحث في المحفوظة…','Search saved…')+'" value="'+esc(ui.dlQ||'')+
  '" autocomplete="off"></div>'+
  '<div class="field" style="margin-top:10px"><label for="dlSort">'+
  tt('ترتيب المحفوظة','Sort saved')+'</label>'+
  '<select class="sel" id="dlSort" data-plus-change="dl-sort" style="width:100%">'+
  [['date',tt('الأحدث تاريخًا','Newest first')],
   ['size',tt('الأكبر حجمًا','Largest first')],
   ['name',tt('الاسم','Name')]].map(function(o){
    return '<option value="'+o[0]+'"'+(ui.dlSort===o[0]?' selected':'')+'>'+o[1]+'</option>';
   }).join('')+'</select></div>';
 if(!S.downloads.length)
  h+='<div class="sub" style="line-height:1.8">'+
   tt('لا فصول محفوظة بعد. اضغط «احفظ للقراءة» بجانب أي فصل أو استورد ملفك من صفحة التخزين عندي. يُحفظ على جهازك — لا يُرفع إلى السيرفر.','No saved chapters yet. Tap “Save to read” beside any chapter or import your file from My storage. Saved on your device — not uploaded to the server.')+'</div>';
 else if(!list.length)
  h+='<div class="sub">'+tt('لا نتائج مطابقة لبحثك.','No downloads match your search.')+'</div>';
 else h+=list.map(function(d){
  var w=work(d.workId);
  var title=w?w.title:(d.title||tt('عمل','Work'));
  var status=d.status==='complete'?tt('محفوظ ✓ — اقرأ بدون نت','Saved ✓ — read offline')
   :d.status==='partial'?tt('حفظ غير مكتمل','Incomplete save')
   :tt('حفظ قديم بلا صفحات','Old save with no pages');
  return '<div class="row"><span class="set-icon">'+ic('book')+'</span>'+
   '<div class="info" style="min-width:0"><div class="t">'+esc(title)+'</div><div class="m">'+
   tt('الفصل ','Chapter ')+num(d.chapter)+' · '+status+' · '+num(d.pageCount)+' '+
   tt('صفحة','pages')+' · '+esc(fmtBytes(num(d.sizeBytes)))+' · '+
   esc(dayLabel(d.at))+'</div>'+
   '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">'+
   '<button class="btn" data-action="read" data-id="'+esc(d.workId)+'" data-ch="'+num(d.chapter)+'" style="min-height:44px;padding:8px 10px;font-size:13.5px;flex:1 1 30%">'+ic('play','sm')+tt('اقرأ','Read')+'</button>'+
   '<button class="btn ghost" data-action="export-chapter" data-id="'+esc(d.workId)+'" data-ch="'+num(d.chapter)+'" style="min-height:44px;padding:8px 10px;font-size:13.5px;flex:1 1 30%">'+ic('download','sm')+tt('تصدير CBZ','Export CBZ')+'</button>'+
   '<button class="btn ghost" data-action="del-download" data-id="'+esc(d.workId)+'" data-ch="'+num(d.chapter)+'" style="min-height:44px;padding:8px 10px;font-size:13.5px;flex:1 1 30%">'+ic('trash','sm')+tt('حذف','Delete')+'</button>'+
   '</div></div></div>';
 }).join('');
 h+='</div>';
 h+='<div class="section-head"><h2>'+ic('sparkles')+
  tt('تنظيف ذكي','Smart cleanup')+'</h2></div><div class="card">'+
  '<button class="set-row" data-action="clear-cache" style="width:100%;text-align:start"><span class="set-icon">'+ic('refresh')+'</span><div class="info"><div class="t">'+
  tt('مسح كاش فحص المصادر','Clear source-check cache')+'</div><div class="m">'+
  esc(fmtBytes(storageSnapshot().sourceCacheBytes))+'</div></div>'+ic('chevL')+'</button>'+
  '<button class="set-row" data-action="clear-history" style="width:100%;text-align:start"><span class="set-icon">'+ic('history')+'</span><div class="info"><div class="t">'+
  tt('مسح سجل القراءة','Clear reading history')+'</div><div class="m">'+
  (S.history||[]).length+' '+tt('إدخال','entries')+'</div></div>'+ic('chevL')+'</button>'+
  (S.downloads.length
   ?'<button class="btn danger block" data-action="clear-downloads" style="margin-top:12px">'+
    ic('trash','sm')+tt('حذف كل التحميلات','Delete all downloads')+' ('+
    esc(downloadsSizeText())+')</button>'
   :'')+
  '</div>';
 return h;
}

/* ---------- الرسائل المهمة (إعلانات المشرف) ---------- */
function fetchAnnouncements(force){
 if(!backendUrl()){
  ui.announcements={state:'nobackend',list:[],at:now()};
  return Promise.resolve(ui.announcements);
 }
 if(ui.announcements.state==='loading')return Promise.resolve(ui.announcements);
 if(!force&&ui.announcements.state==='ok'&&now()-ui.announcements.at<60000)
  return Promise.resolve(ui.announcements);
 ui.announcements.state='loading';
 return api('/api/announcements').then(function(res){
  ui.announcements={state:'ok',list:(res&&res.announcements)||[],at:now()};
  if(view==='important')render(true);
  return ui.announcements;
 }).catch(function(){
  ui.announcements={state:'error',list:ui.announcements.list||[],at:now()};
  if(view==='important')render(true);
  return ui.announcements;
 });
}
function visibleAnnouncements(){
 ensurePlusState();
 return (ui.announcements.list||[]).filter(function(a){
  return !S.annDeleted[a.id];});
}
function annUnreadCount(){
 ensurePlusState();
 return visibleAnnouncements().filter(function(a){
  return !S.annRead[a.id];}).length;
}
function vImportant(){
 fetchAnnouncements(false);
 var list=visibleAnnouncements();
 var h=pageHead(tt('رسائل مهمة','Important messages'));
 if(isAdminUser()){
  h+='<div class="card" style="margin-bottom:14px"><b>'+
   tt('نشر رسالة مهمة (مشرف)','Publish an important message (admin)')+'</b>'+
   '<div class="field" style="margin-top:12px"><label for="annTitle">'+tt('العنوان','Title')+'</label>'+
   '<input id="annTitle" maxlength="160"></div>'+
   '<div class="field"><label for="annBody">'+tt('النص','Body')+'</label>'+
   '<textarea id="annBody" rows="4" maxlength="4000"></textarea></div>'+
   '<div class="field"><label for="annImageUrl">'+tt('رابط صورة اختياري تملك حق استخدامه','Optional image URL you have rights to use')+'</label>'+
   '<input id="annImageUrl" dir="ltr" style="text-align:left" placeholder="https://…"></div>'+
   '<div class="field"><label for="annImageFile">'+tt('أو ارفع صورة من الجهاز','Or upload an image from your device')+'</label>'+
   '<input id="annImageFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif"></div>'+
   '<button class="btn block" data-action="ann-publish">'+ic('send','sm')+
   tt('نشر الرسالة','Publish message')+'</button></div>';
 }
 if(ui.announcements.state==='nobackend')
  h+=emptyHTML('message',tt('الرسائل المهمة تحتاج الباكند','Important messages need the backend'),
   tt('اربط باكند الموقع لتظهر إعلانات المشرف هنا.','Connect the site backend for admin announcements to appear here.'));
 else if(ui.announcements.state==='error'&&!list.length)
  h+=emptyHTML('alert',tt('تعذّر تحميل الرسائل','Could not load messages'),
   tt('الباكند لا يرد الآن — حاول مجددًا بعد قليل.','The backend is not responding — try again shortly.'))+
   '<button class="btn block" data-action="ann-retry">'+tt('إعادة المحاولة','Retry')+'</button>';
 else if(!list.length)
  h+=emptyHTML('message',tt('لا رسائل مهمة بعد','No important messages yet'),
   tt('عندما ينشر المشرف إعلانًا سيظهر هنا. لا رسائل وهمية.','When the admin publishes an announcement it will appear here. No fake messages.'));
 else h+=list.map(function(a){
  var read=!!S.annRead[a.id];
  var img=a.imageUrl?absoluteCatalogUrl(a.imageUrl):'';
  return '<div class="card" style="margin-bottom:12px'+(read?'':';border-color:var(--blue)')+'">'+
   (img?'<img src="'+esc(img)+'" alt="" style="width:100%;border-radius:12px;margin-bottom:12px" loading="lazy">':'')+
   '<div style="display:flex;gap:8px;align-items:center"><b style="flex:1;font-size:17px">'+
   esc(a.title)+'</b>'+(read?'':'<span class="badge blue">'+tt('جديد','New')+'</span>')+'</div>'+
   '<p class="sub" style="line-height:1.9;white-space:pre-wrap;margin:8px 0">'+esc(a.body)+'</p>'+
   '<div class="sub">'+esc(dayLabel(a.createdAt))+' · '+esc(fmtTime(a.createdAt))+'</div>'+
   '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">'+
   (read?'':'<button class="btn ghost" data-action="ann-read" data-id="'+esc(a.id)+'">'+ic('check','sm')+tt('تعليم كمقروءة','Mark as read')+'</button>')+
   '<button class="btn ghost" data-action="ann-delete-local" data-id="'+esc(a.id)+'">'+ic('trash','sm')+tt('إخفاء من جهازي','Hide on my device')+'</button>'+
   (isAdminUser()?'<button class="btn danger" data-action="ann-delete-server" data-id="'+esc(a.id)+'">'+tt('حذف للجميع (مشرف)','Delete for everyone (admin)')+'</button>':'')+
   '</div></div>';
 }).join('');
 return h;
}
ACTIONS['ann-retry']=function(){fetchAnnouncements(true);render(true);};
ACTIONS['ann-read']=function(id){
 S.annRead[id]=now();save();render(true);
};
ACTIONS['ann-delete-local']=function(id){
 S.annDeleted[id]=now();S.annRead[id]=now();save();render(true);
 toast(tt('أُخفيت الرسالة من جهازك','Message hidden on your device'));
};
ACTIONS['ann-delete-server']=function(id){
 confirmModal(tt('حذف الرسالة للجميع','Delete message for everyone'),
  tt('ستُحذف من السيرفر ولن يراها أي مستخدم.','It will be removed from the server for all users.'),
  tt('حذف','Delete'),function(){
   api('/api/admin/announcements/'+encodeURIComponent(id),{method:'DELETE'})
    .then(function(){fetchAnnouncements(true);toast(tt('حُذفت الرسالة','Message deleted'));})
    .catch(apiErrToast);});
};
ACTIONS['ann-publish']=function(){
 var title=($('#annTitle')||{}).value||'';
 var body=($('#annBody')||{}).value||'';
 var imageUrl=(($('#annImageUrl')||{}).value||'').trim();
 var fileInput=$('#annImageFile');
 var file=fileInput&&fileInput.files&&fileInput.files[0];
 if(!title.trim()||!body.trim()){
  toast(tt('العنوان والنص مطلوبان','Title and body are required'));return;}
 var payload={title:title.trim(),body:body.trim()};
 if(imageUrl)payload.imageUrl=imageUrl;
 var send=function(){
  api('/api/admin/announcements',{method:'POST',body:payload})
   .then(function(){
    fetchAnnouncements(true);
    toast(tt('نُشرت الرسالة المهمة','Important message published'));
   }).catch(apiErrToast);
 };
 if(file){
  readFileDataUrl(file).then(function(dataUrl){
   payload.imageDataUrl=dataUrl;delete payload.imageUrl;send();
  }).catch(function(){toast(tt('تعذّرت قراءة الصورة','Could not read the image'));});
 }else send();
};

/* ---------- تثبيت PWA ---------- */
function isWhatsAppWebview(ua){
 return /WhatsApp/i.test(String(ua||(typeof navigator!=='undefined'?navigator.userAgent:'')));
}
function installState(env){
 env=env||{};
 var ua=env.userAgent!=null?env.userAgent:
  (typeof navigator!=='undefined'?navigator.userAgent:'');
 var standalone=env.standalone!=null?env.standalone:isStandaloneApp();
 var canPrompt=env.canPrompt!=null?env.canPrompt:!!ui.installPrompt;
 var protocol=env.protocol!=null?env.protocol:
  (typeof location!=='undefined'?location.protocol:'');
 return{
  standalone:!!standalone,
  canPrompt:!!canPrompt&&!standalone,
  whatsapp:isWhatsAppWebview(ua),
  android:/Android/i.test(ua),
  ios:/iPhone|iPad|iPod/i.test(ua),
  file:protocol==='file:',
  state:standalone?'installed':canPrompt?'promptable':'manual'};
}
function installSectionHTML(){
 var st=installState();
 var h='<div class="card">';
 if(st.standalone){
  h+='<b>'+ic('checkCircle')+' '+tt('التطبيق مثبّت ويعمل الآن كتطبيق مستقل','The app is installed and running as a standalone app')+'</b>';
 }else if(st.canPrompt){
  h+='<b>'+tt('يمكن تثبيت Musashi على جهازك الآن','Musashi can be installed on your device now')+'</b>'+
   '<div class="sub" style="margin:6px 0 12px;line-height:1.8">'+
   tt('سيظهر زر التثبيت الرسمي من المتصفح — الموقع لا يستطيع التثبيت بصمت دون موافقتك.','The browser’s official install prompt will appear — the site cannot install silently without your approval.')+'</div>'+
   '<button class="btn block" data-action="install-app">'+ic('download','sm')+tt('تثبيت التطبيق','Install app')+'</button>';
 }else{
  h+='<b>'+tt('تثبيت Musashi على الشاشة الرئيسية','Install Musashi on your home screen')+'</b>'+
   '<div class="sub" style="margin:6px 0 12px;line-height:1.8">'+
   tt('لا يظهر زر تثبيت تلقائي في هذا المتصفح الآن. المتصفحات لا تسمح بالتثبيت الصامت — اتبع الخطوات التالية مرة واحدة.','No automatic install button is available in this browser right now. Browsers do not allow silent installation — follow these steps once.')+'</div>';
 }
 if(st.whatsapp&&!st.standalone)
  h+='<div class="sub" style="line-height:1.9;margin-top:10px"><b>'+
   tt('أنت داخل متصفح واتساب الداخلي:','You are inside WhatsApp’s in-app browser:')+'</b><br>'+
   tt('1) اضغط ⋮ أو زر المشاركة أعلى الصفحة. 2) اختر «فتح في المتصفح» (Chrome). 3) بعد فتحه في Chrome أكمل خطوات التثبيت التالية — التثبيت لا يعمل من داخل واتساب.','1) Tap ⋮ or the share button at the top. 2) Choose “Open in browser” (Chrome). 3) Once in Chrome, follow the install steps below — installation does not work inside WhatsApp.')+'</div>';
 if(st.file)
  h+='<div class="sub" style="line-height:1.9;margin-top:10px">'+
   tt('فتحت الموقع كملف محلي — التثبيت يحتاج فتحه عبر رابط HTTPS من البوت.','You opened the site as a local file — installation requires opening it via the bot’s HTTPS link.')+'</div>';
 if(!st.standalone&&st.android)
  h+='<div class="sub" style="line-height:1.9;margin-top:10px"><b>'+
   tt('خطوات أندرويد (Chrome):','Android steps (Chrome):')+'</b><br>'+
   tt('1) افتح رابط المانجا في Chrome. 2) اضغط ⋮ أعلى المتصفح. 3) اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية». 4) اضغط «تثبيت» للتأكيد.','1) Open the manga link in Chrome. 2) Tap ⋮ in the browser. 3) Choose “Install app” or “Add to Home screen”. 4) Tap “Install” to confirm.')+'</div>';
 if(!st.standalone&&st.ios)
  h+='<div class="sub" style="line-height:1.9;margin-top:10px"><b>'+
   tt('خطوات آيفون (Safari):','iPhone steps (Safari):')+'</b><br>'+
   tt('1) افتح الرابط في Safari. 2) اضغط زر المشاركة. 3) اختر «إضافة إلى الشاشة الرئيسية». 4) اضغط «إضافة».','1) Open the link in Safari. 2) Tap Share. 3) Choose “Add to Home Screen”. 4) Tap “Add”.')+'</div>';
 if(!st.standalone)
  h+='<button class="btn ghost block" data-action="install-copy-link" style="margin-top:12px">'+
   ic('share','sm')+tt('نسخ رابط الموقع لفتحه في المتصفح','Copy site link to open in browser')+'</button>';
 return h+'</div>';
}
function vInstall(){
 return pageHead(tt('تثبيت التطبيق','Install app'))+installSectionHTML()+
  '<div class="sub" style="line-height:1.9;margin-top:14px">'+
  tt('بعد التثبيت يفتح Musashi من أيقونته بلا شريط متصفح، وتبقى مكتبتك وتحميلاتك كما هي على هذا الجهاز.','After installing, Musashi opens from its icon without a browser bar, and your library and downloads stay as they are on this device.')+'</div>';
}
ACTIONS['install-copy-link']=function(){
 copyText(appUrl('#/install'),tt('نُسخ الرابط — الصقه في Chrome','Link copied — paste it in Chrome'));
};

/* ---------- أقسام الإعدادات والإشعارات الإضافية ---------- */
function plusSettingsHTML(){
 ensurePlusState();
 var autos=listAutoBackups();
 function row(action,icon,title,desc,badge){
  return '<button class="set-row" data-action="nav" data-id="'+action+
   '" style="width:100%;text-align:start"><span class="set-icon">'+ic(icon)+
   '</span><div class="info"><div class="t">'+esc(title)+
   (badge?' <span class="badge blue">'+esc(badge)+'</span>':'')+
   '</div><div class="m">'+esc(desc)+'</div></div>'+ic('chevL')+'</button>';
 }
 return (typeof sourceCatalogCardHTML==='function'?sourceCatalogCardHTML():'')+
  '<div class="section-head"><h2 style="color:var(--blue)">'+
  tt('النسخ والرسائل والتثبيت','Backup, messages & install')+'</h2></div><div class="card">'+
  row('backup','database',tt('النسخ الاحتياطي والاستعادة','Backup & restore'),
   tt('نسخة JSON لمكتبتك + نسخ تلقائي كل يومين (أحدث 3)','JSON backup of your library + auto backup every 2 days (latest 3)'),
   autos.length?String(autos.length):'')+
  row('important','message',tt('رسائل مهمة','Important messages'),
   tt('إعلانات المشرف الرسمية','Official admin announcements'),
   annUnreadCount()?String(annUnreadCount()):'')+
  row('install','download',tt('تثبيت التطبيق','Install app'),
   installState().standalone
    ?tt('مثبّت على هذا الجهاز','Installed on this device')
    :tt('أضف Musashi إلى الشاشة الرئيسية','Add Musashi to your home screen'))+
  row('developers','user',t('developers'),'Musashi')+
  '</div>';
}
function notifSettingsHTML(){
 var st=S.settings;
 return '<div class="card" style="margin-bottom:14px"><b>'+
  tt('إعدادات الإشعارات','Notification settings')+'</b>'+
  setRow('bell',tt('إشعارات الفصول الجديدة','New chapter notifications'),
   tt('تنبيه داخل الموقع وPush عند صدور فصل لمفضلتك أو جرسك','In-site alerts and Push when a favorite/bell work gets a chapter'),
   switchHTML(!!st.notifChapters,'toggle-setting','data-id="notifChapters"',
    tt('إشعارات الفصول','Chapter notifications')))+
  setRow('message',tt('إشعارات التفاعلات','Interaction notifications'),
   tt('ردود وإعجابات على تعليقاتك','Replies and likes on your comments'),
   switchHTML(st.notifInteractions!==false,'toggle-setting',
    'data-id="notifInteractions"',tt('إشعارات التفاعلات','Interaction notifications')))+
  '<div class="set-row"><span class="set-icon">'+ic('bell')+'</span>'+
  '<div class="info"><div class="t">'+tt('إشعارات Push لهذا الجهاز','Push on this device')+
  '</div><div class="m">'+esc(pushStatusText())+'</div></div>'+pushButtonHTML()+'</div>'+
  '<div class="sub" style="line-height:1.8">'+
  tt('سجل الإشعارات بالأسفل: كل تنبيه وصلك فعليًا، بلا إشعارات وهمية.','Notification history below: every alert you actually received, with no fake notifications.')+'</div></div>';
}

/* ---------- أحداث الملفات والتغييرات ---------- */
document.addEventListener('change',function(e){
 var plus=e.target.closest&&e.target.closest('[data-plus-change]');
 if(plus){
  var kind=plus.getAttribute('data-plus-change');
  ensurePlusState();
  if(kind==='home-source-mode'){
   S.settings.homeSourceMode=plus.value;save();render(true);
  }else if(kind==='pinned-source'){
   S.settings.pinnedSourceId=plus.value;save();render(true);
   toast(tt('ثُبّت المصدر لعرض الرئيسية','Source pinned for Home display'));
  }else if(kind==='source-domain'){
   var s=S.sources.filter(function(x){
    return x.id===plus.getAttribute('data-id');})[0];
   if(s)applySourceDomain(s,plus.value);
  }else if(kind==='dl-sort'){
   ui.dlSort=plus.value;render(true);
  }
  return;
 }
 if(e.target.id==='backupFile'){
  var bf=e.target.files&&e.target.files[0];e.target.value='';
  if(!bf)return;
  bf.text().then(function(text){
   var parsed;
   try{parsed=JSON.parse(text);}
   catch(err){toast(tt('الملف ليس JSON صالحًا','File is not valid JSON'));return;}
   var checked=validateBackupSafe(parsed);
   if(!checked.ok){toast(checked.error);return;}
   openRestoreConfirm(checked);
  }).catch(function(){toast(tt('تعذّرت قراءة الملف','Could not read the file'));});
  return;
 }
 if(e.target.id==='importFile'){
  var file=e.target.files&&e.target.files[0];e.target.value='';
  if(!file)return;
  var titleEl=$('#impTitle'),chEl=$('#impChapter');
  toast(tt('جارٍ استيراد الفصل…','Importing chapter…'));
  importChapterFile(file,titleEl?titleEl.value:'',chEl?chEl.value:'')
   .then(function(res){
    toast(tt('استُورد «','Imported “')+res.title+tt('» الفصل ','” chapter ')+
     res.chapter+' ('+res.pages+' '+tt('صفحة','pages')+')');
    go('detail',res.workId);
   }).catch(function(err){toast(err.message||String(err));});
 }
});
document.addEventListener('input',function(e){
 if(e.target.id==='dlSearch'){
  ui.dlQ=e.target.value;
  var pos=e.target.selectionStart;
  render(true);
  var input=$('#dlSearch');
  if(input){input.focus();
   try{input.setSelectionRange(pos,pos);}catch(err){}}
 }
});
if(typeof window!=='undefined'&&window.addEventListener){
 window.addEventListener('beforeinstallprompt',function(){
  if(view==='install'||view==='settings')render(true);
 });
 window.addEventListener('appinstalled',function(){
  ui.installPrompt=null;
  if(view==='install'||view==='settings'||view==='home')render(true);
 });
}

/* ---------- إقلاع الإضافات ---------- */
registerLocalWorks();
loadSaveFolderHandle().then(function(handle){
 if(handle){ui.saveFolderName=String(handle.name||'');
  if(view==='downloads')render(true);}
}).catch(function(){});
maybeAutoBackup(false);
autoUpdateSourcesOnOpen(false);
fetchAnnouncements(false);
if(['backup','important','install','settings','sources','storage','downloads','home']
   .indexOf(view)>=0)render(true);
