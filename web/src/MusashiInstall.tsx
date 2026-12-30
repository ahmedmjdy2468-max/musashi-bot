import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import "./musashi.css";
import { useOwner } from "./useOwner";
import { ConnectPanel, SiteStats, installSteps, DashboardPage, CommandsPage, GroupChatPage, ComplaintsPage, DevChatPage, ChannelPage, DevConsolePage, AssistantPage, StatusBar, LeaderboardPage, DownloadsPage, LegalPage, HomeExtras } from "./pages";

type Destination =
  | "install"
  | "dashboard"
  | "groups"
  | "story"
  | "commands"
  | "group"
  | "complaints"
  | "developer"
  | "channel"
  | "customize"
  | "assistant"
  | "leaderboard"
  | "downloads"
  | "legal"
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
  { id: "assistant", icon: "🤖", label: "المساعد موساشي" },
  { id: "leaderboard", icon: "🏆", label: "الأكثر تفاعلاً" },
  { id: "downloads", icon: "📥", label: "التحميلات" },
  { id: "legal", icon: "⚖️", label: "الخصوصية والمخاطر" },
  { id: "customize", icon: "🎨", label: "تخصيص الموقع" },
  { id: "devConsole", icon: "🔐", label: "لوحة المطور" },
];

type DashboardTab = "overview" | "groups" | "story";
type RouteState = { destination: Destination; dashboardTab: DashboardTab };
const destinationIds = new Set<Destination>(destinations.map((item) => item.id));

function readRoute(): RouteState {
  const route = window.location.hash.replace(/^#\/?/, "");
  if (route === "groups" || route === "dashboard/groups") return { destination: "dashboard", dashboardTab: "groups" };
  if (route === "story" || route === "dashboard/story") return { destination: "dashboard", dashboardTab: "story" };
  if (destinationIds.has(route as Destination)) return { destination: route as Destination, dashboardTab: "overview" };
  return { destination: "install", dashboardTab: "overview" };
}

function routeKey(route: RouteState) {
  return route.destination === "dashboard" && route.dashboardTab !== "overview" ? `dashboard/${route.dashboardTab}` : route.destination;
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

type Prefs = { palette: string; mode: "night" | "day"; clickSound: boolean; brightness: number; sceneId: string; customColor: string; imageUrl: string };
const PREF_DEFAULTS: Prefs = { palette: "scarlet", mode: "night", clickSound: false, brightness: 82, sceneId: "sunset", customColor: "", imageUrl: "" };
function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem("musashi-visual-preferences");
    if (!raw) return PREF_DEFAULTS;
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      palette: palettes.some((i) => i.id === p.palette) || p.palette === "custom" ? p.palette! : PREF_DEFAULTS.palette,
      mode: p.mode === "day" ? "day" : "night",
      clickSound: Boolean(p.clickSound),
      brightness: Math.max(35, Math.min(100, Number(p.brightness) || 82)),
      sceneId: scenes.some((i) => i.id === p.sceneId) ? p.sceneId! : PREF_DEFAULTS.sceneId,
      customColor: /^#[0-9a-f]{6}$/i.test(p.customColor || "") ? p.customColor! : "",
      imageUrl: /^https:\/\//.test(p.imageUrl || "") ? p.imageUrl! : "",
    };
  } catch { return PREF_DEFAULTS; }
}

