/**
 * ♟️ MUSASHI BOT · test/chess-rooms-identity.test.js
 * إصلاح «المربعات لا تتحرك» في الشطرنج الأونلاين:
 * - هوية واحدة بأشكال متعددة (@lid في المجموعات مقابل @s.whatsapp.net في الخاص)
 *   كانت تُترك صاحبها متفرجاً معطَّل الأزرار على حجرته هو.
 * - المطابقة الآن تمر عبر الأسماء البديلة المخزّنة مع اللاعب والموقَّعة في توكن الرابط.
 * - استعادة المقعد (reclaim) بسر مقعد متحقق منه فقط — الاسم وحده لا يكفي (أمان).
 * - المتفرج الحقيقي يرى حالة واضحة (وليس «دور الخصم» مضللة) — يُفحص حقل myIndex فقط هنا.
 */
process.env.GAMES_URL ||= "https://games.example.com";
process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import test from "node:test";
import assert from "node:assert/strict";

import {
  createGameRoom,
  joinGameRoom,
  joinGameRoomByCode,
  applyRoomMove,
  roomSnapshot,
  resetGameRoomsForTests,
} from "../core/gameRooms.js";
import { chessStandaloneLink } from "../lib/gamesWeb.js";
import { verifyScopedWebToken } from "../lib/bank/webToken.js";
import { verifyWebToken } from "../lib/bankWeb.js";

const PN = "96892800531@s.whatsapp.net";
const LID = "278430365020405@lid";
const FRIEND = "96811111111@s.whatsapp.net";
const FRIEND_LID = "966000000000123@lid";

test("CR-ID1: نفس الشخص بمعرّفين (هاتف/LID) يُرى لاعباً لا متفرجاً — المطابقة بالأسماء البديلة", () => {
  resetGameRoomsForTests();
  // أنشأ الغرفة من رابط داخل مجموعة (هوية LID) مع اسم بديل رقم الهاتف
  const mk = createGameRoom("chess", { jid: LID, name: "Art", aliases: [PN] });
  assert.equal(mk.ok, true);
  // يعود لاحقاً بمعرّف الهاتف (رابط من الخاص) — يجب أن يُطابق مقعده لا أن يُضاف لاعباً ثالثاً
  const back = joinGameRoom(mk.roomId, { jid: PN, name: "Art", aliases: [LID] });
  assert.equal(back.ok, true);
  assert.equal(back.rejoined, true, "عودة نفس اللاعب وليس انضماماً جديداً");
  const snap = roomSnapshot(mk.roomId, PN, { aliases: [LID] });
  assert.equal(snap.ok, true);
  assert.equal(snap.room.myIndex, 0, "صاحب الغرفة يرى نفسه لاعباً (الأبيض)");
  resetGameRoomsForTests();
});

test("CR-ID2: لاعب أسود بمعرّف مختلف يرى myTurn صحيحاً ويستطيع التحريك", () => {
  resetGameRoomsForTests();
  const mk = createGameRoom("chess", { jid: PN, name: "Art", aliases: [LID] });
  // الصديق انضم من رابط مجموعات فصار أسود بهوية LID لا هواتفه
  const jn = joinGameRoom(mk.roomId, { jid: FRIEND, name: "Musashi" });
  assert.equal(jn.ok, true);
  assert.equal(jn.room.status, "playing");
  const aliasJoin = joinGameRoom(mk.roomId, { jid: FRIEND_LID, name: "Musashi", aliases: [FRIEND] });
  assert.equal(aliasJoin.rejoined, true, "الصديق يعود بـ LID فيُعاد له مقعده لا مقعد غيره");

  // الأبيض يحرك بمعرّف الهاتف
  const m1 = applyRoomMove(mk.roomId, PN, { from: "e2", to: "e3" });
  assert.equal(m1.ok, true);
  // الآن دور الأسود — نظرة الصديق عبر هويته البديلة
  const snapB = roomSnapshot(mk.roomId, FRIEND_LID, { aliases: [FRIEND] });
  assert.equal(snapB.room.myIndex, 1);
  assert.equal(snapB.room.myTurn, true, "الأسود يرى «دورك الآن» ويُتاح له النقر");
  // الأسود يحرك فعلاً بهويته الأخرى
  const m2 = applyRoomMove(mk.roomId, FRIEND, { from: "e7", to: "e6" });
  assert.equal(m2.ok, true);
  resetGameRoomsForTests();
});

