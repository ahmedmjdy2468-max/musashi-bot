/**
 * 🔱 MUSASHI BOT · modules/system/menu.js
 * قائمة أوامر احترافية منظمة بأسلوب Al-Jin:
 * - كل أمر يظهر منفرداً وتحته شرح واضح وشفاف (اقتباس واتساب `> ...`) يشرح بالتفصيل ماذا يفعل الأمر وكيف يُستخدم.
 */
import { IDENTITY, OFFICIAL_CHANNEL, OFFICIAL_SITE, getThemeImage, createAdReplyContext } from "../../core/theme.js";
import { MENU_BORDER, commandLine, descriptionLine, footerBar, menuCreditFooter, creditLine } from "../../core/menuStyle.js";
import { resolveInstanceOwner, isInstanceOwner, isDeveloper } from "../../core/config.js";
import { getCommandDoc } from "../../core/commandDocs.js";
import { renderMenuBannerCard } from "../../core/design/cards.js";
import { sendSectionMenu } from "../../lib/interactive.js";
import { navViewId } from "../../core/navigation.js";
import { errorBox } from "../../core/errors.js";
import { readFileSync } from "node:fs";

let _buildLabel = null;
function buildLabel() {
  if (_buildLabel !== null) return _buildLabel;
  try {
    _buildLabel = readFileSync(new URL("../../BUILD_INFO", import.meta.url), "utf8").trim();
  } catch {
    _buildLabel = "";
  }
  return _buildLabel;
}

export const CATEGORIES = [
  { id: 1,  key: "info",      icon: "ℹ️", name: "معلومات البوت",     aliases: ["info", "system", "general"] },
  { id: 2,  key: "stealth",   icon: "👻", name: "الشبح والمراقبة",       aliases: ["stealth", "ghost", "peek", "lurk"] },
  { id: 3,  key: "downloads", icon: "📥", name: "التحميلات والوسائط",    aliases: ["downloads", "download", "media"] },
  { id: 4,  key: "movies",    icon: "🎬", name: "الأفلام والترجمة",      aliases: ["movies", "movie", "subtitle"] },
  { id: 5,  key: "ai",        icon: "🤖", name: "الذكاء الاصطناعي",      aliases: ["ai"] },
  { id: 6,  key: "documents", icon: "📊", name: "المستندات والعروض",     aliases: ["documents", "docs", "ppt", "pdf"] },
  { id: 7,  key: "tools",     icon: "🛠️", name: "الأدوات والخدمات",      aliases: ["tools", "tool", "utility"] },
  { id: 8,  key: "sticker",   icon: "🎨", name: "الملصقات والشعارات",    aliases: ["sticker", "stickers", "logos"] },
  { id: 9,  key: "voices",    icon: "🎙️", name: "تغيير الاصوات",    aliases: ["voices", "voice", "audio"] },
  { id: 10, key: "islamic",   icon: "🕌", name: "الإسلاميات",            aliases: ["islamic", "quran", "hadith"] },
  { id: 11, key: "admin",     icon: "🛡️", name: "إدارة وحماية المجموعة", aliases: ["admin", "admins", "settings", "protection"] },
  { id: 12, key: "group",     icon: "👥", name: "المجموعات والألقاب",    aliases: ["group", "groups", "nicknames", "guild"] },
  { id: 13, key: "games",     icon: "🎮", name: "الألعاب والترفيه",      aliases: ["games", "game", "fun", "gif"] },
  { id: 14, key: "samurai",   icon: "⛩️", name: "الساموراي والعشائر",    aliases: ["samurai", "clans"] },
  { id: 15, key: "gacha",     icon: "🎴", name: "شخصيات الأنمي",         aliases: ["gacha", "anime_cards"] },
  { id: 16, key: "duels",     icon: "⚔️", name: "ساحة المبارزات",        aliases: ["duels", "duel", "pvp"] },
  { id: 17, key: "quests",    icon: "📜", name: "المهام اليومية",        aliases: ["quests", "quest"] },
  { id: 18, key: "bank",      icon: "💰", name: "الاقتصاد والمستويات",   aliases: ["bank", "economy"] },
  { id: 19, key: "search",    icon: "🌐", name: "البحث",                 aliases: ["search", "web"] },
  { id: 20, key: "sub",       icon: "🟢", name: "البوتات الفرعية",       aliases: ["sub", "subs"] },
  { id: 21, key: "owner",     icon: "👑", name: "أوامر المالك",          aliases: ["owner"] },
  { id: 22, key: "manga",     icon: "📖", name: "مكتبة المانجا",        aliases: ["manga", "manhwa"] },
  { id: 23, key: "rpg",       icon: "🌿", name: "حياة موساشي",          aliases: ["rpg", "life"] },
];