export function MusashiInstall() {
  const initialRoute = useRef<RouteState | null>(null);
  if (!initialRoute.current) initialRoute.current = readRoute();
  const [destination, setDestination] = useState<Destination>(initialRoute.current.destination);
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>(initialRoute.current.dashboardTab);
  const owner = useOwner();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem("musashi-sidebar-collapsed") === "1"; } catch { return false; }
  });
  const [dashboardSubmenuOpen, setDashboardSubmenuOpen] = useState(initialRoute.current.destination === "dashboard");
  const navRef = useRef<HTMLElement | null>(null);
  const [navIndicator, setNavIndicator] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    try { localStorage.setItem("musashi-sidebar-collapsed", sidebarCollapsed ? "1" : "0"); } catch { /* التفضيل اختياري */ }
  }, [sidebarCollapsed]);
  useLayoutEffect(() => {
    const measure = () => {
      const active = navRef.current?.querySelector<HTMLElement>('.mu-nav-item[aria-current="page"]');
      setNavIndicator(active ? { top: active.offsetTop, height: active.offsetHeight } : null);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [destination, sidebarCollapsed, dashboardSubmenuOpen, dashboardTab, drawerOpen]);
  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawerOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", onKey); };
  }, [drawerOpen]);
  const [phone, setPhone] = useState("");
  const [showSteps, setShowSteps] = useState(false);
  const [initialPrefs] = useState<Prefs>(readPrefs);
  const [palette, setPalette] = useState(initialPrefs.palette);
  const [mode, setMode] = useState<"night" | "day">(initialPrefs.mode);
  const [clickSound, setClickSound] = useState(initialPrefs.clickSound);
  const [brightness, setBrightness] = useState(initialPrefs.brightness);
  const [sceneId, setSceneId] = useState(initialPrefs.sceneId);
  const [customColor, setCustomColor] = useState(initialPrefs.customColor);
  const [imageUrl, setImageUrl] = useState(initialPrefs.imageUrl);
  const [imageUrlDraft, setImageUrlDraft] = useState(initialPrefs.imageUrl);
  const [uploadScene, setUploadScene] = useState(() => {
    try { const bg = localStorage.getItem("musashi-custom-bg"); return bg?.startsWith("data:image/") ? bg : ""; } catch { return ""; }
  });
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
      setDestination(next.destination);
      setDashboardTab(next.dashboardTab);
      setDrawerOpen(false);
    };
    window.addEventListener("scroll", saveScroll, { passive: true });
    window.addEventListener("popstate", onPopState);
    const onHash = () => { const next = readRoute(); setDestination(next.destination); setDashboardTab(next.dashboardTab); };
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("scroll", saveScroll);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("hashchange", onHash);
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
    setPreferencesLoaded(true);
    const onErr = (e: Event) => showToast(String((e as CustomEvent).detail || "حدث خطأ."));
    window.addEventListener("mu-error", onErr);
    return () => window.removeEventListener("mu-error", onErr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!preferencesLoaded) return;
    try {
      localStorage.setItem(
        "musashi-visual-preferences",
        JSON.stringify({ palette, mode, clickSound, brightness, sceneId, customColor, imageUrl }),
      );
    } catch { showToast("مساحة المتصفح ممتلئة — لم تُحفظ التفضيلات."); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [palette, mode, clickSound, brightness, sceneId, customColor, imageUrl, preferencesLoaded]);

  useEffect(
    () => () => {
      if (uploadUrlRef.current) URL.revokeObjectURL(uploadUrlRef.current);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      if (clickAudioRef.current) void clickAudioRef.current.close();
    },
    [],
  );

  const activeScene = scenes.find((scene) => scene.id === sceneId)?.src ?? scenes[0].src;
  const sceneSrc = uploadScene || imageUrl || activeScene;
  const sceneStyle = {
    "--scene": `url("${sceneSrc}")`,
    "--scene-opacity": `${brightness / 100}`,
    ...(palette === "custom" && customColor
      ? { "--accent": customColor, "--accent-strong": customColor, "--gold": customColor, "--accent-wash": `${customColor}26`, "--gold-wash": `${customColor}22` }
      : {}),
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
    const next: RouteState = id === "groups" || id === "story"
      ? { destination: "dashboard", dashboardTab: id }
      : { destination: id, dashboardTab: "overview" };
    const current = currentRoute.current;
    if (routeKey(current) === routeKey(next)) { setDrawerOpen(false); return; }
    const currentScroll = window.scrollY;
    scrollPositions.current.set(routeKey(current), currentScroll);
    window.history.replaceState({ ...(window.history.state ?? {}), destination: current.destination, dashboardTab: current.dashboardTab, scrollY: currentScroll }, "", window.location.href);
    restoreScroll.current = scrollPositions.current.get(routeKey(next)) ?? 0;
    const hash = next.dashboardTab !== "overview" ? `#dashboard/${next.dashboardTab}` : `#${next.destination}`;
    window.history.pushState({ destination: next.destination, dashboardTab: next.dashboardTab, scrollY: restoreScroll.current }, "", hash);
    currentRoute.current = next;
    setDestination(next.destination);
    setDashboardTab(next.dashboardTab);
    setDrawerOpen(false);
  };

  const uploadBackground = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = ""; // السماح بإعادة اختيار نفس الملف
    if (!file) return;
    if (!file.type.startsWith("image/")) { showToast("اختر ملف صورة صالحًا."); return; }
    try {
      // تصغير الصورة وحفظها محلياً حتى تبقى بعد إعادة التحميل.
      const bmp = "createImageBitmap" in window
        ? await createImageBitmap(file)
        : await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img); img.onerror = reject;
            img.src = URL.createObjectURL(file);
          });
      const bw = "width" in bmp ? bmp.width : 0;
      const bh = "height" in bmp ? bmp.height : 0;
      const k = Math.min(1, 1024 / Math.max(bw, bh));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bw * k)); c.height = Math.max(1, Math.round(bh * k));
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const url = c.toDataURL("image/jpeg", 0.62);
      setUploadScene(url);
      setImageUrl(""); setImageUrlDraft("");
      try { localStorage.setItem("musashi-custom-bg", url); showToast("تم تطبيق صورتك وحفظها — تظهر في كل الموقع."); }
      catch { showToast("طُبّقت الصورة لكنها كبيرة لحفظ المتصفح؛ ستبقى حتى إغلاق الصفحة."); }
    } catch {
      showToast("تعذّر قراءة الصورة.");
    }
  };

  const pageTitle = destinations.find((item) => item.id === destination)?.label ?? "تنصيب البوت";
  const filteredCategories = commandCategories.filter((category) =>
    `${category.title} ${category.description}`.includes(search.trim()),
  );

  return (
    <div className="mu" data-palette={palette} data-mode={mode === "night" ? "dark" : "light"} style={sceneStyle} onClickCapture={playClickSound}>
      <div className={`mu-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        <button
          className={`mu-drawer-backdrop ${drawerOpen ? "open" : ""}`}
          type="button"
          aria-label="إغلاق القائمة"
          onClick={() => setDrawerOpen(false)}
        />
        <aside className={`mu-sidebar ${drawerOpen ? "open" : ""} ${sidebarCollapsed ? "collapsed" : ""}`} aria-label="التنقل الرئيسي">
          <div className="mu-brand">
            <img className="mu-brand-mark mu-brand-mark-img" src={sceneSrc} alt="MUSASHI" />
            <div className="mu-brand-text">
              <div className="mu-brand-title">MUSASHI <span>BOT</span></div>
              <div className="mu-brand-tag">لوحة تحكم البوت الفرعي</div>
            </div>
            <button
              className="mu-sidebar-toggle"
              type="button"
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? "توسيع الشريط الجانبي" : "طي الشريط الجانبي"}
              data-label={sidebarCollapsed ? "توسيع الشريط" : "طي الشريط"}
              onClick={() => setSidebarCollapsed((v) => !v)}
            >
              <span aria-hidden="true">{sidebarCollapsed ? "‹" : "›"}</span>
            </button>
          </div>
          <div className="mu-brand-version"><span>إصدار الموقع 5</span><i /></div>
          <div className="mu-nav-label">القائمة</div>
          <nav className="mu-nav" ref={navRef}>
            {navIndicator && (
              <span
                className="mu-nav-indicator"
                aria-hidden="true"
                style={{ transform: `translateY(${navIndicator.top}px)`, height: navIndicator.height }}
              />
            )}
            {destinations.map((item) => (
              <div key={item.id} className="mu-nav-group">
                <div className="mu-nav-row">
                  <button
                    className="mu-nav-item"
                    type="button"
                    aria-current={destination === item.id ? "page" : undefined}
                    aria-label={item.label}
                    data-label={item.label}
                    onClick={() => goTo(item.id)}
                  >
                    <span className="mu-nav-icon" aria-hidden="true">{item.icon}</span>
                    <span className="mu-nav-text">{item.label}</span>
                    {destination === item.id && <i className="mu-nav-current" aria-hidden="true" />}
                  </button>
                  {item.id === "dashboard" && (
                    <button
                      className="mu-nav-chevron"
                      type="button"
                      aria-expanded={dashboardSubmenuOpen}
                      aria-label={dashboardSubmenuOpen ? "طي قائمة لوحة التحكم الفرعية" : "فتح قائمة لوحة التحكم الفرعية"}
                      onClick={() => setDashboardSubmenuOpen((v) => !v)}
                    >
                      <span aria-hidden="true">{dashboardSubmenuOpen ? "⌄" : "‹"}</span>
                    </button>
                  )}
                </div>
                {item.id === "dashboard" && dashboardSubmenuOpen && (
                  <div className="mu-submenu">
                    <button
                      type="button"
                      className="mu-submenu-item"
                      aria-current={destination === "dashboard" && dashboardTab === "overview" ? "page" : undefined}
                      onClick={() => goTo("dashboard")}
                    >نظرة عامة</button>
                    <button
                      type="button"
                      className="mu-submenu-item"
                      aria-current={destination === "dashboard" && dashboardTab === "groups" ? "page" : undefined}
                      onClick={() => goTo("groups")}
                    >مجموعات البوت والتفعيلات</button>
                    <button type="button" className="mu-submenu-item" aria-current={destination === "dashboard" && dashboardTab === "story" ? "page" : undefined} onClick={() => goTo("story")}>ستوري المجموعات</button>
                  </div>
                )}
              </div>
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

          <StatusBar />
          {destination === "install" && (
            <section className="mu-page">
              <div className="mu-page-head">
                <div>
                  <div className="mu-eyebrow">إعداد البوت</div>
                  <h1>ابدأ من هنا، بخطوة واضحة.</h1>
                  <p>اضبط إعداداتك بخطوة واحدة واضحة: أدخل رقم واتساب، أكّد الربط من واتساب، ويشتغل بوتك الفرعي فوراً.</p>
                </div>
                
              </div>

              <div className="mu-hero">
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
                  <img className="mu-hero-emblem-portrait" src={sceneSrc} alt="" aria-hidden="true" />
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
              <HomeExtras goTo={nav} />
              <div className="mu-footer"><span><b>MUSASHI BOT</b> · مساحة الإعداد</span><span>إدارة بوتك في مكان واحد</span></div>
            </section>
          )}

          {destination === "dashboard" && <DashboardPage owner={owner} goTo={nav} toast={showToast} tab={dashboardTab} />}

          {destination === "commands" && <CommandsPage />}

          {destination === "leaderboard" && <LeaderboardPage />}

          {destination === "downloads" && <DownloadsPage owner={owner} goTo={nav} toast={showToast} />}

          {destination === "legal" && <LegalPage />}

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
                    <h2>ألوان الواجهة</h2><p>إحدى عشرة نغمة مستوحاة من اليابان القديمة، أو لونك الخاص. تُطبق فورًا على كل الموقع.</p>
                    <div className="mu-palette-grid">
                      {palettes.map((item) => (
                        <button className="mu-palette" type="button" key={item.id} aria-pressed={palette === item.id} onClick={() => { setPalette(item.id); showToast(`طُبّق لون «${item.label}» وحُفظ.`); }}>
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
                          onClick={() => { setUploadScene(""); setImageUrl(""); setImageUrlDraft(""); try { localStorage.removeItem("musashi-custom-bg"); } catch { /* تجاهل */ } setSceneId(scene.id); showToast(`طُبّق مشهد «${scene.label}» في كل الموقع.`); }}
                        ><span>{scene.label}</span></button>
                      ))}
                      <label className="mu-scene-upload">＋<br />رفع صورة<input type="file" accept="image/*" onChange={(e) => void uploadBackground(e)} /></label>
                    </div>
                    {uploadScene && <div className="mu-small-print">صورتك المرفوعة هي الفعّالة الآن ومحفوظة على هذا الجهاز.</div>}
                    <div className="mu-custom-row">
                      <label>لون مخصص <input type="color" value={customColor || "#c5a0ff"} onChange={(e) => { setCustomColor(e.currentTarget.value); setPalette("custom"); }} /></label>
                      <span className="mu-small-print">يغيّر لون التمييز والذهب والأزرار فورًا.</span>
                    </div>
                    <div className="mu-custom-row">
                      <input className="mu-text-input" dir="ltr" placeholder="https://… رابط صورة" value={imageUrlDraft} onChange={(e) => setImageUrlDraft(e.currentTarget.value)} aria-label="رابط صورة الخلفية" />
                      <button className="mu-btn-secondary" type="button" onClick={() => {
                        const u = imageUrlDraft.trim();
                        if (!/^https:\/\//.test(u)) { showToast("أدخل رابط صورة يبدأ بـ https://"); return; }
                        setUploadScene(""); try { localStorage.removeItem("musashi-custom-bg"); } catch { /* تجاهل */ }
                        setImageUrl(u); showToast("طُبّقت صورة الرابط وحُفظت.");
                      }}>تطبيق الرابط</button>
                    </div>
                    <div className="mu-scene-preview" role="img" aria-label="معاينة حية للخلفية والألوان">
                      <img src={sceneSrc} alt="" onError={() => showToast("تعذّر تحميل الصورة الحالية — اختر مشهدًا آخر.")} />
                      <div><strong>MUSASHI</strong><span>معاينة حية — هكذا يبدو موقعك الآن</span>
                      <button className="mu-btn-primary" type="button" onClick={() => goTo("install")}>رؤيتها في الرئيسية</button></div>
                    </div>
                    <label className="mu-range-row"><span>سطوع المشهد</span><input type="range" min="35" max="100" value={brightness} onChange={(event) => setBrightness(Number(event.currentTarget.value))} /><span className="mu-range-value">{brightness}%</span></label>
                  </section>
                </div>
                <div>
                  <section className="mu-panel mu-setting-section">
                    <h2>تفضيلات العرض</h2><p>إعدادات صغيرة، فرقها واضح.</p>
                    <div className="mu-toggle-row"><div className="mu-toggle-text"><strong>وضع النهار</strong><small>التبديل بين ليل هادئ ونهار فاتح</small></div><Toggle checked={mode === "day"} onClick={() => setMode((value) => value === "night" ? "day" : "night")} label="تبديل الوضع النهاري" /></div>
                    <div className="mu-toggle-row"><div className="mu-toggle-text"><strong>صوت النقر</strong><small>صوت نقرة خفيف على الأزرار — يُحفظ</small></div><Toggle checked={clickSound} onClick={() => setClickSound((value) => !value)} label="تفعيل تفضيل صوت النقر" /></div>
                    <div className="mu-custom-row">
                      <button className="mu-btn-secondary" type="button" onClick={() => {
                        const blob = new Blob([JSON.stringify({ palette, mode, clickSound, brightness, sceneId, customColor, imageUrl }, null, 2)], { type: "application/json" });
                        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "musashi-panel-settings.json"; a.click();
                        URL.revokeObjectURL(a.href); showToast("نُزّلت نسخة إعدادات اللوحة.");
                      }}>نسخ احتياطي للإعدادات</button>
                      <label className="mu-btn-secondary mu-import-label">استعادة<input type="file" accept="application/json" hidden onChange={async (e) => {
                        const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (!f) return;
                        try {
                          const p = JSON.parse(await f.text()) as Partial<Prefs>;
                          if (p.palette) setPalette(p.palette);
                          if (p.mode) setMode(p.mode);
                          if (typeof p.brightness === "number") setBrightness(Math.max(35, Math.min(100, p.brightness)));
                          if (p.sceneId) setSceneId(p.sceneId);
                          setCustomColor(/^#[0-9a-f]{6}$/i.test(p.customColor || "") ? p.customColor! : "");
                          setImageUrl(/^https:\/\//.test(p.imageUrl || "") ? p.imageUrl! : "");
                          showToast("استُعيدت إعدادات اللوحة.");
                        } catch { showToast("ملف الإعدادات غير صالح."); }
                      }} /></label>
                      <button className="mu-btn-quiet" type="button" onClick={() => {
                        setPalette(PREF_DEFAULTS.palette); setMode(PREF_DEFAULTS.mode); setBrightness(PREF_DEFAULTS.brightness);
                        setSceneId(PREF_DEFAULTS.sceneId); setCustomColor(""); setImageUrl(""); setImageUrlDraft(""); setUploadScene("");
                        try { localStorage.removeItem("musashi-custom-bg"); } catch { /* تجاهل */ }
                        showToast("أُعيد المظهر للافتراضي.");
                      }}>إعادة تعيين</button>
                    </div>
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

          {destination === "assistant" && <AssistantPage owner={owner} goTo={nav} toast={showToast} />}
          {destination === "devConsole" && <DevConsolePage owner={owner} goTo={nav} toast={showToast} />}
          <nav className="mu-bottom-nav" aria-label="تنقل سريع">
            {destinations.slice(0, 5).map((item) => (
              <button key={item.id} type="button" className={destination === item.id ? "active" : ""} onClick={() => goTo(item.id)}>
                <span aria-hidden="true">{item.icon}</span><small>{item.label}</small>
              </button>
            ))}
          </nav>
        </main>
      </div>
      {toast && <div className="mu-toast" role="status">{toast}</div>}
    </div>
  );
}
