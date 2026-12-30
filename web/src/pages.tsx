import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { ApiError, get, post, patch, del, listen, fmtDate, fmtTime, type J } from "./api";
import type { Owner } from "./useOwner";

type Common = { owner: Owner; goTo: (id: string) => void; toast: (m: string) => void };

const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : "تعذّر إكمال الطلب في المتصفح — حدّث الصفحة وحاول مجددًا.");

function Empty({ symbol, title, text }: { symbol: string; title: string; text: string }) {
  return (
    <div className="mu-empty"><div className="mu-empty-symbol">{symbol}</div><h3>{title}</h3><p>{text}</p></div>
  );
}
function Head({ eyebrow, title, text, aside }: { eyebrow: string; title: string; text: string; aside?: ReactNode }) {
  return (
    <div className="mu-page-head">
      <div><div className="mu-eyebrow">{eyebrow}</div><h1>{title}</h1><p>{text}</p></div>
      {aside}
    </div>
  );
}
function Err({ text }: { text: string }) {
  return text ? <div className="mu-form-error" role="alert">{text}</div> : null;
}

function PageSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="mu-skeleton-grid" role="status" aria-label="جارٍ تحميل المحتوى">
      {Array.from({ length: rows }, (_, index) => <div className="mu-panel mu-skeleton-card" key={index}>
        <span className="mu-skeleton-line short" /><span className="mu-skeleton-line medium" /><span className="mu-skeleton-line" />
      </div>)}
    </div>
  );
}

/* ───────────── التنصيب ───────────── */

export function SiteStats() {
  const [s, setS] = useState<J | null>(null);
  const [err, setErr] = useState("");
  const loadStats = () => { setErr(""); get("/api/stats").then(setS).catch((e) => setErr(errMsg(e))); };
  useEffect(loadStats, []);
  const v = (n?: number) => (typeof n === "number" && Number.isFinite(n) ? String(n) : "—");
  if (err) return <div className="mu-error-box" role="alert">تعذّر جلب إحصاءات الموقع: {err} <button className="mu-btn-quiet" type="button" onClick={loadStats}>إعادة المحاولة</button></div>;
  return (
    <div className="mu-grid-3 mu-dashboard-stats" style={{ marginTop: 15 }}>
      <div className="mu-panel mu-stat"><span className="mu-stat-icon">◈</span><span className="mu-stat-label">أماكن متاحة</span><strong className="mu-stat-value live">{v(s?.available)}</strong><span className="mu-stat-foot">من أصل {s ? s.total : "—"}</span></div>
      <div className="mu-panel mu-stat"><span className="mu-stat-icon">◉</span><span className="mu-stat-label">بوتات مفعّلة</span><strong className="mu-stat-value live">{v(s?.active)}</strong><span className="mu-stat-foot">متصلة الآن</span></div>
      <div className="mu-panel mu-stat"><span className="mu-stat-icon">⚠</span><span className="mu-stat-label">بوتات منفصلة</span><strong className="mu-stat-value live">{v(s?.disconnected)}</strong><span className="mu-stat-foot">تحتاج إعادة تنصيب</span></div>
    </div>
  );
}

type Phase = "idle" | "starting" | "waiting" | "pair" | "ready" | "active" | "closed";

export function ConnectPanel({ owner, goTo, toast, onPhase }: Common & { onPhase: (p: Phase) => void }) {
  const [phone, setPhone] = useState("");
  const [phase, setPhaseRaw] = useState<Phase>("idle");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const stop = useRef<null | (() => void)>(null);
  const setPhase = (p: Phase) => { setPhaseRaw(p); onPhase(p); };
  useEffect(() => () => stop.current?.(), []);

  const start = async (e: FormEvent) => {
    e.preventDefault();
    setError(""); setCode(""); stop.current?.();
    setPhase("starting");
    try {
      const r = await post("/api/install", { phone }, 45_000);
      setPhase("waiting");
      const pairTimer = setTimeout(() => { stop.current?.(); setPhase("closed"); setError("انتهت مهلة الإقران — حاول تجهيز الإقران من جديد."); }, 180_000);
      stop.current = listen(`/api/install/events?t=${encodeURIComponent(r.watch)}`, {
        pair: (d) => { setCode(d.code); setPhase("pair"); },
        ready: () => { clearTimeout(pairTimer); setPhase("ready"); stop.current?.(); void owner.refresh(); toast("تم ربط بوتك بنجاح ✅"); },
        close: () => { clearTimeout(pairTimer); setPhase("closed"); stop.current?.(); },
      }, () => { /* EventSource يعيد الاتصال تلقائيًا؛ المهلة أعلاه تحسم التعليق */ });
    } catch (err) {
      if (err instanceof ApiError && err.code === "ACTIVE") { setPhase("active"); return; }
      setPhase("idle"); setError(errMsg(err));
    }
  };

  const busy = phase === "starting" || phase === "waiting" || phase === "pair";
  return (
    <section id="mu-connect-card" className="mu-panel mu-panel-inner">
      <div className="mu-panel-title"><h2><span className="mu-section-icon">◈</span> ربط رقم واتساب</h2><small>تنصيب واحد لكل رقم</small></div>
      <form onSubmit={start}>
        <label className="mu-field-label" htmlFor="mu-phone">رقم الهاتف المرتبط بحساب واتساب (بصيغة دولية)</label>
        <div className="mu-phone-wrap">
          <input className="mu-phone-input" id="mu-phone" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="966501234567"
            value={phone} onChange={(e) => setPhone(e.currentTarget.value)} disabled={busy} required />
          <button className="mu-btn-primary" type="submit" disabled={busy || !phone.trim()}>{phase === "starting" ? "جارٍ التجهيز…" : "تجهيز الإقران"}</button>
        </div>
<small className="mu-field-hint">يقبل مع أو بدون <b>+</b> · ومع <b>00</b> · والأرقام العربية مثل ٠٥٠ — المهم كود الدولة.</small>
      </form>
      <Err text={error} />

      {phase === "active" && <div className="mu-state-banner ready"><strong>البوت مفعّل ✅</strong><span>هذا الرقم منصَّب ومتصل. لا حاجة لتنصيب جديد.</span><button className="mu-btn-secondary" type="button" onClick={() => goTo("dashboard")}>ادخل لوحة التحكم</button></div>}
      {phase === "closed" && <div className="mu-state-banner warn"><strong>انقطع الاتصال أثناء الإقران ⚠️</strong><span>اضغط «تجهيز الإقران» للمحاولة من جديد.</span></div>}
      {phase === "ready" && <div className="mu-state-banner ready"><strong>✅ تم ربط بوتك بنجاح</strong><span>يمكنك الآن الدخول إلى لوحة التحكم.</span><button className="mu-btn-primary" type="button" onClick={() => goTo("dashboard")}>ادخل لوحة التحكم</button></div>}

      <div className={`mu-code-slot ${phase === "pair" ? "live" : ""}`}>
        <div>
          <strong>رمز الإقران</strong>
          <small>{phase === "pair" ? "أدخله في واتساب الآن." : phase === "waiting" ? "بانتظار رمز الإقران من البوت…" : "يظهر هنا بعد تجهيز الإقران."}</small>
        </div>
        <span className="mu-code-value" dir="ltr" aria-live="polite">{phase === "pair" ? code : "········"}</span>
        {phase === "pair" && <button className="mu-btn-quiet" type="button" onClick={async () => { try { await navigator.clipboard.writeText(code); toast("تم نسخ الرمز."); } catch { toast("تعذّر النسخ التلقائي — انسخ الرمز يدويًا."); } }}>نسخ</button>}
      </div>
    </section>
  );
}

export const installSteps = (
  <div className="mu-step-list">
    <div className="mu-step"><span className="mu-step-index">1</span><span>افتح واتساب على الهاتف الذي أدخلت رقمه.</span></div>
    <div className="mu-step"><span className="mu-step-index">2</span><span>اذهب إلى <b>الأجهزة المرتبطة</b> من الإعدادات أو قائمة ⋮.</span></div>
    <div className="mu-step"><span className="mu-step-index">3</span><span>اضغط <b>ربط جهاز</b> ثم <b>الربط برقم الهاتف بدلاً من ذلك</b>.</span></div>
    <div className="mu-step"><span className="mu-step-index">4</span><span>أدخل <b>رمز الإقران</b> الظاهر في الموقع (8 حروف/أرقام).</span></div>
  </div>
);

/* ───────────── لوحة التحكم + دخول المالك ───────────── */

function LoginFlow({ owner, goTo }: { owner: Owner; goTo: Common["goTo"] }) {
  const [phone, setPhone] = useState("");
  const [step, setStep] = useState<1 | 2>(1);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [disc, setDisc] = useState(false);

  const request = async (e: FormEvent) => {
    e.preventDefault(); setError(""); setBusy(true);
    try { const r = await post("/api/auth/request", { phone }); setInfo(r.message); setStep(2); }
    catch (err) { setError(errMsg(err)); }
    setBusy(false);
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault(); setError(""); setBusy(true);
    try { await post("/api/auth/verify", { phone, code }); await owner.refresh(); }
    catch (err) {
      if (err instanceof ApiError && err.data?.disconnected) setDisc(true);
      setError(errMsg(err) + (err instanceof ApiError && err.data?.attemptsLeft != null ? ` (متبقي ${err.data.attemptsLeft} محاولات)` : ""));
    }
    setBusy(false);
  };

  return (
    <div className="mu-panel mu-panel-inner mu-login">
      {owner.forced && <div className="mu-state-banner warn"><strong>البوت منفصل ⚠️ — أعد التنصيب</strong><span>تم إخراجك من اللوحة. بياناتك محفوظة، وبعد إعادة التنصيب تدخل بكود جديد.</span><button className="mu-btn-primary" type="button" onClick={() => goTo("install")}>إعادة التنصيب</button></div>}
      <div className="mu-panel-title"><h2><span className="mu-section-icon">🔐</span> دخول صاحب البوت</h2><small>مرة واحدة والجلسة باقية</small></div>
      {step === 1 ? (
        <form onSubmit={request}>
          <label className="mu-field-label" htmlFor="mu-login-phone">رقمك المسجّل عند التنصيب</label>
          <div className="mu-phone-wrap">
            <input className="mu-phone-input" id="mu-login-phone" dir="ltr" inputMode="tel" placeholder="966501234567" value={phone} onChange={(e) => setPhone(e.currentTarget.value)} required />
            <button className="mu-btn-primary" type="submit" disabled={busy || !phone.trim()}>إرسال الكود</button>
          </div>
<small className="mu-field-hint">نفس الرقم الذي نصّبت به — مع أو بدون <b>+</b>.</small>
          <p className="mu-small-print">سيصلك كود من 6 أرقام على واتساب عبر البوت الرئيسي.</p>
        </form>
      ) : (
        <form onSubmit={verify}>
          <div className="mu-inline-alert">{info}</div>
          <label className="mu-field-label" htmlFor="mu-login-code">كود التحقق (6 أرقام)</label>
          <div className="mu-phone-wrap">
            <input className="mu-phone-input mu-otp" id="mu-login-code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" value={code} onChange={(e) => setCode(e.currentTarget.value.replace(/\D/g, ""))} required />
            <button className="mu-btn-primary" type="submit" disabled={busy || code.length !== 6}>دخول</button>
          </div>
          <div className="mu-actions-row" style={{ marginTop: 10 }}>
            <button className="mu-btn-quiet" type="button" onClick={() => { setStep(1); setCode(""); setError(""); }}>تغيير الرقم</button>
            {disc && <button className="mu-btn-secondary" type="button" onClick={() => goTo("install")}>إعادة التنصيب</button>}
          </div>
        </form>
      )}
      <Err text={error} />
    </div>
  );
}

const STATE_LABEL: Record<string, string> = { connected: "متصل ✅", stopped: "متوقف ⏸", disconnected: "منفصل ⚠️", pairing: "قيد الإقران", none: "غير معروف" };

