/**
 * MUSASHI menu style kit — framed section bars, circled command lines and credits.
 * Every footer resolves to the instance developer (DEVELOPER_NAME, default: AHMED MAGDI).
 */
import { DEVELOPER, IDENTITY } from "./theme.js";

export const MENU_BORDER = "❖━═━━━═╊⊰❄️⊱╉═━━━═━❖";
export const SPARK_DIVIDER = "✧❖✧❖✧❖✧❖";

const CIRCLED_UNITS = ["❶", "❷", "❸", "❹", "❺", "❻", "❼", "❽", "❾", "❿"];
const CIRCLED_TENS = ["⑪", "⑫", "⑬", "⑭", "⑮", "⑯", "⑰", "⑱", "⑲", "⑳"];
const CIRCLED_TENS_PLUS = ["㉑", "㉒", "㉓", "㉔", "㉕", "㉖", "㉗", "㉘", "㉙", "㉚", "㉛", "㉜", "㉝", "㉞", "㉟"];
const CIRCLED_FORTIES = ["㊱", "㊲", "㊳", "㊴", "㊵", "㊶", "㊷", "㊸", "㊹", "㊺", "㊻", "㊼", "㊽", "㊾", "㊿"];

export function circled(n) {
  const num = Math.max(1, Math.floor(Number(n) || 1));
  if (num <= 10) return CIRCLED_UNITS[num - 1];
  if (num <= 20) return CIRCLED_TENS[num - 11];
  if (num <= 35) return CIRCLED_TENS_PLUS[num - 21];
  if (num <= 50) return CIRCLED_FORTIES[num - 36];
  return `(${num})`;
}

export function sectionBar(title, icon = "❄️") {
  return [MENU_BORDER, `┃⌯${icon}︙ 〘 ${title} 〙`, MENU_BORDER].join("\n");
}

export function commandLine(index, usage, prefix = ".") {
  return `> *${circled(index)} ➥/${usage}*`;
}

/** وصف خفيف أسفل اسم الأمر؛ واتساب لا يوفّر لوناً شفافاً للنص. */
export function descriptionLine(description) {
  const text = String(description || "").replace(/\s+/g, " ").trim();
  return text ? `_${text}_` : "";
}

export function creditLine() {
  return `𝐁𝐘┇${DEVELOPER.name}`;
}

export function plainCreditLine() {
  return `BY | ${DEVELOPER.name}`;
}

export function footerBar(title, icon = "❄️") {
  return [MENU_BORDER, `┃⌯${icon}︙ 〘 ${title} 〙`, MENU_BORDER, `> *${creditLine()}*`].join("\n");
}

export function sparkBox(rows) {
  return [SPARK_DIVIDER, ...rows.map((r) => `  ${r}`), SPARK_DIVIDER].join("\n");
}

export function infoBox(rows) {
  const bar = "  ─────────────";
  const top = " ╭──────────────╮";
  const bottom = " ╰──────────────╯";
  return [bar, top, ...rows.map((r) => ` | ${r}`), bottom, bar].join("\n");
}

export function menuCreditFooter() {
  return `${MENU_BORDER}\n> *${creditLine()}*`;
}

export const STYLE_IDENTITY = IDENTITY;

export default {
  MENU_BORDER,
  SPARK_DIVIDER,
  circled,
  sectionBar,
  commandLine,
  descriptionLine,
  creditLine,
  plainCreditLine,
  footerBar,
  sparkBox,
  infoBox,
  menuCreditFooter,
};
