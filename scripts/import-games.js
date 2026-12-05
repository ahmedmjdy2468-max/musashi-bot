import fs from "node:fs";
import path from "node:path";
import { GAME_CATALOG_PATH, checkMobileGameUrl, hasLocalGameRoute, normalizeGameUrl, validateGameEntry } from "../core/gameCatalog.js";

const input = process.argv[2];
const apply = process.argv.includes("--apply");
if (!input) {
  console.error("الاستخدام: node scripts/import-games.js ./candidates.json [--apply]");
  process.exit(2);
}

try {
  const candidates = JSON.parse(fs.readFileSync(path.resolve(input), "utf8"));
  if (!Array.isArray(candidates)) throw new Error("ملف المرشحين يجب أن يكون مصفوفة JSON.");
  if (candidates.length > 200) throw new Error("قسّم الاستيراد إلى دفعات لا تتجاوز 200 رابط لتجنب ضغط الشبكة.");
  const catalog = JSON.parse(fs.readFileSync(GAME_CATALOG_PATH, "utf8"));
  const added = [], seenIds = new Set(catalog.map((g) => g.id.toLowerCase()));
  const seenUrls = new Set(catalog.filter((g) => g.url).map((g) => normalizeGameUrl(g.url)));
  let skipped = 0;
  for (const candidate of candidates) {
    try {
      const game = validateGameEntry(candidate, []);
      if (seenIds.has(game.id.toLowerCase()) || (game.url && seenUrls.has(normalizeGameUrl(game.url)))) {
        console.log(`↩️ مكرر، تم تجاوزه: ${game.id}`); skipped += 1; continue;
      }
      if (!hasLocalGameRoute(game)) throw new Error("المسار المحلي غير مسجل أو صفحة اللعبة غير متجاوبة.");
      if (game.type === "link" && !game.url.startsWith("/games/")) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        const checked = await checkMobileGameUrl(game.url);
        game.url = checked.finalUrl;
      }
      if (game.url && seenUrls.has(normalizeGameUrl(game.url))) throw new Error("الرابط النهائي بعد إعادة التوجيه مكرر.");
      added.push(game);
      seenIds.add(game.id.toLowerCase());
      if (game.url) seenUrls.add(normalizeGameUrl(game.url));
      console.log(`✅ صالح للجوال: ${game.id}`);
    } catch (error) {
      console.log(`❌ تم تجاوز مرشح: ${error.message}`);
      skipped += 1;
    }
  }
  console.log(`النتيجة: صالح ${added.length} · متجاوز ${skipped}${apply ? " · سيتم الحفظ" : " · معاينة فقط (أضف --apply للحفظ)"}.`);
  if (apply && added.length) {
    const temp = `${GAME_CATALOG_PATH}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify([...catalog, ...added], null, 2)}\n`, "utf8");
    fs.renameSync(temp, GAME_CATALOG_PATH);
  }
} catch (error) {
  console.error(`❌ فشل استيراد القائمة: ${error.message}`);
  process.exitCode = 1;
}
