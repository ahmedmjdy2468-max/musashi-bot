import { EventEmitter } from "node:events";

/**
 * محوّل تجريبي في الذاكرة لتشغيل الموقع واختباره دون واتساب.
 * يحاكي أحداث sub.js: 'pair' و'ready' و'close' و'badSession'.
 * واجهة المحوّل (يجب أن يطبّقها real.js أيضاً) موثقة في README.md.
 */
export function createMockAdapter({ autoPair = true } = {}) {
  const ee = new EventEmitter();
  const bots = new Map(); // phone -> 'pairing'|'connected'|'stopped'|'disconnected'
  const outbox = [];
  const log = (...a) => process.env.NODE_ENV !== "test" && console.log("[mock-bot]", ...a);

  return Object.assign(ee, {
    outbox,
    state: (phone) => bots.get(phone) || "none",
    async requestPair(phone, code) {
      bots.set(phone, "pairing");
      log(`pair ${phone} code=${code}`);
      if (autoPair) setTimeout(() => ee.emit("pair", { phone, code }), 150);
    },
    async cleanSession(phone) { log("cleanSession", phone); },
    async sendMain(phone, text) {
      outbox.push({ phone, text });
      log(`رسالة إلى ${phone}:\n${text}`);
    },
    // مطابق لسلوك real.js: الإيقاف/التشغيل يعملان من أي حالة غير pairing
    // (mock يتصل فوراً عند التشغيل — مثل autoPair)
    async stop(phone) { const st = bots.get(phone); if (st === "connected" || st === "disconnected") bots.set(phone, "stopped"); },
    async start(phone) { const st = bots.get(phone); if (st === "stopped" || st === "disconnected") bots.set(phone, "connected"); },
    async remove(phone) { bots.delete(phone); },
    stats: () => null,
    leaderboard: () => [],
    commands: () => [
      { id: "general", icon: "📘", title: "الأوامر العامة", commands: [{ name: ".menu", desc: "قائمة الأوامر (بيانات تجريبية)" }] },
      { id: "groups", icon: "👥", title: "إدارة المجموعات", commands: [{ name: ".kick", desc: "طرد عضو (بيانات تجريبية)" }] },
    ],

    // ── واجهة جروبات البوت (ذاكرة فقط — للاختبار والتشغيل التجريبي) ──
    // groupsStore: Map phone -> Map jid -> { id, name, size, botAdmin, active, features, ... }
    groupsStore: new Map(),

    sockForPhone() { return { sock: null, bot: null }; },

    groupCatalog() {
      return [
        { key: "group_active", label: "تشغيل البوت في المجموعة", sectionId: 1, section: "وضع الأدمن والصلاحيات", defaultEnabled: true },
        { key: "welcome", label: "الترحيب", sectionId: 2, section: "الترحيب والمغادرة والاستقبال", defaultEnabled: false },
        { key: "gacha", label: "الغاتشا", sectionId: 6, section: "نظام الشخصيات والتطوير", defaultEnabled: true },
        { key: "games", label: "الألعاب", sectionId: 9, section: "الألعاب والفعاليات والترفيه", defaultEnabled: true },
      ];
    },

    async groups(phone) {
      const store = this.groupsStore.get(String(phone)) || new Map();
      const items = [...store.values()].map((g) => ({
        ...g,
        lastActivity: g.lastActivity || null,
        picUrl: g.picUrl || null,
      }));
      return { items, catalog: this.groupCatalog() };
    },

    async setGroupState(phone, jid, enabled) {
      const store = this.groupsStore.get(String(phone));
      const g = store?.get(String(jid));
      if (!g) { const err = new Error("المجموعة غير موجودة"); err.code = "BAD_JID"; throw err; }
      g.active = Boolean(enabled);
      return { id: String(jid), active: g.active };
    },

    async setGroupFeature(phone, jid, key, enabled) {
      const store = this.groupsStore.get(String(phone));
      const g = store?.get(String(jid));
      if (!g) { const err = new Error("المجموعة غير موجودة"); err.code = "BAD_JID"; throw err; }
      if (!this.groupCatalog().some((f) => f.key === key && f.key !== "group_active")) { const err = new Error("ميزة غير معروفة"); err.code = "BAD_KEY"; throw err; }
      g.features[key] = Boolean(enabled);
      return { id: String(jid), key, enabled: Boolean(enabled) };
    },

    storyOutbox: [],
    async ownerStats(phone) {
      const items = [...(this.groupsStore.get(String(phone))?.values() || [])];
      return { groups: items.length, adminGroups: items.filter((g) => g.botAdmin).length,
        messages: 0, connectedBots: [...bots.values()].filter((v) => v === "connected").length };
    },
    async publishStory(phone, story) {
      const store = this.groupsStore.get(String(phone)) || new Map();
      for (const jid of story.groupJids) if (!store.has(jid)) { const e = new Error("مجموعة مختارة ليست من مجموعات بوتك."); e.code = "BAD_JID"; throw e; }
      this.storyOutbox.push({ phone, groups: story.groupJids.length, hasMedia: Boolean(story.media), textLength: story.text.length });
      return { groups: story.groupJids.length, recipients: story.groupJids.length };
    },

    // مساعد للاختبار: حقن جروبات لرقم بوت
    seedGroups(phone, list) {
      const store = this.groupsStore.get(String(phone)) || new Map();
      for (const g of list) store.set(g.id, { ...g, features: { ...(g.features || {}) } });
      this.groupsStore.set(String(phone), store);
    },
    // مساعدات للاختبار / التجربة اليدوية
    simulateReady(phone) { bots.set(phone, "connected"); ee.emit("ready", { phone }); },
    simulateClose(phone) { bots.set(phone, "disconnected"); ee.emit("close", { phone }); },
    simulateBadSession(phone) { bots.set(phone, "disconnected"); ee.emit("badSession", { phone }); },
    lastCode(phone) { return [...outbox].reverse().find((m) => m.phone === phone)?.text.match(/\d{6}/)?.[0]; },
  });
}
