import test from "node:test";
import assert from "node:assert/strict";
import {
  formatCommandErrorAlert, notifyCommandError, relativeCommandFile, resetCommandErrorAlertForTests,
} from "../lib/commandErrorAlert.js";

test("command error alert: exact requested shape", () => {
  const text = formatCommandErrorAlert({
    command: "اضافه",
    file: "/root/musashi-test/modules/admins/add.js",
    error: "Connection Closed",
    chat: "120363434301947730@g.us",
  });
  assert.equal(text, [
    "*⪩ أمر وقع ↯ •*",
    "── ⋅ ⋅ ── 🌒 ── ⋅ ⋅ ──",
    "*⦑ 🧩 ⦒ ⦂ الأمر ↜ ⟦ .اضافه ⟧*",
    "*⦑ 📄 ⦒ ⦂ الملف ↜ ⟦ ./modules/admins/add.js ⟧*",
    "*⦑ 💥 ⦒ ⦂ الخطأ ↜ ⟦ Connection Closed ⟧*",
    "*⦑ 📍 ⦒ ⦂ حصل في ↜ ⟦ 120363434301947730@g.us ⟧*",
    "── ⋅ ⋅ ── 🌒 ── ⋅ ⋅ ──",
  ].join("\n"));
  assert.equal(relativeCommandFile("unknown"), "unknown");
});

test("command error alert: owner notify with dedup and secret redaction", () => {
  resetCommandErrorAlertForTests();
  const sent = [];
  const deps = { ownerJid: "111@s.whatsapp.net", notify: (jid, text) => sent.push({ jid, text }), now: 1000 };
  const rec = { command: "اضافه", file: "./modules/admins/add.js", error: "Connection Closed TOKEN=abc123" };
  assert.equal(notifyCommandError(rec, "999@g.us", deps), true);
  assert.equal(notifyCommandError(rec, "999@g.us", { ...deps, now: 2000 }), false); // تكرار خلال 10 دقائق
  assert.equal(sent.length, 1);
  assert.equal(sent[0].jid, "111@s.whatsapp.net");
  assert.doesNotMatch(sent[0].text, /abc123/);
  assert.match(sent[0].text, /999@g\.us/);
  resetCommandErrorAlertForTests();
});
