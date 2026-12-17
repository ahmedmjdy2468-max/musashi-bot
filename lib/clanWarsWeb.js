/**
 * ⚔️ MUSASHI BOT · lib/clanWarsWeb.js
 * ساحة العشائر: قتالات العشائر + الأسلحة في صفحة واحدة — بنفس نمط lib/arenaWeb.js تمامًا.
 * الغاتشا رسميًا في /games/gacha وحدها؛ /clanwars?tab=gacha يُحوَّل إليها مع حفظ t/c/u/n.
 * - GET /clanwars               → lib/webgames/clanwars.html (تبويبا عشائر/أسلحة)
 * - GET /api/clanwars/state?t=  → حالة موقّعة (توكن bankWeb)
 * - POST /api/clanwars/action   → أفعال قتال/خزنة/ترقية بمنع تكرار
 * تُستدعى من مُوجِّه lib/gamesWeb.js (انظر INTEGRATION.md).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { signWebToken, verifyWebToken, publicWebBase, GAMES_TOKEN_TTL_MS } from "./bankWeb.js";
import { createClanWarsHandler } from "./clanwars/server.js";
import { getClanWarsEngine } from "./clanwars/botStore.js";
import { createUnifiedService } from "./clanwars/unified.js";
import { botArsenal } from "./clanwars/botArsenal.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const CLANWARS_PAGE = path.join(__dirname, "webgames", "clanwars.html");

/** رابط ساحة العشائر الموقّع — null إذا لم يُضبط عنوان HTTPS عام (GAMES_URL). */
export function clanWarsLink(chatId, sender, pushName = "") {
  const base = publicWebBase();
  if (!base) return null;
  const token = signWebToken({ u: sender, c: chatId, ttlMs: GAMES_TOKEN_TTL_MS });
  const params = new URLSearchParams({ c: String(chatId || ""), u: String(sender || ""), n: String(pushName || ""), t: token });
  return `${base}/clanwars?${params.toString()}`;
}

const handler = createClanWarsHandler({
  engine: () => getClanWarsEngine(),
  service: createUnifiedService({ engine: () => getClanWarsEngine(), arsenal: botArsenal }),
  verifyToken: (t) => verifyWebToken(t),
  pageHtml: () => fs.existsSync(CLANWARS_PAGE)
    ? fs.readFileSync(CLANWARS_PAGE, "utf8")
    : "<!doctype html><html lang=ar dir=rtl><body>صفحة قتالات العشائر غير موجودة</body></html>",
});

export async function handleClanWarsWebRequest(req, res, url, parts) {
  return handler(req, res, url, parts);
}
