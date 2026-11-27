/**
 * 🔱 MUSASHI BOT · modules/auto/02-nav-buttons.js
 * before hook: يعترض استجابات أزرار واتساب (m.isButtonResponse) قبل تفسير الأوامر
 * ويوجّهها عبر نواة التنقّل core/navigation.js — يجعل كل زر ينفّذ أمراً حقيقياً.
 */
import { handleButtonResponse } from "../../core/navigation.js";

export default async function before(m, ctx = {}) {
  try {
    return await handleButtonResponse(m, ctx);
  } catch {
    return false;
  }
}
