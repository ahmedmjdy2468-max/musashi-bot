/**
 * 🔱 MUSASHI BOT — حياة موساشي RPG (Batch 4)
 * .حياة_موساشي لوحة الحياة · .مزرعة ازرع/احصد/وسّع · .طبخ [وصفة]/كل <طبق>
 * .تعدين · .حطب · .حدادة اصنع/أصلح <أداة> · .حيواني تبنى/أطعم/العب/نظف
 * .كهف_المغامرة [1-3] PvE (ليست .زنزانة الغاتشا) · .مهنة اختر <مهنة>
 * (تقدّم حرفي بلا راتب — الراتب من .وظائف) · .سوق_المزارع بع/أسعار
 * .مخزون_الحياة · .تأمل_الحياة
 * اقتصاد المون بسقوف وتبريد وطاقة — لا قمار ولا سرقة لاعبين.
 */
import {
  lifeStatus, farmPlant, farmHarvest, farmExpand, cookDish, eatDish,
  mineOre, chopWood, smithCraft, smithRepair, petAdopt, petCare,
  caveRun, chooseProfession, marketSell, marketPrices, meditate,
  CROPS, RECIPES, TOOLS, PROFESSIONS, PET_SPECIES, formatWait,
  MARKET_DAILY_CAP, PET_ADOPT_COST, PLOT_EXPAND_COST,
} from "../../core/rpgLife.js";

const HELP = [
  "🌿 *حياة موساشي — محاكاة حياة الساموراي*",
  "• *.مزرعة* أرضك · *.مزرعة ازرع قمح* · *.مزرعة احصد* · *.مزرعة وسّع*",
  "• *.طبخ* الوصفات · *.طبخ خبز* · *.طبخ كل خبز* (طاقة)",
  "• *.تعدين* حجر/حديد/ذهب · *.حطب* خشب للحدادة",
  "• *.حدادة* أدوات حياة · *.حدادة اصنع معول_حجر* · *.حدادة أصلح منجل*",
  "• *.حيواني* رفيقك · *.حيواني تبنى قط سحابة* · أطعم/العب/نظف",
  "• *.كهف_المغامرة 1* مغامرة PvE (حتى 3) — بلا رهان ولا خسارة مال",
  "• *.مهنة* تقدّمك الحرفي · *.مهنة اختر مزارع*",
  `• *.سوق_المزارع أسعار* · *.سوق_المزارع بع قمح 2* (سقف بيع ${MARKET_DAILY_CAP} مون/يوم)`,
  "• *.مخزون_الحياة* موادك وأدواتك · *.تأمل_الحياة* استعد طاقة",
  "> زنزانة الآثار للغاتشا: *.زنزانة* · راتب الوظيفة: *.وظائف*",
].join("\n");

function profLine(prof) {
  if (!prof) return "";
  return `\n🧰 +${prof.xp} خبرة ${prof.profession.name} (مستوى ${prof.level})${prof.leveledUp ? " 🎉 ارتفع مستواك!" : ""}`;
}
function gainedText(gained) {
  return gained.map((g) => `${g.icon} ${g.name} ×${g.qty}`).join(" · ");
}

