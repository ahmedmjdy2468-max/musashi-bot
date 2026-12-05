import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import "./musashi.css";
import { useOwner } from "./useOwner";
import { ConnectPanel, SiteStats, installSteps, DashboardPage, CommandsPage, GroupChatPage, ComplaintsPage, DevChatPage, ChannelPage, DevConsolePage } from "./pages";

type Destination =
  | "install"
  | "dashboard"
  | "groups"
  | "commands"
  | "group"
  | "complaints"
  | "developer"
  | "channel"
  | "customize"
  | "devConsole";

type Palette = {
  id: string;
  label: string;
  color: string;
  wash: string;
};

const destinations: { id: Destination; icon: string; label: string }[] = [
  { id: "install", icon: "🤖", label: "تنصيب البوت" },
  { id: "dashboard", icon: "🎛", label: "لوحة التحكم" },
  { id: "commands", icon: "📜", label: "الأوامر" },
  { id: "group", icon: "💬", label: "الشات الجماعي" },
  { id: "complaints", icon: "📮", label: "الشكاوى" },
  { id: "developer", icon: "👨‍💻", label: "محادثة المطور" },
  { id: "channel", icon: "📢", label: "قناة البوت" },
  { id: "customize", icon: "🎨", label: "تخصيص الموقع" },
  { id: "devConsole", icon: "🔐", label: "لوحة المطور" },
];

type DashboardTab = "overview" | "groups";
type RouteState = { destination: Destination; dashboardTab: DashboardTab };
const destinationIds = new Set<Destination>(destinations.map((item) => item.id));

function readRoute(): RouteState {
  const route = window.location.hash.replace(/^#\/?/, "");
  if (route === "groups" || route === "dashboard/groups") return { destination: "dashboard", dashboardTab: "groups" };
  if (destinationIds.has(route as Destination)) return { destination: route as Destination, dashboardTab: "overview" };
  return { destination: "install", dashboardTab: "overview" };
}

function routeKey(route: RouteState) {
  return route.destination === "dashboard" && route.dashboardTab === "groups" ? "dashboard/groups" : route.destination;
}

const palettes: Palette[] = [
  { id: "scarlet", label: "قرمز الساموراي", color: "#ef8090", wash: "#7a3543" },
  { id: "wisteria", label: "ويستيريا", color: "#c5a0ff", wash: "#553c75" },
  { id: "amethyst", label: "جمشت", color: "#d1a7f2", wash: "#694c75" },
  { id: "saffron", label: "زعفران", color: "#e2bd75", wash: "#765b2c" },
  { id: "jade", label: "يشم", color: "#8ac2a6", wash: "#345b4a" },
  { id: "indigo", label: "نيلي", color: "#9cafe0", wash: "#3f4a70" },
  { id: "rose", label: "ساكورا", color: "#df9ab5", wash: "#754355" },
  { id: "copper", label: "نحاس", color: "#d89775", wash: "#774a38" },
  { id: "ice", label: "ضباب", color: "#9cc8d1", wash: "#3c626b" },
  { id: "plum", label: "برقوق", color: "#ca9dc5", wash: "#694766" },
  { id: "moon", label: "قمر", color: "#c3c5df", wash: "#55576e" },
];

const scenes = [
  { id: "sunset", label: "غروب الساموراي", src: `${import.meta.env.BASE_URL}images/musashi/sunset-samurai.jpg` },
  { id: "autumn", label: "ورق الخريف", src: `${import.meta.env.BASE_URL}images/musashi/autumn-samurai.jpg` },
  { id: "sky", label: "سماء مفتوحة", src: `${import.meta.env.BASE_URL}images/musashi/sky-samurai.jpg` },
  { id: "forest", label: "غابة هادئة", src: `${import.meta.env.BASE_URL}images/musashi/forest-samurai.jpg` },
  { id: "crow", label: "غراب المساء", src: `${import.meta.env.BASE_URL}images/musashi/samurai-crow.jpg` },
];

const commandCategories = [
  { title: "الأوامر العامة", description: "معلومات البوت، المساعدة، اللغة، وطرق الاستخدام الأساسية." },
  { title: "إدارة المجموعات", description: "أدوات الإشراف، إعدادات المجموعة، وتنظيم الأعضاء." },
  { title: "الوسائط والترفيه", description: "أوامر الصور، الملصقات، الألعاب، والمحتوى الترفيهي." },
  { title: "التنزيلات", description: "واجهات تنزيل الوسائط المدعومة — التوفر يُحدّد بعد الربط." },
  { title: "الذكاء الاصطناعي", description: "محادثة ومساعدة ذكية، وفق الخدمات المفعّلة في نسختك." },
  { title: "أوامر المالك", description: "إدارة الجلسة، إعادة الربط، والتشخيص — للمالك فقط." },
];

function Toggle({
  checked,
  onClick,
  label,
}: {
  checked: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      className="mu-toggle"
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onClick}
    >
      <span />
    </button>
  );
}

