/**
 * 🔴 MUSASHI BOT · test/error-watcher.test.js
 * V6.4 — مراقب الأخطاء الاستباقي:
 * - لا تنبيه تحت العتبة، وتنبيه عربي واحد عند بلوغها عبر global.__mstNotify للمالك فقط.
 * - فترة تهدئة تمنع إزعاج المالك، وقناة غائبة = لا انهيار.
 * - النص مقتطع ومنقّى (لا أسرار: PASSWORD=… يصبح [REDACTED] في core/analytics.js).
 * - المراقب موصول فعلياً في index.js مع مؤقت unref.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import {
  ERROR_WATCH_THRESHOLD,
  ERROR_WATCH_COOLDOWN_MS,
  checkErrorSpikeOnce,
  resetErrorWatcherForTests,
  resolveOwnerJid,
} from "../lib/errorWatcher.js";
import { recordCommandError, clearRecentErrors } from "../core/analytics.js";

function freshEnvironment({ owner = true, notify = true } = {}) {
  resetErrorWatcherForTests();
  clearRecentErrors();
  global.db = { settings: {} };
  if (owner) global.db.settings.ownerJid = "1234567890@s.whatsapp.net";
  if (notify) {
    global.__mstNotify = (...args) => global.__mstNotifyCalls.push(args);
    global.__mstNotifyCalls = [];
  } else {
    delete global.__mstNotify;
  }
}

function recordMany(n, command = "امر_تجريبي", file = "modules/test.js", error = "خطأ تجريبي") {
  for (let i = 0; i < n; i++) {
    recordCommandError({ command, file, error: `${error} #${i + 1}` });
  }
}

test("EW1) تحت العتبة: لا تنبيه ولا استدعاء للقناة", () => {
  freshEnvironment();
  recordMany(ERROR_WATCH_THRESHOLD - 1);
  const result = checkErrorSpikeOnce(1000);
  assert.equal(result.notified, false);
  assert.equal(result.pending, ERROR_WATCH_THRESHOLD - 1);
  assert.equal(global.__mstNotifyCalls.length, 0);
});

test("EW2) بلوغ العتبة: تنبيه عربي واحد للمالك بلا أسرار", () => {
  freshEnvironment();
  recordCommandError({ command: "امر_سري", file: "modules/x.js", error: "فشل مع PASSWORD=supersecret123" });
  recordMany(ERROR_WATCH_THRESHOLD - 1);
  const result = checkErrorSpikeOnce(1000);
  assert.equal(result.notified, true);
  assert.equal(result.pending, 0);
  assert.equal(global.__mstNotifyCalls.length, 1);
  const [jid, text] = global.__mstNotifyCalls[0];
  assert.equal(jid, "1234567890@s.whatsapp.net");
  assert.match(text, /مراقب الأخطاء/);
  assert.match(text, /\.الايرورات/);
  assert.ok(!text.includes("supersecret123"));
  assert.match(text, /\[REDACTED\]/);
});

test("EW3) فترة التهدئة: تنبيه ثانٍ يُؤجَّل حتى انتهاء COOLDOWN", () => {
  freshEnvironment();
  recordMany(ERROR_WATCH_THRESHOLD);
  assert.equal(checkErrorSpikeOnce(5000).notified, true);
  recordMany(ERROR_WATCH_THRESHOLD, "امر_ثان");
  assert.equal(checkErrorSpikeOnce(5000 + ERROR_WATCH_COOLDOWN_MS - 1).notified, false);
  assert.equal(checkErrorSpikeOnce(5000 + ERROR_WATCH_COOLDOWN_MS).notified, true);
  assert.equal(global.__mstNotifyCalls.length, 2);
});

test("EW4) قناة غائبة: لا انهيار ولا تنبيه والتراكم يبقى", () => {
  freshEnvironment({ notify: false });
  recordMany(ERROR_WATCH_THRESHOLD);
  const result = checkErrorSpikeOnce(1000);
  assert.equal(result.notified, false);
  assert.equal(result.pending, ERROR_WATCH_THRESHOLD);
  freshEnvironment({ owner: false });
  global.__mstNotify = () => {};
  recordMany(ERROR_WATCH_THRESHOLD);
  const result2 = checkErrorSpikeOnce(1000);
  assert.equal(result2.notified, false);
  assert.equal(resolveOwnerJid(), "");
});

test("EW5) التوصيل الفعلي: index.js يشغّل startErrorWatcher مع unref وقناة __mstNotify", () => {
  const watcherSrc = readFileSync(new URL("../lib/errorWatcher.js", import.meta.url), "utf8");
  const orderUnref = watcherSrc.indexOf("unref");
  const orderInterval = watcherSrc.indexOf("setInterval");
  assert.ok(orderInterval !== -1 && orderUnref !== -1 && orderUnref > orderInterval);
  assert.ok(watcherSrc.includes("global.__mstNotify"));
  assert.ok(watcherSrc.includes('getRecentErrors'));
  const indexSrc = readFileSync(new URL("../index.js", import.meta.url), "utf8");
  const orderStart = indexSrc.indexOf("startErrorWatcher");
  assert.ok(orderStart !== -1);
  const orderTry = indexSrc.indexOf("try { startErrorWatcher(); } catch {}");
  assert.ok(orderTry !== -1 && orderTry > orderStart);
});
