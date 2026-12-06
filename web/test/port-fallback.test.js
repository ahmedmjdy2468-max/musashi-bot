// اختبار تنقّب المنفذ عند EADDRINUSE:
// خادم ألعاب أو عملية قديمة قد تحتل منفذ الموقع (3000) — يجب أن يجرب الموقع
// المنفذ التالي بدل الانهيار، ويحدّث SITE_PORT لكي يوجّهه بروكسي الألعاب.
import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { startWeb } from "../server.js";

test("تنقّب المنفذ: EADDRINUSE → منفذ بديل + تحديث SITE_PORT (PF1)", async (t) => {
  const blocker = net.createServer();
  await new Promise((res) => blocker.listen(0, "127.0.0.1", res));
  const busyPort = blocker.address().port;
  const prevSitePort = process.env.SITE_PORT;
  t.after(() => {
    try { blocker.close(); } catch {}
    try { global.__mstWebHandle?.close?.(); } catch {}
    global.__mstWebHandle = undefined;
    if (prevSitePort === undefined) delete process.env.SITE_PORT;
    else process.env.SITE_PORT = prevSitePort;
  });

  global.__mstWebHandle = undefined;
  const { server } = startWeb({
    env: {
      NODE_ENV: "test",
      BOT_ADAPTER: "mock",
      SUB_PAIR_CODE: "MUSASH12",
      SESSION_SECRET: "x".repeat(40),
      DATA_FILE: "",
      MAX_BOTS: "3",
      DIST_DIR: "./nope",
      PORT: String(busyPort),
      HOST: "127.0.0.1",
    },
  });

  // ننتظر حتى ينجح الربط على منفذ بديل
  let addr = null;
  for (let i = 0; i < 50 && !addr?.port; i++) {
    await new Promise((r) => setTimeout(r, 50));
    addr = server.address();
    if (!addr?.port && global.__mstWebHandle && global.__mstWebHandle !== server) {
      // server أعيد تعيينه عالمياً بعد التنقّب
      break;
    }
  }
  const handle = global.__mstWebHandle;
  const bound = handle?.address?.();
  assert.ok(bound?.port, "الموقع يجب أن يكون مستمعاً على منفذ فعلي");
  assert.ok(bound.port > busyPort, `يجب التنقّل إلى منفذ أعلى من المشغول ${busyPort} (صار ${bound.port})`);
  assert.equal(Number(process.env.SITE_PORT), bound.port, "SITE_PORT يجب أن يُحدَّث بالمنفذ الفعلي لبروكسي الألعاب");
  if (handle && handle !== server) { try { handle.close(); } catch {} }
  try { server.close(); } catch {}
});