export const MENU_GROUPS = [
  { title: "🛡️ إدارة المجموعة", keys: ["admin", "group", "stealth", "sub"] },
  { title: "🤖 الذكاء والوسائط", keys: ["ai", "downloads", "movies", "documents", "sticker", "voices", "manga"] },
  { title: "🎮 الألعاب والتطوير", keys: ["games", "samurai", "gacha", "duels", "quests", "bank", "rpg"] },
  { title: "🧭 الأدوات والمعرفة", keys: ["tools", "search", "islamic"] },
  { title: "⚡ النظام والمالك", keys: ["info", "owner"] },
];

export const getCategoryById = (n) => CATEGORIES.find((c) => c.id === Number(n));

function normalizeKey(str) {
  return String(str || "").trim().toLowerCase();
}

function getCategoryForCommand(cmdObj) {
  const raw = normalizeKey(cmdObj?.category || "other");
  for (const cat of CATEGORIES) {
    if (cat.key === raw || cat.aliases.includes(raw)) return cat;
  }
  return CATEGORIES.find((c) => c.key === "tools");
}

export function collectCommandsByCategory(bot, { isOwnerUser = false, isAdminUser = false, isSubBot = false } = {}) {
  const all = typeof bot?.getAllCommands === "function" ? bot.getAllCommands() : [];
  const grouped = new Map(CATEGORIES.map((c) => [c.key, []]));
  const seenFiles = new Set();
  const seenInCat = new Map(CATEGORIES.map((c) => [c.key, new Set()]));

  for (const cmdObj of all) {
    const names = Array.isArray(cmdObj?.command) ? cmdObj.command : [];
    if (!names.length) continue;

    // إخفاء الأوامر غير المسموح للمستخدم الحالي بتنفيذها
    const isOwnerOnlyCmd = Boolean(cmdObj.owner || cmdObj.menuRole === "owner");
    const isAdminOnlyCmd = Boolean(cmdObj.admin || cmdObj.menuRole === "admin");
    if (isOwnerOnlyCmd && !isOwnerUser) continue;
    if (isAdminOnlyCmd && !isAdminUser && !isOwnerUser) continue;
    if (cmdObj.noSub && isSubBot) continue;

    const fileKey = cmdObj.__filePath ? `${cmdObj.__filePath}::${names[0]}` : names.join("|");
    if (seenFiles.has(fileKey)) continue;
    seenFiles.add(fileKey);

    const cat = getCategoryForCommand(cmdObj);
    const list = grouped.get(cat.key);
    const catSeen = seenInCat.get(cat.key);
    const fallbackDesc = String(cmdObj.desc || cmdObj.description || "").trim();
    const adminUsageSet = new Set(Array.isArray(cmdObj.adminUsage) ? cmdObj.adminUsage : []);
    const ownerUsageSet = new Set(Array.isArray(cmdObj.ownerUsage) ? cmdObj.ownerUsage : []);

    // عرض كل أمر مستقل مع شرحه الخاص
    const rawEntries =
      Array.isArray(cmdObj.usage) && cmdObj.usage.length
        ? cmdObj.usage.map((u) => String(u).trim()).filter(Boolean)
        : [names[0]];

    for (const usageLine of rawEntries) {
      const cmdWord = usageLine.split(/[\s/]+/)[0].replace(/^[./!#]+/, "").trim();
      if (!cmdWord || catSeen.has(cmdWord)) continue;
      const lineOwnerOnly = isOwnerOnlyCmd || ownerUsageSet.has(cmdWord);
      const lineAdminOnly = isAdminOnlyCmd || adminUsageSet.has(cmdWord);
      if (lineOwnerOnly && !isOwnerUser) continue;
      if (lineAdminOnly && !isAdminUser && !isOwnerUser) continue;

      catSeen.add(cmdWord);

      const desc = getCommandDoc(cmdWord, fallbackDesc);
      list.push({
        cmd: cmdWord,
        usage: usageLine,
        desc,
        ownerOnly: lineOwnerOnly,
        adminOnly: lineAdminOnly,
      });
    }
  }

  for (const [, arr] of grouped) {
    arr.sort((a, b) => a.cmd.localeCompare(b.cmd, "ar"));
  }
  return grouped;
}

export function formatCommandBlock(item, prefix = ".", index = 0) {
  const tag = item.ownerOnly ? " 👑" : item.adminOnly ? " 🛡️" : "";
  const command = index > 0 ? `${commandLine(index, item.usage, prefix)}${tag}` : `🔹 *${prefix}${item.usage}*${tag}`;
  return [command, descriptionLine(item.desc)].filter(Boolean).join("\n");
}

function chunkBlocks(header, blocks, footer, maxLen = 3600) {
  const chunks = [];
  let cur = header;
  for (const block of blocks) {
    const addition = `\n\n${block}`;
    if (cur.length + addition.length + footer.length + 4 > maxLen && cur !== header) {
      chunks.push(cur);
      cur = block;
    } else {
      cur += addition;
    }
  }
  if (cur) chunks.push(`${cur}\n\n${footer}`);
  return chunks;
}

export function formatUptime(totalSeconds = process.uptime()) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60), ss = sec % 60;
  const parts = [];
  if (d) parts.push(`${d} يوم`);
  if (h) parts.push(`${h} ساعة`);
  if (m) parts.push(`${m} دقيقة`);
  parts.push(`${ss} ثانية`);
  return parts.join(" و");
}