test("CR-ID3: استعادة المقعد reclaim بسر متحقق منه — والاسم وحده مرفوض", () => {
  resetGameRoomsForTests();
  const mk = createGameRoom("chess", { jid: PN, name: "Art" });
  joinGameRoom(mk.roomId, { jid: FRIEND, name: "Musashi" });
  // عاد صاحب الغرفة بمعرّف جديد كلياً (لا alias) — الغرفة مكتملة، لكن الاستعادة تنقذ الجلسة
  const lost = joinGameRoom(mk.roomId, { jid: "96899999999@s.whatsapp.net", name: "Art" });
  assert.equal(lost.ok, false, "بدون reclaim: متفرج مرفوض الانضمام");
  // أمان: الاسم المعروض وحده (علني) لا يستعيد مقعدًا — يلزم سر المقعد المتحقق منه
  const nameOnly = joinGameRoom(mk.roomId, { jid: "96899999999@s.whatsapp.net", name: "Art", reclaim: true });
  assert.equal(nameOnly.ok, false, "reclaim بالاسم وحده مرفوض (سرقة مقعد)");
  const rec = joinGameRoom(mk.roomId, { jid: "96899999999@s.whatsapp.net", name: "Art", reclaim: true, reclaimVerified: true });
  assert.equal(rec.ok, true);
  assert.equal(rec.reclaimed, true, "المقعد استُعيد");
  assert.equal(rec.room.myIndex, 0, "أصبح الأبيض مجدداً");
  assert.equal(rec.room.myTurn, true, "دوره الآن — المربعات تعمل");
  // الاسم المخالف لا يستعيد شيئاً
  const rec2 = joinGameRoom(mk.roomId, { jid: "96877777777@s.whatsapp.net", name: "Stranger", reclaim: true, reclaimVerified: true });
  assert.equal(rec2.ok, false);
  resetGameRoomsForTests();
});

test("CR-ID4: الاستعادة عبر الكود القصير + المتفرج الحقيقي يبقى متفرجاً (myIndex -1)", () => {
  resetGameRoomsForTests();
  const mk = createGameRoom("chess", { jid: PN, name: "Art" });
  joinGameRoom(mk.roomId, { jid: FRIEND, name: "Musashi" });
  const nameOnly = joinGameRoomByCode(mk.code, { jid: LID, name: "Art", reclaim: true });
  assert.equal(nameOnly.ok, false, "reclaim بالاسم وحده عبر الكود مرفوض أيضًا");
  const rec = joinGameRoomByCode(mk.code, { jid: LID, name: "Art", reclaim: true, reclaimVerified: true });
  assert.equal(rec.ok, true);
  assert.equal(rec.reclaimed, true);
  // متفرج حقيقي باسم مختلف: يرى اللعبة دون مقعد — بلا استعادة
  const watch = joinGameRoom(mk.roomId, { jid: "96855555555@s.whatsapp.net", name: "Ziad", reclaim: true });
  assert.equal(watch.ok, false);
  const snap = roomSnapshot(mk.roomId, "96855555555@s.whatsapp.net");
  assert.equal(snap.ok, true);
  assert.equal(snap.room.myIndex, -1, "المتفرج: بلا مقعد (تُظهره الواجهة كمشاهد صراحة)");
  assert.equal(snap.room.myTurn, false);
  resetGameRoomsForTests();
});

test("CR-ID5: رابط الشطرنج الموحّد يوقّع الأسماء البديلة داخل التوكن", () => {
  const link = chessStandaloneLink("120363@g.us", PN, "Art", [LID]);
  assert.ok(link, "الرابط يُولَّد");
  assert.ok(link.includes("/chess/"));
  const payload = verifyScopedWebToken(new URL(link).searchParams.get("t")).payload;
  assert.equal(payload.u, PN);
  assert.deepEqual(payload.a, [LID], "بدائل الهوية داخل التوكن");
  // بلا بدائل: الحقل فارغ والرابط يعمل كما السابق
  const plain = chessStandaloneLink("120363@g.us", PN, "Art");
  const plainPayload = verifyScopedWebToken(new URL(plain).searchParams.get("t")).payload;
  assert.equal(plainPayload.u, PN);
  assert.deepEqual(plainPayload.a || [], []);
});