function EmptyState({
  symbol,
  title,
  description,
}: {
  symbol: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mu-empty">
      <div className="mu-empty-symbol">{symbol}</div>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

export function MusashiInstall() {
  const initialRoute = useRef<RouteState | null>(null);
  if (!initialRoute.current) initialRoute.current = readRoute();
  const [destination, setDestination] = useState<Destination>(initialRoute.current.destination);
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>(initialRoute.current.dashboardTab);
  const owner = useOwner();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [showSteps, setShowSteps] = useState(false);
  const [palette, setPalette] = useState("scarlet");
  const [mode, setMode] = useState<"night" | "day">("night");
  const [clickSound, setClickSound] = useState(false);
  const [brightness, setBrightness] = useState(82);
  const [sceneId, setSceneId] = useState("sunset");
  const [uploadScene, setUploadScene] = useState("");
  const [search, setSearch] = useState("");
  const [protectedPreview, setProtectedPreview] = useState(false);
  const [toast, setToast] = useState("");
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const clickAudioRef = useRef<AudioContext | null>(null);
  const uploadUrlRef = useRef<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const scrollPositions = useRef(new Map<string, number>());
  const currentRoute = useRef<RouteState>(initialRoute.current);
  const restoreScroll = useRef<number | null>(null);

  useEffect(() => {
    window.history.scrollRestoration = "auto";
    const initial = readRoute();
    const canonicalHash = `#${routeKey(initial)}`;
    if (window.location.hash !== canonicalHash) window.history.replaceState({ destination: initial.destination, dashboardTab: initial.dashboardTab, scrollY: window.scrollY }, "", canonicalHash);
    else window.history.replaceState({ ...(window.history.state ?? {}), destination: initial.destination, dashboardTab: initial.dashboardTab, scrollY: window.scrollY }, "", window.location.href);
    const saveScroll = () => {
      const key = routeKey(currentRoute.current);
      const scrollY = window.scrollY;
      scrollPositions.current.set(key, scrollY);
    };
    const onPopState = () => {
      const next = readRoute();
      restoreScroll.current = null;
      console.info("[musashi-route-pop]", routeKey(next), scrollPositions.current.get(routeKey(next)), window.history.state?.scrollY);
      setDestination(next.destination);
      setDashboardTab(next.dashboardTab);
      setDrawerOpen(false);
    };
    window.addEventListener("scroll", saveScroll, { passive: true });
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("scroll", saveScroll);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  useLayoutEffect(() => {
    const next = { destination, dashboardTab };
    currentRoute.current = next;
    if (restoreScroll.current !== null) {
      const top = restoreScroll.current;
      restoreScroll.current = null;
      window.requestAnimationFrame(() => window.scrollTo(0, top));
    }
  }, [destination, dashboardTab]);

  useEffect(() => {
    try {
      const bg = localStorage.getItem("musashi-custom-bg");
      if (bg && bg.startsWith("data:image/")) setUploadScene(bg);
      const saved = localStorage.getItem("musashi-visual-preferences");
      if (saved) {
        const prefs = JSON.parse(saved) as {
          palette?: string;
          mode?: "night" | "day";
          clickSound?: boolean;
          brightness?: number;
          sceneId?: string;
        };
        if (palettes.some((item) => item.id === prefs.palette)) setPalette(prefs.palette!);
        if (prefs.mode === "night" || prefs.mode === "day") setMode(prefs.mode);
        if (typeof prefs.clickSound === "boolean") setClickSound(prefs.clickSound);
        if (typeof prefs.brightness === "number") setBrightness(Math.max(35, Math.min(100, prefs.brightness)));
        if (scenes.some((item) => item.id === prefs.sceneId)) setSceneId(prefs.sceneId!);
      }
    } catch {
      localStorage.removeItem("musashi-visual-preferences");
    } finally {
      setPreferencesLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!preferencesLoaded) return;
    localStorage.setItem(
      "musashi-visual-preferences",
      JSON.stringify({ palette, mode, clickSound, brightness, sceneId }),
    );
  }, [palette, mode, clickSound, brightness, sceneId, preferencesLoaded]);

  useEffect(
    () => () => {
      if (uploadUrlRef.current) URL.revokeObjectURL(uploadUrlRef.current);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      if (clickAudioRef.current) void clickAudioRef.current.close();
    },
    [],
  );

  const activeScene = scenes.find((scene) => scene.id === sceneId)?.src ?? scenes[0].src;
  const sceneStyle = {
    "--scene": `url("${uploadScene || activeScene}")`,
    "--scene-opacity": `${brightness / 100}`,
  } as CSSProperties;

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3400);
  };

  const playClickSound = () => {
    if (!clickSound) return;
    try {
      const context = clickAudioRef.current ?? new window.AudioContext();
      clickAudioRef.current = context;
      if (context.state === "suspended") void context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const now = context.currentTime;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(510, now);
      gain.gain.setValueAtTime(0.018, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.05);
    } catch {
      // Browser audio can be unavailable; the preference still remains saved.
    }
  };

  const nav = (id: string) => goTo(id as Destination);
  const goTo = (id: Destination) => {
    const next: RouteState = id === "groups"
      ? { destination: "dashboard", dashboardTab: "groups" }
      : { destination: id, dashboardTab: "overview" };
    const current = currentRoute.current;
    if (routeKey(current) === routeKey(next)) { setDrawerOpen(false); return; }
    const currentScroll = window.scrollY;
    console.info("[musashi-route-go]", routeKey(current), currentScroll, routeKey(next));
    scrollPositions.current.set(routeKey(current), currentScroll);
    window.history.replaceState({ ...(window.history.state ?? {}), destination: current.destination, dashboardTab: current.dashboardTab, scrollY: currentScroll }, "", window.location.href);
    restoreScroll.current = scrollPositions.current.get(routeKey(next)) ?? 0;
    const hash = next.dashboardTab === "groups" ? "#dashboard/groups" : `#${next.destination}`;
    window.history.pushState({ destination: next.destination, dashboardTab: next.dashboardTab, scrollY: restoreScroll.current }, "", hash);
    currentRoute.current = next;
    setDestination(next.destination);
    setDashboardTab(next.dashboardTab);
    setDrawerOpen(false);
  };

  const uploadBackground = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    try {
      // تصغير الصورة وحفظها محلياً حتى تبقى بعد إعادة التحميل.
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const url = c.toDataURL("image/jpeg", 0.72);
      setUploadScene(url);
      try { localStorage.setItem("musashi-custom-bg", url); } catch { showToast("الصورة كبيرة للحفظ؛ ستبقى حتى إغلاق الصفحة."); return; }
      showToast("تم تطبيق الخلفية وحفظها على هذا الجهاز.");
    } catch {
      showToast("تعذّر قراءة الصورة.");
    }
  };

  const pageTitle = destinations.find((item) => item.id === destination)?.label ?? "تنصيب البوت";
  const filteredCategories = commandCategories.filter((category) =>
    `${category.title} ${category.description}`.includes(search.trim()),
  );

  return (
    <div className="mu" data-palette={palette} data-mode={mode === "night" ? "dark" : "light"} onClickCapture={playClickSound}>
      <div className="mu-shell">
        <button
          className={`mu-drawer-backdrop ${drawerOpen ? "open" : ""}`}
          type="button"
          aria-label="إغلاق القائمة"
          onClick={() => setDrawerOpen(false)}
        />
        <aside className={`mu-sidebar ${drawerOpen ? "open" : ""}`} aria-label="التنقل الرئيسي">
          <div className="mu-brand">
            <img className="mu-brand-mark mu-brand-mark-img" src={`${import.meta.env.BASE_URL}images/musashi/sky-samurai.jpg`} alt="MUSASHI" />
            <div>
              <div className="mu-brand-title">MUSASHI <span>BOT</span></div>
              <div className="mu-brand-tag">لوحة تحكم البوت الفرعي</div>
            </div>
          </div>
          <div className="mu-brand-version"><span>إصدار الموقع 5</span><i /></div>
          <div className="mu-nav-label">القائمة</div>
          <nav className="mu-nav">
            {destinations.map((item) => (
              <button
                key={item.id}
                className="mu-nav-item"
                type="button"
                aria-current={destination === item.id ? "page" : undefined}
                onClick={() => goTo(item.id)}
              >
                <span className="mu-nav-icon">{item.icon}</span>
                <span>{item.label}</span>
                {destination === item.id && <i className="mu-nav-current" />}
              </button>
            ))}
          </nav>
          <div className="mu-sidebar-foot">
            <strong>{owner.me ? owner.me.phone : "زائر"}</strong>
            <span>{owner.me ? "مسجّل الدخول" : "لم تسجّل دخول اللوحة"}</span>
          </div>
        </aside>

        <main className="mu-main">
          <header className="mu-topbar">
            <button className="mu-menu-button" type="button" aria-label="فتح القائمة" onClick={() => setDrawerOpen(true)}>
              <span aria-hidden="true">☰</span>
            </button>
            <div className="mu-crumb"><span>مساحة المالك</span>　/　<b>{pageTitle}</b></div>
            <div className="mu-top-actions">
              <div className="mu-live-pill"><i /> {owner.me ? `بوتك: ${owner.me.state === "stopped" ? "متوقف" : "متصل"}` : "غير مسجّل"}</div>
              <button className="mu-theme-btn" type="button" aria-label="تبديل الوضع النهاري/الليلي" onClick={() => setMode((m) => (m === "night" ? "day" : "night"))}>{mode === "night" ? "☀️" : "🌙"}</button>
            </div>
          </header>

          {destination === "install" && (
            <section className="mu-page">
              <div className="mu-page-head">
                <div>
                  <div className="mu-eyebrow">إعداد البوت</div>
                  <h1>ابدأ من هنا، بخطوة واضحة.</h1>
                  <p>اضبط إعداداتك بخطوة واحدة واضحة: أدخل رقم واتساب، أكّد الربط من واتساب، ويشتغل بوتك الفرعي فوراً.</p>
                </div>
                
              </div>

              <div className="mu-hero" style={sceneStyle}>
                <div className="mu-hero-copy">
                  <div className="mu-eyebrow">مرحباً بك في موساشي</div>
                  <h2 className="mu-hero-title">جهّز اتصالك.<br /><em>ثم دع البوت يتكلم.</em></h2>
                  <p>اربط رقمك، ثم تابع حالة البوت وإحصاءاته من لوحة واحدة.</p>
                  <div className="mu-slogan">بوتك الفرعي برقمك… بضغطة واحدة</div>
                  <div className="mu-hero-actions">
                    <button className="mu-btn-primary" type="button" onClick={() => { setShowSteps(true); document.getElementById("mu-connect-card")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>
                      ابدأ تجهيز الربط <span aria-hidden="true">←</span>
                    </button>
                    <button className="mu-btn-secondary" type="button" onClick={() => goTo("dashboard")}>استكشف لوحة التحكم</button>
                  </div>
                </div>
                <div className="mu-hero-emblem" aria-hidden="true">
                  <img className="mu-hero-emblem-portrait" src={`${import.meta.env.BASE_URL}images/musashi/sky-samurai.jpg`} alt="" aria-hidden="true" />
                  <div className="mu-hero-emblem-lockup">
                    <span className="mu-hero-emblem-name">MUSASHI</span>
                    <span className="mu-hero-emblem-sub">BOT · V5.0</span>
                  </div>
                  <span className="mu-hero-emblem-line" />
                </div>
              </div>

              <div className="mu-install-grid">
                <ConnectPanel owner={owner} goTo={nav} toast={showToast} onPhase={() => {}} />

                <div className="mu-panel mu-panel-inner">
                  <div className="mu-panel-title">
                    <h2><span className="mu-section-icon">⌁</span> خطوات واتساب</h2>
                    <small>كيف تُدخل الرمز</small>
                  </div>
                  {installSteps}
                  <p className="mu-small-print">قد تختلف أسماء القوائم قليلاً بين إصدارات واتساب.</p>
                </div>
              </div>

              <SiteStats />
              <div className="mu-footer"><span><b>MUSASHI BOT</b> · مساحة الإعداد</span><span>إدارة بوتك في مكان واحد</span></div>
            </section>
          )}

          {destination === "dashboard" && <DashboardPage owner={owner} goTo={nav} toast={showToast} groupsTab={dashboardTab === "groups"} />}

          {destination === "commands" && <CommandsPage />}

          {destination === "group" && <GroupChatPage />}

          {destination === "complaints" && <ComplaintsPage owner={owner} goTo={nav} toast={showToast} />}

          {destination === "developer" && <DevChatPage owner={owner} goTo={nav} toast={showToast} />}

          {destination === "channel" && <ChannelPage />}

          {destination === "customize" && (
            <section className="mu-page">
              <div className="mu-page-head"><div><div className="mu-eyebrow">مظهر الموقع</div><h1>تخصيص الموقع</h1><p>غيّر الألوان والخلفية والصوت. تُحفظ تفضيلاتك على هذا الجهاز.</p></div><div className="mu-preview-pill">تفضيلات هذا الجهاز</div></div>
              <div className="mu-settings-layout">
                <div>
                  <section className="mu-panel mu-setting-section">
                    <h2>ألوان الواجهة</h2><p>عشر نغمات مستوحاة من مواد وألوان اليابان القديمة.</p>
                    <div className="mu-palette-grid">
                      {palettes.map((item) => (
                        <button className="mu-palette" type="button" key={item.id} aria-pressed={palette === item.id} onClick={() => setPalette(item.id)}>
                          <span className="mu-swatch" style={{ background: `linear-gradient(130deg,${item.color},${item.wash})` }} />
                          <small>{item.label}</small>
                        </button>
                      ))}
                    </div>
                  </section>
                  <section className="mu-panel mu-setting-section">
                    <h2>مشهد الخلفية</h2><p>اختر مشهداً جاهزاً أو ارفع صورة من جهازك.</p>
                    <div className="mu-scene-grid">
                      {scenes.map((scene) => (
                        <button
                          key={scene.id}
                          className="mu-scene"
                          type="button"
                          aria-pressed={!uploadScene && sceneId === scene.id}
                          style={{ backgroundImage: `linear-gradient(0deg,rgba(13,9,17,.22),transparent),url("${scene.src}")` }}
                          onClick={() => { setUploadScene(""); try { localStorage.removeItem("musashi-custom-bg"); } catch { /* تجاهل */ } setSceneId(scene.id); }}
                        ><span>{scene.label}</span></button>
                      ))}
                      <label className="mu-scene-upload">＋<br />رفع صورة<input type="file" accept="image/*" onChange={(e) => void uploadBackground(e)} /></label>
                    </div>
                    {uploadScene && <div className="mu-small-print">تُعرض الصورة المرفوعة في هذه الجلسة فقط.</div>}
                    <label className="mu-range-row"><span>سطوع المشهد</span><input type="range" min="35" max="100" value={brightness} onChange={(event) => setBrightness(Number(event.currentTarget.value))} /><span className="mu-range-value">{brightness}%</span></label>
                  </section>
                </div>
                <div>
                  <section className="mu-panel mu-setting-section">
                    <h2>تفضيلات العرض</h2><p>إعدادات صغيرة، فرقها واضح.</p>
                    <div className="mu-toggle-row"><div className="mu-toggle-text"><strong>وضع النهار</strong><small>التبديل بين ليل هادئ ونهار فاتح</small></div><Toggle checked={mode === "day"} onClick={() => setMode((value) => value === "night" ? "day" : "night")} label="تبديل الوضع النهاري" /></div>
                    <div className="mu-toggle-row"><div className="mu-toggle-text"><strong>صوت النقر</strong><small>صوت نقرة خفيف على الأزرار — يُحفظ</small></div><Toggle checked={clickSound} onClick={() => setClickSound((value) => !value)} label="تفعيل تفضيل صوت النقر" /></div>
                    <div className="mu-toggle-row"><div className="mu-toggle-text"><strong>حفظ التفضيلات</strong><small>{preferencesLoaded ? "محفوظة محلياً على هذا الجهاز" : "جارٍ تحميل تفضيلات الجهاز"}</small></div><span style={{ color: "var(--success)", fontSize: 10 }}>● محلي</span></div>
                  </section>
                  <section className="mu-panel mu-setting-section">
                    <div className="mu-panel-title"><div><h2>مشغّل الموسيقى</h2><p style={{ margin: "4px 0 0" }}>تحكم موحّد من زر ♫ الصغير في الشريط العلوي.</p></div><span className="mu-section-icon">♫</span></div>
                    <div className="mu-audio-card"><p className="mu-music-note">قائمة مشتركة بين الموقع والألعاب. لا يبدأ الصوت تلقائياً، ويُحفظ مستوى الصوت والكتم والمقطع الحالي على هذا الجهاز.</p></div>
                  </section>
                </div>
              </div>
              <div className="mu-footer"><span><b>تخصيص محفوظ</b> محلياً — لا يُرسل إلى خادم.</span><span>المشهد، السطوع، اللون، والوضع محفوظة.</span></div>
            </section>
          )}

          {destination === "devConsole" && <DevConsolePage owner={owner} goTo={nav} toast={showToast} />}
        </main>
      </div>
      {toast && <div className="mu-toast" role="status">{toast}</div>}
    </div>
  );
}
