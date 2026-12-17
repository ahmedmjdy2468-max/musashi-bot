/**
 * 💸 MUSASHI BOT · modules/auto/00-bank-transfers.js
 * before hook: تنفيذ الحوالات البنكية المجدولة المستحقة (نمط lazy مثل فائدة الوديعة).
 * يُنفَّذ مرة كل دقيقة كحد أقصى (خانق زمني في الذاكرة) — وأي استثناء لا يعطّل البوت أبداً.
 * المنطق الحقيقي في core/bankAdvanced.js → processDueScheduledTransfers().
 * قبل التنفيذ: بوابة الحد اليومي الموحّد (gateScheduledTransfers) تحجز
 * مبالغ المستحقة ضمن المتبقي في عدّاد التحويل الواحد وتؤجّل ما فوقه
 * لليوم التالي — فلا تتجاوز الحوالات المجدولة الحد مهما كثرت. الحجز
 * يُحرَّر إن فشل التنفيذ (رصيد/قفل) حتى لا يُحسب تحويل لم يحدث.
 */
import { processDueScheduledTransfers } from "../../core/bankAdvanced.js";
import { gateScheduledTransfers, releaseScheduledReservations } from "../../lib/bank/bankCore.js";

const THROTTLE_MS = 60 * 1000;
let lastRun = 0;

/** تنفيذ المستحق ضمن الحد الموحّد — قابل للاستدعاء المباشر في الاختبارات. */
export async function runDueScheduledTransfers({ now = Date.now() } = {}) {
  const gate = gateScheduledTransfers(global.db, { now });
  let results;
  try {
    results = await processDueScheduledTransfers({ now });
  } catch (e) {
    releaseScheduledReservations(global.db, gate.reservations, { now });
    throw e;
  }
  const executed = new Set((results || []).filter((r) => r?.ok).map((r) => r.transfer?.id));
  releaseScheduledReservations(
    global.db,
    gate.reservations.filter((r) => !executed.has(r.id)),
    { now },
  );
  return { results, deferred: gate.deferred };
}

export default async function before() {
  try {
    const now = Date.now();
    if (now - lastRun < THROTTLE_MS) return false;
    lastRun = now;
    await runDueScheduledTransfers({ now });
  } catch {}
  return false;
}
