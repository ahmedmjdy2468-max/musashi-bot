import { bindInstanceOwnerOnReady } from "../../core/config.js";
import { IDENTITY, getThemeImage, createAdReplyContext } from "../../core/theme.js";
import { collectMessageSenderAliases, preferredUserJid } from "../../core/identity.js";
import { buildSubOwnerMenuText } from "./sub_owner.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
function cleanPhoneDigits(val) {
  return String(val || "").split("@")[0].replace(/\D/g, "");
}

export const DEFAULT_MAX_SUB_BOTS = 20;
export const FIXED_PAIRING_CODE = "ABCD1234";

export function getSubBlacklist() {
  if (!Array.isArray(global.db?.subBlacklist)) {
    if (global.db) global.db.subBlacklist = [];
    return [];
  }
  return global.db.subBlacklist;
}

export function getMaxSubBots() {
  const val = Number(global.db?.maxSubBots);
  return Number.isFinite(val) && val > 0 ? val : DEFAULT_MAX_SUB_BOTS;
}

const run = async (m, { args, conn, bot }) => {
  if (global.db?.noSub) {
    return m.reply("🔴 *تنصيب البوتات الفرعية مغلق حالياً من قِبل مالك النسخة الرئيسية.*");
  }

  try {
    const installerJid = preferredUserJid([
      ...collectMessageSenderAliases(m),
      m.sender,
      m.chat,
    ]) || m.sender || m.chat;
    const num = cleanPhoneDigits(installerJid);

    if (!/^\d{8,15}$/.test(num)) {
      return m.reply("⚠️ رقم الهاتف غير صالح للتنصيب.");
    }

    // 1) التحقق من القائمة السوداء للأرقام
    const blacklist = getSubBlacklist();
    if (blacklist.includes(num)) {
      return m.reply("⛔ *رقمك محظور من تنصيب البوتات الفرعية من قِبل المطور.*");
    }

    const sub = global.subBots;
    if (!sub) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ نظام البوتات الفرعية غير متاح حالياً.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));

    // Prevent another user from hijacking an already-installed sub-bot session
    const existingList = sub.list?.() || [];
    const existingBot = existingList.find((b) => b.phone === num || b.id === num);
    if (existingBot && existingBot.connected) {
      return m.reply(
        `ℹ️ لديك نسخة فرعية متصلة بالفعل على الرقم *${num}*!\nاستخدم *.بوتاتي* لعرض حالتها أو *.ايقاف_بوتي* لإيقافها.`
      );
    }

    // 2) التحقق من الحد الأقصى لعدد البوتات الفرعية
    const maxSubBots = getMaxSubBots();
    if (!existingBot && existingList.length >= maxSubBots) {
      return m.reply(
        `⚠️ *تم الوصول إلى الحد الأقصى المسموح به للبوتات الفرعية (${maxSubBots} بوت).* حاول لاحقاً أو تواصل مع المطور.`
      );
    }

    const init = await m.reply(
      `⏳ جاري تجهيز كود الربط لتنصيب نسختك الخاصة على الرقم *${num}*...\n🔑 *رمز الربط الثابت:* \`${FIXED_PAIRING_CODE}\``
    );

    const state = { uid: null, pairDone: false, resolved: false, pending: null };
    const img = getThemeImage(bot);

    const cleanup = () => {
      sub.off("pair", handlers.pair);
      sub.off("ready", handlers.ready);
      sub.off("error", handlers.error);
    };

    const handlers = {
      pair: (id, code) => {
        if (state.pairDone) return;
        if (!state.uid) {
          state.pending = { id, code };
          return;
        }
        if (id !== state.uid) return;
        state.pairDone = true;
        Func.pair(conn, code, num, m, init);
      },
      ready: (id, sock) => {
        if (id !== state.uid || state.resolved) return;
        state.resolved = true;

        bindInstanceOwnerOnReady({
          sock,
          bot: { isSubBot: true, id: num },
          isSubBot: true,
          subId: num,
          installerJid: `${num}@s.whatsapp.net`,
          installerName: m.pushName || m.name || sock?.user?.name || `Owner ${num.slice(-4)}`,
        });

        Func.ready(conn, num, m, img, installerJid).catch(async (sendError) => {
          console.error("[MUSASHI] Failed to send sub-bot install confirmation:", sendError?.message || sendError);
          try { await m.reply("✅ تم التنصيب بنجاح، لكن تعذّر إرسال التأكيد إلى الخاص. راجع محادثة البوت أو استخدم .بوتاتي للتحقق."); } catch {}
        });
        cleanup();
      },
      error: (id, err) => {
        if (id !== state.uid || state.resolved) return;
        state.resolved = true;
        Func.error(conn, num, err, m);
        cleanup();
      },
    };

    sub.on("pair", handlers.pair);
    sub.on("ready", handlers.ready);
    sub.on("error", handlers.error);

    state.uid = await sub.add(num);

    if (state.pending?.id === state.uid && !state.pairDone) {
      state.pairDone = true;
      Func.pair(conn, state.pending.code, num, m, init);
    }

    setTimeout(() => {
      if (state.resolved) return;
      state.resolved = true;
      Func.timeout(conn, m, state.pairDone);
      cleanup();
    }, 120000);
  } catch (error) {
        console.error("[MUSASHI][plugins/subs/sub.js] exception", error?.stack || error);
    await m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

run.command = ["تنصيب", "ربط_فرعي"];
run.noSub = true;
run.usage = ["تنصيب"];
run.category = "sub";

run.desc = "تنصيب بوت فرعي عبر كود الاقتران";
export default withPrimaryGuard(run, "sub");
export async function sendInstallConfirmation(conn, num, m, img, installerJid) {
    const ownerName = global.db?.subConfigs?.[num]?.ownerName || m.pushName || num;
    const message = {
      text: [
        `✅ *تم تفعيل وتنصيب نسختك بنجاح!*`,
        ``,
        `🔱 *البوت:* ${IDENTITY.botName}`,
        `👑 *مالك النسخة:* ${ownerName}`,
        `👨🏻‍💻 *المطور الأصلي:* ${IDENTITY.developerName}`,
        `📱 *الرقم المرتبط:* ${num}`,
        ``,
        `> *تم تشغيل النسخة بوضع الصلاحيات المحدودة لحماية مجموعاتك.*`,
        `> *لن تحذف الرسائل أو تطرد الأعضاء تلقائياً؛ ويمكنك ترقيتها يدوياً عند الحاجة.*`,
        `> *${IDENTITY.signature}*`,
      ].join("\n"),
      contextInfo: createAdReplyContext(m.sender, { img }),
    };

    // Installations started in a group must reach the installer privately.
    // In a private chat, retain the exact PN/LID JID of that open conversation.
    const destination = m.isGroup
      ? (m.sender || installerJid || m.chat)
      : (m.chat || m.sender || installerJid);
    const sent = await conn.sendMessage(destination, message, m.isGroup ? {} : { quoted: m });
    if (!sent?.key?.id) throw new Error("لم يؤكد واتساب إرسال رسالة نجاح التنصيب");
    // الرسالة الثانية: قائمة أوامر صاحب البوت الفرعي
    const menuMessage = {
      text: buildSubOwnerMenuText(),
      contextInfo: createAdReplyContext(m.sender, { img }),
    };
    try {
      await conn.sendMessage(destination, menuMessage, m.isGroup ? {} : { quoted: sent });
    } catch (menuError) {
      console.error("[MUSASHI] Failed to send sub-owner commands menu:", menuError?.message || menuError);
    }

    try { await m.react?.("✅"); } catch {}
    return sent;
}

const Func = {
  pair: async (conn, code, num, m) => {
    const finalCode = code || FIXED_PAIRING_CODE;
    await conn.sendButton(
      m.chat,
      {
        imageUrl: IDENTITY.images[0],
        bodyText: [
          `🔐 *نظام تنصيب البوتات الفرعية — ${IDENTITY.botName}*`,
          `⊱⋅ ──────────── ⋅⊰`,
          `📱 *الرقم:* ${num}`,
          `🔑 *كود الاقتران:* \`${finalCode}\` (الرمز الثابت: \`${FIXED_PAIRING_CODE}\`)`,
          `👑 *مالك النسخة:* ${m.pushName || num}`,
          `👨🏻‍💻 *المطور الأصلي:* ${IDENTITY.developerName}`,
          `⊱⋅ ──────────── ⋅⊰`,
          `> *افتح واتساب > الأجهزة المرتبطة > ربط جهاز برقم الهاتف > أدخل الكود أعلاه*`,
        ].join("\n"),
        footerText: IDENTITY.signature,
        buttons: [{ name: "cta_copy", params: { display_text: "📋 نسخ كود الاقتران", copy_code: finalCode } }],
        mentions: [m.sender],
        interactiveConfig: {
          buttons_limits: 10,
          list_title: IDENTITY.shortName,
          button_title: "نسخ الكود",
          canonical_url: "https://whatsapp.com",
        },
      },
      global.reply_status || m
    );
  },

  ready: sendInstallConfirmation,

  error: async (conn, num, err, m) => {
    console.error("[MUSASHI][sub pairing]", err?.stack || err);
    await m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  },

  timeout: async (conn, m, pairDone) => {
    await m.reply(
      pairDone
        ? `⏰ تم إرسال الكود لكن انتهت مهلة الـ 120 ثانية دون تأكيد الربط من تطبيق واتساب.`
        : `⏰ انتهت المهلة دون استلام كود الاقتران. حاول مرة أخرى.`
    );
  },
};
