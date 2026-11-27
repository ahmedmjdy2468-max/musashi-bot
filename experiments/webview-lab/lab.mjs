#!/usr/bin/env node
/**
 * 🔬 MUSASHI WEBVIEW LAB — اختبار مستقل 100% خارج البوت الأساسي.
 *
 * لا يستورد أي ملف من core/ أو modules/ أو lib/ الخاصة بالبوت.
 * له جلسة معزولة خاصة به داخل experiments/webview-lab/tmp/ (متجاهلة من git).
 *
 * الأوامر:
 *   node lab.mjs verify            → بناء offline للرسائل + تحقق بروتوكولي (بدون شبكة)
 *   node lab.mjs build             → نفس verify لكن بدون assert (طباعة فقط)
 *   node lab.mjs send <jid>        → جلسة معزولة (QR أو --pair <رقم>) وإرسال 4 نماذج للفحص على الهاتف
 *
 * النماذج الأربعة المُرسلة في وضع send:
 *   1) quick_reply            → عنصر تحكم: هل تصل الرسائل التفاعلية أصلاً؟
 *   2) cta_url                → عنصر تحكم: المتصفح الخارجي (السلوك القديم المعروف)
 *   3) cta_webview (Test D)   → وصفة merchant_url + webview_presentation=full (المجربة على Android 2026-10-07)
 *   4) open_webview           → زر Native Flow بالاسم المباشر open_webview
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateWAMessageFromContent, proto } from "@whiskeysockets/baileys";

const LAB_DIR = dirname(fileURLToPath(import.meta.url));
const DUMP_PATH = join(LAB_DIR, "lab-dump.json");

// ---------------------------------------------------------------------------
// بناة الأزرار (مطابقة لوصفات المصادر المتحقق منها)
// ---------------------------------------------------------------------------

export function quickReplyButton(id, displayText) {
  return {
    name: "quick_reply",
    buttonParamsJson: JSON.stringify({ display_text: displayText, id }),
  };
}

export function ctaUrlButton(displayText, url) {
  return {
    name: "cta_url",
    buttonParamsJson: JSON.stringify({ display_text: displayText, url }),
  };
}

export function ctaWebviewButton(displayText, url) {
  return {
    name: "cta_url",
    buttonParamsJson: JSON.stringify({
      display_text: displayText,
      url,
      merchant_url: url,
      webview_presentation: "full",
      webview_interaction: true,
      payment_link_preview: false,
    }),
  };
}

export function openWebviewButton(title, url) {
  return {
    name: "open_webview",
    buttonParamsJson: JSON.stringify({
      title,
      link: { in_app_webview: true, url },
    }),
  };
}

// ---------------------------------------------------------------------------
// بناء الرسالة التفاعلية + عقد الـ relay المطلوبة
// ---------------------------------------------------------------------------

export function buildInteractiveMessage(jid, { title = "", body = "", footer = "", buttons = [] }) {
  return {
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2,
        },
        interactiveMessage: proto.Message.InteractiveMessage.create({
          header: proto.Message.InteractiveMessage.Header.create({
            title,
            hasMediaAttachment: false,
          }),
          body: proto.Message.InteractiveMessage.Body.create({ text: body }),
          footer: proto.Message.InteractiveMessage.Footer.create({ text: footer }),
          nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({ buttons }),
        }),
      },
    },
  };
}

export function relayNodes(jid, { aiBadge = true } = {}) {
  const nodes = [
    {
      tag: "biz",
      attrs: {},
      content: [
        {
          tag: "interactive",
          attrs: { type: "native_flow", v: "1" },
          content: [{ tag: "native_flow", attrs: { v: "9", name: "mixed" } }],
        },
      ],
    },
  ];
  if (aiBadge && !String(jid).endsWith("@g.us")) {
    nodes.push({ tag: "bot", attrs: { biz_bot: "1" } });
  }
  return nodes;
}

/** يبني رسالة كاملة جاهزة للإرسال: (message, key, relayNodes) */
export function buildFull(jid, { title, body, footer, buttons, url }) {
  const content = buildInteractiveMessage(jid, { title, body, footer, buttons });
  const msg = generateWAMessageFromContent(jid, content, { userJid: "0@s.whatsapp.net" });
  return { message: msg.message, key: msg.key, nodes: relayNodes(jid) };
}

// ---------------------------------------------------------------------------
// النماذج الأربعة
// ---------------------------------------------------------------------------

