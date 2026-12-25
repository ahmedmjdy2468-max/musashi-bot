/**
 * اكتشاف + خصوصية صدارة + «حسابي» + لوحة تحكم (PR #30).
 * تشغيل: node --test test/discover-privacy.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { displayJid, safeUserName, containsFullPhone, maskJid } from "../core/privacy.js";
import { buildTop, topWhatsAppText, topCardSvg } from "../lib/bank/leaderboard.js";
import { SECTIONS, buildLink, searchSections } from "../lib/panel/panelCore.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

// أرقام اختبار موسومة — ليست أرقام أشخاص حقيقيين
const A = "96890000001@s.whatsapp.net"; // بلا اسم → مقنّع
const B = "96890000002@s.whatsapp.net"; // اسم عرض
const C = "96890000003@s.whatsapp.net"; // الاسم المحفوظ هو الرقم نفسه
function db() {
  return {
    users: {
      [A]: { mon: 9000, level: 9 },
      [B]: { mon: 5000, level: 12, name: "محارب_الاختبار" },
      [C]: { mon: 3000, level: 7, name: "96890000003" },
    },
    bank: { accounts: {}, loans: {} },
    clans: {},
  };
}

test("خصوصية: اسم العرض أولًا، وغيابه/كونه رقمًا = رمز مقنّع", () => {
  assert.equal(displayJid(B, "محارب_الاختبار"), "محارب_الاختبار");
  assert.equal(displayJid(A, ""), maskJid(A));
  assert.equal(displayJid(C, "96890000003"), maskJid(C));
  assert.equal(displayJid(C, "+968 9000 0003"), maskJid(C));
  assert.equal(safeUserName(db(), A), maskJid(A));
  assert.ok(!containsFullPhone(maskJid(A), [A]));
});

test("صدارة rich/power: لا رقم كامل في الصفوف ولا نص واتساب ولا SVG ولا منشن", () => {
  for (const kind of ["rich", "power"]) {
    const { rows, me } = buildTop(db(), { kind, me: A });
    const payload = JSON.stringify({ rows: rows.map(({ jid, ...r }) => r), me: { name: me.name } });
    assert.ok(!containsFullPhone(payload, [A, B, C]), `${kind}: تسريب رقم في API`);
    assert.equal(rows.find((r) => r.jid === B).name, "محارب_الاختبار");
    const { text, mentions } = topWhatsAppText(db(), { kind, me: A });
    assert.ok(!containsFullPhone(text, [A, B, C]), `${kind}: تسريب رقم في واتساب`);
    assert.deepEqual(mentions, [], "لا منشن @رقم في الصدارة");
    assert.ok(!/@\d{7,}/.test(text));
    const svg = topCardSvg(db(), { kind, me: A });
    assert.ok(!containsFullPhone(svg, [A, B, C]), `${kind}: تسريب رقم في SVG`);
  }
});

test("لا صدارة أخرى تعرض الرقم: richlist/ألعاب/ويب/غارة/غاتشا/API نقاط", () => {
  for (const f of ["modules/bank/richlist.js", "modules/games/leaderboard.js",
    "modules/games/webLeaderboard.js", "modules/duels/boss_raid.js"]) {
    const src = read(f);
    assert.ok(!/@\$\{[^}]*split\("@"\)\[0\]/.test(src), `${f}: منشن برقم`);
    assert.match(src, /safeUserName|displayJid|bankSafeName/, `${f}: اسم آمن`);
  }
  assert.match(read("core/gacha.js"), /displayJid\(jid, u\.name/);
  const g = read("lib/gamesWeb.js");
  assert.match(g, /scores: getWebScores[\s\S]*?displayJid\(s\.player, s\.name\)/, "API النقاط مقنّع وبلا jid");
  assert.ok(!g.includes('`@${entry.player.split("@")[0]}`'));
});

test("اكتشاف: كل قسم ظاهر في المركز واللوحة والقائمة والبنك بأمره الواحد", () => {
  const hub = read("lib/webgames/hub.html");
  for (const s of ["/games/gacha", "/weapons", "/bank", "/top", "/panel", ".غاتشا", ".الاسلحة", ".بنك", ".توب", ".لوحة_البوت"])
    assert.ok(hub.includes(s), `hub يفتقد ${s}`);
  assert.ok(!hub.includes('"/games/" + x.game + "&room="'), "رابط غرفة مكسور");
  const ids = SECTIONS.map((s) => s.id);
  for (const id of ["gacha", "weapons", "bank", "games", "clans"]) assert.ok(ids.includes(id), `قسم لوحة مفقود ${id}`);
  assert.ok(searchSections("غاتشا").some((s) => s.id === "gacha"));
  assert.ok(searchSections("اسلحة").some((s) => s.id === "weapons"));
  const bank = read("lib/webgames/bank-top.html");
  for (const s of ['data-go="/hub"', 'data-go="/games/gacha"', 'data-go="/weapons"', 'data-go="/panel"'])
    assert.ok(bank.includes(s), `بنك يفتقد ${s}`);
  assert.ok(bank.includes("sunset-samurai.webp"), "الصورة الذهبية محفوظة حرفيًا");
  const menu = read("modules/system/menu.js");
  for (const s of ["الاسلحة", "توب", "مركز_الألعاب", "لوحة_البوت"]) assert.ok(menu.includes(s), `قائمة تفتقد ${s}`);
  const panelLink = read("modules/bank/panel_link.js");
  for (const s of ["/panel", "/hub", "/games/gacha", "/weapons", "/bank", "/top"])
    assert.ok(panelLink.includes(s), `لوحة_البوت يفتقد زر ${s}`);
  // عقد التوكن المقيّد: توكن panel لا يتجاوز اللوحة لأي قسم آخر — الغاتشا
  // تُفتح برابطها المقيّد الخاص من واتساب (.غاتشا)، واللوحة تجمع المداخل فقط.
  const gacha = SECTIONS.find((s) => s.id === "gacha").links[0];
  assert.equal(buildLink(gacha, { token: "T", user: "u", chat: "c" }), "/games/gacha");
  assert.equal(buildLink({ href: "/panel", token: true }, { token: "T" }), "/panel?t=T");
});

test("«حسابي» لا يفرغ ولا يعلق: مهلة + إعادة محاولة + تطبيع قبل الإخفاء", () => {
  const bank = read("lib/webgames/bank-top.html");
  assert.match(bank, /AbortController/);
  assert.match(bank, /إعادة المحاولة/);
  assert.match(bank, /v\.limits = \{[^}]*\.\.\.\(v\.limits/);
  const buildAt = bank.indexOf("el.innerHTML = html");
  const hideAt = bank.indexOf('getElementById("bankEmpty").hidden = true');
  assert.ok(buildAt > 0 && hideAt > buildAt, "الإخفاء بعد نجاح البناء فقط");
  assert.match(bank, /safeName\(r\.name\)/, "حارس قناع عميل للصدارة");
});

test("لوحة التحكم: مسار /panel مربوط وروابطها الداخلية معروفة للموجّه", () => {
  const g = read("lib/gamesWeb.js");
  assert.match(g, /handleUnifiedPanelWebRequest\(req, res, url, parts\)/);
  const panel = read("lib/webgames/panel.html");
  for (const s of ['data-go="/games/gacha"', 'data-go="/weapons"', 'data-go="/bank"', ".لوحة_البوت"])
    assert.ok(panel.includes(s), `لوحة تفتقد ${s}`);
  assert.ok(!panel.includes("me.data.phone"), "لا رقم هاتف في شارة اللوحة");
});

test("صياغة سكربتات الصفحات سليمة (لا كسر صامت يعلّق اللوحة/البنك/المركز)", () => {
  for (const f of ["lib/webgames/panel.html", "lib/webgames/bank-top.html", "lib/webgames/hub.html"]) {
    const html = read(f);
    const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
      .map((m) => m[1]).filter((s) => s.trim());
    assert.ok(scripts.length, `${f}: لا سكربت`);
    for (const s of scripts) {
      const body = s.replace(/^\s*import[\s\S]*?;\s*$/gm, ""); // import الوحدة فقط
      assert.doesNotThrow(() => new Function(body), `${f}: خطأ صياغة في سكربت مضمّن`);
    }
  }
});
