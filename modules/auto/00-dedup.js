/**
 * 🔱 MUSASHI BOT · modules/auto/00-dedup.js
 * خطاف مبكر يمنع إعادة معالجة الرسالة نفسها أكثر من مرة عند إعادة الاتصال أو تكرار الحدث.
 */
import { markAndCheckDuplicateMessage } from "../../core/messageDedup.js";

export default async function before(m) {
  if (!m) return false;
  const msgId = m?.key?.id || m?.id;
  if (!msgId) return false;
  if (m.__musashiDedupChecked) return false;
  m.__musashiDedupChecked = true;
  return markAndCheckDuplicateMessage(`${m.chat || ""}:${msgId}`);
}
