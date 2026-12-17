/* وحدة مصدر — تُجمع بترتيب اسم الملف عبر tools/build.mjs في index.html واحد.
   عدّل هنا ثم شغّل: node tools/build.mjs */
/* ============ الصفحات القانونية + حذف الحساب ============
   #/privacy · #/terms · #/copyright — نصوص عربية كاملة، والمشغّل
   والبريد وتاريخ السريان ثابتة هنا كمصدر واحد لكل الصفحات. */
var LEGAL_OPERATOR,LEGAL_EMAIL,LEGAL_DATE,LEGAL_PAGES;
/* دوال هذه الوحدة مرفوعة وقد تُستدعى من أول render في
   90-features-init (فتح #/privacy مباشرة) قبل تنفيذ أسطر التهيئة
   أسفل الملف — تهيئة كسولة كنمط 95-plus */
function ensureLegal(){
 if(typeof LEGAL_OPERATOR==='undefined')LEGAL_OPERATOR='أحمد (موساشي)';
 if(typeof LEGAL_EMAIL==='undefined')
  LEGAL_EMAIL='musashiwebsite.com@gmail.com';
 if(typeof LEGAL_DATE==='undefined')LEGAL_DATE='18 ديسمبر 2026';
 if(typeof LEGAL_PAGES==='undefined')LEGAL_PAGES=[
  ['privacy','سياسة الخصوصية','Privacy policy'],
  ['terms','شروط الاستخدام','Terms of use'],
  ['copyright','إبلاغ حقوق النشر','Copyright reports']
 ];
}
ensureLegal();
function legalMailLink(){
 ensureLegal();
 return '<a href="mailto:'+LEGAL_EMAIL+'" dir="ltr">'+LEGAL_EMAIL+'</a>';
}
function legalText(s){
 ensureLegal();
 /* النص ثابت من هذه الوحدة (لا إدخال مستخدم)؛ نهرّبه ثم نربط البريد */
 return esc(s).split(LEGAL_EMAIL).join(legalMailLink());
}
function legalSectionHTML(sec){
 var h='<section class="legal-sec"><h2>'+esc(sec[0])+'</h2>';
 (sec[1]||[]).forEach(function(p){h+='<p>'+legalText(p)+'</p>';});
 if(sec[2]&&sec[2].length)
  h+='<ul>'+sec[2].map(function(li){
   return '<li>'+legalText(li)+'</li>';}).join('')+'</ul>';
 return h+'</section>';
}
function legalLinksHTML(current){
 ensureLegal();
 return '<nav class="legal-links" aria-label="'+tt('الصفحات القانونية','Legal pages')+'">'+
  LEGAL_PAGES.map(function(p){
   return '<button type="button" class="btn ghost legal-link'+
    (current===p[0]?' on':'')+'" data-action="nav" data-id="'+p[0]+'"'+
    (current===p[0]?' aria-current="page"':'')+'>'+esc(tt(p[1],p[2]))+'</button>';
  }).join('')+'</nav>';
}
function legalDocHTML(kind,title,intro,sections){
 ensureLegal();
 return pageHead(title)+
  '<article class="card legal-doc" dir="rtl" lang="ar">'+
  '<p class="legal-meta">المشغّل: '+esc(LEGAL_OPERATOR)+
  ' — مشروع فردي يُدار من سلطنة عُمان.<br>'+
  'تاريخ السريان وآخر تحديث: '+esc(LEGAL_DATE)+'<br>'+
  'للتواصل: '+legalMailLink()+'</p>'+
  (intro?'<p>'+legalText(intro)+'</p>':'')+
  sections.map(legalSectionHTML).join('')+
  legalLinksHTML(kind)+
  '</article>';
}
function vPrivacy(){
 ensureLegal();
 return legalDocHTML('privacy','سياسة الخصوصية',
  'توضّح هذه السياسة ما نجمعه عند استخدامك موساشي (موقع المانجا، موقع الأنمي، التطبيق، وبوت واتساب) ولماذا، وما حقوقك في بياناتك.',[
  ['وش نجمع',[],[
   'حساب الموقع (مانجا/أنمي): الاسم، اسم المستخدم، البريد الإلكتروني، كلمة مرور مشفرة (لا نراها ولا نخزنها نصيًا)، وتاريخ الميلاد والجنس في المانجا للتحقق من العمر الأدنى، وصورة الملف والغلاف إن رفعتها.',
   'نشاطك: مكتبتك وقوائمك وتقييماتك وتعليقاتك وتقدم القراءة/المشاهدة وإحصائياتك داخل الخدمة.',
   'بوت واتساب: رقم هاتفك واسمك المعروض وصورة ملفك كما تظهر بواتساب، ورسائلك الموجهة للبوت وأوامرك، ورصيدك من المون وسجل عملياتك داخل البوت. رقمك لا يُعرض للمستخدمين الآخرين؛ يظهر اسمك وصورتك فقط في قوائم مثل «التوب».',
   'تقنيًا: كوكيز/رموز جلسة لتسجيل الدخول، وتخزين محلي بجهازك (إعداداتك وفصولك المحفوظة للقراءة دون اتصال تبقى على جهازك ولا تُرفع لخوادمنا)، وسجلات خادم أساسية للأمان وإصلاح الأعطال.']],
  ['ليش نجمعها',[
   'تشغيل حسابك ومزامنة مكتبتك، إرسال رموز التحقق واسترداد كلمة المرور بالبريد، الإشعارات التي تفعّلها بنفسك، منع الإساءة والتلاعب، وتحسين الخدمة.']],
  ['وش ما نسويه',[
   'ما نبيع بياناتك، وما نستخدمها للإعلانات، وما نقرأ محادثاتك الخاصة بواتساب خارج ما ترسله للبوت مباشرة.']],
  ['المشاركة',[
   'بياناتك عند مزود الاستضافة الذي يشغّل خوادمنا، ومزود البريد لإرسال رموز التحقق، وخدمات بيانات خارجية تعرض معلومات الأعمال (أسماء وصور وصفية) دون إرسال بياناتك الشخصية لها. قد نكشف بيانات إذا ألزمنا قانون أو جهة مختصة.']],
  ['حقوقك وحذف الحساب والبيانات',[
   'تقدر تعدّل بياناتك من ملفك، وتحذف حسابك بنفسك من الإعدادات: في المانجا من الإعدادات ← حذف الحساب، وفي الأنمي من الإعدادات ← حذف الحساب أيضًا. وتقدر تطلب نسخة من بياناتك أو حذفها عبر '+LEGAL_EMAIL+'.',
   'حذف حساب المانجا من الإعدادات يطلب تأكيد كلمة المرور، ثم يحذف نهائيًا من خوادمنا حسابك وملفك وقوائمك ومكتبتك المزامَنة وتعليقاتك وتقييماتك وجلساتك ورموز التحقق والاسترداد واشتراكات الإشعارات المرتبطة به، ويُسجّل خروجك. قد تبقى نسخ احتياطية لفترة قصيرة ثم تُمحى. ما حفظته على جهازك نفسه (مثل الفصول المحفوظة للقراءة دون اتصال) يبقى على جهازك ولا يصلنا أصلًا، وتقدر تحذفه من جهازك متى شئت.',
   'بيانات بوت واتساب (رصيد وملف لعب) تُحذف بطلب ترسله إلينا على '+LEGAL_EMAIL+' من وسيلة تثبت أن الرقم رقمك. الحذف نهائي ولا يمكن التراجع عنه، ولا يشمل ما نشرته بمنصات أخرى.']],
  ['العمر',[
   'الخدمة لمن عمره 13 سنة فأكثر. إن علمنا بحساب لقاصر دون ذلك نحذفه.']],
  ['الأمان',[
   'كلمات المرور مشفرة، والجلسات محمية، لكن لا نظام آمن 100%؛ استخدم كلمة مرور قوية لا تكررها بمكان آخر.']],
  ['التغييرات',[
   'أي تعديل جوهري نعلنه داخل الخدمة قبل سريانه، واستمرارك بالاستخدام بعدها يعني قبولك.']]
 ]);
}
function vTerms(){
 ensureLegal();
 return legalDocHTML('terms','شروط الاستخدام',
  'باستخدامك موساشي (الموقع، التطبيق، البوت) فأنت توافق على هذه الشروط. المشغّل: '+LEGAL_OPERATOR+'، عُمان. التواصل: '+LEGAL_EMAIL+'.',[
  ['1. الخدمة',[
   'منصة عربية لمتابعة المانجا والأنمي وأخبارها، وبوت واتساب ترفيهي بألعاب وبنك افتراضي. الخدمة مجانية حاليًا وقد تتغير ميزاتها أو تتوقف مؤقتًا أو نهائيًا دون إشعار مسبق، ونسعى لإعلان التغييرات الكبيرة داخل الخدمة.']],
  ['2. الحساب',[
   'عمرك 13 سنة فأكثر، وبياناتك صحيحة، وحسابك مسؤوليتك. يحق لنا تعليق أو حذف حساب يخالف الشروط أو يسيء للخدمة أو للمستخدمين. وتقدر تحذف حسابك بنفسك من الإعدادات في المانجا والأنمي.']],
  ['3. المحتوى والحقوق',[
   'المحتوى التحريري (أخبار ومقالات وتصميم) بحقوق موساشي. أسماء الأعمال وشخصياتها وصورها ملك لأصحابها الأصليين وتُعرض للتعريف والمتابعة فقط. أعمال المانجا المعروضة للقراءة هي ما نملك حق عرضه أو حصلنا على إذن به؛ وروابط/أسماء المصادر الخارجية للتعريف بحالتها فقط ولا نستضيف محتواها. ترجمات القصص قد تكون آلية وقد لا تكون دقيقة تمامًا.']],
  ['4. محتواك أنت وقواعد المجتمع',[
   'تعليقاتك وصورك وملفك مسؤوليتك، وبنشرها تمنحنا حق عرضها داخل الخدمة. احترم غيرك؛ وممنوع: السب والتحرش والتمييز، السبام والإعلانات، الحرق دون تنبيه، نشر بيانات غيرك الشخصية، انتحال شخصية، محتوى مسيء أو مخالف للقانون، أو محتوى تنتهك به حقوق غيرك.',
   'الإدارة قد تحذف المحتوى أو تحظر الحساب دون إشعار عند المخالفة، وقرارها نهائي داخل الخدمة. للإبلاغ استخدم زر الإبلاغ أو راسلنا على '+LEGAL_EMAIL+'.']],
  ['5. الممنوع تقنيًا',[
   'محاولة اختراق الخدمة أو تجاوز صلاحياتها، التلاعب بالأرصدة أو النتائج أو التصنيفات، الأتمتة المسيئة والسكرابينغ، واستغلال ثغرة بدل الإبلاغ عنها عبر '+LEGAL_EMAIL+'.']],
  ['6. المون والغاتشا',[
   '«المون» عملة افتراضية داخل البوت فقط، ليس لها أي قيمة مالية، ولا تُشترى ولا تُباع ولا تُستبدل بمال أو جوائز حقيقية، وقد تُعدّل أرصدتها أو قواعد كسبها أو تُصفّر عند إصلاح خلل أو إعادة موازنة. الغاتشا والألعاب ترفيهية بنتائج احتمالية، ونسبها المعروضة داخل اللعبة هي المرجع، ولا ضمان لنتيجة معينة.']],
  ['7. البوت وواتساب',[
   'البوت يعمل عبر واتساب ويخضع لشروط واتساب أيضًا؛ قد يتوقف أو يتغير بحسبها. أوامرك ورسائلك للبوت تُعالج لتنفيذ طلبك وحفظ تقدمك.']],
  ['8. إخلاء المسؤولية',[
   'الخدمة «كما هي» دون ضمانات؛ لا نتحمل مسؤولية انقطاع أو فقدان بيانات أو أضرار ناتجة عن الاستخدام، بحدود ما يسمح به القانون. روابط خارجية لا نتحكم بمحتواها.']],
  ['9. القانون',[
   'تخضع الشروط لقوانين سلطنة عُمان، وأي نزاع يُحل وديًا أولًا عبر التواصل معنا على '+LEGAL_EMAIL+'.']],
  ['10. التعديل',[
   'قد نحدّث الشروط، ونعلن التغييرات الجوهرية داخل الخدمة.']]
 ]);
}
function vCopyright(){
 ensureLegal();
 return legalDocHTML('copyright','إبلاغ حقوق النشر',
  'نحترم حقوق الملكية الفكرية، ونتعامل بجدية مع بلاغات أصحاب الحقوق.',[
  ['كيف تبلّغ',[
   'إن كنت صاحب حق وترى محتوى بموساشي ينتهك حقك، أرسل إلى '+LEGAL_EMAIL+' ما يلي:'],[
   'اسمك وبيانات تواصلك.',
   'وصف العمل صاحب الحق.',
   'رابط المحتوى المخالف عندنا.',
   'إقرار بأنك صاحب الحق أو مخوّل عنه وأن المعلومات صحيحة.']],
  ['وش نسوي بعد البلاغ',[
   'نراجع البلاغات الجدية ونزيل أو نعطّل المحتوى المخالف عند ثبوته، ونعلّق حسابات المكررين للمخالفة. البلاغات الكاذبة قد تعرّض صاحبها للمسؤولية.']],
  ['محتوى المصادر الخارجية',[
   'أسماء المصادر الخارجية وروابطها تُعرض للتعريف بحالتها فقط، ولا نستضيف محتواها. أعمال المانجا المعروضة للقراءة عندنا هي ما نملك حق عرضه أو حصلنا على إذن به.']]
 ]);
}
/* روابط قانونية + حذف الحساب داخل الإعدادات (تُستدعى من vSettings) */
function legalSettingsHTML(){
 ensureLegal();
 var h='<div class="card legal-settings" style="margin-top:14px">'+
  '<h2 class="legal-settings-title">'+ic('shield','sm')+
  tt('القانوني والخصوصية','Legal & privacy')+'</h2>'+
  legalLinksHTML('')+
  '<p class="sub legal-settings-note">'+
  tt('المشغّل: '+LEGAL_OPERATOR+' · آخر تحديث: '+LEGAL_DATE,
     'Operator: Ahmed (Musashi) · Last updated: 18 December 2026')+
  ' · '+legalMailLink()+'</p>';
 if(isLoggedIn()){
  h+='<div class="danger-zone"><h3>'+tt('حذف الحساب','Delete account')+'</h3>'+
   '<p class="sub">'+tt(
    'يحذف حسابك وبياناتك المرتبطة به من خوادمنا نهائيًا '+
    '(الملف، القوائم والمكتبة المزامَنة، التعليقات، الجلسات والرموز)، '+
    'ويُسجّل خروجك. لا يمكن التراجع. ما حفظته على جهازك يبقى على جهازك.',
    'Permanently deletes your account and its data from our servers '+
    '(profile, synced lists/library, comments, sessions and tokens) '+
    'and logs you out. This cannot be undone. Data saved on your '+
    'device stays on your device.')+'</p>'+
   '<button type="button" class="btn danger block" data-action="delete-account">'+
   ic('trash','sm')+tt('حذف حسابي نهائيًا','Delete my account permanently')+
   '</button></div>';
 }
 return h+'</div>';
}
/* خانة موافقة التسجيل الإلزامية (تُستدعى من نموذج التسجيل) */
function registerConsentHTML(){
 return '<div class="field consent-field">'+
  '<label class="consent-row" for="regConsent">'+
  '<input type="checkbox" id="regConsent" required>'+
  '<span>'+tt(
   'أوافق على <a href="#/terms" target="_blank" rel="noopener">شروط الاستخدام</a>'+
   ' و<a href="#/privacy" target="_blank" rel="noopener">سياسة الخصوصية</a>'+
   '، وعمري 13 سنة فأكثر.',
   'I agree to the <a href="#/terms" target="_blank" rel="noopener">Terms of use</a>'+
   ' and <a href="#/privacy" target="_blank" rel="noopener">Privacy policy</a>'+
   ', and I am 13 or older.')+'</span></label>'+
  '<div class="err" id="regConsentErr" role="alert">'+
  tt('لازم توافق على شروط الاستخدام وسياسة الخصوصية قبل إنشاء الحساب.',
     'You must agree to the Terms of use and Privacy policy before creating an account.')+
  '</div></div>';
}
function registerConsentOk(){
 var box=$('#regConsent');
 if(box&&box.checked)return true;
 var err=$('#regConsentErr');
 if(err)err.style.display='block';
 toast(tt('لازم توافق على شروط الاستخدام وسياسة الخصوصية قبل إنشاء الحساب.',
  'You must agree to the Terms of use and Privacy policy before creating an account.'));
 if(box&&box.focus)box.focus();
 return false;
}
/* حذف الحساب: تأكيد واضح + كلمة مرور، ثم تسجيل خروج محلي */
ACTIONS['delete-account']=function(){
 if(!isLoggedIn()){toast(tt('سجّل الدخول أولًا.','Log in first.'));go('auth');return;}
 openModal('<h3>'+tt('حذف الحساب نهائيًا؟','Delete account permanently?')+'</h3>'+
  '<p class="sub" style="line-height:1.85">'+tt(
   'سيُحذف حسابك وبياناتك المرتبطة به من خوادمنا نهائيًا: الملف، القوائم '+
   'والمكتبة المزامَنة، التعليقات والتقييمات، الجلسات ورموز التحقق '+
   'والاسترداد واشتراكات الإشعارات. لا يمكن التراجع، وسيُسجَّل خروجك. '+
   'ما حفظته على هذا الجهاز يبقى على جهازك.',
   'Your account and its data will be permanently deleted from our '+
   'servers: profile, synced lists/library, comments and ratings, '+
   'sessions, verification/reset tokens and notification subscriptions. '+
   'This cannot be undone and you will be logged out. Data saved on '+
   'this device stays on your device.')+'</p>'+
  '<div class="field"><label for="deleteAccountPass">'+
  tt('أكّد بكلمة مرور حسابك','Confirm with your account password')+'</label>'+
  '<input id="deleteAccountPass" type="password" dir="ltr" style="text-align:left" '+
  'autocomplete="current-password"></div>'+
  '<label class="consent-row" for="deleteAccountConfirm">'+
  '<input type="checkbox" id="deleteAccountConfirm">'+
  '<span>'+tt('أفهم أن الحذف نهائي ولا يمكن التراجع عنه.',
   'I understand deletion is permanent and cannot be undone.')+'</span></label>'+
  '<div class="err" id="deleteAccountErr" role="alert"></div>'+
  '<div class="actions"><button type="button" class="btn ghost" data-action="modal-cancel">'+
  tt('إلغاء','Cancel')+'</button>'+
  '<button type="button" class="btn danger" id="deleteAccountBtn" '+
  'data-action="delete-account-confirm">'+tt('حذف نهائي','Delete permanently')+
  '</button></div>');
};
ACTIONS['delete-account-confirm']=function(){
 var passEl=$('#deleteAccountPass'),confirmEl=$('#deleteAccountConfirm'),
     errEl=$('#deleteAccountErr'),btn=$('#deleteAccountBtn');
 function fail(msg){
  if(errEl){errEl.textContent=msg;errEl.style.display='block';}
  toast(msg);
 }
 var password=passEl?passEl.value:'';
 if(!password){fail(tt('أدخل كلمة مرور حسابك لتأكيد الحذف.',
   'Enter your account password to confirm deletion.'));
  if(passEl)passEl.focus();return;}
 if(!confirmEl||!confirmEl.checked){
  fail(tt('فعّل خانة «أفهم أن الحذف نهائي» أولًا.',
   'Tick the “deletion is permanent” box first.'));
  if(confirmEl)confirmEl.focus();return;}
 if(btn)btn.disabled=true;
 api('/api/auth/delete-account',{method:'POST',body:{password:password}})
  .then(function(){
   closeModal();
   /* تسجيل خروج محلي + مسح هوية الحساب المحذوف من الجهاز،
      مع بقاء بيانات الجهاز (مكتبة/فصول محفوظة) كضيف */
   AUTH=null;saveAuth();
   S.profile={name:'',username:'',email:'',gender:'',birth:'',bio:'',
    avatarGrad:6,coverGrad:1,avatarImg:'',coverImg:'',
    avatarImgRef:'',coverImgRef:''};
   S.ownerId='';
   S.syncMeta={stamps:{},deleted:{},lastSeq:0,lastPushStamp:0,accountId:''};
   ui.leaderboard.state='idle';ui.recs.state='idle';ui.commentsCache={};
   ui.bellState={};ui.serverNotifs={state:'idle',list:[],counts:null,at:0};
   ui.serverStats={state:'idle',data:null,at:0};
   save();
   toast(tt('حُذف حسابك نهائيًا. تم تسجيل خروجك.',
    'Your account was permanently deleted. You have been logged out.'));
   go('home');
  }).catch(function(e){
   if(btn)btn.disabled=false;
   fail(backendText(e&&e.detail)||
    tt('تعذّر حذف الحساب. حاول مرة أخرى.',
       'Could not delete the account. Try again.'));
  });
};
