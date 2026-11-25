/**
 * 🔱 MUSASHI BOT · core/paths.js
 * مسارات التخزين المنظمة (state/, vault/, fonts/, assets/) على نمط Al-Jin.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "..");
export const STATE_DIR = path.join(ROOT_DIR, "state");
export const VAULT_DIR = path.join(STATE_DIR, "vault");
export const FONTS_DIR = path.join(ROOT_DIR, "fonts");
export const ASSETS_DIR = path.join(ROOT_DIR, "assets");

export function statePath() {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  return STATE_DIR;
}

export function inState(file) {
  statePath();
  return path.join(STATE_DIR, file);
}

export function vaultPath() {
  fs.mkdirSync(VAULT_DIR, { recursive: true });
  return VAULT_DIR;
}

export function vaultMediaName(ext = ".bin") {
  const safeExt = String(ext || ".bin").startsWith(".") ? ext : `.${ext}`;
  return path.join(
    vaultPath(),
    `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${safeExt}`
  );
}

export function dropFromVault(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {}
}
