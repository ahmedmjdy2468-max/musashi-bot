/**
 * 💸 MUSASHI BOT · modules/auto/00-bank-transfers.js
 * before hook: تنفيذ الحوالات البنكية المجدولة المستحقة (نمط lazy مثل فائدة الوديعة).
 * يُنفَّذ مرة كل دقيقة كحد أقصى (خانق زمني في الذاكرة) — وأي استثناء لا يعطّل البوت أبداً.
 * المنطق الحقيقي في core/bankAdvanced.js → processDueScheduledTransfers().
 */
import { processDueScheduledTransfers } from "../../core/bankAdvanced.js";

const THROTTLE_MS = 60 * 1000;
let lastRun = 0;

export default async function before() {
  try {
    const now = Date.now();
    if (now - lastRun < THROTTLE_MS) return false;
    lastRun = now;
    await processDueScheduledTransfers({ now });
  } catch {}
  return false;
}
