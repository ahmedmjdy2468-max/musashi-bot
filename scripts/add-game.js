import fs from "node:fs";
import { GAME_CATALOG_PATH, checkMobileGameUrl, hasLocalGameRoute, normalizeGameUrl, validateGameEntry } from "../core/gameCatalog.js";

const input = process.argv[2];
if (!input) {
  console.error("الاستخدام: node scripts/add-game.js ./my-game.json");
  process.exit(2);
}

try {
  const entry = JSON.parse(fs.readFileSync(input, "utf8"));
  const catalog = JSON.parse(fs.readFileSync(GAME_CATALOG_PATH, "utf8"));
  const clean = validateGameEntry(entry, catalog);
  if (clean.type === "link" && clean.url.startsWith("/games/")) {
    if (!hasLocalGameRoute(clean)) throw new Error("رابط /games/... لا يطابق صفحة مسجلة في lib/gamesWeb.js وملفًا متجاوبًا في lib/webgames/.");
  } else if (clean.type === "link") {
    const checked = await checkMobileGameUrl(clean.url);
    clean.url = checked.finalUrl;
  }
  if (clean.url && catalog.some((g) => g.url && normalizeGameUrl(g.url) === normalizeGameUrl(clean.url))) throw new Error("الرابط النهائي بعد إعادة التوجيه مستخدم مسبقاً.");
  catalog.push(clean);
  const temp = `${GAME_CATALOG_PATH}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(catalog, null, 2)}\n`, "utf8");
  fs.renameSync(temp, GAME_CATALOG_PATH);
  console.log(`✅ أُضيفت اللعبة «${clean.name}» (${clean.id}) إلى data/games.json.`);
} catch (error) {
  console.error(`❌ لم تُضف اللعبة: ${error.message}`);
  process.exitCode = 1;
}
