/**
 * 🔱 MUSASHI BOT · modules/auto/00-weekly-ranking.js
 * محرك خلفية: يدفع مكافآت التصنيف الأسبوعي للأبطال عند بداية أسبوع جديد
 * (lazily — عند أول رسالة بعد اكتمال الأسبوع، بلا مؤقتات ولا حلقات نشطة).
 * يرجع false دائماً — لا يستهلك الرسالة ولا يعدّل أي نظام قديم.
 */
import { payWeeklyRewards } from "../../core/weeklyRanking.js";

const THROTTLE_MS = 120_000; // كل دقيقتين على الأكثر
let lastRun = 0;

export default async function before() {
  const now = Date.now();
  if (now - lastRun < THROTTLE_MS) return false;
  lastRun = now;
  try {
    await payWeeklyRewards({ now });
  } catch {}
  return false;
}