export function formatMenuDate(date = new Date()) {
  return new Intl.DateTimeFormat("ar-OM", {
    timeZone: "Asia/Muscat", weekday: "long", day: "numeric", month: "long", year: "numeric",
  }).format(date);
}

export function formatMainMenu(grouped, { prefix, ownerName, isOwnerUser, totalCmds, uptimeSeconds, now } = {}) {
  const categoriesCount = [...grouped.values()].filter((items) => items.length > 0).length;

  const lines = [
    MENU_BORDER,
    `┃⌯🎐︙ 〘 ${IDENTITY.botName} 〙`,
    MENU_BORDER,
    `> 👑 المالك: *${ownerName}*`,
    `> 🟢 الحالة: *مستقر ومتصل*`,
    `> ⏱️ وقت التشغيل: *${formatUptime(uptimeSeconds)}*`,
    `> 📅 التاريخ: *${formatMenuDate(now)}*`,
    `> ⚔️ *${totalCmds}* أمر · *${categoriesCount}* أقسام`,
    `> 🔎 ابحث مباشرةً: *${prefix}بحث_امر <كلمة>*`,
    ``,
    MENU_BORDER,
    `┃⌯📂︙ 〘 الأقسام 〙`,
    MENU_BORDER,
    ``,
  ];

  let row = 0;
  for (const menuGroup of MENU_GROUPS) {
    const categories = menuGroup.keys
      .map((key) => CATEGORIES.find((cat) => cat.key === key))
      .filter((cat) => cat && (cat.key !== "owner" || isOwnerUser))
      .filter((cat) => (grouped.get(cat.key) || []).length > 0);
    if (!categories.length) continue;
    for (const cat of categories) {
      const count = grouped.get(cat.key).length;
      row += 1;
      lines.push(`> *${circled(row)} ➥/${prefix}${cat.id}* ${cat.icon} *${cat.name}* (${count})`);
    }
  }

  lines.push(
    ``,
    MENU_BORDER,
    `┃⌯💡︙ 〘 طريقة التصفح 〙`,
    MENU_BORDER,
    `> • اختر قسماً من القائمة التفاعلية أو اكتب *${prefix}اوامر <رقم القسم>*`,
    `> • ابحث باسم الأمر أو وظيفته عبر *${prefix}بحث_امر <كلمة>*`,
    `> • اعرض القائمة الكاملة عبر *${prefix}اوامر الكل*`,
    `> • اكتب *${prefix}مساعدة <اسم الأمر>* لشرح الاستخدام والمثال`,
    ``,
    `> *${creditLine()}*`,
    ...(buildLabel() ? [`> \ud83c\udff7\ufe0f \u0625\u0635\u062f\u0627\u0631 \u0627\u0644\u0646\u0633\u062e\u0629: ${buildLabel()}`] : [])
  );
  return lines.join("\n");
}