export function DashboardPage({ owner, goTo, toast, groupsTab = false, tab }: Common & { groupsTab?: boolean; tab?: "overview" | "groups" | "story" }) {
  const activeTab = tab || (groupsTab ? "groups" : "overview");
  const [d, setD] = useState<J | null>(null);
  const [ann, setAnn] = useState<J[]>([]);
  const authed = Boolean(owner.me?.authenticated);

  const load = () => get("/api/owner/dashboard").then(setD).catch(() => { void owner.refresh(); });
  useEffect(() => { if (authed) void load(); else setD(null); }, [authed, owner.me?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { get("/api/announcements").then((r) => setAnn(Array.isArray(r.items) ? r.items : [])).catch(() => setAnn([])); }, []);
  useEffect(() => {
    if (!authed) return;
    return listen("/api/owner/stream", { announcement: (a) => setAnn((l) => [a, ...l]) });
  }, [authed]);

  const act = async (a: "stop" | "start") => {
    try { await post(`/api/owner/bot/${a}`); toast(a === "stop" ? "تم إيقاف البوت." : "تم تشغيل البوت."); await owner.refresh(); await load(); }
    catch (e) { toast(errMsg(e)); }
  };

  return (
    <section className="mu-page">
      <Head eyebrow="مساحة المالك" title="لوحة التحكم" text="تابع حالة بوتك وأدر إعداداته ومجموعاته."
        aside={authed ? <button className="mu-btn-quiet" type="button" onClick={() => void owner.logout()}>تسجيل الخروج</button> : undefined} />
      {ann[0] && <div className="mu-note" style={{ marginBottom: 14 }}><span className="mu-note-symbol">📢</span><span><b>إعلان المطور:</b> {ann[0].text}</span></div>}

      <div className="mu-dashboard-tabs" role="tablist" aria-label="أقسام لوحة التحكم">
        <button type="button" role="tab" aria-selected={activeTab === "overview"} onClick={() => goTo("dashboard")}>نظرة عامة</button>
        <button type="button" role="tab" aria-selected={activeTab === "groups"} onClick={() => goTo("groups")}>جروباتي والتفعيلات</button>
        <button type="button" role="tab" aria-selected={activeTab === "story"} onClick={() => goTo("story")}>ستوري المجموعات</button>
      </div>

      {activeTab === "groups" ? <OwnerGroupsPage owner={owner} goTo={goTo} toast={toast} embedded />
        : activeTab === "story" ? (owner.loading ? <PageSkeleton rows={2} /> : !authed ? <LoginFlow owner={owner} goTo={goTo} /> : <StoryCreator toast={toast} />)
        : owner.loading ? <PageSkeleton rows={3} />
        : !authed ? <LoginFlow owner={owner} goTo={goTo} />
        : (
          <>
            <div className="mu-grid-3 mu-dashboard-stats">
              <div className="mu-panel mu-stat"><span className="mu-stat-icon">◉</span><span className="mu-stat-label">حالة البوت</span><strong className={`mu-stat-value live st-${d?.state}`}>{d ? STATE_LABEL[d.state] ?? d.state : "—"}</strong><span className="mu-stat-foot" dir="ltr">{d?.phone}</span></div>
              <div className="mu-panel mu-stat"><span className="mu-stat-icon">⌘</span><span className="mu-stat-label">الأوامر المتاحة</span><strong className="mu-stat-value live">{d ? d.commandsCount : "—"}</strong><span className="mu-stat-foot">من البوت مباشرة</span></div>
              <div className="mu-panel mu-stat"><span className="mu-stat-icon">↗</span><span className="mu-stat-label">آخر اتصال</span><strong className="mu-stat-value live small">{d ? fmtDate(d.connectedAt) : "—"}</strong><span className="mu-stat-foot">تنصيب: {d ? fmtDate(d.installedAt) : "—"}</span></div>
            </div>
            <div className="mu-grid-3 mu-dashboard-stats">
              <div className="mu-panel mu-stat"><span className="mu-stat-label">إجمالي الجروبات</span><strong className="mu-stat-value live">{d?.ownerStats?.groups ?? "—"}</strong><span className="mu-stat-foot">من واتساب مباشرة</span></div>
              <div className="mu-panel mu-stat"><span className="mu-stat-label">جروبات الأدمن</span><strong className="mu-stat-value live">{d?.ownerStats?.adminGroups ?? "—"}</strong><button className="mu-btn-quiet" type="button" onClick={() => goTo("groups")}>تخصيص جروبات الأدمن</button></div>
              <div className="mu-panel mu-stat"><span className="mu-stat-label">الرسائل</span><strong className="mu-stat-value live">{d?.ownerStats?.messages ?? d?.stats?.messages ?? "—"}</strong><span className="mu-stat-foot">المتصل الآن على المنصة: {d?.ownerStats?.connectedBots ?? "—"}</span></div>
            </div>
            <div className="mu-panel mu-panel-inner" style={{ marginBottom: 14 }}>
              <div className="mu-panel-title"><h2>تفعيلات بوتي</h2><button className="mu-btn-quiet" type="button" onClick={() => void load()}>🔄 تحديث الإحصائيات</button></div>
              <p className="mu-small-print">الترحيب والرد الذكي والتحميلات والملصقات تُضبط لكل مجموعة من تبويب «جروباتي والتفعيلات» (بحث وتصفية مفعّل/معطّل). التحميل التلقائي للروابط وتفاعل الملصقات التلقائي وأوامر الخاص كمركز واحد: <b>غير مهيأ</b> بعد — لا مفاتيح وهمية. كشف المحذوفات بأمر <b>.شبح</b> داخل واتساب، وانتبه لخصوصية الأعضاء قبل تفعيله.</p>
            </div>
            <div className="mu-panel mu-panel-inner">
              <div className="mu-panel-title"><h2>التحكم</h2><small>إيقاف مؤقت دون فقد الربط</small></div>
              <div className="mu-actions-row">
                {d?.state === "stopped"
                  ? <button className="mu-btn-primary" type="button" onClick={() => void act("start")}>▶　تشغيل البوت</button>
                  : <button className="mu-btn-secondary" type="button" onClick={() => void act("stop")}>⏸　إيقاف البوت</button>}
                <button className="mu-btn-quiet" type="button" onClick={() => goTo("developer")}>👨‍💻　تواصل مع المطور</button>
              </div>
              <p className="mu-small-print">إن انفصل البوت (تسجيل خروج من واتساب مثلاً) ستُخرَج من اللوحة تلقائياً، ثم أعد التنصيب وادخل بكود جديد وبياناتك محفوظة.</p>
            </div>
            <div className="mu-panel mu-panel-inner" style={{ marginTop: 14 }}>
              <div className="mu-panel-title"><h2>سجل الأحداث</h2><small>آخر {d?.events?.length ?? 0}</small></div>
              {d?.events?.length ? (
                <ul className="mu-log">{d.events.map((e: J) => <li key={e.id}><time>{fmtDate(e.ts)}</time><span>{EVENT_AR[e.type] ?? e.type}</span>{e.detail && <small>{e.detail}</small>}</li>)}</ul>
              ) : <Empty symbol="⌁" title="لا توجد أحداث بعد" text="ستظهر هنا محاولات الدخول وتغييرات حالة البوت." />}
            </div>
          </>
        )}
    </section>
  );
}

export const EVENT_AR: Record<string, string> = {
  install_blocked: "تنصيب مرفوض (محظور)", backup_created: "نسخة احتياطية أُنشئت", backup_restored: "نسخة احتياطية استُعيدت",
  user_blocked: "مستخدم حُظر", user_unblocked: "فُكّ حظر مستخدم", dev_password_changed: "كلمة مرور المطور غُيّرت",
  install_requested: "طلب تنصيب", reinstall_requested: "طلب إعادة تنصيب", pair_code_shown: "عُرض كود الإقران", bot_ready: "تم ربط البوت ✅",
  login_code_issued: "أُصدر كود دخول", login_ok: "تسجيل دخول", login_failed: "محاولة دخول خاطئة", logout: "تسجيل خروج",
  forced_logout: "خروج إجباري (انفصال)", owner_stop: "إيقاف البوت", owner_start: "تشغيل البوت", complaint_new: "شكوى جديدة",
  owner_group_on: "تشغيل البوت في جروب", owner_group_off: "إيقاف البوت في جروب",
  owner_group_all_on: "تشغيل البوت في كل الجروبات", owner_group_all_off: "إيقاف البوت في كل الجروبات",
  owner_groups_fetch_failed: "فشل جلب الجروبات",
  install_failed: "فشل التنصيب", login_code_failed: "فشل إرسال الكود", dev_login_ok: "دخول المطور", dev_login_failed: "محاولة خاطئة لدخول المطور",
  dev_stop: "إيقاف من المطور", dev_start: "تشغيل من المطور", dev_remove_bot: "حذف بوت", dev_complaint_update: "تحديث شكوى",
  announcement: "إعلان جديد", dev_mute: "كتم مستخدم",
};

/* ───────────── الأوامر ───────────── */

export function CommandsPage() {
  const [data, setData] = useState<J | null>(null);
  const [open, setOpen] = useState<J | null>(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { get("/api/commands").then(setData).catch((e) => setErr(errMsg(e))); }, []);
  const cats = useMemo(() => (data?.categories ?? []).filter((c: J) => c.title.includes(q.trim())), [data, q]);
  const show = async (id: string) => { try { setOpen(await get(`/api/commands/${id}`)); } catch (e) { setErr(errMsg(e)); } };

  return (
    <section className="mu-page">
      <Head eyebrow="مكتبة الأوامر" title="دليل الأوامر" text={data ? `${data.total} أمراً في ${data.categories.length} تصنيفات.` : "جارٍ تحميل الأوامر…"}
        aside={<label className="mu-search"><span aria-hidden="true">⌕</span><input value={q} onChange={(e) => setQ(e.currentTarget.value)} placeholder="ابحث في التصنيفات" aria-label="ابحث في تصنيفات الأوامر" /></label>} />
      <Err text={err} />
      {!data && !err ? <PageSkeleton rows={6} /> : open ? (
        <div className="mu-panel mu-panel-inner">
          <div className="mu-panel-title"><h2>{open.icon} {open.title} <small>({open.count})</small></h2><button className="mu-btn-quiet" type="button" onClick={() => setOpen(null)}>رجوع</button></div>
          <ul className="mu-cmd-list">{open.commands.map((c: J) => <li key={c.name}><code dir="ltr">{c.name}</code><span>{c.desc || "—"}</span><button className="mu-btn-quiet" type="button" onClick={() => { void navigator.clipboard?.writeText(c.name).catch(() => {}); }}>نسخ</button></li>)}</ul>
        </div>
      ) : (
        <div className="mu-categories">
          {cats.map((c: J) => (
            <button type="button" className="mu-panel mu-category mu-category-btn" key={c.id} onClick={() => void show(c.id)}>
              <div className="mu-category-head"><h3><span className="mu-section-icon">{c.icon}</span>{c.title}</h3><span className="mu-count">{c.count}</span></div>
              <div className="mu-category-more">اضغط لعرض الأوامر ووصفها</div>
            </button>
          ))}
          {data && cats.length === 0 && <div className="mu-panel" style={{ gridColumn: "1 / -1" }}><Empty symbol="⌕" title="لا توجد تصنيفات" text="لا نتائج مطابقة، أو لم تُحمَّل الأوامر من البوت بعد." /></div>}
        </div>
      )}
    </section>
  );
}

/* ───────────── الشات الجماعي ───────────── */

async function shrinkAvatar(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const c = document.createElement("canvas"); c.width = c.height = 96;
  const x = c.getContext("2d")!; const s = Math.min(bmp.width, bmp.height);
  x.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 96, 96);
  return c.toDataURL("image/jpeg", 0.8);
}
const Avatar = ({ src, name }: { src?: string; name: string }) =>
  src ? <img className="mu-avatar" src={src} alt="" /> : <span className="mu-avatar ph">{name.slice(0, 1)}</span>;

export function GroupChatPage() {
  const [me, setMe] = useState<J | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("");
  const [msgs, setMsgs] = useState<J[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { get("/api/chat/me").then((r) => setMe(r.joined ? r.me : null)).catch(() => setMe(null)); }, []);
  useEffect(() => {
    if (!me) return;
    return listen("/api/chat/stream", {
      history: (d) => setMsgs(d.messages),
      message: (m) => setMsgs((l) => [...l.slice(-199), m]),
      delete: (d) => setMsgs((l) => l.filter((m) => m.id !== d.id)),
    });
  }, [me]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);

  const join = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    try { const r = await post("/api/chat/join", { name, avatar }); setMe(r.me); } catch (x) { setErr(errMsg(x)); }
  };
  const send = async (e: FormEvent) => {
    e.preventDefault(); const t = text.trim(); if (!t) return; setErr("");
    try { await post("/api/chat/send", { text: t }); setText(""); } catch (x) { setErr(errMsg(x)); }
  };

  return (
    <section className="mu-page">
      <Head eyebrow="تواصل المجتمع" title="الشات الجماعي" text="مساحة مباشرة لمجتمع البوت. لا يُسمح بالروابط أو الإساءة." />
      {me === undefined ? null : !me ? (
        <form className="mu-panel mu-panel-inner mu-login" onSubmit={join}>
          <div className="mu-panel-title"><h2>ادخل الغرفة</h2></div>
          <label className="mu-field-label" htmlFor="mu-chat-name">اسمك (2–24 حرفاً)</label>
          <input className="mu-phone-input" id="mu-chat-name" maxLength={24} value={name} onChange={(e) => setName(e.currentTarget.value)} required />
          <label className="mu-field-label" htmlFor="mu-chat-av">صورة (اختيارية)</label>
          <div className="mu-actions-row" style={{ alignItems: "center" }}>
            <input id="mu-chat-av" type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const f = e.currentTarget.files?.[0]; if (f) { try { setAvatar(await shrinkAvatar(f)); } catch { setErr("تعذّر قراءة الصورة."); } } }} />
            {avatar && <Avatar src={avatar} name={name || "؟"} />}
          </div>
          <Err text={err} />
          <div className="mu-actions-row" style={{ marginTop: 12 }}><button className="mu-btn-primary" type="submit" disabled={name.trim().length < 2}>دخول</button></div>
        </form>
      ) : (
        <div className="mu-panel mu-chat-room">
          <div className="mu-chat-list" role="log" aria-live="polite">
            {msgs.length === 0 && <Empty symbol="💬" title="الغرفة هادئة" text="كن أول من يكتب." />}
            {msgs.map((m) => (
              <div key={m.id} className={`mu-msg ${m.uid === me.id ? "mine" : ""} ${m.dev ? "dev" : ""}`}>
                <Avatar src={m.avatar} name={m.name} />
                <div className="mu-bubble">
                  <div className="mu-msg-meta"><b>{m.name}</b>{m.phone && <span dir="ltr">{m.phone}</span>}<time>{fmtTime(m.ts)}</time></div>
                  <p>{m.text}</p>
                </div>
              </div>
            ))}
            <div ref={end} />
          </div>
          <form className="mu-chat-compose" onSubmit={send}>
            <input className="mu-phone-input" maxLength={300} value={text} onChange={(e) => setText(e.currentTarget.value)} placeholder="اكتب رسالة…" aria-label="رسالة" />
            <button className="mu-btn-primary" type="submit" disabled={!text.trim()}>إرسال</button>
          </form>
          <Err text={err} />
        </div>
      )}
    </section>
  );
}

