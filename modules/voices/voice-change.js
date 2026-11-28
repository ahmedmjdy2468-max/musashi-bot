/**
 * 🎙️ MUSASHI BOT — قسم تغيير الاصوات (نمط Toki بحقوق AHMED MAGDI)
 * ----------------------------------------------------------------
 *  .مؤثرات          → قائمة المؤثرات الصوتية كاملة
 *  .تحدث <نص>       → البوت يتحدث بصوت توجي (Fish Audio + fallback مجاني)
 *  .قل <نص>         → نفس تحدث (TTS)
 *  .صوت <النوع>     → تغيير صوت مقطع مقتبس (رجل/امرأة/طفل/روبوت/توجي...)
 *  .فويس <النوع>    → نفس صوت
 */
import { VOICE_EFFECTS, TTS_STYLES, generateVoiceNoteTTS, applyAudioFilter } from "./voice1.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { IDENTITY } from "../../core/theme.js";
import { MENU_BORDER, circled, creditLine } from "../../core/menuStyle.js";

const VOICE_KINDS = {
  توجي: { filter: TTS_STYLES.toji.filter, desc: "صوت توجي العميق (نمط JJK)" },
  رجل: { filter: TTS_STYLES.premium.filter, desc: "صوت رجالي عميق وفخم" },
  امرأة: { filter: "asetrate=44100*1.16,aresample=44100,atempo=0.93,dynaudnorm", desc: "صوت نسائي" },
  انثى: { filter: "asetrate=44100*1.16,aresample=44100,atempo=0.93,dynaudnorm", desc: "صوت نسائي" },
  طفل: { filter: "asetrate=44100*1.35,aresample=44100,atempo=0.95", desc: "صوت طفل" },
  عملاق: { filter: "asetrate=44100*0.6,aresample=44100,atempo=1.25", desc: "صوت عملاق ضخم" },
  روبوت: { filter: "afftfilt=\"real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75\"", desc: "صوت آلي (روبوت)" },
  وحش: { filter: "asetrate=44100*0.55,aresample=44100,atempo=1.2,aecho=0.8:0.88:60:0.4", desc: "صوت وحش مرعب" },
  شيطان: { filter: "asetrate=44100*0.65,aresample=44100,atempo=1.1,vibrato=f=6:d=0.5", desc: "صوت شيطاني" },
  فضائي: { filter: "asetrate=44100*1.15,aresample=44100,vibrato=f=12:d=0.8,aecho=0.8:0.88:40:0.4", desc: "صوت كائن فضائي" },
  سنجاب: { filter: "asetrate=44100*1.5,aresample=44100,atempo=0.95", desc: "صوت سنجاب حاد" },
  هامس: { filter: "highpass=f=1000,volume=0.8", desc: "همس خفيض" },
  سريع: { filter: "atempo=1.6", desc: "تسريع الصوت 1.6x" },
  بطيء: { filter: "atempo=0.7", desc: "تبطيئ الصوت 0.7x" },
  راديو: { filter: "highpass=f=300,lowpass=f=3000,acrusher=level_in=2:level_out=1:bits=8:mode=log:aa=1", desc: "صوت راديو قديم" },
  هاتف: { filter: "highpass=f=400,lowpass=f=3400", desc: "صوت مكالمة هاتفية" },
};

const VOICE_KIND_ALIASES = new Map();
for (const key of Object.keys(VOICE_KINDS)) VOICE_KIND_ALIASES.set(normalizeArabic(key), key);

function effectsMenu() {
  const rows = VOICE_EFFECTS.filter((e) => e?.cmd);
  const lines = rows.map((e, i) => `> *${circled(i + 1)} ➥/${e.cmd}* ${e.desc ? `— ${e.desc}` : ""}`);
  return [
    MENU_BORDER,
    `┃⌯🎙️︙ 〘 قـسـم تـغـيـيـر الاصـوات 〙`,
    MENU_BORDER,
    ...lines,
    "",
    `*طريقة الاستخدام:* ردّ على مقطع صوتي واكتب اسم المؤثر`,
    `*مثال:* رد على الرسالة الصوتية واكتب \`.${rows[0]?.cmd || "ثقيل"}\``,
    `*تحدث:* \`.تحدث اهلا بك\` — البوت يتكلم بصوت توجي`,
    MENU_BORDER,
    `> *${IDENTITY.signature}*`,
    `> ${creditLine()}`,
  ].join("\n");
}

