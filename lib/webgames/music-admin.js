(function () {
  "use strict";
  var target = "/?devTab=music#devConsole";
  var message = document.getElementById("message");
  var status = document.getElementById("status");
  var open = document.getElementById("open");
  if (!message || !status || !open) return;
  open.href = target;
  fetch("/api/dev/me", { credentials: "same-origin", cache: "no-store" })
    .then(function (response) { return response.json(); })
    .then(function (state) {
      if (state.authenticated) {
        message.textContent = "تم التحقق من جلسة المطور. جارٍ فتح قائمة الموسيقى.";
        location.replace(target);
        return;
      }
      message.textContent = "سجّل دخولك بحساب المطور أولاً؛ تستخدم هذه الصفحة الجلسة نفسها ولا تنشئ حساباً جديداً.";
      status.textContent = state.enabled ? "بعد الدخول ستفتح لوحة الموسيقى مباشرة." : "لوحة المطور غير مفعّلة على الخادم.";
      open.hidden = false;
    })
    .catch(function () {
      message.textContent = "تعذّر التحقق من جلسة المطور. تأكد أن موقع MUSASHI يعمل ثم أعد المحاولة.";
      open.hidden = false;
    });
})();