/* ───────────── الشكاوى ───────────── */

const LS_COMPLAINTS = "musashi-complaints";
const STATUS_AR: Record<string, string> = { new: "جديدة 🆕", review: "قيد المراجعة 👀", resolved: "تم الحل ✅" };

export function ComplaintsPage({ owner }: Common) {
  const [types, setTypes] = useState<Record<string, string>>({});
  const [type, setType] = useState("bug");
  const [text, setText] = useState("");
  const [contact, setContact] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [items, setItems] = useState<J[]>([]);

  const loadMine = async () => {
    let tracked: J[] = [];
    try { tracked = JSON.parse(localStorage.getItem(LS_COMPLAINTS) || "[]"); } catch { /* فارغ */ }
    const out: Record<number, J> = {};
    if (tracked.length) { try { for (const c of (await post("/api/complaints/track", { items: tracked })).items) out[c.id] = c; } catch { /* تجاهل */ } }
    if (owner.me?.authenticated) { try { for (const c of (await get("/api/owner/complaints")).items) out[c.id] = c; } catch { /* تجاهل */ } }
    setItems(Object.values(out).sort((a, b) => b.ts - a.ts));
  };
  useEffect(() => { get("/api/complaints/types").then((r) => setTypes(r.types)).catch(() => {}); void loadMine(); }, [owner.me?.authenticated]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!owner.me?.authenticated) return;
    return listen("/api/owner/stream", { complaint: () => void loadMine() });
  }, [owner.me?.authenticated]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(""); setOk("");
    try {
      const r = await post("/api/complaints", { type, text, contact });
      try { const l = JSON.parse(localStorage.getItem(LS_COMPLAINTS) || "[]"); l.push({ id: r.id, key: r.trackKey }); localStorage.setItem(LS_COMPLAINTS, JSON.stringify(l.slice(-30))); } catch { /* تجاهل */ }
      setText(""); setContact(""); setOk("وصلت شكواك للمطور ✅ ستتابع حالتها والرد هنا."); await loadMine();
    } catch (x) { setErr(errMsg(x)); }
  };

  return (
    <section className="mu-page">
      <Head eyebrow="مساعدة ودعم" title="الشكاوى" text="أرسل للمطور حتى ثلاث شكاوى يومياً، وتابع الرد عليها." />
      <div className="mu-install-grid">
        <form className="mu-panel mu-panel-inner" onSubmit={submit}>
          <div className="mu-panel-title"><h2>شكوى جديدة</h2></div>
          <label className="mu-field-label" htmlFor="mu-c-type">النوع</label>
          <select className="mu-phone-input" id="mu-c-type" value={type} onChange={(e) => setType(e.currentTarget.value)}>{Object.entries(types).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <label className="mu-field-label" htmlFor="mu-c-text">التفاصيل</label>
          <textarea className="mu-phone-input mu-textarea" id="mu-c-text" rows={5} maxLength={1000} value={text} onChange={(e) => setText(e.currentTarget.value)} required />
          <label className="mu-field-label" htmlFor="mu-c-contact">رقم للتواصل (اختياري)</label>
          <input className="mu-phone-input" id="mu-c-contact" dir="ltr" maxLength={40} value={contact} onChange={(e) => setContact(e.currentTarget.value)} />
          <Err text={err} />{ok && <div className="mu-inline-alert">{ok}</div>}
          <div className="mu-actions-row" style={{ marginTop: 12 }}><button className="mu-btn-primary" type="submit" disabled={text.trim().length < 10}>إرسال</button></div>
        </form>
        <div className="mu-panel mu-panel-inner">
          <div className="mu-panel-title"><h2>شكاواي</h2><small>{items.length}</small></div>
          {items.length === 0 ? <Empty symbol="📮" title="لا شكاوى بعد" text="شكاواك المرسلة من هذا المتصفح (أو من حسابك) تظهر هنا." /> : (
            <ul className="mu-ticket-list">{items.map((c) => (
              <li key={c.id}>
                <div className="mu-ticket-head"><b>{c.typeLabel}</b><span className={`mu-chip s-${c.status}`}>{STATUS_AR[c.status]}</span></div>
                <p>{c.text}</p>
                {c.reply && <div className="mu-dev-reply"><b>رد المطور:</b> {c.reply}</div>}
                <small>{fmtDate(c.ts)}</small>
              </li>))}
            </ul>)}
        </div>
      </div>
    </section>
  );
}

/* ───────────── محادثة المطور ───────────── */

export function DevChatPage({ owner, goTo }: Common) {
  const [msgs, setMsgs] = useState<J[]>([]);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const authed = Boolean(owner.me?.authenticated);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (authed) get("/api/owner/devchat").then((r) => setMsgs(r.messages)).catch((e) => setErr(errMsg(e))); }, [authed]);
  useEffect(() => { if (!authed) return; return listen("/api/owner/stream", { devchat: (m) => setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m])) }); }, [authed]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  const send = async (e: FormEvent) => {
    e.preventDefault(); const t = text.trim(); if (!t) return; setErr("");
    try { const r = await post("/api/owner/devchat", { text: t }); setMsgs((l) => (l.some((x) => x.id === r.message.id) ? l : [...l, r.message])); setText(""); } catch (x) { setErr(errMsg(x)); }
  };
  return (
    <section className="mu-page">
      <Head eyebrow="تواصل مباشر" title="محادثة المطور" text="محادثة خاصة بينك وبين المطور." />
      {!authed ? (
        <div className="mu-panel mu-panel-inner"><Empty symbol="🔐" title="تحتاج الدخول أولاً" text="هذه المحادثة متاحة لأصحاب البوتات بعد دخول لوحة التحكم." />
          <div className="mu-actions-row" style={{ justifyContent: "center" }}><button className="mu-btn-primary" type="button" onClick={() => goTo("dashboard")}>دخول اللوحة</button></div></div>
      ) : (
        <div className="mu-panel mu-chat-room">
          <div className="mu-chat-list" role="log" aria-live="polite">
            {msgs.length === 0 && <Empty symbol="⌁" title="لا توجد رسائل" text="اكتب للمطور وسيرد عليك هنا." />}
            {msgs.map((m) => (
              <div key={m.id} className={`mu-msg ${m.from === "owner" ? "mine" : "dev"}`}>
                <div className="mu-bubble"><div className="mu-msg-meta"><b>{m.from === "dev" ? "المطور ⚔️" : "أنت"}</b><time>{fmtTime(m.ts)}</time></div><p>{m.text}</p></div>
              </div>))}
            <div ref={end} />
          </div>
          <form className="mu-chat-compose" onSubmit={send}>
            <input className="mu-phone-input" maxLength={1000} value={text} onChange={(e) => setText(e.currentTarget.value)} placeholder="اكتب للمطور…" aria-label="رسالة للمطور" />
            <button className="mu-btn-primary" type="submit" disabled={!text.trim()}>إرسال</button>
          </form>
          <Err text={err} />
        </div>
      )}
    </section>
  );
}

/* ───────────── قناة البوت ───────────── */

export function ChannelPage() {
  const [c, setC] = useState<J | null>(null);
  const [err, setErr] = useState("");
  const loadChannel = () => { setErr(""); get("/api/channel").then(setC).catch((e) => setErr(errMsg(e))); };
  useEffect(loadChannel, []);
  return (
    <section className="mu-page">
      <Head eyebrow="تابع الجديد" title="قناة البوت" text="القناة الرسمية على واتساب، وفيها إعلانات المطور." />
      {err && <div className="mu-error-box" role="alert">تعذّر جلب بيانات القناة: {err} <button className="mu-btn-quiet" type="button" onClick={loadChannel}>إعادة المحاولة</button></div>}
      {!c && !err && <PageSkeleton rows={2} />}
      <div className="mu-panel mu-panel-inner" style={{ marginBottom: 14 }}>
        <div className="mu-panel-title"><h2>📢 قناة واتساب الرسمية</h2></div>
        {c?.url ? <a className="mu-btn-primary" href={c.url} target="_blank" rel="noopener noreferrer">فتح القناة</a>
          : <p className="mu-small-print">لم يُضبط رابط القناة بعد (CHANNEL_URL).</p>}
      </div>
      <div className="mu-panel mu-panel-inner">
        <div className="mu-panel-title"><h2>إعلانات المطور</h2></div>
        {c?.announcements?.length ? <ul className="mu-ticket-list">{c.announcements.map((a: J) => <li key={a.id}><p>{a.text}</p><small>{fmtDate(a.ts)}</small></li>)}</ul>
          : <Empty symbol="📣" title="لا إعلانات حالياً" text="ستظهر إعلانات المطور هنا وفي لوحة التحكم." />}
      </div>
    </section>
  );
}

/* ───────────── لوحة المطور ───────────── */

type Tab = "overview" | "bots" | "groups" | "users" | "system" | "complaints" | "chats" | "announce" | "chat" | "backups" | "audit" | "music" | "settings" | "events";
const TABS: [Tab, string][] = [["overview", "نظرة عامة"], ["bots", "البوتات"], ["groups", "جروبات البوت"], ["users", "المستخدمون"], ["system", "السيرفر"], ["complaints", "الشكاوى"], ["chats", "المحادثات"], ["announce", "الإعلانات"], ["chat", "الشات"], ["backups", "النسخ الاحتياطية"], ["audit", "سجل التدقيق"], ["music", "الموسيقى"], ["settings", "إعدادات المطور"], ["events", "السجل"]];

export function DevConsolePage({ toast }: Common) {
  const [auth, setAuth] = useState<boolean | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>(() => new URLSearchParams(window.location.search).get("devTab") === "music" ? "music" : "overview");
  useEffect(() => { get("/api/dev/me").then((r) => { setAuth(r.authenticated); setEnabled(r.enabled); }).catch(() => setAuth(false)); }, []);
  const login = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    try { await post("/api/dev/login", { password: pw }); setPw(""); setAuth(true); } catch (x) { setErr(errMsg(x)); }
  };
  return (
    <section className="mu-page">
      <Head eyebrow="للمطور" title="لوحة المطور" text="إدارة البوتات والشكاوى والمحادثات والإعلانات."
        aside={auth ? <button className="mu-btn-quiet" type="button" onClick={async () => { await post("/api/dev/logout"); setAuth(false); }}>خروج</button> : undefined} />
      {auth === null ? null : !auth ? (
        <form className="mu-panel mu-panel-inner mu-login" onSubmit={login}>
          <div className="mu-panel-title"><h2>🔐 دخول المطور</h2></div>
          {!enabled && <div className="mu-form-error">لوحة المطور غير مفعّلة: اضبط DEV_PASSWORD_HASH في الخادم.</div>}
          <label className="mu-field-label" htmlFor="mu-dev-pw">كلمة السر</label>
          <div className="mu-phone-wrap"><input className="mu-phone-input" id="mu-dev-pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.currentTarget.value)} required />
            <button className="mu-btn-primary" type="submit" disabled={!pw || !enabled}>دخول</button></div>
          <Err text={err} />
        </form>
      ) : (
        <>
          <div className="mu-tabs" role="tablist">{TABS.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} type="button" onClick={() => setTab(id)}>{label}</button>)}</div>
          {tab === "overview" && <DevOverview />}
          {tab === "bots" && <DevBots toast={toast} />}
          {tab === "groups" && <DevGroups toast={toast} />}
          {tab === "users" && <DevUsers toast={toast} />}
          {tab === "system" && <DevSystem />}
          {tab === "complaints" && <DevComplaints toast={toast} />}
          {tab === "chats" && <DevChats toast={toast} />}
          {tab === "announce" && <DevAnnounce toast={toast} />}
          {tab === "chat" && <DevChatMod toast={toast} />}
          {tab === "backups" && <DevBackups toast={toast} />}
          {tab === "audit" && <DevAudit />}
          {tab === "music" && <DevMusic toast={toast} />}
          {tab === "settings" && <DevSettings toast={toast} />}
          {tab === "events" && <DevEvents />}
        </>
      )}
    </section>
  );
}