export function buildTestVariants(jid, url) {
  return [
    {
      id: "A_quick_reply",
      label: "عنصر تحكم: زر رد سريع (يجب أن يعمل دائماً)",
      ...buildFull(jid, {
        title: "🔬 WEBVIEW LAB (1/4)",
        body: "عنصر تحكم — زر رد سريع.\nإن وصلت هذه البطاقة مع زر قابل للضغط فالقناة التفاعلية سليمة.",
        footer: "MUSASHI Webview Lab • تجربة مستقلة",
        buttons: [quickReplyButton("lab_control_ok", "✅ زر تحكم")],
      }),
    },
    {
      id: "B_cta_url",
      label: "عنصر تحكم: cta_url (متصفح خارجي — السلوك القديم)",
      ...buildFull(jid, {
        title: "🔬 WEBVIEW LAB (2/4)",
        body: "زر cta_url عادي — يجب أن يفتح المتصفح الخارجي (Chrome)، وليس داخل واتساب.",
        footer: "MUSASHI Webview Lab • تجربة مستقلة",
        buttons: [ctaUrlButton("🌐 فتح في المتصفح", url)],
      }),
    },
    {
      id: "C_cta_webview",
      label: "وصفة Test D: cta_url + merchant_url + webview_presentation=full",
      ...buildFull(jid, {
        title: "🔬 WEBVIEW LAB (3/4)",
        body: "وصفة CTA Webview — يجب أن تفتح داخل واتساب بعد شاشة «تصفح موقع نشاط تجاري بأمان».",
        footer: "MUSASHI Webview Lab • تجربة مستقلة",
        buttons: [ctaWebviewButton("📲 فتح داخل واتساب", url)],
      }),
    },
    {
      id: "D_open_webview",
      label: "زر Native Flow مباشر: name=open_webview",
      ...buildFull(jid, {
        title: "🔬 WEBVIEW LAB (4/4)",
        body: "زر open_webview عبر Native Flow مع link.in_app_webview=true.",
        footer: "MUSASHI Webview Lab • تجربة مستقلة",
        buttons: [openWebviewButton("عرض داخل التطبيق", url)],
      }),
    },
  ];
}

// ---------------------------------------------------------------------------
// وضع verify (offline): تحقق بروتوكولي بدون شبكة
// ---------------------------------------------------------------------------

function assertHttps(url) {
  const u = new URL(url);
  if (u.protocol !== "https:") throw new Error(`الرابط يجب أن يكون HTTPS: ${url}`);
}

async function verify(url) {
  assertHttps(url);
  const jid = "1234567890@s.whatsapp.net";
  const variants = buildTestVariants(jid, url);
  const dump = [];

  for (const v of variants) {
    if (!v.key?.id) throw new Error(`[${v.id}] فشل توليد messageId — الرسالة غير مشفّرة بروتوكولياً`);
    if (!v.message?.viewOnceMessage?.message?.interactiveMessage) {
      throw new Error(`[${v.id}] البنية خاطئة: لا يوجد viewOnceMessage → interactiveMessage`);
    }
    const flow = v.message.viewOnceMessage.message.interactiveMessage.nativeFlowMessage;
    if (!Array.isArray(flow?.buttons) || flow.buttons.length !== 1) {
      throw new Error(`[${v.id}] لا توجد أزرار native flow`);
    }
    const btn = flow.buttons[0];
    const params = JSON.parse(btn.buttonParamsJson);

    if (v.id === "A_quick_reply") {
      if (btn.name !== "quick_reply" || params.id !== "lab_control_ok") throw new Error("[A] زر التحكم غير سليم");
    }
    if (v.id === "B_cta_url") {
      if (btn.name !== "cta_url" || params.url !== url || params.merchant_url) {
        throw new Error("[B] cta_url التحكم غير سليم (يجب بدون webview hints)");
      }
    }
    if (v.id === "C_cta_webview") {
      if (btn.name !== "cta_url") throw new Error("[C] الاسم يجب أن يبقى cta_url");
      if (params.merchant_url !== url) throw new Error("[C] merchant_url مفقود");
      if (params.webview_presentation !== "full") throw new Error("[C] webview_presentation=full مفقود");
      if (params.webview_interaction !== true) throw new Error("[C] webview_interaction=true مفقود");
    }
    if (v.id === "D_open_webview") {
      if (btn.name !== "open_webview") throw new Error("[D] الاسم يجب أن يكون open_webview");
      if (params.link?.in_app_webview !== true) throw new Error("[D] link.in_app_webview=true مفقود");
      if (params.link?.url !== url) throw new Error("[D] link.url غير مطابق");
      if (!params.title) throw new Error("[D] title مفقود");
    }

    if (v.nodes[0].tag !== "biz" || v.nodes[0].content[0].tag !== "interactive") {
      throw new Error(`[${v.id}] عقدة biz → interactive مفقودة`);
    }
    dump.push({
      id: v.id,
      label: v.label,
      buttonName: btn.name,
      params: params,
      relayNodes: v.nodes.map((n) => n.tag),
      messageId: v.key.id,
    });
    console.log(`  ✅ ${v.id} — ${v.label}`);
  }

  writeFileSync(DUMP_PATH, JSON.stringify({ url, generatedAt: new Date().toISOString(), variants: dump }, null, 2));
  console.log(`\n📦 تم حفظ البنية الكاملة في ${DUMP_PATH}`);
  console.log("✅ VERIFY PASSED — البنية بروتوكولياً سليمة (ترميز protobuf نجح لكل النماذج).");
}