function voiceKindsMenu(command) {
  const keys = Object.keys(VOICE_KINDS);
  const lines = keys.map((k, i) => `> *${circled(i + 1)} ➥/${command} ${k}* — ${VOICE_KINDS[k].desc}`);
  return [
    MENU_BORDER,
    `┃⌯🎙️︙ 〘 اصـوات تـغـيـيـر الـصـوت 〙`,
    MENU_BORDER,
    ...lines,
    "",
    `*الاستخدام:* ردّ على مقطع صوتي واكتب \`.${command} <النوع>\``,
    MENU_BORDER,
    `> *${IDENTITY.signature}*`,
    `> ${creditLine()}`,
  ].join("\n");
}

const handler = async (m, { conn, args = [], text = "", command }) => {
  const cmd = normalizeArabic(String(command || ""));
  const isEffectsList = cmd === normalizeArabic("مؤثرات");
  const isTts = cmd === normalizeArabic("تحدث") || cmd === normalizeArabic("قل");
  const isVoiceChange = cmd === normalizeArabic("صوت") || cmd === normalizeArabic("فويس");

  if (isEffectsList) return m.reply(effectsMenu());

  if (isTts) {
    const ttsText = String(text || "").trim();
    if (!ttsText) {
      return m.reply([
        MENU_BORDER,
        `┃⌯🎙️︙ *تـحـدث (نـص إلـى صـوت)*`,
        MENU_BORDER,
        `> ┃ ⌯✎︙ \`.تحدث <نص>\``,
        `> ┃ ⌯💬︙ \`.تحدث اهلا بكم في بوت موساشي\``,
        `> ┃ ⌯🔊︙ يتكلم بصوت توجي عبر Fish Audio`,
        MENU_BORDER,
        `> *${IDENTITY.signature}*`,
        `> ${creditLine()}`,
      ].join("\n"));
    }

    try {
      await m.react?.("🎙️");
      const oggBuffer = await generateVoiceNoteTTS(ttsText, { lang: "ar", gender: "ذكر", style: "toji" });
      if (!oggBuffer || oggBuffer.length < 100) throw new Error("الصوت الناتج تالف");

      await conn.sendMessage(
        m.chat,
        { audio: oggBuffer, mimetype: "audio/ogg; codecs=opus", ptt: true },
        { quoted: m }
      );
      await m.react?.("✅");
    } catch (err) {
      console.error("[MUSASHI][plugins/voices/voice-change.js] tts exception", err?.stack || err);
      await m.react?.("❌");
      return m.reply(`╭─┄┄┄┄┄┈⦿ ❌ خطأ ⦿┈┄┄┄┄┄╮
┃ تعذّر توليد الصوت، حاول مرة أخرى.
╰─┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄╯`);
    }
    return;
  }

  if (isVoiceChange) {
    const kindKey = VOICE_KIND_ALIASES.get(normalizeArabic(String(args[0] || "").trim()));
    if (!kindKey) return m.reply(voiceKindsMenu(String(command || "صوت")));

    const target = m.quoted || m;
    const isAudio = target?.isAudio || /audio|voice/i.test(String(target?.mimetype || ""));
    if (!isAudio) {
      return m.reply([
        MENU_BORDER,
        `┃⌯🎙️︙ *تـغـيـيـر الـصـوت*`,
        MENU_BORDER,
        `> ردّ على رسالة صوتية ثم اكتب: \`.${command} ${args[0] || kindKey}\``,
        `> *الأصوات:* ${Object.keys(VOICE_KINDS).join(" · ")}`,
        MENU_BORDER,
        `> *${IDENTITY.signature}*`,
        `> ${creditLine()}`,
      ].join("\n"));
    }

    try {
      await m.react?.("🎙️");
      const buffer = await target.download?.();
      if (!buffer || buffer.length < 1024) throw new Error("تعذّر قراءة المقطع الصوتي");

      const kind = VOICE_KINDS[kindKey];
      const processed = await applyAudioFilter(Buffer.from(buffer), kind.filter, true);

      await conn.sendMessage(
        m.chat,
        { audio: processed.buffer, mimetype: processed.mimetype, ptt: processed.ptt },
        { quoted: m }
      );
      await m.react?.("✅");
    } catch (err) {
      console.error("[MUSASHI][plugins/voices/voice-change.js] exception", err?.stack || err);
      await m.react?.("❌");
      return m.reply(`╭─┄┄┄┄┄┈⦿ ❌ خطأ ⦿┈┄┄┄┄┄╮
┃ تعذّر معالجة المقطع الصوتي، تأكد أنه سليم.
╰─┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄╯`);
    }
    return;
  }
};

handler.usage = ["مؤثرات", "تحدث <نص>", "قل <نص>", "صوت <النوع>", "فويس <النوع>"];
handler.category = "voices";
handler.command = ["مؤثرات", "تحدث", "قل", "صوت", "فويس"];
handler.desc = "قسم تغيير الاصوات: مؤثرات صوتية، تحدث (نص إلى صوت بصوت توجي)، وتغيير صوت المقاطع (صوت/فويس)";

export default handler;
