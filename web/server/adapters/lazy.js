import { EventEmitter } from "node:events";

// محوّل كسول: الموقع يقلع فورًا (health/إحصاءات/صفحة الدخول) حتى لو علّق
// اتصال واتساب الرئيسي أو تأخر تحميل البوتات الفرعية — بدل أن يبقى المنفذ
// مغلقًا فيرد Cloudflare بـ502. عند جاهزية SubBots يُبنى المحوّل الحقيقي
// مرة واحدة وتُمرَّر أحداثه. قبل الجاهزية: ردود صادقة «جارٍ التهيئة».
export function createLazyAdapter({ getSubBots, createReal, mainSock, modulesDir, logger = console } = {}) {
  const ee = new EventEmitter();
  let inner = null;
  let buildError = null;

  const ensure = () => {
    if (inner) return inner;
    let subBots = null;
    try { subBots = getSubBots?.(); } catch (e) { buildError = e; }
    if (!subBots) return null;
    try {
      inner = createReal({ SubBots: subBots, mainSock, modulesDir });
      for (const evt of ["pair", "ready", "close", "badSession"]) {
        inner.on?.(evt, (payload) => ee.emit(evt, payload));
      }
      buildError = null;
      logger.log?.("[WEB] محوّل البوتات الفرعية جاهز — التنصيب والدخول مفعّلان.");
    } catch (e) {
      buildError = e;
      logger.error?.("[WEB] تعذّر بناء محوّل البوتات الفرعية:", e?.message || e);
      return null;
    }
    return inner;
  };
  const initializing = () => {
    const e = new Error(buildError ? `initializing: ${buildError.message}` : "initializing: sub-bots not ready");
    e.code = "INITIALIZING";
    return e;
  };
  const call = (method) => async (...args) => {
    const a = ensure();
    if (!a || typeof a[method] !== "function") throw initializing();
    return a[method](...args);
  };

  // فحص دوري خفيف حتى تُربط الأحداث حتى لو لم يصل أي طلب بعد الجاهزية
  const timer = setInterval(() => { if (ensure()) clearInterval(timer); }, 5_000);
  timer.unref?.();

  return Object.assign(ee, {
    ready: () => Boolean(ensure()),
    state: (phone) => { const a = ensure(); return a ? a.state(phone) : "none"; },
    stats: (phone) => { const a = ensure(); return a?.stats ? a.stats(phone) : null; },
    commands: () => { const a = ensure(); return a?.commands ? a.commands() : []; },
    leaderboard: () => { const a = ensure(); return a?.leaderboard ? a.leaderboard() : []; },
    requestPair: call("requestPair"),
    cleanSession: async (...args) => { const a = ensure(); if (a?.cleanSession) return a.cleanSession(...args); },
    // إرسال كود الدخول عبر الرئيسي لا يحتاج SubBots: إن كان الرئيسي متصلًا
    // يعمل حتى أثناء التهيئة، وإلا خطأ «غير متصل» الصادق من المحوّل الحقيقي.
    async sendMain(phone, text) {
      const a = ensure();
      if (a?.sendMain) return a.sendMain(phone, text);
      const sock = mainSock?.();
      if (!sock?.user?.id || typeof sock.sendMessage !== "function") throw new Error("البوت الرئيسي غير متصل حاليًا.");
      await sock.sendMessage(`${phone}@s.whatsapp.net`, { text });
    },
    stop: call("stop"),
    start: call("start"),
    remove: call("remove"),
    groups: call("groups"),
    setGroupState: call("setGroupState"),
    setGroupFeature: call("setGroupFeature"),
    groupCatalog: () => { const a = ensure(); return a?.groupCatalog ? a.groupCatalog() : []; },
    sockForPhone: (phone) => { const a = ensure(); return a?.sockForPhone ? a.sockForPhone(phone) : null; },
  });
}