// ---------------------------------------------------------------------------
// وضع send: جلسة معزولة + إرسال حقيقي + مراقبة الردود
// ---------------------------------------------------------------------------

async function send(jid, url, opts = {}) {
  assertHttps(url);
  const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestBaileysVersion } =
    await import("@whiskeysockets/baileys");
  const qrcode = (await import("qrcode-terminal")).default;

  const sessionDir = join(LAB_DIR, "tmp", "session-lab");
  mkdirSync(sessionDir, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

  const sock = makeWASocket({
    version,
    auth: state,
    browser: Browsers.ubuntu("MUSASHI Webview Lab"),
    printQRInTerminal: false,
    markOnlineOnConnect: false,
  });

  if (opts.pairNumber && !sock.authState.creds.registered) {
    const code = await sock.requestPairingCode(opts.pairNumber);
    console.log(`\n🔑 كود الربط: ${code}  (أدخله في واتساب خلال دقيقة)`);
  }

  let sent = false;
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", async (u) => {
    if (u.qr) {
      console.log("\n📱 امسح رمز QR (جلسة معزولة للمختبر — لا تمس جلسة البوت):");
      qrcode.generate(u.qr, { small: true });
    }
    if (u.connection === "open" && !sent) {
      sent = true;
      console.log(`\n🟢 متصل. جارٍ إرسال 4 نماذج إلى ${jid} ...`);
      const variants = buildTestVariants(jid, url);
      for (const v of variants) {
        try {
          await sock.relayMessage(jid, v.message, { messageId: v.key.id, additionalNodes: v.nodes });
          console.log(`  📤 أُرسل ${v.id} — ${v.label}`);
        } catch (e) {
          console.log(`  ❌ فشل إرسال ${v.id}: ${e.message}`);
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
      console.log("\n⏱️ راقب الهاتف لمدة 3 دقائق. أثناءها أراقب الردود ورسائل الأخطاء...");
      console.log("   تحقق على الهاتف: (1) لا توجد «Unsupported message» (2) نموذج C يفتح داخل واتساب (3) نموذج D يفتح داخل واتساب (4) في iOS/Web: ماذا يحدث؟");
    }
    if (u.connection === "close") {
      const code = u.lastDisconnect?.error?.output?.statusCode;
      if (code !== DisconnectReason.loggedOut) {
        console.log("🔄 إعادة اتصال...");
        send(jid, url, opts);
      } else {
        console.log("🚪 جلسة المختبر سُجلت الخروج.");
        process.exit(0);
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    for (const m of messages) {
      if (m.key.remoteJid !== jid || m.key.fromMe) continue;
      const rm = m.message || {};
      const interactive = rm.interactiveResponseMessage;
      let pressed = null;
      if (interactive) {
        try { pressed = JSON.parse(interactive.nativeFlowResponseMessage?.paramsJson || "{}").id; } catch {}
        if (!pressed) pressed = interactive.singleSelectReply?.selectedRowId;
      }
      const text = rm.conversation || rm.extendedTextMessage?.text || "";
      console.log(`\n📥 [${type}] رد وارد${pressed ? ` — زر: ${pressed}` : text ? ` — نص: ${text}` : ` — نوع: ${Object.keys(rm).join(",")}`}`);
    }
  });

  sock.ev.on("messages.update", (updates) => {
    for (const u of updates) {
      if (u.update?.status === 3 && u.key?.fromMe) console.log(`✓ وصلت وقرأها الجهاز: ${u.key.id}`);
      if (u.update?.status === 2 && u.key?.fromMe) console.log(`✓ تسليم للجهاز: ${u.key.id}`);
    }
  });

  setTimeout(() => {
    console.log("\n⌛ انتهت مراقبة 3 دقائق — أغلق المختبر.");
    process.exit(0);
  }, 180000);
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const [, , cmd, arg, ...rest] = process.argv;
const flagPair = rest.includes("--pair") ? rest[rest.indexOf("--pair") + 1] : null;
const flagUrlIdx = process.argv.indexOf("--url");
const url = flagUrlIdx > -1 ? process.argv[flagUrlIdx + 1] : "https://traidmody.com/";

try {
  if (cmd === "verify" || cmd === "build") {
    console.log(`🔬 WEBVIEW LAB — تحقق بروتوكولي offline (بدون شبكة، بدون جلسة)\nالرابط: ${url}\n`);
    await verify(url);
  } else if (cmd === "send" && arg) {
    console.log(`🔬 WEBVIEW LAB — إرسال حقيقي بجلسة معزولة إلى ${arg}\nالرابط: ${url}\n`);
    await send(arg, url, { pairNumber: flagPair });
  } else {
    console.log("الاستخدام:\n  node lab.mjs verify              تحقق offline\n  node lab.mjs send <jid> [--pair <رقم>] [--url https://...]  إرسال حقيقي");
  }
} catch (e) {
  console.error(`❌ [WEBVIEW LAB] ${e.message}`);
  process.exit(1);
}
