/**
 * 🔱 MUSASHI BOT · core/vars.js
 * قراءة المتغيرات والمفاتيح من state/vars.json ثم process.env.
 */
import { inState } from "./paths.js";
import { readJson, writeJsonAtomic } from "./state-io.js";

const VARS_FILE = () => inState("vars.json");

export function getAllVars() {
  return readJson(VARS_FILE(), {});
}

export function getVar(key, fallback = "") {
  const k = String(key || "").trim();
  if (!k) return fallback;
  const saved = getAllVars();
  if (saved[k] !== undefined && saved[k] !== "") return String(saved[k]);
  if (process.env[k] !== undefined && process.env[k] !== "") return String(process.env[k]);
  return fallback;
}

export function setVar(key, value) {
  const k = String(key || "").trim();
  if (!k) return false;
  const saved = getAllVars();
  if (value === null || value === undefined || value === "") {
    delete saved[k];
  } else {
    saved[k] = String(value);
  }
  return writeJsonAtomic(VARS_FILE(), saved);
}
