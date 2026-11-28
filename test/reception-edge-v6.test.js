import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

import receptionHandler from "../modules/admin/reception.js";
import {
  handleReceptionMessage,
  beginReceptionForAddedMembers,
  cancelPendingRegistration,
  welcomeRegisteredMembersInGroup,
  getPendingRegistrations,
  getCompletedRegistrations,
} from "../core/reception.js";

const CHAT = "120363088800000001@g.us";
const ADMIN = "966500000021@s.whatsapp.net";
const M1 = "966500000022@s.whatsapp.net";
const M2 = "966500000023@s.whatsapp.net";
const INV1 = "966500000024@s.whatsapp.net";
const INV2 = "966500000025@s.whatsapp.net";

function makeConn() {
  const sent = [];
  return {
    sent,
    async sendMessage(chat, payload) {
      sent.push({ chat, payload });
      return { key: { id: `edge-${sent.length}` } };
    },
  };
}

beforeEach(() => {
  global.db = {
    users: {},
    groups: {
      [CHAT]: {
        features: { reception: true },
        receptionInviteLink: "https://chat.whatsapp.com/EdgeTestLink123456",
        rules: "قوانين الاختبار",
        receptionWelcomeText: "أهلاً بك",
      },
    },
    settings: {},
  };
  const originalFetch = global.fetch;
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("graphql.anilist.co")) {
      const request = JSON.parse(options.body || "{}");
      const search = request.variables?.search || "Unknown";
      return {
        ok: true,
        async json() {
          return {
            data: {
              Character: {
                id: 99,
                name: { full: search, first: search, last: "", native: "", alternative: [], alternativeSpoiler: [] },
                media: { edges: [{ node: { type: "ANIME", title: { romaji: "Edge Anime", english: "Edge Anime", native: "" } } }] },
              },
            },
          };
        },
      };
    }
    return originalFetch(url, options);
  };
  global.__restoreFetch = () => { global.fetch = originalFetch; };
});

async function startReception(conn, member, inviter) {
  const m = {
    isGroup: true,
    isAdmin: true,
    isOwner: false,
    chat: CHAT,
    sender: ADMIN,
    quoted: { sender: member },
    async reply() {},
  };
  await receptionHandler(m, { conn, command: "استقبله", text: "" });
}

function receptionMsg(sender, body) {
  return {
    isGroup: true,
    chat: CHAT,
    sender,
    body,
    key: { participant: sender },
    sock: makeConn(),
    client: async () => null,
  };
}

test("E1) duplicate registration is rejected and adds no prompt or points", async (t) => {
  const conn = makeConn();
  await startReception(conn, M1, INV1);
  await handleReceptionMessage(receptionMsg(M1, "Naruto"));
  await handleReceptionMessage(receptionMsg(M1, INV1));

  const registrations = getCompletedRegistrations(CHAT);
  assert.equal(Object.keys(registrations).length, 1);
  assert.equal(registrations[M1].nickname, "Naruto");

  const before = conn.sent.length;
  const pointsBefore = { ...(global.db.groups[CHAT].receptionPoints || {}) };

  const reAdd = await beginReceptionForAddedMembers({ sock: conn, bot: null }, { chat: CHAT, participants: [M1] });
  assert.equal(reAdd.started, 0, "already-registered member must be skipped");
  assert.equal(conn.sent.length, before, "no new prompt for registered member");

  const again = await handleReceptionMessage(receptionMsg(M1, "أي رسالة"));
  assert.equal(again, false, "completed member has no pending flow");
  assert.deepEqual(global.db.groups[CHAT].receptionPoints || {}, pointsBefore, "no extra points");
});