export function formatCategoryChunks(cat, items, prefix = ".") {
  const frame = "❖━═━━━═╊⊰❄️⊱╉═━━━═━❖";
  const header = [
    frame,
    `┃ ⌯${cat.icon}\ufe0e︙ *${cat.name}* (${items.length} أمر)`,
    frame,
    "",
  ].join("\n");
  const blocks = items.map((item, idx) => {
    const tag = item.ownerOnly ? " \ud83d\udc51" : item.adminOnly ? " \ud83d\udee1\ufe0f" : "";
    return `┃ ⌯${circled(idx + 1)}\ufe0e︙ *${prefix}${item.usage}*${tag}\n${descriptionLine(item.desc)}`;
  });
  const footer = [
    frame,
    `> \ud83d\udca1 \u0644\u0634\u0631\u062d \u0648\u0645\u062b\u0627\u0644 \u0623\u064a \u0623\u0645\u0631: *${prefix}\u0645\u0633\u0627\u0639\u062f\u0629 <\u0627\u0644\u0623\u0645\u0631>* \u00b7 \u0644\u0644\u0639\u0648\u062f\u0629 \u0644\u0644\u0623\u0642\u0633\u0627\u0645: *${prefix}\u0627\u0648\u0627\u0645\u0631*`,
    frame,
    `> *${monoSignature("BY")}\u2507${monoSignature(IDENTITY.developerName)}*`,
  ].join("\n");
  return chunkBlocks(header, blocks, footer);
}

const CIRCLED = ["\u2460", "\u2461", "\u2462", "\u2463", "\u2464", "\u2465", "\u2466", "\u2467", "\u2468", "\u2469", "\u246a", "\u246b", "\u246c", "\u246d", "\u246e", "\u246f", "\u2470", "\u2471", "\u2472", "\u2473"];
const _MONO = (() => {
  const map = new Map();
  for (let i = 0; i < 26; i++) {
    map.set(String.fromCharCode(97 + i), String.fromCodePoint(0x1d68a + i));
    map.set(String.fromCharCode(65 + i), String.fromCodePoint(0x1d670 + i));
  }
  for (let i = 0; i < 10; i++) map.set(String(i), String.fromCodePoint(0x1d7f6 + i));
  return map;
})();

function circled(n) {
  return CIRCLED[n - 1] || String(n);
}

function monoSignature(text) {
  return String(text || "").split("").map((ch) => _MONO.get(ch) ?? ch).join("");
}

