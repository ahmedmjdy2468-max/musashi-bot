/**
 * 🔱 MUSASHI BOT · test/room-codes.test.js
 * غرف أونلاين برمز قصير (طلب المالك: بدل «اكتب انضمام» ورسائل الإلغاء):
 * - RC1) كل غرفة جديدة تحصل على كود قصير (5 أحرف من أبجدية بلا رموز ملتبسة) فريد بين الغرف الحيّة.
 * - RC2) الانضمام بالكود يعمل، والكود الخاطئ يُرفض، والانضمام بالمعرّف القديم يبقى يعمل.
 * - RC3) publicRoom/listPublicRooms يكشفان الكود.
 * - RC4) /api/rooms يقبل op:"join" مع code (بالكود القصير أو المعرّف القديم).
 */
process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

import {
  createGameRoom, joinGameRoom, joinGameRoomByCode, listPublicRooms,
  roomSnapshot, ROOM_CODE_ALPHABET, ROOM_CODE_LEN, resetGameRoomsForTests,
} from "../core/gameRooms.js";
import { handleGamesWebRequest } from "../lib/gamesWeb.js";
import { signWebToken } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";

const A = "codeA@s.whatsapp.net";
const B = "codeB@s.whatsapp.net";

test("RC1) كل غرفة تحصل على كود قصير فريد من الأبجدية الآمنة", () => {
  resetGameRoomsForTests();
  const codes = new Set();
  for (let i = 0; i < 25; i++) {
    const made = createGameRoom("xo", { jid: A, name: `لاعب${i}` });
    assert.ok(made.ok, "إنشاء الغرفة فشل");
    assert.equal(typeof made.code, "string", "الكود مفقود في نتيجة createGameRoom");
    assert.equal(made.code.length, ROOM_CODE_LEN, "طول الكود يجب أن يكون 5");
    for (const ch of made.code) {
      assert.ok(ROOM_CODE_ALPHABET.includes(ch), `حرف ملتبس أو غير مسموح في الكود: ${ch}`);
    }
    assert.ok(!codes.has(made.code), "الكود يجب أن يكون فريداً بين الغرف الحيّة");
    codes.add(made.code);
  }
});

test("RC2) الانضمام بالكود يعمل والكود الخاطئ يُرفض والمعرّف القديم يبقى يعمل", () => {
  resetGameRoomsForTests();
  const made = createGameRoom("xo", { jid: A, name: "أحمد" });
  assert.ok(made.ok);

  const bad = joinGameRoomByCode("ZZZZZ", { jid: B, name: "سالم" });
  assert.equal(bad.ok, false, "كود غير موجود يجب أن يُرفض");

  const joined = joinGameRoomByCode(made.code, { jid: B, name: "سالم" });
  assert.ok(joined.ok, "الانضمام بالكود الصحيح فشل");
  assert.equal(joined.room.players.length, 2, "عدد اللاعبين بعد الانضمام بالكود");
  assert.equal(joined.room.status, "playing", "الغرفة تبدأ عند اكتمال اللاعبين");
  assert.equal(joined.room.myIndex, 1, "المنضم بالكود هو اللاعب الثاني");

  // المعرّف القديم (r...) يبقى يعمل — لا حذف لوظيفة قديمة
  const made2 = createGameRoom("connect4", { jid: A, name: "أحمد" });
  const joined2 = joinGameRoom(made2.roomId, { jid: B, name: "سالم" });
  assert.ok(joined2.ok, "الانضمام بالمعرّف القديم انكسر");

  // الإعادة بنفس الكود آمنة (rejoin)
  const again = joinGameRoomByCode(made.code, { jid: B, name: "سالم" });
  assert.ok(again.ok && again.rejoined, "إعادة الانضمام بنفس الكود يجب أن تكون آمنة");
});

test("RC3) لقطة الغرفة واللوبي يكشفان الكود", () => {
  resetGameRoomsForTests();
  const made = createGameRoom("chess", { jid: A, name: "أحمد" });
  const snap = roomSnapshot(made.roomId, A);
  assert.ok(snap.ok);
  assert.equal(snap.room.code, made.code, "roomSnapshot يجب أن يُظهر الكود");
  const lobby = listPublicRooms({ game: "chess" });
  assert.ok(lobby.some((r) => r.code === made.code), "اللوبي يجب أن يُظهر الكود");
});

test("RC4) POST /api/rooms يقبل الانضمام بالكود القصير", async () => {
  resetGameRoomsForTests();
  const tokenA = signScopedWebToken({ u: A, c: "chat-x@g.us", ttlMs: 3_600_000 , scope: "games"});
  const tokenB = signScopedWebToken({ u: B, c: "chat-x@g.us", ttlMs: 3_600_000 , scope: "games"});

  function fakeReq(method, url, body) {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.pipe = () => {};
    process.nextTick(() => {
      if (body) req.emit("data", Buffer.from(body));
      req.emit("end");
    });
    return req;
  }
  function fakeRes() {
    return {
      statusCode: null,
      body: "",
      writeHead(code) { this.statusCode = code; },
      end(chunk) { if (chunk) this.body += String(chunk); },
    };
  }
  async function call(method, url, body) {
    const res = fakeRes();
    await handleGamesWebRequest(fakeReq(method, url, body), res);
    return res;
  }

  let res = await call("POST", "/api/rooms", JSON.stringify({ op: "create", game: "xo", token: tokenA, name: "أحمد" }));
  assert.equal(res.statusCode, 200, "إنشاء غرفة عبر API فشل");
  const made = JSON.parse(res.body);
  assert.ok(made.code, "الكود مفقود في رد create عبر API");

  res = await call("POST", "/api/rooms", JSON.stringify({ op: "join", code: made.code, token: tokenB, name: "سالم" }));
  assert.equal(res.statusCode, 200, "الانضمام بالكود عبر API فشل");
  assert.equal(JSON.parse(res.body).room.status, "playing");

  res = await call("POST", "/api/rooms", JSON.stringify({ op: "join", code: "XXXXX", token: tokenB }));
  assert.equal(res.statusCode, 400, "كود خاطئ عبر API يجب أن يُرفض");

  res = await call("POST", "/api/rooms", JSON.stringify({ op: "join", token: tokenB }));
  assert.equal(res.statusCode, 400, "انضمام بلا كود ولا معرّف يجب أن يُرفض");
});