test("E2) concurrent registrations keep separate states and reject duplicate nicknames", async (t) => {
  const conn = makeConn();
  await beginReceptionForAddedMembers({ sock: conn, bot: null }, { chat: CHAT, participants: [M1], author: INV1 });
  await beginReceptionForAddedMembers({ sock: conn, bot: null }, { chat: CHAT, participants: [M2], author: INV2 });
  const pending = getPendingRegistrations(CHAT);
  assert.equal(pending[M1].step, "nickname");
  assert.equal(pending[M2].step, "nickname");

  await handleReceptionMessage(receptionMsg(M1, "Naruto"));
  const dup = await handleReceptionMessage(receptionMsg(M2, "Naruto"));
  assert.match(dup, /(مستخدم|مستعمل|اختر لقب|آخر)/u, "duplicate nickname must be rejected");

  await handleReceptionMessage(receptionMsg(M2, "Luffy"));
  await handleReceptionMessage(receptionMsg(M1, INV1));
  await handleReceptionMessage(receptionMsg(M2, INV2));

  const registrations = getCompletedRegistrations(CHAT);
  assert.equal(registrations[M1].nickname, "Naruto");
  assert.equal(registrations[M2].nickname, "Luffy");
  const points = global.db.groups[CHAT].receptionPoints || {};
  assert.equal(points[INV1], 1);
  assert.equal(points[INV2], 1);
});

test("E3) leaving during registration cancels the flow and a fresh re-add starts cleanly", async (t) => {
  const conn = makeConn();
  await beginReceptionForAddedMembers({ sock: conn, bot: null }, { chat: CHAT, participants: [M1], author: INV1 });
  assert.ok(getPendingRegistrations(CHAT)[M1], "member should be pending");

  const cancelled = await cancelPendingRegistration(CHAT, M1);
  assert.equal(cancelled, true);
  assert.equal(getPendingRegistrations(CHAT)[M1], undefined);

  const ignored = await handleReceptionMessage(receptionMsg(M1, "Naruto"));
  assert.equal(ignored, false, "no flow after cancellation");

  const reAddNoAuthor = await beginReceptionForAddedMembers({ sock: conn, bot: null }, { chat: CHAT, participants: [M1] });
  assert.equal(reAddNoAuthor.started, 1, "fresh prompt after re-join");
  assert.equal(getPendingRegistrations(CHAT)[M1].step, "nickname");
  await cancelPendingRegistration(CHAT, M1);

  const reAdd = await beginReceptionForAddedMembers({ sock: conn, bot: null }, { chat: CHAT, participants: [M1], author: INV1 });
  assert.equal(reAdd.started, 1, "fresh prompt with known author");

  await handleReceptionMessage(receptionMsg(M1, "Naruto"));
  await handleReceptionMessage(receptionMsg(M1, INV1));
  const registrations = getCompletedRegistrations(CHAT);
  assert.equal(registrations[M1].nickname, "Naruto");
  assert.equal(registrations[M1].pointsAwarded, true);
  assert.equal((global.db.groups[CHAT].receptionPoints || {})[INV1], 1, "inviter awarded exactly once");
  assert.equal((global.db.groups[CHAT].receptionAwardedInvites || {})[M1], INV1, "award recorded once");
});

test("E4) double welcome sends one message and never duplicates points or records", async (t) => {
  const conn = makeConn();
  await startReception(conn, M1, INV1);
  await handleReceptionMessage(receptionMsg(M1, "Naruto"));
  await handleReceptionMessage(receptionMsg(M1, INV1));
  const pointsAfterRegistration = { ...(global.db.groups[CHAT].receptionPoints || {}) };

  const first = await welcomeRegisteredMembersInGroup({ sock: conn, bot: null }, { chat: CHAT, participants: [M1] });
  assert.equal(first.has(M1), true);
  const sentAfterFirst = conn.sent.length;

  const second = await welcomeRegisteredMembersInGroup({ sock: conn, bot: null }, { chat: CHAT, participants: [M1] });
  assert.equal(conn.sent.length, sentAfterFirst, "welcome must not repeat");
  assert.deepEqual(global.db.groups[CHAT].receptionPoints || {}, pointsAfterRegistration, "welcome never awards points");

  const members = global.db.groups[CHAT].receptionMembers || {};
  assert.equal(Object.keys(members).length, 1);
  assert.ok(members[M1].welcomedAt);
});
