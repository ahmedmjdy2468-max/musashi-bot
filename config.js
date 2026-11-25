/**
 * 🔱 MUSASHI BOT · config.js
 * نقطة الإعدادات الرئيسية للمشروع (على نمط Al-Jin).
 */
export * from "./core/config.js";
export { IDENTITY, DEVELOPER, OFFICIAL_CHANNEL } from "./core/theme.js";

export const BOT_CONFIG = {
  prefixes: [".", "/", "!"],
  modulesPath: "./modules",
  ghostMemoryTTL: 24 * 60 * 60 * 1000, // 24 hours
};