function formatAllChunks(grouped, { prefix, isOwnerUser }) {
  const allChunks = [];
  const frame = "❖━═━━━═╊⊰❄️⊱╉═━━━═━❖";
  for (const cat of CATEGORIES) {
    if (cat.key === "owner" && !isOwnerUser) continue;
    const items = grouped.get(cat.key) || [];
    if (!items.length) continue;
    const header = [
      frame,
      `┃ ⌯${cat.icon}\uFE0E\uFE19 *${cat.name}* (${items.length} أمر)`,
      frame,
      "",
      "",
    ].join("\n");
    const blocks = items.map((item, idx) => {
      const tag = item.ownerOnly ? " 👑" : item.adminOnly ? " 🛡️" : "";
      return `┃ ⌯${circled(idx + 1)}\uFE0E\uFE19 *${prefix}${item.usage}*${tag}\n${descriptionLine(item.desc)}`;
    });
    allChunks.push(...chunkBlocks(header, blocks, menuCreditFooter(), 3500));
  }
  return allChunks;
}

export function buildMenuSections(visibleCats, grouped, prefix = ".") {
  const categoryByKey = new Map(visibleCats.map((cat) => [cat.key, cat]));
  // صفوف الأقسام تفتح الآن "عرض قسم" تفاعلياً = رسالة واحدة فيها كل أوامر القسم
  // (بدل الأمر المجزّئ .اوامر <رقم> الذي كان يرسل عدة رسائل). الأمر المكتوب يبقى كما هو.
  const rowOf = (cat) => ({
    title: Array.from(`${cat.icon} ${cat.name}`).slice(0, 24).join(""),
    description: `${(grouped.get(cat.key) || []).length} أمر · شرح عربي`,
    id: navViewId(`cat:${cat.key}`),
  });

  const sections = [
    {
      title: "✨ ابدأ هنا",
      rows: [
        {
          title: "💰 البنك والمحفظة",
          description: "حسابك والصدارة — أو اكتب .بنك",
          id: navViewId("bank"),
        },
        {
          title: "🎴 الغاتشا",
          description: "سحب الشخصيات والضمانات — أو .غاتشا",
          id: navViewId("gacha"),
        },
        {
          title: "🗡️ الأسلحة",
          description: "متجر الأسلحة — أو اكتب .الاسلحة",
          id: `${prefix}الاسلحة`,
        },
        {
          title: "👑 الصدارة",
          description: "الأغنياء والأقوى — أو اكتب .توب",
          id: `${prefix}توب`,
        },
        {
          title: "🎮 مركز الألعاب",
          description: "كل الألعاب والأنظمة — أو .مركز_الألعاب",
          id: `${prefix}مركز_الألعاب`,
        },
        {
          title: "🎛️ لوحة تحكم البوت",
          description: "كل الأقسام في مكان واحد — أو .لوحة_البوت",
          id: `${prefix}لوحة_البوت`,
        },
      ],
    },
    {
      // صفوف الاكتشاف (أسلحة/صدارة/مركز/لوحة) رفعت «ابدأ هنا» إلى 12 صفًا؛
      // تُقسَّم لقسمين حتى لا يتجاوز أي قسم حد 10 صفوف في قائمة واتساب.
      title: "✨ ابدأ هنا · المزيد",
      rows: [
        {
          title: "🎮 الألعاب",
          description: "ألعاب ومسابقات بجوائز",
          id: navViewId("games"),
        },
        {
          title: "📖 المانجا",
          description: "بحث وقراءة وتحميل المانجا",
          id: navViewId("manga"),
        },
        {
          title: "📜 المهام اليومية",
          description: "مهامك ومكافآتها",
          id: navViewId("quests"),
        },
        {
          title: "👤 الملف الشخصي",
          description: "بطاقتك وإنجازاتك",
          id: navViewId("profile"),
        },
        {
          title: "🔎 ابحث عن أمر",
          description: "اكتب اسم الأمر أو وظيفته",
          id: `${prefix}بحث_امر`,
        },
        {
          title: "📚 كل الأوامر",
          description: "عرض الأقسام مع الشروحات",
          id: `${prefix}اوامر الكل`,
        },
      ],
    },
  ];

  const assigned = new Set();
  for (const menuGroup of MENU_GROUPS) {
    const rows = menuGroup.keys
      .map((key) => categoryByKey.get(key))
      .filter(Boolean)
      .map((cat) => {
        assigned.add(cat.key);
        return rowOf(cat);
      });
    if (rows.length) sections.push({ title: menuGroup.title, rows });
  }

  const remaining = visibleCats.filter((cat) => !assigned.has(cat.key));
  if (remaining.length) {
    sections.push({ title: "📦 أقسام إضافية", rows: remaining.map(rowOf) });
  }

  return sections;
}