const handler = async (m, { command, text = "" }) => {
  const cmd = String(command || "");
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const sub = words[0] || "";
  const jid = m.sender;
  const eventId = m.id ? `rpg:${m.id}` : null;
  const dup = (r) => r?.duplicate ? m.reply("✅ نُفّذ طلبك من قبل — لم يتكرر الخصم أو المنح.") : null;

  if (cmd === "حياة_موساشي") {
    if (sub) return m.reply(HELP);
    const st = lifeStatus(jid);
    const ready = st.plots.filter((p) => p.ready).length;
    return m.reply([
      "🌿 *حياة موساشي*",
      `🪙 المون: *${st.balance}* · 🔋 الطاقة: *${st.energy}/${st.energyMax}*`,
      `🌱 الأرض: ${st.plots.length}/${st.plotCount} مزروعة${ready ? ` — *${ready} جاهز للحصاد*` : ""}`,
      st.profession ? `🧰 المهنة: ${st.profession.icon} ${st.profession.name} — مستوى ${st.profession.level} (${st.profession.xp} خبرة)` : "🧰 بلا مهنة بعد — *.مهنة اختر مزارع*",
      st.pet ? `🐾 الرفيق: ${st.pet.speciesInfo.icon} ${st.pet.name} — مستوى ${st.pet.level} · شبع ${st.pet.hunger} · سعادة ${st.pet.happiness}` : `🐾 بلا رفيق — *.حيواني تبنى قط سحابة* (${PET_ADOPT_COST} مون)`,
      `🏪 بيع اليوم: ${st.soldToday}/${st.marketCap} مون · 🕳️ كهف اليوم: ${st.dungeonRuns}/${st.dungeonCap}`,
      "",
      HELP,
    ].join("\n"));
  }

  if (cmd === "مزرعة") {
    if (["ازرع", "زرع", "plant"].includes(sub)) {
      const r = await farmPlant(jid, words.slice(1).join(" "), { eventId });
      return dup(r) || m.reply(r.ok
        ? `🌱 زرعت ${r.crop.icon} *${r.crop.name}* (-${r.crop.seedCost} مون) — ينضج بعد ${formatWait(r.readyInMs)}.\nالأرض ${r.plotsUsed}/${r.plotCount} · رصيدك ${r.balance} · طاقتك ${r.energy}${profLine(r.prof)}`
        : `❌ ${r.error}`);
    }
    if (["احصد", "حصاد", "harvest"].includes(sub)) {
      const r = await farmHarvest(jid, { eventId });
      return dup(r) || m.reply(r.ok
        ? `🧺 *حصادك:* ${gainedText(r.gained)}\n> بِع في *.سوق_المزارع* أو اطبخ بـ *.طبخ* · طاقتك ${r.energy}${profLine(r.prof)}`
        : `❌ ${r.error}`);
    }
    if (["وسّع", "وسع", "توسيع", "expand"].includes(sub)) {
      const r = await farmExpand(jid, { eventId });
      return dup(r) || m.reply(r.ok
        ? `🌱 وسّعت أرضك إلى *${r.plotCount} قطع* (-${PLOT_EXPAND_COST} مون) · رصيدك ${r.balance}`
        : `❌ ${r.error}`);
    }
    const st = lifeStatus(jid);
    const lines = st.plots.length
      ? st.plots.map((p, i) => `${i + 1}. ${p.crop.icon} ${p.crop.name} — ${p.ready ? "*جاهز! احصد: .مزرعة احصد*" : `بعد ${formatWait(p.waitMs)}`}`)
      : ["📭 لا شيء مزروع بعد."];
    const seeds = Object.values(CROPS).map((c) => `${c.icon} ${c.name}: بذور ${c.seedCost} مون · نمو ${formatWait(c.growMs)} · حصاد ×${c.yield} · بيع ${c.sell}/حبة`).join("\n");
    return m.reply([`🌱 *مزرعتك* (${st.plots.length}/${st.plotCount} قطع · طاقة ${st.energy})`, ...lines, "", seeds, "> ازرع: *.مزرعة ازرع قمح* · وسّع الأرض: *.مزرعة وسّع*"].join("\n"));
  }

  if (cmd === "طبخ") {
    if (["كل", "كُل", "eat"].includes(sub)) {
      const r = await eatDish(jid, words.slice(1).join(" "), { eventId });
      return dup(r) || m.reply(r.ok ? `🍽️ أكلت ${r.item.icon} *${r.item.name}* — طاقتك الآن 🔋 ${r.energy}` : `❌ ${r.error}`);
    }
    if (!sub) {
      const lines = Object.values(RECIPES).map((r) =>
        `${r.icon} *${r.name}* — ${Object.entries(r.needs).map(([id, q]) => `${id === "wheat" ? "قمح" : id === "herb" ? "أعشاب" : id === "tomato" ? "طماطم" : "يقطين"}×${q}`).join("+")}${r.needsTool ? " + قدر حديد" : ""}`);
      return m.reply(["🍳 *وصفات مطبخ موساشي*", ...lines, "> اطبخ: *.طبخ خبز* · كل لاستعادة الطاقة: *.طبخ كل خبز* · بِع الفائض: *.سوق_المزارع*"].join("\n"));
    }
    const r = await cookDish(jid, words.join(" "), { eventId });
    return dup(r) || m.reply(r.ok
      ? `🍳 طبخت ${r.recipe.icon} *${r.recipe.name}* ×${r.qty} — طاقتك ${r.energy}${profLine(r.prof)}\n> كُله: *.طبخ كل ${r.recipe.name.split(" ")[0]}* أو بِعه في *.سوق_المزارع*`
      : `❌ ${r.error}`);
  }

  if (cmd === "تعدين") {
    const r = await mineOre(jid, { eventId });
    return dup(r) || m.reply(r.ok
      ? `⛏️ *من المنجم:* ${gainedText(r.gained)} · طاقتك ${r.energy}${profLine(r.prof)}\n> بِع الخام أو اصنع أدوات بـ *.حدادة*`
      : `❌ ${r.error}`);
  }

  if (cmd === "حطب") {
    const r = await chopWood(jid, { eventId });
    return dup(r) || m.reply(r.ok
      ? `🪓 جمعت 🪵 *خشب ×${r.qty}* · طاقتك ${r.energy}${profLine(r.prof)}`
      : `❌ ${r.error}`);
  }

  if (cmd === "حدادة") {
    if (["اصنع", "صنع", "craft"].includes(sub)) {
      const r = await smithCraft(jid, words.slice(1).join("_"), { eventId });
      return dup(r) || m.reply(r.ok
        ? `🔨 صنعت ${r.tool.icon} *${r.tool.name}* (متانة ${r.tool.durability}) · رصيدك ${r.balance}${profLine(r.prof)}`
        : `❌ ${r.error}`);
    }
    if (["أصلح", "اصلح", "إصلاح", "اصلاح", "repair"].includes(sub)) {
      const r = await smithRepair(jid, words.slice(1).join("_"), { eventId });
      return dup(r) || m.reply(r.ok
        ? `🔨 أصلحت ${r.tool.icon} *${r.tool.name}* — متانة كاملة ${r.tool.durability} · رصيدك ${r.balance}${profLine(r.prof)}`
        : `❌ ${r.error}`);
    }
    const st = lifeStatus(jid);
    const lines = Object.values(TOOLS).map((t) => {
      const owned = st.tools.find((x) => x.id === t.id);
      return `${t.icon} *${t.name}* — ${Object.entries(t.needs).map(([id, q]) => `${{ stone: "حجر", wood: "خشب", iron: "حديد" }[id]}×${q}`).join("+")}${t.mon ? ` + ${t.mon} مون` : ""}${owned ? ` · تملكه (متانة ${owned.durability}/${t.durability})` : ""}`;
    });
    return m.reply(["🔨 *حدادة أدوات الحياة* (ليست أسلحة قتال)", ...lines, "> اصنع: *.حدادة اصنع معول_حجر* · أصلح: *.حدادة أصلح منجل* (مادة + 10 مون)"].join("\n"));
  }

  if (cmd === "حيواني") {
    if (["تبنى", "تبنّى", "تبني", "adopt"].includes(sub)) {
      const r = await petAdopt(jid, words[1] || "", words.slice(2).join(" "), { eventId });
      return dup(r) || m.reply(r.ok
        ? `🐾 تبنّيت ${r.pet.speciesInfo.icon} *${r.pet.name}* (-${PET_ADOPT_COST} مون) · رصيدك ${r.balance}\n> أطعمه: *.حيواني أطعم* · العب معه: *.حيواني العب*`
        : `❌ ${r.error}`);
    }
    const careMap = { "أطعم": "feed", "اطعم": "feed", "العب": "play", "نظف": "clean", "نظّف": "clean" };
    if (careMap[sub]) {
      const r = await petCare(jid, careMap[sub], { eventId });
      return dup(r) || m.reply(r.ok
        ? `${r.pet.speciesInfo.icon} *${r.pet.name}* ${r.note} — شبع ${r.pet.hunger}/100 · سعادة ${r.pet.happiness}/100 · مستوى ${r.pet.level}${profLine(r.prof)}`
        : `❌ ${r.error}`);
    }
    const st = lifeStatus(jid);
    if (!st.pet) {
      const species = Object.values(PET_SPECIES).map((s) => `${s.icon} ${s.name}`).join(" · ");
      return m.reply(`🐾 *رفيق الحياة* — التبنّي ${PET_ADOPT_COST} مون\n${species}\n> مثال: *.حيواني تبنى قط سحابة*`);
    }
    const p = st.pet;
    return m.reply([
      `${p.speciesInfo.icon} *${p.name}* (${p.speciesInfo.name}) — مستوى ${p.level}`,
      `🍽️ الشبع: ${p.hunger}/100 · 😊 السعادة: ${p.happiness}/100 · ⭐ خبرة ${p.xp}`,
      "> *.حيواني أطعم* (محصول/طبق) · *.حيواني العب* · *.حيواني نظف*",
      "> رفيق سعيد يساعدك في *.كهف_المغامرة*",
    ].join("\n"));
  }

  if (cmd === "كهف_المغامرة") {
    const r = await caveRun(jid, sub || 1, { eventId });
    if (dup(r)) return dup(r);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    return m.reply(r.success
      ? `🕳️ *كهف المغامرة — عمق ${r.depth}*\n${r.foe.icon} واجهت ${r.foe.name} وتجاوزته!\n🪙 +${r.mon} مون · ⭐ +${r.xp} خبرة${r.gained.length ? `\n🎒 غنيمة: ${gainedText(r.gained)}` : ""}\n🔋 طاقتك ${r.energy} · جولات متبقية اليوم ${r.runsLeft}${profLine(r.prof)}`
      : `🕳️ *كهف المغامرة — عمق ${r.depth}*\n${r.foe.icon} ${r.foe.name} صدّك هذه المرة — خرجت سالماً بلا خسارة مال أو مواد.\n⭐ +${r.xp} خبرة · 🔋 طاقتك ${r.energy} · جولات متبقية اليوم ${r.runsLeft}${profLine(r.prof)}\n> رفيق سعيد ومعول حديد ومهنة مروّض ترفع فرصك`);
  }

  if (cmd === "مهنة") {
    if (["اختر", "اختيار", "choose"].includes(sub)) {
      const r = await chooseProfession(jid, words.slice(1).join(" "), { eventId });
      return dup(r) || m.reply(r.ok
        ? `🧰 مهنتك الحرفية: ${r.profession.icon} *${r.profession.name}* — مستوى ${r.profession.level}\n> مارس نشاطها لتكسب خبرة ومكافآت إنتاج. (راتب الوظيفة من *.وظائف* البنك، منفصل)`
        : `❌ ${r.error}`);
    }
    const st = lifeStatus(jid);
    const lines = Object.values(PROFESSIONS).map((p) =>
      `${p.icon} *${p.name}*${st.profession?.id === p.id ? ` — مهنتك (مستوى ${st.profession.level}، ${st.profession.xp} خبرة)` : ""}`);
    return m.reply(["🧰 *المهن الحرفية* — تقدّم ومكافآت إنتاج، بلا راتب", ...lines, "> اختر: *.مهنة اختر مزارع* · التغيير مرة كل 24 ساعة وخبرة كل مهنة محفوظة", "> راتب الوظيفة اليومي منفصل: *.وظائف*"].join("\n"));
  }

  if (cmd === "سوق_المزارع") {
    if (["بع", "بيع", "sell"].includes(sub)) {
      const r = await marketSell(jid, words[1] || "", words[2] || "1", { eventId });
      return dup(r) || m.reply(r.ok
        ? `🏪 بعت ${r.item.icon} *${r.item.name}* ×${r.qty} بـ 🪙 *${r.total} مون* · رصيدك ${r.balance}\n> بيع اليوم ${r.soldToday}/${r.cap} مون`
        : `❌ ${r.error}`);
    }
    const st = lifeStatus(jid);
    const lines = marketPrices().map((it) => {
      const owned = st.inv.find((x) => x.id === it.id)?.qty || 0;
      return `${it.icon} ${it.name}: ${it.sell} مون${owned ? ` · تملك ×${owned}` : ""}`;
    });
    return m.reply([`🏪 *سوق المزارع* — بيع اليوم ${st.soldToday}/${st.marketCap} مون`, ...lines, "> بِع: *.سوق_المزارع بع قمح 2* أو *.سوق_المزارع بع قمح الكل*"].join("\n"));
  }

  if (cmd === "مخزون_الحياة") {
    const st = lifeStatus(jid);
    const items = st.inv.length ? st.inv.map((it) => `${it.icon} ${it.name} ×${it.qty} (بيع ${it.sell})`) : ["📭 فارغ — ازرع أو عدّن أو اجمع حطباً."];
    const tools = st.tools.length ? st.tools.map((t) => `${t.icon} ${t.name} — متانة ${t.durability}/${t.maxDurability}`) : ["لا أدوات بعد — *.حدادة*"];
    return m.reply(["🎒 *مخزون الحياة* (مواد المزرعة والمطبخ والمنجم)", ...items, "", "🧰 *الأدوات:*", ...tools, "> حقيبة المتجر ومواد الغاتشا منفصلة: *.حقيبتي*"].join("\n"));
  }

  if (cmd === "تأمل_الحياة") {
    const r = await meditate(jid, { eventId });
    return dup(r) || m.reply(r.ok ? `🧘 تأملت بهدوء — طاقتك 🔋 ${r.energy}` : `❌ ${r.error}`);
  }

  return m.reply(HELP);
};

handler.command = ["حياة_موساشي", "مزرعة", "طبخ", "تعدين", "حطب", "حدادة", "حيواني", "كهف_المغامرة", "مهنة", "سوق_المزارع", "مخزون_الحياة", "تأمل_الحياة"];
handler.usage = ["حياة_موساشي", "مزرعة ازرع قمح", "مزرعة احصد", "طبخ خبز", "تعدين", "حطب", "حدادة اصنع معول_حجر", "حيواني تبنى قط سحابة", "كهف_المغامرة 1", "مهنة اختر مزارع", "سوق_المزارع بع قمح 2", "مخزون_الحياة", "تأمل_الحياة"];
handler.category = "rpg";
handler.desc = "حياة موساشي RPG: مزرعة وطبخ وتعدين وحطب وحدادة أدوات حياة وحيوان أليف وكهف مغامرة PvE ومهنة حرفية وسوق مزارع بسقوف مون وطاقة وتبريد — بلا قمار ولا سرقة لاعبين.";
export default handler;
