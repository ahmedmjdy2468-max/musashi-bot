/**
 * 🔐 MUSASHI BOT · modules/auto/00-sub-guard.js
 * حاجز أمني مركزي يعمل قبل تنفيذ أي أمر في كل البوتات:
 * - البادئة الرسمية الوحيدة هي "." — أي رسالة لا تبدأ بالنقطة ليست أمراً (يفحصها المحلل المركزي).
 * - البوتات الفرعية ممنوعة من أوامر النظام (noSub): تُرفض وتُسجَّل في السجل الأمني.
 * - طبقة دفاع مستقلة عن قوائم الأوامر: الحماية في التنفيذ لا في الإخفاء.
 */
import {
  parseFlexibleCommand,
  extractCommandCandidates,
} from "../../core/normalizeArabic.js";
import { recordSecurityEvent } from "../../core/securityLog.js";

const SUB_BLOCK_MESSAGE =
  "⛔ هذا الأمر من أوامر النظام الحساسة ولا يمكن تنفيذه من البوت الفرعي — متاح للبوت الأساسي (المالك الأساسي) فقط.";

const LOG_DEDUP_WINDOW_MS = 30_000;
const MAX_DEDUP_KEYS = 200;
const lastLogged = new Map();

function shouldLog(sender, command) {
  const key = `${sender}::${command}`;
  const now = Date.now();
  const last = lastLogged.get(key) || 0;
  if (now - last < LOG_DEDUP_WINDOW_MS) return false;
  if (lastLogged.size > MAX_DEDUP_KEYS) {
    for (const [k, t] of lastLogged) {
      if (now - t > LOG_DEDUP_WINDOW_MS) lastLogged.delete(k);
    }
  }
  lastLogged.set(key, now);
  return true;
}

export default async function before(m, ctx = {}, bot = null) {
  const b = ctx?.bot || bot;
  const isSubBot =
    ctx?.isSubBot === true ||
    b?.isSubBot === true ||
    b?.constructor?.name === "SubBot";

  if (!isSubBot || !b) return false;

  const raw = String(m?.body || m?.text || "");
  const parsed = parseFlexibleCommand(raw);
  if (!parsed) return false;

  const candidates = extractCommandCandidates(parsed, 4);
  if (!candidates.length) return false;

  for (const cand of candidates) {
    let found = null;
    try {
      found =
        typeof b.findCommand === "function"
          ? b.findCommand(cand.command, false, true)
          : null;
    } catch {
      found = null;
    }
    if (!found?.noSub) continue;

    if (shouldLog(m?.sender || "", cand.command)) {
      recordSecurityEvent({
        chatId: m?.chat || "",
        sender: m?.sender || "",
        type: "sub_bot_privilege_escalation",
        reason: `noSub:${cand.command}`,
        action: "block",
      });
    }

    await m?.reply?.(SUB_BLOCK_MESSAGE);
    return true;
  }

  return false;
}