function useList<T = J>(url: string, key = "items") {
  const [items, setItems] = useState<T[]>([]);
  const reload = () => get(url).then((r) => setItems(Array.isArray(r[key]) ? r[key] : []))
    .catch((e) => window.dispatchEvent(new CustomEvent("mu-error", { detail: `تعذّر جلب البيانات: ${errMsg(e)}` })));
  useEffect(() => { void reload(); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  return [items, reload] as const;
}

function DevOverview() {
  const [s, setS] = useState<J | null>(null);
  useEffect(() => { get("/api/dev/stats").then(setS).catch(() => {}); }, []);
  const cards: [string, string, unknown][] = [["إجمالي البوتات", "◈", s?.bots], ["مفعّلة", "◉", s?.active], ["منفصلة", "⚠", s?.disconnected], ["شكاوى جديدة", "📮", s?.complaintsNew], ["رسائل الشات", "💬", s?.chatMessages]];
  return <div className="mu-grid-3">{cards.map(([l, i, v]) => <div className="mu-panel mu-stat" key={l}><span className="mu-stat-icon">{i}</span><span className="mu-stat-label">{l}</span><strong className="mu-stat-value live">{s ? String(v) : "—"}</strong></div>)}</div>;
}

function DevBots({ toast }: { toast: (m: string) => void }) {
  const [items, reload] = useList("/api/dev/bots");
  const [q, setQ] = useState("");
  const [st, setSt] = useState("all");
  const act = async (id: string, a: "stop" | "start") => { try { await post(`/api/dev/bots/${id}/${a}`); toast("تم."); void reload(); } catch (e) { toast(errMsg(e)); } };
  const rm = async (id: string) => { if (!confirm("حذف هذا البوت من الموقع؟ سيُخرَج مالكه فوراً ولا يمكن التراجع.")) return; try { await del(`/api/dev/bots/${id}`); toast("حُذف البوت."); void reload(); } catch (e) { toast(errMsg(e)); } };
  const shown = items.filter((b: J) => (st === "all" || b.state === st) && (!q.trim() || String(b.phone).includes(q.trim())));
  return (
    <div className="mu-panel mu-panel-inner">
      <div className="mu-panel-title"><h2>البوتات</h2><small>{shown.length} من {items.length}</small></div>
      <div className="mu-chat-compose" style={{ marginBottom: 12 }}>
        <input className="mu-phone-input" placeholder="ابحث برقم البوت…" value={q} onChange={(e) => setQ(e.currentTarget.value)} />
        <select className="mu-mini-select" value={st} onChange={(e) => setSt(e.currentTarget.value)} aria-label="تصفية بالحالة">
          <option value="all">كل الحالات</option>
          {Object.entries(STATE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="mu-btn-quiet" type="button" onClick={() => void reload()}>تحديث</button>
      </div>
      {shown.length === 0 ? <Empty symbol="◈" title="لا نتائج" text={items.length === 0 ? "لم يُنصَّب أي بوت بعد." : "لا بوتات مطابقة للبحث/التصفية."} /> : (
        <ul className="mu-rows">{shown.map((b: J) => (
          <li key={b.id}><span dir="ltr">{b.phone}</span><span className={`mu-chip st-${b.state}`}>{STATE_LABEL[b.state] ?? b.state}</span><time>أُنشئ: {fmtDate(b.createdAt)}</time><time>آخر اتصال: {b.connectedAt ? fmtDate(b.connectedAt) : "—"}</time>
            <span className="mu-actions-row">
              {b.state === "stopped" ? <button className="mu-btn-quiet" type="button" onClick={() => void act(b.id, "start")}>تشغيل</button> : <button className="mu-btn-quiet" type="button" onClick={() => void act(b.id, "stop")}>إيقاف</button>}
              <button className="mu-btn-quiet danger" type="button" onClick={() => void rm(b.id)}>حذف</button></span></li>))}
        </ul>)}
    </div>
  );
}

function DevComplaints({ toast }: { toast: (m: string) => void }) {
  const [items, reload] = useList("/api/dev/complaints");
  const [reply, setReply] = useState<Record<number, string>>({});
  const save = async (id: number, body: J) => { try { await patch(`/api/dev/complaints/${id}`, body); toast("تم الحفظ."); setReply((r) => ({ ...r, [id]: "" })); void reload(); } catch (e) { toast(errMsg(e)); } };
  return (
    <div className="mu-panel mu-panel-inner">
      <div className="mu-panel-title"><h2>صندوق الشكاوى</h2><small>{items.length}</small></div>
      {items.length === 0 ? <Empty symbol="📮" title="لا شكاوى" text="الصندوق فارغ." /> : (
        <ul className="mu-ticket-list">{items.map((c: J) => (
          <li key={c.id}>
            <div className="mu-ticket-head"><b>{c.typeLabel}{c.phone ? ` · ${c.phone}` : ""}</b>
              <select className="mu-mini-select" value={c.status} onChange={(e) => void save(c.id, { status: e.currentTarget.value })}>{Object.entries(STATUS_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <p>{c.text}</p>{c.contact && <small>تواصل: <span dir="ltr">{c.contact}</span></small>}
            {c.reply && <div className="mu-dev-reply"><b>ردك:</b> {c.reply}</div>}
            <div className="mu-chat-compose"><input className="mu-phone-input" placeholder="اكتب رداً…" value={reply[c.id] ?? ""} onChange={(e) => { const v = e.currentTarget.value; setReply((r) => ({ ...r, [c.id]: v })); }} />
              <button className="mu-btn-secondary" type="button" disabled={!reply[c.id]?.trim()} onClick={() => void save(c.id, { reply: reply[c.id] })}>رد</button></div>
            <small>{fmtDate(c.ts)}</small>
          </li>))}
        </ul>)}
    </div>
  );
}

function DevChats({ toast }: { toast: (m: string) => void }) {
  const [items, reload] = useList("/api/dev/chats");
  const [sel, setSel] = useState<J | null>(null);
  const [msgs, setMsgs] = useState<J[]>([]);
  const [text, setText] = useState("");
  const open = async (c: J) => { setSel(c); setMsgs((await get(`/api/dev/chats/${c.botId}`)).messages); };
  const send = async (e: FormEvent) => {
    e.preventDefault(); if (!sel || !text.trim()) return;
    try { const r = await post(`/api/dev/chats/${sel.botId}`, { text }); setMsgs((l) => [...l, r.message]); setText(""); void reload(); } catch (x) { toast(errMsg(x)); }
  };
  return (
    <div className="mu-install-grid">
      <div className="mu-panel mu-panel-inner"><div className="mu-panel-title"><h2>المحادثات الخاصة</h2></div>
        {items.length === 0 ? <Empty symbol="⌁" title="لا محادثات" text="لم يراسلك أحد بعد." /> :
          <ul className="mu-rows">{items.map((c: J) => <li key={c.botId}><button type="button" className="mu-btn-quiet" onClick={() => void open(c)}><span dir="ltr">{c.phone}</span> · {c.count}</button><small>{c.last.text.slice(0, 40)}</small></li>)}</ul>}
      </div>
      <div className="mu-panel mu-chat-room">
        {!sel ? <Empty symbol="💬" title="اختر محادثة" text="" /> : <>
          <div className="mu-chat-list">{msgs.map((m) => <div key={m.id} className={`mu-msg ${m.from === "dev" ? "mine dev" : ""}`}><div className="mu-bubble"><div className="mu-msg-meta"><b>{m.from === "dev" ? "أنت" : sel.phone}</b><time>{fmtTime(m.ts)}</time></div><p>{m.text}</p></div></div>)}</div>
          <form className="mu-chat-compose" onSubmit={send}><input className="mu-phone-input" value={text} onChange={(e) => setText(e.currentTarget.value)} maxLength={1000} placeholder="رد…" /><button className="mu-btn-primary" type="submit">إرسال</button></form></>}
      </div>
    </div>
  );
}

function DevAnnounce({ toast }: { toast: (m: string) => void }) {
  const [items, reload] = useList("/api/announcements");
  const [text, setText] = useState("");
  const add = async (e: FormEvent) => { e.preventDefault(); try { await post("/api/dev/announcements", { text }); setText(""); void reload(); toast("نُشر الإعلان."); } catch (x) { toast(errMsg(x)); } };
  return (
    <div className="mu-panel mu-panel-inner">
      <div className="mu-panel-title"><h2>الإعلانات</h2></div>
      <form className="mu-chat-compose" onSubmit={add}><input className="mu-phone-input" maxLength={500} value={text} onChange={(e) => setText(e.currentTarget.value)} placeholder="نص الإعلان…" /><button className="mu-btn-primary" type="submit" disabled={!text.trim()}>نشر</button></form>
      <ul className="mu-ticket-list" style={{ marginTop: 14 }}>{items.map((a: J) => <li key={a.id}><p>{a.text}</p><small>{fmtDate(a.ts)}</small> <button className="mu-btn-quiet danger" type="button" onClick={async () => { await del(`/api/dev/announcements/${a.id}`); void reload(); }}>حذف</button></li>)}</ul>
    </div>
  );
}

function DevChatMod({ toast }: { toast: (m: string) => void }) {
  const [msgs, reload] = useList("/api/dev/chat/messages");
  const rm = async (id: number) => { try { await del(`/api/dev/chat/${id}`); void reload(); } catch (x) { toast(errMsg(x)); } };
  const mute = async (uid: string, minutes: number) => { try { await post("/api/dev/chat/mute", { uid, minutes }); toast(minutes ? `كُتم ${minutes} دقيقة.` : "كُتم دائماً."); } catch (x) { toast(errMsg(x)); } };
  return (
    <div className="mu-panel mu-panel-inner">
      <div className="mu-panel-title"><h2>إشراف الشات</h2><button className="mu-btn-quiet" type="button" onClick={() => void reload()}>تحديث</button></div>
      {msgs.length === 0 ? <Empty symbol="💬" title="لا رسائل" text="" /> : (
        <ul className="mu-rows">{msgs.map((m: J) => (
          <li key={m.id}><b>{m.name}</b><span>{m.text}</span>
            <span className="mu-actions-row"><button className="mu-btn-quiet" type="button" onClick={() => void mute(m.uid, 60)}>كتم ساعة</button><button className="mu-btn-quiet" type="button" onClick={() => void mute(m.uid, 0)}>كتم دائم</button><button className="mu-btn-quiet danger" type="button" onClick={() => void rm(m.id)}>حذف</button></span></li>))}
        </ul>)}
    </div>
  );
}

function DevEvents() {
  const [items] = useList("/api/dev/events");
  return (
    <div className="mu-panel mu-panel-inner"><div className="mu-panel-title"><h2>سجل الأحداث الكامل</h2><small>{items.length}</small></div>
      <ul className="mu-log">{items.map((e: J) => <li key={e.id}><time>{fmtDate(e.ts)}</time><span>{EVENT_AR[e.type] ?? e.type}</span><small dir="ltr">{e.phone}</small>{e.detail && <small>{e.detail}</small>}</li>)}</ul></div>
  );
}

/* ─────────── لوحة المطور: المستخدمون والسيرفر والنسخ والتدقيق والإعدادات ─────────── */

function fmtBytes(n?: number) {
  if (!n && n !== 0) return "—";
  const units = ["بايت", "KB", "MB", "GB", "TB"];
  let i = 0, v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function DevUsers({ toast }: { toast: (m: string) => void }) {
  const [data, setData] = useState<J | null>(null);
  const reload = () => get("/api/dev/users").then(setData).catch(() => {});
  useEffect(() => { void reload(); }, []);
  const toggle = async (u: J) => {
    const block = !u.rule?.blocked;
    const note = block ? (prompt("سبب الحظر (يُسجَّل في سجل التدقيق):") ?? "") : "";
    if (block && note.trim() === "") { toast("اكتب سبب الحظر."); return; }
    if (!block && !confirm(`فك الحظر عن ${u.phone}؟`)) return;
    try { await patch(`/api/dev/users/${encodeURIComponent(u.phone)}`, { blocked: block, note }); toast(block ? "حُظر الرقم من التنصيب." : "فُكّ الحظر."); void reload(); } catch (e) { toast(errMsg(e)); }
  };
  const users = data?.items ?? [];
  return (
    <div className="mu-panel mu-panel-inner">
      <div className="mu-panel-title"><h2>المستخدمون (أصحاب البوتات)</h2><small>{users.length}</small></div>
      {users.length === 0 ? <Empty symbol="👤" title="لا مستخدمين" text="لا يوجد أصحاب بوتات بعد." /> : (
        <ul className="mu-rows">{users.map((u: J) => (
          <li key={u.phone}>
            <span dir="ltr">{u.phone}</span>
            <span>{u.bots} بوت · {u.states.map((x: string) => STATE_LABEL[x] ?? x).join("، ")}</span>
            <time>أول تنصيب: {fmtDate(u.firstInstalled)}</time>
            <time>آخر نشاط: {u.lastActivity ? fmtDate(u.lastActivity) : "—"}</time>
            {u.rule?.blocked && <span className="mu-chip s-new">محظور{u.rule?.note ? ` — ${u.rule.note}` : ""}</span>}
            <span className="mu-actions-row">
              {u.rule?.blocked
                ? <button className="mu-btn-quiet" type="button" onClick={() => void toggle(u)}>فك الحظر</button>
                : <button className="mu-btn-quiet danger" type="button" onClick={() => void toggle(u)}>حظر</button>}
            </span>
          </li>))}
        </ul>)}
      <p className="mu-small-print">الحظر يمنع الرقم من إنشاء بوت جديد من جهة الخادم فوراً — ويُسجَّل في سجل التدقيق.</p>
    </div>
  );
}

function DevSystem() {
  const [sys, setSys] = useState<J | null>(null);
  const [act, setAct] = useState<J | null>(null);
  const load = () => { get("/api/dev/system").then(setSys).catch(() => {}); get("/api/dev/activity").then(setAct).catch(() => {}); };
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, []);
  if (!sys) return <div className="mu-panel mu-panel-inner"><p className="mu-small-print">جارٍ جمع بيانات السيرفر…</p></div>;
  const upH = Math.floor(sys.uptimeMs / 3_600_000), upM = Math.floor((sys.uptimeMs % 3_600_000) / 60_000);
  const buckets: { ts: number; count: number }[] = act?.buckets ?? [];
  const maxC = Math.max(1, ...buckets.map((b) => b.count));
  const svc = sys.services ?? {};
  const svcLabel: Record<string, string> = { up: "يعمل ✅", mock: "وضع تجريبي ⚠️", new: "جديدة" };
  return (
    <>
      <div className="mu-grid-3">
        <div className="mu-panel mu-stat"><span className="mu-stat-icon">🧠</span><span className="mu-stat-label">الذاكرة</span><strong className="mu-stat-value live">{sys.ram.pct}%</strong><span className="mu-stat-foot">{fmtBytes(sys.ram.total - sys.ram.free)} مستخدم من {fmtBytes(sys.ram.total)}</span></div>
        <div className="mu-panel mu-stat"><span className="mu-stat-icon">⚙️</span><span className="mu-stat-label">المعالج</span><strong className="mu-stat-value live">{sys.cpu.pct}%</strong><span className="mu-stat-foot">{sys.cpu.cores} نواة · الحمل {Number(sys.cpu.load1).toFixed(2)}</span></div>
        <div className="mu-panel mu-stat"><span className="mu-stat-icon">🗄️</span><span className="mu-stat-label">قاعدة البيانات</span><strong className="mu-stat-value live">{fmtBytes(sys.db.size)}</strong><span className="mu-stat-foot">{sys.db.events} حدث · {sys.db.backups} نسخة احتياطية</span></div>
        <div className="mu-panel mu-stat"><span className="mu-stat-icon">⏱️</span><span className="mu-stat-label">مدة تشغيل المنصة</span><strong className="mu-stat-value live">{upH}س {upM}د</strong><span className="mu-stat-foot">{sys.platform} · Node {sys.node}</span></div>
        <div className="mu-panel mu-stat"><span className="mu-stat-icon">🔗</span><span className="mu-stat-label">اتصالات مباشرة</span><strong className="mu-stat-value live">{sys.connections.devConsole}</strong><span className="mu-stat-foot">لوحة المطور · {sys.connections.installWatchers} متابعة تنصيب</span></div>
        <div className="mu-panel mu-stat"><span className="mu-stat-icon">🩺</span><span className="mu-stat-label">الخدمات</span><strong className="mu-stat-value live">{svcLabel[svc.site] ?? svc.site}</strong><span className="mu-stat-foot">ألعاب: {svcLabel[svc.games] ?? svc.games} · قاعدة البيانات: {svcLabel[svc.database] ?? svc.database}</span></div>
      </div>
      <div className="mu-panel mu-panel-inner" style={{ marginTop: 14 }}>
        <div className="mu-panel-title"><h2>نشاط آخر {act?.hours ?? 24} ساعة (أحداث المنصة)</h2><small>{buckets.reduce((n, b) => n + b.count, 0)} حدث</small></div>
        {buckets.length > 0 && (
          <div className="mu-activity-chart" role="img" aria-label="رسم بياني لعدد الأحداث لكل ساعة">
            {buckets.map((b) => (
              <div className="mu-activity-col" key={b.ts} title={`${new Date(b.ts).getHours()}:00 — ${b.count} حدث`}>
                <div className="mu-activity-bar" style={{ height: `${Math.round((b.count / maxC) * 100)}%` }} />
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="mu-panel mu-panel-inner" style={{ marginTop: 14 }}>
        <div className="mu-panel-title"><h2>آخر الأخطاء والتحذيرات</h2><small>{sys.errors.length}</small></div>
        {sys.errors.length === 0 ? <p className="mu-small-print">لا أخطاء مسجلة — كل شيء نظيف ✅</p> : (
          <ul className="mu-log">{sys.errors.map((e: J) => <li key={e.id}><time>{fmtDate(e.ts)}</time><span>{EVENT_AR[e.type] ?? e.type}</span><small dir="ltr">{e.phone}</small>{e.detail && <small>{e.detail}</small>}</li>)}</ul>
        )}
      </div>
    </>
  );
}

function DevBackups({ toast }: { toast: (m: string) => void }) {
  const [items, reload] = useList("/api/dev/backups");
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try { await post("/api/dev/backups"); toast("أُنشئت نسخة احتياطية كاملة."); void reload(); } catch (e) { toast(errMsg(e)); } finally { setBusy(false); }
  };
  const restore = async (name: string) => {
    if (!confirm(`استعادة "${name}"؟ سيتم استبدال بيانات المنصة الحالية كاملة (البوتات، الشكاوى، الجلسات، الإعدادات).`)) return;
    if (!confirm("تأكيد أخير: هذه العملية لا يمكن التراجع عنها. متابعة؟")) return;
    try { await post(`/api/dev/backups/${encodeURIComponent(name)}/restore`, { confirm: "استعادة" }); toast("تمت الاستعادة."); void reload(); } catch (e) { toast(errMsg(e)); }
  };
  return (
    <div className="mu-panel mu-panel-inner">
      <div className="mu-panel-title"><h2>النسخ الاحتياطية</h2><small>{items.length}</small></div>
      <div className="mu-chat-compose" style={{ marginBottom: 12 }}>
        <button className="mu-btn-primary" type="button" disabled={busy} onClick={() => void create()}>{busy ? "جارٍ النسخ…" : "إنشاء نسخة الآن"}</button>
        <button className="mu-btn-quiet" type="button" onClick={() => void reload()}>تحديث</button>
      </div>
      {items.length === 0 ? <Empty symbol="💾" title="لا نسخ بعد" text="أنشئ أول نسخة احتياطية لبيانات المنصة." /> : (
        <ul className="mu-rows">{items.map((b: J) => (
          <li key={b.name}><span dir="ltr">{b.name}</span><span>{fmtBytes(b.size)}</span><time>{fmtDate(b.ts)}</time>
            <span className="mu-actions-row"><button className="mu-btn-quiet" type="button" onClick={() => void restore(b.name)}>استعادة</button></span></li>))}
        </ul>)}
      <p className="mu-small-print">النسخ تُحفظ كملفات حقيقية في مجلد <code>data/backups/</code>. الاستعادة تتطلب تأكيداً مزدوجاً وتُسجَّل في سجل التدقيق.</p>
    </div>
  );
}

const AUDIT_AR: Record<string, string> = {
  dev_login: "دخول المطور", bot_stop: "إيقاف بوت", bot_start: "تشغيل بوت", bot_delete: "حذف بوت",
  complaint_update: "تحديث شكوى", announcement_create: "إنشاء إعلان", announcement_delete: "حذف إعلان",
  chat_delete: "حذف رسالة شات", chat_mute: "كتم مستخدم", chat_unmute: "فك كتم",
  backup_create: "إنشاء نسخة احتياطية", backup_restore: "استعادة نسخة",
  user_block: "حظر مستخدم", user_unblock: "فك حظر مستخدم",
  sessions_revoke_others: "إنهاء الجلسات الأخرى", password_change: "تغيير كلمة المرور",
};

function DevAudit() {
  const [items, reload] = useList("/api/dev/audit");
  return (
    <div className="mu-panel mu-panel-inner">
      <div className="mu-panel-title"><h2>سجل التدقيق — من/ماذا/متى/النتيجة</h2><button className="mu-btn-quiet" type="button" onClick={() => void reload()}>تحديث</button></div>
      {items.length === 0 ? <Empty symbol="🧾" title="السجل فارغ" text="كل عملية إدارية تُسجَّل هنا تلقائياً." /> : (
        <ul className="mu-rows">{items.map((a: J) => (
          <li key={a.id}><b>{AUDIT_AR[a.action] ?? a.action}</b><span dir="ltr">{a.target || "—"}</span>
            <span className={`mu-chip ${a.result === "ok" ? "st-connected" : "s-new"}`}>{a.result === "ok" ? "نجحت ✅" : "فشلت ✋"}</span>
            <time>{fmtDate(a.ts)}</time>{a.detail && <small>{a.detail}</small>}</li>))}
        </ul>)}
    </div>
  );
}

function DevSettings({ toast }: { toast: (m: string) => void }) {
  const [info, setInfo] = useState<J | null>(null);
  const [cur, setCur] = useState(""); const [nw, setNw] = useState(""); const [nw2, setNw2] = useState("");
  const [err, setErr] = useState("");
  const load = () => get("/api/dev/sessions").then(setInfo).catch(() => {});
  useEffect(() => { void load(); }, []);
  const change = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    if (nw !== nw2) { setErr("كلمتا السر الجديدتان غير متطابقتين."); return; }
    try { await post("/api/dev/password", { current: cur, next: nw }); setCur(""); setNw(""); setNw2(""); toast("غُيّرت كلمة المرور وأُنهيت الجلسات الأخرى."); void load(); } catch (x) { setErr(errMsg(x)); }
  };
  const revoke = async () => {
    if (!confirm("إنهاء كل جلسات لوحة المطور الأخرى (غير جلستك الحالية)؟")) return;
    try { const r = await post("/api/dev/sessions/revoke-others"); toast(`أُنهيت ${r.revoked ?? 0} جلسة.`); void load(); } catch (x) { toast(errMsg(x)); }
  };
  return (
    <>
      <div className="mu-panel mu-panel-inner">
        <div className="mu-panel-title"><h2>🔐 تغيير كلمة مرور لوحة المطور</h2></div>
        <form onSubmit={change}>
          <label className="mu-field-label" htmlFor="mu-cur-pw">كلمة السر الحالية</label>
          <input className="mu-phone-input" id="mu-cur-pw" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.currentTarget.value)} required />
          <label className="mu-field-label" htmlFor="mu-new-pw">كلمة السر الجديدة (8 أحرف على الأقل)</label>
          <input className="mu-phone-input" id="mu-new-pw" type="password" autoComplete="new-password" minLength={8} value={nw} onChange={(e) => setNw(e.currentTarget.value)} required />
          <label className="mu-field-label" htmlFor="mu-new-pw2">تأكيد كلمة السر الجديدة</label>
          <input className="mu-phone-input" id="mu-new-pw2" type="password" autoComplete="new-password" minLength={8} value={nw2} onChange={(e) => setNw2(e.currentTarget.value)} required />
          <Err text={err} />
          <div className="mu-hero-actions" style={{ marginTop: 12 }}>
            <button className="mu-btn-primary" type="submit" disabled={!cur || nw.length < 8 || nw !== nw2}>تغيير كلمة المرور</button>
          </div>
        </form>
        <p className="mu-small-print">تُخزَّن كلمة السر مشفَّرة (scrypt) — تغييرها ينهي كل جلسات لوحة المطور الأخرى فوراً.</p>
      </div>
      <DevAiSettings toast={toast} />
      <div className="mu-panel mu-panel-inner" style={{ marginTop: 14 }}>
        <div className="mu-panel-title"><h2>🧾 الجلسات النشطة</h2><button className="mu-btn-quiet" type="button" onClick={() => void revoke()}>إنهاء الجلسات الأخرى</button></div>
        <ul className="mu-rows">
          <li><b>لوحة المطور (جلساتك + الأخرى)</b><span>{info?.counts?.dev ?? "—"} جلسة</span></li>
          <li><b>لوحات المالكين</b><span>{info?.counts?.owner ?? "—"} جلسة</span></li>
          <li><b>مصدر كلمة المرور</b><span>{info?.passwordSource === "database" ? "قاعدة البيانات (تم التغيير من اللوحة)" : info?.passwordSource === "env" ? "متغير البيئة DEV_PASSWORD_HASH" : "غير مضبوط"}</span></li>
        </ul>
      </div>
    </>
  );
}

const MUSIC_SITE_LABELS: Record<string, string> = { all: "كل المواقع", install: "التنصيب", games: "الألعاب", gacha: "الجاتشا", bank: "البنك", chess: "الشطرنج", manga: "المانجا", hub: "مركز الألعاب", clanwars: "العشائر", panel: "اللوحة", arcade: "الأركيد" };

function DevMusic({ toast }: { toast: (m: string) => void }) {
  const [data, setData] = useState<J | null>(null);
  const [volume, setVolume] = useState(0.25);
  const [maxVolume, setMaxVolume] = useState(1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [previewId, setPreviewId] = useState("");
  const audio = useRef<HTMLAudioElement>(null);
  const load = () => get("/api/dev/music").then((r) => {
    setData(r); setVolume(Number(r.volume ?? 0.25)); setMaxVolume(Number(r.maxVolume ?? 1)); setErr("");
  }).catch((e) => setErr(errMsg(e)));
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tracks = (data?.tracks || []) as J[];
  const refreshPlayer = () => { try { void (window as unknown as { MusashiMusic?: { refresh?: () => Promise<boolean> } }).MusashiMusic?.refresh?.(); } catch { /* المشغل غير محمّل بعد */ } };
  const run = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true); setErr("");
    try { await fn(); await load(); refreshPlayer(); toast(message); }
    catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  };
  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]; event.currentTarget.value = "";
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase();
    const mime = (file.type || "").split(";")[0] || ({ mp3: "audio/mpeg", ogg: "audio/ogg", opus: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav" } as Record<string, string>)[ext || ""] || "";
    if (file.size > 10 * 1024 * 1024) { setErr("حجم المقطع يتجاوز 10 ميغابايت."); return; }
    setBusy(true); setErr("");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || "")); reader.onerror = () => reject(new Error("تعذّرت قراءة الملف.")); reader.readAsDataURL(file);
      });
      const created = await post("/api/dev/music", { name: file.name.replace(/\.[^.]+$/, "").slice(0, 60), mime, data: dataUrl }) as J;
      await load(); refreshPlayer();
      if (created?.track?.id) setPreviewId("");
      toast("أُضيفت الأغنية إلى القائمة وهي مفعّلة الآن ✓ افتح المشغل واضغطها أو زر التالي ⏭.");
    } catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  };
  const preview = async (track: J) => {
    const player = audio.current;
    if (!player) return;
    if (previewId === track.id) { player.pause(); setPreviewId(""); return; }
    setPreviewId(String(track.id)); player.src = track.builtIn ? String(track.url) : `/api/dev/music/${encodeURIComponent(String(track.id))}/audio`; player.load();
    try { await player.play(); } catch { setErr("تعذّر تشغيل المعاينة في المتصفح."); setPreviewId(""); }
  };
  const updateTrack = (track: J, patchValue: J, message = "حُفظ إعداد المقطع.") => run(async () => { await patch(`/api/dev/music/${encodeURIComponent(String(track.id))}`, patchValue); }, message);
  const move = async (track: J, delta: number) => {
    const next = [...tracks]; const i = next.findIndex((x) => x.id === track.id); const j = i + delta;
    if (i < 0 || j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    await run(async () => { await patch("/api/dev/music/order", { ids: next.map((x) => x.id) }); }, "تغيّر ترتيب قائمة الموسيقى.");
  };
  const saveSettings = () => run(async () => { await patch("/api/dev/music/settings", { volume, maxVolume }); }, "حُفظت إعدادات الصوت.");
  return (
    <>
      <div className="mu-panel mu-panel-inner mu-music-admin">
        <div className="mu-panel-title"><div><h2>♫ مكتبة الموسيقى المشتركة</h2><p>قائمة واحدة لكل الصفحات. الرفع = تفعيل فوري، والتشغيل يبدأ بأول ضغطة (سياسة المتصفح).</p></div><span className="mu-music-admin-links"><a className="mu-btn-quiet" href="/music-admin">الصفحة المباشرة</a><button className="mu-btn-quiet" type="button" onClick={() => void load()}>تحديث</button></span></div>
        <div className="mu-music-settings">
          <label>الصوت الافتراضي <b>{Math.round(volume * 100)}%</b><input type="range" min="0" max="1" step="0.01" value={volume} onChange={(e) => setVolume(Number(e.currentTarget.value))} /></label>
          <label>أعلى صوت للمستخدم <b>{Math.round(maxVolume * 100)}%</b><input type="range" min="0" max="1" step="0.01" value={maxVolume} onChange={(e) => setMaxVolume(Number(e.currentTarget.value))} /></label>
          <button className="mu-btn-primary" type="button" disabled={busy || volume > maxVolume} onClick={() => void saveSettings()}>حفظ الإعدادات</button>
        </div>
        {volume > maxVolume && <p className="mu-form-error">الصوت الافتراضي لا يمكن أن يتجاوز الحد الأقصى.</p>}
        <label className="mu-btn-primary mu-music-upload">{busy ? "جارٍ الرفع…" : "＋ رفع أغنية جديدة"}<input type="file" accept=".mp3,.ogg,.opus,.m4a,.aac,.wav,audio/*" onChange={(e) => void upload(e)} disabled={busy} /></label>
        <p className="mu-small-print">MP3 / OGG / OPUS / M4A / AAC / WAV · حتى 10 ميغابايت. يُرفع المقطع مفعّلًا في كل المواقع فورًا — عطّله بالزر إن أردت. المتصفح يمنع الصوت التلقائي: يبدأ بأول ضغطة ▶ أو أي ضغطة في الصفحة.</p>
        <Err text={err} />
        <div className="mu-music-track-list">
          {tracks.map((track, index) => (
            <article className={`mu-music-track${previewId === track.id ? " playing" : ""}`} key={String(track.id)}>
              <div className="mu-music-track-head"><div className="mu-music-track-title"><span className="mu-music-track-num">{index + 1}</span><div><b>{String(track.name || "مقطع بلا اسم")}</b><small>{track.builtIn ? "أغنية أساسية" : `${Math.ceil(Number(track.size || 0) / 1024)} كيلوبايت`}{track.missing ? " · الملف مفقود من الخادم" : ""} · {track.builtIn || track.enabled ? "مفعّلة في المشغل" : "متوقفة"}</small></div></div>
                <div className="mu-music-track-actions">
                  <button className="mu-btn-quiet" type="button" aria-label={`معاينة ${track.name}`} onClick={() => void preview(track)}>{previewId === track.id ? "⏸ إيقاف" : "▶ تشغيل"}</button>
                  <button className="mu-btn-quiet" type="button" aria-label={`تحريك ${track.name} للأعلى`} disabled={index === 0 || busy} onClick={() => void move(track, -1)}>↑</button><button className="mu-btn-quiet" type="button" aria-label={`تحريك ${track.name} للأسفل`} disabled={index === tracks.length - 1 || busy} onClick={() => void move(track, 1)}>↓</button>
                  {!track.builtIn && <><button className={`mu-music-enable ${track.enabled ? "on" : ""}`} type="button" role="switch" aria-checked={Boolean(track.enabled)} aria-label={`${track.enabled ? "تعطيل" : "تفعيل"} ${track.name}`} disabled={busy} onClick={() => void updateTrack(track, { enabled: !track.enabled }, track.enabled ? "عُطّل المقطع." : "فُعّل المقطع.")}>{track.enabled ? "مفعّل ✓ — اضغط للتعطيل" : "▶ اضغط للتفعيل"}</button>
                    <button className="mu-btn-quiet danger" type="button" aria-label={`حذف ${track.name}`} disabled={busy} onClick={() => { if (confirm(`حذف مقطع «${track.name}»؟`)) void run(async () => { await del(`/api/dev/music/${encodeURIComponent(String(track.id))}`); }, "حُذف المقطع."); }}>حذف</button></>}
                </div>
              </div>
              {!track.builtIn && <div className="mu-music-sites"><span>يظهر في:</span>{Object.entries(MUSIC_SITE_LABELS).map(([site, label]) => {
                const checked = (track.sites as string[] || ["all"]).includes(site);
                return <label key={site}><input type="checkbox" checked={checked} disabled={busy} onChange={(e) => {
                  let sites = [...((track.sites as string[]) || ["all"])];
                  if (site === "all" && e.currentTarget.checked) sites = ["all"];
                  else { sites = sites.filter((x) => x !== "all"); if (e.currentTarget.checked) sites.push(site); else sites = sites.filter((x) => x !== site); }
                  if (!sites.length) sites = ["install"];
                  void updateTrack(track, { sites });
                }} />{label}</label>;
              })}</div>}
            </article>
          ))}
          {!tracks.length && <Empty symbol="♫" title="لا توجد مقاطع" text="ارفع أول مقطع صوتي للبدء." />}
        </div>
        <audio ref={audio} preload="none" onEnded={() => setPreviewId("")} onError={() => { if (previewId) setErr("تعذّرت قراءة ملف المعاينة."); setPreviewId(""); }} />
      </div>
    </>
  );
}

/* ━━━━━━━━━━━━━━━━ جروبات البوت — إدارة جروبات واتساب من اللوحة ━━━━━━━━━━━━━━━━ */

type GrpItem = {
  id: string; name: string; size: number; botAdmin: boolean;
  createdAt: number | null; active: boolean; lastActivity: number | null;
  picUrl: string | null; features: Record<string, boolean>;
};
type GrpCat = { key: string; label: string; section: string; defaultEnabled: boolean };

const GRP_PER_PAGE = 10;

function GrpSwitch({ on, disabled, onClick, label }: { on: boolean; disabled?: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
      className={`mu-grp-switch ${on ? "on" : ""}`} onClick={onClick}>
      <span className="mu-grp-knob" />
    </button>
  );
}

function DevGroups({ toast }: { toast: (m: string) => void }) {
  const [bots] = useList("/api/dev/bots");
  return <GroupsManager toast={toast} bots={bots} />;
}

/* صفحة «جروباتي» — نفس إدارة الجروبات لكن لصاحب البوت: بوتك أنت فقط وجلستك أنت فقط */
export function OwnerGroupsPage({ owner, goTo, toast, embedded = false }: Common & { embedded?: boolean }) {
  const authed = Boolean(owner.me?.authenticated);
  return (
    <section className={embedded ? "mu-dashboard-groups" : "mu-page"}>
      {!embedded && <Head eyebrow="إدارة المجموعات" title="جروباتي" text="شغّل البوت أو أوقفه في مجموعاتك، واضبط ميزات كل مجموعة على حدة."
        aside={authed ? <button className="mu-btn-quiet" type="button" onClick={() => void owner.logout()}>تسجيل الخروج</button> : undefined} />}
      {owner.loading ? <PageSkeleton rows={2} />
        : !authed ? <LoginFlow owner={owner} goTo={goTo} />
        : <GroupsManager toast={toast} fixedBase="/api/owner" />}
    </section>
  );
}

function GroupsManager({ toast, bots = null, fixedBase = "" }: { toast: (m: string) => void; bots?: J[] | null; fixedBase?: string }) {
  const [botId, setBotId] = useState("");
  const [items, setItems] = useState<GrpItem[]>([]);
  const [catalog, setCatalog] = useState<GrpCat[]>([]);
  const [q, setQ] = useState("");
  const [fl, setFl] = useState<"all" | "on" | "off" | "admin" | "pic">("all");
  const [fq, setFq] = useState(""); const [ff, setFf] = useState<"all" | "on" | "off">("all");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);

  useEffect(() => { if (bots && !botId && bots.length) setBotId(bots[0].id); }, [bots]); // eslint-disable-line react-hooks/exhaustive-deps

  const base = fixedBase || `/api/dev/bots/${botId}`;
  const load = () => {
    if (!fixedBase && !botId) return;
    setBusy(true);
    get(`${base}/groups`)
      .then((r) => { setItems(r.items || []); setCatalog(r.catalog || []); setLoadedOnce(true); setPage(0); })
      .catch((e) => toast(errMsg(e)))
      .finally(() => setBusy(false));
  };
  useEffect(() => { void load(); }, [botId]); // eslint-disable-line react-hooks/exhaustive-deps

  const patchItem = (jid: string, patch: Partial<GrpItem>) =>
    setItems((prev) => prev.map((g) => (g.id === jid ? { ...g, ...patch } : g)));

  const toggleState = async (g: GrpItem) => {
    patchItem(g.id, { active: !g.active });
    try { await post(`${base}/groups/state`, { jid: g.id, enabled: !g.active }); toast(!g.active ? "▶️ تم تشغيل البوت في الجروب." : "⏸️ تم إيقاف البوت في الجروب."); }
    catch (e) { patchItem(g.id, { active: g.active }); toast(errMsg(e)); }
  };

  const toggleFeature = async (g: GrpItem, key: string, label: string) => {
    const cur = Boolean(g.features?.[key]);
    patchItem(g.id, { features: { ...g.features, [key]: !cur } });
    try { await post(`${base}/groups/feature`, { jid: g.id, key, enabled: !cur }); toast(!cur ? `✅ ${label}: مفعّلة` : `⛔ ${label}: معطّلة`); }
    catch (e) { patchItem(g.id, { features: { ...g.features, [key]: cur } }); toast(errMsg(e)); }
  };

  const all = async (enabled: boolean) => {
    if (!confirm(enabled ? "تشغيل البوت في جميع الجروبات؟" : "إيقاف البوت في جميع الجروبات؟ سيتوقف عن الرد في كل مكان حتى إعادة التفعيل.")) return;
    setBusy(true);
    try { const r = await post(`${base}/groups/state-all`, { enabled }); toast(`تم: ${r.updated} جروب، فشل: ${r.failed}`); void load(); }
    catch (e) { toast(errMsg(e)); } finally { setBusy(false); }
  };

  const shown = items
    .filter((g) => fl === "all" || (fl === "on" ? g.active : fl === "off" ? !g.active : fl === "admin" ? g.botAdmin : Boolean(g.picUrl)))
    .filter((g) => !q.trim() || g.name.includes(q.trim()) || g.id.includes(q.trim()));
  const pages = Math.max(1, Math.ceil(shown.length / GRP_PER_PAGE));
  const cur = Math.min(page, pages - 1);
  const pageItems = shown.slice(cur * GRP_PER_PAGE, cur * GRP_PER_PAGE + GRP_PER_PAGE);
  const featureCats = catalog.filter((f) => f.key !== "group_active");

  return (
    <div className="mu-panel mu-panel-inner">
      <div className="mu-panel-title"><h2>👥 جروبات البوت</h2><small>{shown.length} جروب</small></div>

      <div className="mu-chat-compose" style={{ marginBottom: 12 }}>
        {bots && (
          <select className="mu-mini-select" value={botId} onChange={(e) => setBotId(e.currentTarget.value)} aria-label="اختيار البوت">
            {bots.length === 0 && <option value="">لا بوتات منصّبة</option>}
            {bots.map((b: J) => <option key={b.id} value={b.id}>{b.phone} · {STATE_LABEL[b.state] ?? b.state}</option>)}
          </select>
        )}
        <input className="mu-phone-input" placeholder="ابحث باسم الجروب…" value={q} onChange={(e) => { setQ(e.currentTarget.value); setPage(0); }} />
        <select className="mu-mini-select" value={fl} onChange={(e) => { setFl(e.currentTarget.value as typeof fl); setPage(0); }} aria-label="تصفية">
          <option value="all">الكل</option>
          <option value="on">النشطة</option>
          <option value="off">المتوقفة</option><option value="admin">بها البوت أدمن</option><option value="pic">بها صورة</option>
        </select>
        <button className="mu-btn-quiet" type="button" disabled={busy || (!fixedBase && !botId)} onClick={() => void load()}>🔄 تحديث</button>
      </div>

      <div className="mu-actions-row" style={{ marginBottom: 12 }}>
        <button className="mu-btn-quiet" type="button" disabled={busy || !items.length} onClick={() => void all(true)}>▶️ تشغيل الكل</button>
        <button className="mu-btn-quiet danger" type="button" disabled={busy || !items.length} onClick={() => void all(false)}>⏸️ إيقاف الكل</button>
        <span className="mu-small-print">الإيقاف لا يُخرج البوت من الجروب — يوقف الرد والتفاعل فقط.</span>
      </div>

      {!fixedBase && !botId ? <Empty symbol="👥" title="لا توجد بوتات منصّبة" text="نصّب بوتاً أولاً لتظهر مجموعاته هنا." /> :
        busy && !loadedOnce ? <PageSkeleton rows={3} /> :
        loadedOnce && pageItems.length === 0 ? <Empty symbol="∘" title="لا جروبات" text={items.length === 0 ? "البوت ليس في أي جروب، أو غير متصل حاليًا." : "لا نتائج مطابقة للبحث/التصفية."} /> : (
          <div className="mu-grp-list">
            {pageItems.map((g) => (
              <article key={g.id} className={`mu-grp-card ${g.active ? "" : "off"}`}>
                <div className="mu-grp-head">
                  {g.picUrl ? <img className="mu-grp-avatar" src={g.picUrl} alt="" loading="lazy" /> : <span className="mu-grp-avatar ph" aria-hidden="true">{(g.name || "؟").slice(0, 1)}</span>}
                  <div className="mu-grp-meta">
                    <b className="mu-grp-name">{g.name}</b>
                    <span className="mu-grp-sub">
                      👥 {g.size} عضو · {g.botAdmin ? <span className="mu-chip st-connected">البوت مشرف</span> : <span className="mu-chip">ليس مشرفًا</span>}
                    </span>
                    <span className="mu-grp-sub">انضم/{g.createdAt ? `أُنشئ: ${fmtDate(g.createdAt)}` : "—"} · آخر نشاط: {g.lastActivity ? fmtDate(g.lastActivity) : "—"}</span>
                  </div>
                  <div className="mu-grp-actions">
                    <GrpSwitch on={g.active} disabled={busy} label={g.active ? "إيقاف البوت في الجروب" : "تشغيل البوت في الجروب"} onClick={() => void toggleState(g)} />
                    <span className={`mu-grp-state ${g.active ? "on" : ""}`}>{g.active ? "يعمل" : "متوقف"}</span>
                  </div>
                </div>
                <button className="mu-grp-more" type="button" onClick={() => setOpen(open === g.id ? null : g.id)}>
                  {open === g.id ? "▲ إخفاء الميزات" : `▼ ميزات هذا الجروب (${featureCats.length})`}
                </button>
                {open === g.id && (
                  <div className="mu-grp-feats">
                    <div className="mu-chat-compose" style={{ marginBottom: 10 }}>
                      <input className="mu-phone-input" placeholder="ابحث في التفعيلات…" value={fq} onChange={(e) => setFq(e.currentTarget.value)} />
                      <select className="mu-mini-select" value={ff} onChange={(e) => setFf(e.currentTarget.value as typeof ff)} aria-label="تصفية التفعيلات">
                        <option value="all">الكل</option><option value="on">مفعّل</option><option value="off">معطّل</option>
                      </select>
                      <span className="mu-small-print">{featureCats.filter((f) => g.features?.[f.key]).length}/{featureCats.length} مفعّل</span>
                    </div>
                    {featureCats.filter((f) => (!fq.trim() || f.label.includes(fq.trim())) && (ff === "all" || (ff === "on" ? g.features?.[f.key] : !g.features?.[f.key]))).map((f) => (
                      <label key={f.key} className="mu-grp-feat">
                        <span className="mu-grp-feat-label"><b>{f.label}</b><small>{f.section}</small></span>
                        <GrpSwitch on={Boolean(g.features?.[f.key])} disabled={busy} label={f.label} onClick={() => void toggleFeature(g, f.key, f.label)} />
                      </label>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}

      {pages > 1 && (
        <div className="mu-grp-pager">
          <button className="mu-btn-quiet" type="button" disabled={cur === 0} onClick={() => setPage(cur - 1)}>السابق</button>
          <span>صفحة {cur + 1} من {pages}</span>
          <button className="mu-btn-quiet" type="button" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>التالي</button>
        </div>
      )}
    </div>
  );
}


/* ───────────── ستوري المجموعات ───────────── */
const STORY_BG = ["#7f1d1d", "#14532d", "#1e3a8a", "#581c87", "#111827", "#92400e"];
function StoryCreator({ toast }: { toast: (m: string) => void }) {
  const [groups, setGroups] = useState<GrpItem[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [bg, setBg] = useState(STORY_BG[0]);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { get("/api/owner/groups").then((r) => setGroups(r.items || [])).catch((e) => toast(errMsg(e))); }, []); // eslint-disable-line
  const limitMb = !file ? 0 : file.type.startsWith("image/") ? 8 : file.type.startsWith("video/") ? 20 : 10;
  const tooBig = Boolean(file && file.size > limitMb * 1024 * 1024);
  const publish = async () => {
    if (!sel.length) return toast("اختر مجموعة واحدة على الأقل.");
    if (!text.trim() && !file) return toast("اكتب نصاً أو ارفع وسائط أولاً.");
    if (tooBig) return toast(`الملف أكبر من ${limitMb}MB.`);
    if (!confirm(`نشر الستوري على حالة بوتك لأعضاء ${sel.length} مجموعة؟`)) return;
    setBusy(true);
    try {
      let mediaBase64: string | undefined;
      if (file) mediaBase64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(file); });
      const out = await post("/api/owner/story", { text: text.trim(), background: bg, groupJids: sel, mediaBase64, mime: file?.type }, 60_000);
      toast(`✅ نُشر الستوري لـ ${out.recipients} مستلم في ${out.groups} مجموعة.`);
      setText(""); setFile(null);
    } catch (e) { toast(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="mu-panel mu-panel-inner">
      <div className="mu-panel-title"><h2>🌙 ستوري جروبات بوتي</h2><small>نشر حالة لأعضاء مجموعات مختارة</small></div>
      <div className="mu-story-preview" style={{ background: bg }}><p>{text.trim() || "معاينة الستوري النصي…"}</p>{file && <small>{file.name} · {(file.size / 1048576).toFixed(1)}MB</small>}</div>
      <textarea className="mu-phone-input" style={{ width: "100%", minHeight: 90, marginTop: 12 }} maxLength={1500} placeholder="نص الستوري (حتى 1500 حرف)…" value={text} onChange={(e) => setText(e.currentTarget.value)} />
      <div className="mu-actions-row" style={{ margin: "10px 0" }}>
        {STORY_BG.map((c) => <button key={c} type="button" aria-label={`خلفية ${c}`} className="mu-story-swatch" style={{ background: c, outline: bg === c ? "2px solid var(--ink)" : "none" }} onClick={() => setBg(c)} />)}
        <span className="mu-small-print">{text.length}/1500</span>
      </div>
      <label className="mu-small-print">وسائط اختيارية: صورة حتى 8MB · صوت 10MB · فيديو 20MB
        <input type="file" accept="image/*,video/mp4,video/quicktime,audio/*" style={{ display: "block", marginTop: 6 }} onChange={(e) => setFile(e.currentTarget.files?.[0] || null)} />
      </label>
      {tooBig && <div className="mu-form-error" role="alert">الملف أكبر من الحد ({limitMb}MB).</div>}
      <h3 style={{ margin: "16px 0 8px" }}>اختر المجموعات ({sel.length})</h3>
      {groups.length === 0 ? <Empty symbol="👥" title="لا مجموعات" text="تأكد أن البوت متصل وفي مجموعات." /> :
        <div className="mu-grp-list">{groups.map((g) => (
          <label key={g.id} className="mu-grp-feat">
            <span className="mu-grp-feat-label"><b>{g.name}</b><small>{g.size} عضو{g.botAdmin ? " · البوت أدمن" : ""}</small></span>
            <input type="checkbox" checked={sel.includes(g.id)} onChange={(e) => setSel(e.currentTarget.checked ? [...sel, g.id].slice(0, 20) : sel.filter((x) => x !== g.id))} />
          </label>))}</div>}
      <button className="mu-btn-primary" type="button" disabled={busy || tooBig || !sel.length || (!text.trim() && !file)} onClick={() => void publish()} style={{ marginTop: 14 }}>{busy ? "جارٍ النشر…" : "نشر الستوري"}</button>
    </div>
  );
}

/* ───────────── المساعد موساشي ───────────── */
export function AssistantPage({ owner, goTo, toast }: Common) {
  const [status, setStatus] = useState<J | null>(null);
  const [msgs, setMsgs] = useState<{ role: string; content: string }[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const authed = Boolean(owner.me?.authenticated);
  const loadStatus = () => { setErr(""); get("/api/ai/status").then(setStatus).catch((e) => setErr(errMsg(e))); };
  useEffect(() => { if (authed) loadStatus(); }, [authed]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim(); if (!t || busy) return;
    const history = [...msgs, { role: "user", content: t }];
    setMsgs(history); setText(""); setBusy(true); setErr("");
    try {
      const r = await post("/api/ai/chat", { messages: history });
      setMsgs([...history, { role: "assistant", content: r.reply }]);
    } catch (x) { setErr(errMsg(x)); }
    finally { setBusy(false); }
  };
  if (!authed) return (
    <section className="mu-page">
      <Head eyebrow="ذكاء اصطناعي" title="المساعد موساشي" text="اسأل المساعد موساشي عن الإعدادات والأوامر وحل المشاكل." />
      <div className="mu-panel mu-panel-inner"><Empty symbol="🤖" title="تحتاج الدخول أولاً" text="المساعد موساشي متاح لأصحاب البوتات بعد دخول لوحة التحكم، حتى لا تُستهلك حصة المساعد من الزوار." />
        <div className="mu-actions-row" style={{ justifyContent: "center" }}><button className="mu-btn-primary" type="button" onClick={() => goTo("dashboard")}>دخول اللوحة</button></div></div>
    </section>
  );
  return (
    <section className="mu-page">
      <Head eyebrow="ذكاء اصطناعي" title="المساعد موساشي" text="محادثة مباشرة مع المساعد موساشي داخل خادم البوت." />
      {status && !status.configured && (
        <div className="mu-error-box" role="alert">
          المساعد موساشي غير مهيأ بعد: أضف مفتاح المساعد في ملف البيئة (.env) كما هو موثّق في .env.example، ثم أعد تشغيل البوت.
        </div>
      )}
      {status?.configured && <p className="mu-small-print">✅ المساعد موساشي جاهز</p>}
      <div className="mu-panel mu-panel-inner">
        <div className="mu-ai-log" role="log" aria-live="polite">
          {msgs.length === 0 && <Empty symbol="🤖" title="ابدأ المحادثة" text="مثال: كيف أفعّل حماية المجموعة؟ أو اشرح لي أمر الشطرنج." />}
          {msgs.map((m, i) => <div key={i} className={`mu-ai-msg ${m.role}`}>{m.content}</div>)}
          {busy && <div className="mu-ai-msg assistant">جارٍ التفكير…</div>}
        </div>
        <Err text={err} />
        <form className="mu-ai-form" onSubmit={send}>
          <textarea value={text} maxLength={4000} onChange={(e) => setText(e.currentTarget.value)} placeholder="اكتب سؤالك للمساعد موساشي…" aria-label="رسالة للمساعد موساشي"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
          <button className="mu-btn-primary" type="submit" disabled={busy || !text.trim()}>{busy ? "جارٍ الإرسال…" : "إرسال"}</button>
        </form>
        {msgs.length > 0 && <button className="mu-btn-quiet" type="button" onClick={() => { setMsgs([]); toast("بدأت محادثة جديدة."); }}>محادثة جديدة</button>}
      </div>
    </section>
  );
}

function DevAiSettings({ toast }: { toast: (m: string) => void }) {
  const [st, setSt] = useState<J | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => get("/api/ai/status").then(setSt).catch((e) => setErr(errMsg(e)));
  useEffect(() => { void load(); }, []);
  if (!st) return <div className="mu-panel mu-panel-inner" style={{ marginTop: 14 }}><h2>🤖 المساعد موساشي</h2><Err text={err || "جارٍ التحميل…"} /></div>;
  const save = async (patchBody: J) => {
    setBusy(true); setErr("");
    try { setSt(await patch("/api/dev/ai-settings", patchBody)); toast("حُفظت إعدادات المساعد موساشي وتبقى بعد إعادة التشغيل."); }
    catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  const test = async () => {
    setBusy(true); setErr("");
    try { const r = await post("/api/ai/test"); toast(`المساعد موساشي يعمل — «${r.reply}»`); }
    catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <div className="mu-panel mu-panel-inner" style={{ marginTop: 14 }}>
      <div className="mu-panel-title"><h2>🤖 المساعد موساشي</h2><button className="mu-btn-secondary" type="button" disabled={busy} onClick={() => void test()}>اختبار الاتصال</button></div>
      <p className="mu-small-print">مفتاح المساعد يُقرأ من ملف البيئة (.env) فقط ولا يُعرض هنا. الحالة: {st.configured ? "✅ مهيأ" : "⚠️ غير مهيأ — أضف المفتاح كما في .env.example ثم أعد تشغيل البوت"}</p>
      <label className="mu-field-label" htmlFor="mu-ai-temp">الحرارة (الإبداع): {st.settings.temperature}</label>
      <input id="mu-ai-temp" type="range" min="0" max="2" step="0.1" defaultValue={st.settings.temperature}
        onChange={(e) => void save({ temperature: Number(e.currentTarget.value) })} />
      <label className="mu-field-label" htmlFor="mu-ai-system">تعليمات المساعد موساشي</label>
      <textarea id="mu-ai-system" className="mu-phone-input" rows={3} defaultValue={st.settings.systemPrompt}
        onBlur={(e) => { if (e.currentTarget.value !== st.settings.systemPrompt) void save({ systemPrompt: e.currentTarget.value }); }} />
      <Err text={err} />
    </div>
  );
}

/* ───────────── شريط الحالة + الأكثر تفاعلاً + تحميلات + قانوني + إضافات الرئيسية ───────────── */

export function StatusBar() {
  const [s, setS] = useState<J | null>(null);
  const [clock, setClock] = useState("");
  useEffect(() => {
    const load = () => get("/api/stats").then(setS).catch(() => setS(null));
    load(); const a = setInterval(load, 30_000);
    const tick = () => setClock(new Date().toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    tick(); const b = setInterval(tick, 1_000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);
  return (
    <div className="mu-statusbar" role="status" aria-label="حالة الخادم">
      <span>{s ? "🟢 الخادم يعمل" : "⚪ جارٍ فحص الخادم…"}</span>
      <span>متصل {s?.active ?? "—"} / سعة {s?.total ?? "—"}</span>
      <span>مجموعات {s?.groups ?? "—"}</span>
      <span dir="ltr">{clock}</span>
    </div>
  );
}

export function LeaderboardPage() {
  const [items, setItems] = useState<J[]>([]);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const load = () => { setErr(""); get("/api/leaderboard").then((r) => setItems(r.items || [])).catch((e) => setErr(errMsg(e))); };
  useEffect(load, []);
  const shown = items.filter((i) => !q || String(i.name).includes(q) || String(i.phone).includes(q));
  return (
    <section className="mu-page">
      <Head eyebrow="الأكثر تفاعلاً" title="لوحة الصدارة" text="بوتات موساشي الفرعية مرتبة بعدد الرسائل. الأسماء والأرقام مقنّعة افتراضيًا حفاظًا على الخصوصية." aside={<button className="mu-btn-secondary" type="button" onClick={load}>تحديث</button>} />
      <input className="mu-phone-input" placeholder="ابحث بالاسم أو الرقم المقنّع…" value={q} onChange={(e) => setQ(e.currentTarget.value)} aria-label="بحث في لوحة الصدارة" />
      <Err text={err} />
      {shown.length === 0 ? <Empty symbol="🏆" title="لا بيانات بعد" text="ستظهر هنا البوتات الأكثر تفاعلاً بعد بدء نشاطها." /> : (
        <div className="mu-panel mu-panel-inner" style={{ marginTop: 14 }}>
          {shown.map((i) => (
            <div className="mu-leader-row" key={i.rank}>
              <strong>#{i.rank}</strong><span>{i.name}</span><span dir="ltr">{i.phone}</span>
              <span>{i.connected ? "🟢 متصل" : "⚪ منفصل"}</span><strong>{i.messages} رسالة</strong>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function DownloadsPage({ goTo }: Common) {
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState("");
  return (
    <section className="mu-page">
      <Head eyebrow="التحميلات" title="تحميل الوسائط" text="التحميل من الروابط يعمل داخل واتساب عبر أوامر البوت، وليس من هذا الموقع مباشرة." />
      <div className="mu-panel mu-panel-inner">
        <label className="mu-field-label" htmlFor="mu-dl-url">رابط الوسائط</label>
        <div className="mu-phone-wrap">
          <input className="mu-phone-input" id="mu-dl-url" dir="ltr" placeholder="https://…" value={url} onChange={(e) => setUrl(e.currentTarget.value)} />
          <button className="mu-btn-primary" type="button" onClick={() => setMsg(url.trim() ? "التحميل المباشر من الموقع غير مهيأ حاليًا — انسخ الرابط وأرسله للبوت في واتساب مع أمر التحميل المناسب من فهرس الأوامر، وسيصلك الملف هناك. لا نحمّل محتوى محميًا بحقوق نشر." : "أدخل رابطًا أولًا.")}>جلب</button>
        </div>
        {msg && <div className="mu-inline-alert" style={{ marginTop: 12 }}>{msg}</div>}
        <div className="mu-actions-row" style={{ marginTop: 12 }}>
          <button className="mu-btn-secondary" type="button" onClick={() => goTo("commands")}>فهرس أوامر التحميل</button>
        </div>
      </div>
    </section>
  );
}

export function LegalPage() {
  return (
    <section className="mu-page">
      <Head eyebrow="الخصوصية والشروط" title="الخصوصية والمخاطر" text="بصدق وبدون وعود كاذبة." />
      <div className="mu-panel mu-panel-inner mu-legal">
        <h2>الخصوصية</h2>
        <p>نحفظ رقمك وحالة ربط بوتك لتشغيل الخدمة وإدارة لوحتك. لا نبيع بياناتك. لوحة الصدارة تُظهر أسماء وأرقامًا مقنّعة افتراضيًا، ولا يظهر اسمك إلا إذا فعّلت ذلك بنفسك. جلسة واتساب تبقى على خادم البوت ولا تُشارك مع أي طرف.</p>
        <h2>الشروط</h2>
        <p>الخدمة «كما هي» دون ضمان استمرارية. أنت مسؤول عن استخدام بوتك بما يوافق قوانين بلدك وشروط واتساب. يُمنع الإزعاج (سبام) والمحتوى المخالف، ويحق للمطور إيقاف أي بوت مخالف.</p>
        <h2>مخاطر واتساب</h2>
        <p>هذا البوت يستخدم اتصالًا غير رسمي بواتساب. قد يقيّد واتساب رقمك أو يحظره مؤقتًا أو دائمًا، خصوصًا مع الإرسال الجماعي أو الشكاوى. لا نعدك بعدم الحظر أبدًا. ننصح برقم ثانوي لا تعتمد عليه في أعمالك الأساسية، وبإرسال معتدل يحترم الأعضاء.</p>
        <p>يُدار هذا المشروع من اليمن.</p>
      </div>
    </section>
  );
}

export function HomeExtras({ goTo }: { goTo: (id: string) => void }) {
  const features = [
    ["🎮", "ألعاب داخل واتساب", "دومينو و20 لعبة HTML تفتح داخل المحادثة، إضافة لألعاب الأزرار والاستطلاعات."],
    ["🛡️", "حماية المجموعات", "ترحيب، منع روابط وإزعاج، وإعدادات لكل مجموعة من لوحة التحكم."],
    ["💰", "بنك المون", "عملة داخلية وحسابات وتحويلات وألعاب ربح بين الأعضاء."],
    ["🤖", "المساعد موساشي", "ذكاء اصطناعي يرد ويساعد داخل المحادثة."],
    ["📥", "تحميلات ووسائط", "أوامر تحميل وملصقات وصوتيات من داخل واتساب."],
    ["🎛️", "لوحة تحكمك", "اسم وصورة بوتك، تفعيل الأقسام، مجموعاتك وإحصائياتك."],
  ];
  const faq: [string, string][] = [
    ["هل أحتاج رقمًا جديدًا؟", "لا، تربط رقم واتساب الحالي كجهاز مرتبط، لكن ننصح برقم ثانوي بسبب مخاطر الحظر الموضحة في صفحة الخصوصية والمخاطر."],
    ["كم يستغرق الربط؟", "دقيقة تقريبًا: أدخل رقمك، خذ رمز الإقران، وأدخله في واتساب ← الأجهزة المرتبطة."],
    ["انفصل بوتي، ماذا أفعل؟", "أعد التنصيب من هذه الصفحة بنفس الرقم؛ بياناتك وإعداداتك محفوظة."],
    ["هل الخدمة مجانية؟", "نعم ضمن السعة المتاحة الظاهرة في عدّادات الصفحة."],
  ];
  return (
    <>
      <div className="mu-panel mu-panel-inner" style={{ marginTop: 15 }}>
        <div className="mu-panel-title"><h2><span className="mu-section-icon">💬</span> كيف يبدو داخل واتساب؟</h2><small>محاكاة توضيحية</small></div>
        <div className="mu-chat-sim" aria-label="محاكاة محادثة">
          <div className="mu-chat-msg me">.العاب</div>
          <div className="mu-chat-msg bot">🎮 ألعاب موساشي: .دومينو · .اكس_او · .الثعبان · .لعبة_2048 … اكتب أمر اللعبة وستفتح داخل المحادثة.</div>
          <div className="mu-chat-msg me">.بينق</div>
          <div className="mu-chat-msg bot">🏓 بونق! البوت متصل ويعمل.</div>
        </div>
      </div>
      <div className="mu-grid-3" style={{ marginTop: 15 }}>
        {features.map(([icon, title, text]) => (
          <div className="mu-panel mu-panel-inner" key={title}><h3>{icon} {title}</h3><p>{text}</p></div>
        ))}
      </div>
      <div className="mu-panel mu-panel-inner" style={{ marginTop: 15 }}>
        <div className="mu-panel-title"><h2><span className="mu-section-icon">🧭</span> بعد الربط: 3 خطوات</h2></div>
        <div className="mu-step-list">
          <div className="mu-step"><span className="mu-step-index">1</span><span>جرّب في محادثتك مع نفسك: اكتب <b>.العاب</b> ثم <b>.دومينو</b>.</span></div>
          <div className="mu-step"><span className="mu-step-index">2</span><span>أضف رقم البوت لمجموعتك وارفعه مشرفًا لتفعيل الحماية والترحيب.</span></div>
          <div className="mu-step"><span className="mu-step-index">3</span><span>خصّص بوتي من لوحة التحكم: الاسم والصورة والأقسام والمجموعات.</span></div>
        </div>
        <div className="mu-actions-row" style={{ marginTop: 12 }}>
          <button className="mu-btn-secondary" type="button" onClick={() => goTo("commands")}>فهرس الأوامر</button>
          <button className="mu-btn-secondary" type="button" onClick={() => goTo("channel")}>قناة البوت والتواصل</button>
          <button className="mu-btn-secondary" type="button" onClick={() => goTo("assistant")}>شات دعم المساعد موساشي</button>
        </div>
      </div>
      <div className="mu-panel mu-panel-inner" style={{ marginTop: 15 }}>
        <div className="mu-panel-title"><h2><span className="mu-section-icon">❓</span> أسئلة شائعة</h2></div>
        {faq.map(([q, a]) => (
          <details className="mu-faq" key={q}><summary>{q}</summary><p>{a}</p></details>
        ))}
      </div>
    </>
  );
}
