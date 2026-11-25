/**
 * 🔱 MUSASHI BOT · core/botScope.js
 * طبقة العزل الموحّدة بين البوت الرئيسي والـ Sub-Bots برقم subId:
 * - البوت الرئيسي يستخدم المساحة القياسية: global.db.groups و global.db.settings
 * - كل بوت فرعي (يحمل subId/id/phone) يملك مساحة مستقلة ومعزولة بالكامل في:
 *     global.db.subBotSpaces[subId] = { groups: {}, settings: {} }
 * - البوت الفرعي المجهول (بدون subId) يُعامل كـ unscoped (fail-closed) لحماية البيانات.
 * - لا يوجد أي تداخل بين البوت الرئيسي وأي بوت فرعي، ولا بين بوت فرعي وآخر!
 */

function normalizeSubId(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  // إن كان JID مثل 96877123456:1@s.whatsapp.net نستخرج الجزء التعريفي النظيف
  const base = s.split("@")[0].split(":")[0].trim();
  const clean = base.replace(/[^a-zA-Z0-9_-]/g, "");
  return clean.length >= 2 ? clean : null;
}

/**
 * يستخرج معرّف البوت الفرعي (subId) إذا كان السياق يخص بوتاً فرعياً، وإلا null.
 */
export function extractSubId(ctxOrBot = null) {
  if (!ctxOrBot) return null;
  if (typeof ctxOrBot === "string") return normalizeSubId(ctxOrBot);

  const bot = ctxOrBot.bot || ctxOrBot;
  const sock = ctxOrBot.sock || ctxOrBot.conn || bot?.sock || null;
  const explicitlySub = Boolean(
    ctxOrBot.isSubBot === true ||
      bot?.isSubBot === true ||
      bot?.constructor?.name === "SubBot" ||
      ctxOrBot.subId
  );
  if (!explicitlySub) return null;

  const candidate =
    ctxOrBot.subId ||
    bot?.subId ||
    bot?.id ||
    bot?.phoneNumber ||
    bot?.phone ||
    sock?.user?.id ||
    null;
  return normalizeSubId(candidate);
}

/**
 * يعيد توصيف النطاق الحالي:
 * - isSubBot: هل السياق تابع لبوت فرعي
 * - subId: معرّف البوت الفرعي المعزول أو null
 * - scoped: true إذا كان رئيسياً أو فرعياً بمعرّف subId صالح
 * - scopeKey: مفتاح فريد للكاشات الزمنية ("main" أو "sub:<subId>")
 */
export function resolveBotScope(ctxOrBot = null) {
  if (!ctxOrBot) {
    return { isSubBot: false, subId: null, scoped: true, scopeKey: "main" };
  }
  if (typeof ctxOrBot === "string") {
    const id = normalizeSubId(ctxOrBot);
    return id
      ? { isSubBot: true, subId: id, scoped: true, scopeKey: `sub:${id}` }
      : { isSubBot: false, subId: null, scoped: true, scopeKey: "main" };
  }
  const bot = ctxOrBot.bot || ctxOrBot;
  const isSubBot = Boolean(
    ctxOrBot.isSubBot === true ||
      bot?.isSubBot === true ||
      bot?.constructor?.name === "SubBot" ||
      ctxOrBot.subId
  );
  if (!isSubBot) {
    return { isSubBot: false, subId: null, scoped: true, scopeKey: "main" };
  }
  const subId = extractSubId(ctxOrBot);
  return {
    isSubBot: true,
    subId,
    scoped: Boolean(subId),
    scopeKey: subId ? `sub:${subId}` : "sub:unscoped",
  };
}

/**
 * true فقط للبوت الفرعي المجهول بدون subId (يُحجب كإجراء أمان fail-closed).
 */
export function isUnscopedSubBot(ctxOrBot = null) {
  const scope = resolveBotScope(ctxOrBot);
  return scope.isSubBot && !scope.subId;
}

export function getScopeKey(ctxOrBot = null) {
  return resolveBotScope(ctxOrBot).scopeKey;
}

function ensureSubSpace(subId) {
  global.db ||= {};
  if (!global.db.subBotSpaces || typeof global.db.subBotSpaces !== "object") {
    global.db.subBotSpaces = {};
  }
  const space = (global.db.subBotSpaces[subId] ||= { groups: {}, settings: {} });
  if (!space.groups || typeof space.groups !== "object") space.groups = {};
  if (!space.settings || typeof space.settings !== "object") space.settings = {};
  return space;
}

/**
 * يرجع قاموس المجموعات الخاص بهذا البوت فقط (الرئيسي أو مساحة subId المعزولة).
 */
export function getScopedGroupsMap(ctxOrBot = null) {
  const scope = resolveBotScope(ctxOrBot);
  if (scope.isSubBot && scope.subId) {
    return ensureSubSpace(scope.subId).groups;
  }
  global.db ||= {};
  global.db.groups ||= {};
  return global.db.groups;
}

/**
 * يرجع سجل مجموعة واحدة داخل نطاق هذا البوت فقط.
 */
export function getScopedGroup(chatId, ctxOrBot = null, { create = true } = {}) {
  if (!chatId) return null;
  const groups = getScopedGroupsMap(ctxOrBot);
  if (!groups[chatId] && create) {
    groups[chatId] = {};
  }
  return groups[chatId] || null;
}

/**
 * يرجع كائن الإعدادات الخاص بهذا البوت فقط (global.db.settings للرئيسي، أو subBotSpaces[subId].settings للفرعي).
 */
export function getScopedSettings(ctxOrBot = null) {
  const scope = resolveBotScope(ctxOrBot);
  if (scope.isSubBot && scope.subId) {
    return ensureSubSpace(scope.subId).settings;
  }
  global.db ||= {};
  global.db.settings ||= {};
  return global.db.settings;
}

export default {
  extractSubId,
  resolveBotScope,
  isUnscopedSubBot,
  getScopeKey,
  getScopedGroupsMap,
  getScopedGroup,
  getScopedSettings,
};