const handler = async (m, { conn, bot, text = "", prefix = "." }) => {
  const isOwnerUser = Boolean(
    m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }) || isDeveloper(m?.sender)
  );
  const isAdminUser = Boolean(m?.isAdmin || isOwnerUser);
  const isSubBot = Boolean(bot?.isSubBot);
  const grouped = collectCommandsByCategory(bot, { isOwnerUser, isAdminUser, isSubBot });
  const ownerInfo = resolveInstanceOwner({ bot, conn });
  const ownerName = ownerInfo?.name || IDENTITY.developerName || "Musashi";

  let totalCmds = 0;
  for (const [k, arr] of grouped) {
    if (k === "owner" && !isOwnerUser) continue;
    totalCmds += arr.length;
  }

  const arg = String(text || "").trim();
  const normArg = normalizeKey(arg);

  let messages = [];
  if (normArg === "الكل") {
    messages = formatAllChunks(grouped, { prefix, isOwnerUser });
  } else if (arg) {
    const num = Number(arg.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    const cat =
      (Number.isInteger(num) && getCategoryById(num)) ||
      CATEGORIES.find(
        (c) =>
          c.key === normArg ||
          c.aliases.includes(normArg) ||
          c.name.includes(arg)
      );

    if (!cat) {
      return m.reply(
        errorBox({
          title: `القسم «${arg}» غير موجود`,
          reason: "الرقم أو الاسم المكتوب لا يطابق أي قسم من أقسام البوت.",
          fix: `اكتب *${prefix}اوامر* لعرض قائمة الأقسام المرقمّة ثم اختر رقماً.`,
          example: `${prefix}اوامر 14`,
        })
      );
    }
    if (cat.key === "owner" && !isOwnerUser) {
      return m.reply(
        errorBox({
          title: "صلاحيات غير كافية",
          reason: "قسم اوامر المالك متاح للمالك فقط، وصلاحياتك الحالية لا تسمح بذلك.",
          fix: "استخدم بقية الأقسام المتاحة لك.",
          example: `${prefix}اوامر`,
        })
      );
    }
    const items = grouped.get(cat.key) || [];
    if (!items.length) {
      if (cat.key === "admin" && !isAdminUser && !isOwnerUser) {
        return m.reply("🛡️ هذا القسم مخصص لمشرفي المجموعة والمالك فقط.");
      }
      return m.reply(`📭 لا توجد أوامر متاحة لك حالياً في قسم *${cat.name}*.`);
    }
    messages = formatCategoryChunks(cat, items, prefix);
  } else {
    messages = [formatMainMenu(grouped, { prefix, ownerName, isOwnerUser, totalCmds })];
  }

  // قائمة تفاعلية مجمّعة حسب الاستخدام، مع بقاء أرقام الأقسام القديمة صالحة.
  const visibleCats = CATEGORIES.filter(
    (c) => (c.key !== "owner" || isOwnerUser) && (grouped.get(c.key) || []).length > 0
  );
  const channelUrl = bot?.config?.info?.urls?.channel || OFFICIAL_CHANNEL?.inviteUrl || "https://whatsapp.com/channel/0029Vb92AZxK0IBcXxUWEl3L";
  const sections = buildMenuSections(visibleCats, grouped, prefix);

  const stackedThreeButtons = [
    {
      name: "single_select",
      params: { title: "📂 اختر قسماً", sections },
    },
    {
      name: "cta_url",
      params: {
        display_text: "📢 القناة الرسمية",
        url: channelUrl,
      },
    },
    {
      name: "quick_reply",
      params: {
        display_text: "🏠 القائمة الرئيسية",
        id: `${prefix}اوامر`,
      },
    },
  ];

  // أزرار القائمة الرئيسية — نفس نمط بوت التلجرام المرجعي: قائمة أقسام + قناة + موقع رسمي
  const mainMenuButtons = [
    {
      name: "single_select",
      params: { title: "📂 الأوامر", sections },
    },
    {
      name: "cta_url",
      params: {
        display_text: "📢 القناة الرسمية",
        url: channelUrl,
      },
    },
    {
      name: "cta_url",
      params: {
        display_text: "🌸 تنصيب بوتي",
        url: OFFICIAL_SITE.url,
      },
    },
  ];

  const img = getThemeImage(bot);

  // القائمة الرئيسية: بانر Cyber-Samurai + الأزرار الثلاثة المتتالية عبر conn.sendButtonNormal المجرّبة في البوت القديم
  if (!arg) {
    const bannerPng = await renderMenuBannerCard({
      botName: IDENTITY.botName,
      ownerName,
      totalCommands: totalCmds,
      categoriesCount: visibleCats.length,
      prefix,
    }).catch(() => null);

    if (typeof conn?.sendButtonNormal === "function") {
      try {
        await conn.sendButtonNormal(
          m.chat,
          {
            media: bannerPng || { url: img },
            mediaType: "image",
            caption: messages[0],
            footer: IDENTITY.signature,
            buttons: mainMenuButtons,
            mentions: [m.sender].filter(Boolean),
          },
          m
        );
        return;
      } catch (err) {
        console.error("[MUSASHI] menu sendButtonNormal failed:", err?.message || err);
      }
    }

    if (typeof conn?.sendMessage === "function") {
      try {
        await sendSectionMenu(
          conn,
          m.chat,
          {
            title: IDENTITY.botName,
            body: messages[0],
            footer: IDENTITY.signature,
            buttonText: "📂 اختر قسماً",
            sections,
            image: bannerPng,
          },
          m
        );
        return;
      } catch {}
    }
  }

  // عرض قسم معين (مثل .اوامر 14): إذا كانت رسالة واحدة متوسطة نرسلها بـ sendButtonNormal مع نفس الأزرار الثلاثة،
  // وإذا كانت طويلة نرسلها كنص نظيف مضمون التسليم بصحّين (✓✓) بدون forwardedNewsletterMessageInfo
  if (messages.length === 1 && messages[0].length <= 2400 && typeof conn?.sendButtonNormal === "function") {
    try {
      await conn.sendButtonNormal(
        m.chat,
        {
          media: { url: img },
          mediaType: "image",
          caption: messages[0],
          footer: IDENTITY.signature,
          buttons: stackedThreeButtons,
          mentions: [m.sender].filter(Boolean),
        },
        m
      );
      return;
    } catch (err) {
      console.error("[MUSASHI] category sendButtonNormal failed:", err?.message || err);
    }
  }

  if (typeof conn?.sendMessage === "function") {
    for (let i = 0; i < messages.length; i++) {
      await conn.sendMessage(m.chat, { text: messages[i] }, i === 0 ? { quoted: m } : {}).catch(() => m.reply(messages[i]));
    }
    return;
  }

  for (const part of messages) {
    await m.reply(part);
  }
};

handler.command = [
  "الاوامر", "اوامر", "القائمة", "قائمة", "قائمه", "القائمة_الرئيسية", "المهام",
];
handler.category = "info";
handler.usage = ["اوامر", "القائمة"];
handler.desc = "عرض قائمة أوامر البوت المنظمة مع شرح شفاف ومفصل تحت كل أمر";

export default handler;
