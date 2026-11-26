/**
 * 🔱 MUSASHI BOT · test/shazam.test.js
 * اختبارات أمر .شازام (التعرف على الأغاني):
 * - تسجيل عربي صحيح بلا تكرار + شرح شفاف
 * - استخراج معلومات الأغنية من استجابة Shazam
 * - رفض الطلب دون وسائط صوتية
 * - مسار كامل مع fetch وسيط (بصمة محلية + استجابة وهمية)
 */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import shazam, {
  parseShazamTrack,
  recognizeAudioBuffer,
} from "../modules/search/shazam.js";
import ffmpegPath from "ffmpeg-static";
import { normalizeArabic } from "../core/normalizeArabic.js";
import { getCommandDoc } from "../core/commandDocs.js";
import { CATEGORIES } from "../modules/system/menu.js";

function makeM(overrides = {}) {
  const replies = [];
  const reacts = [];
  return {
    replies,
    reacts,
    chat: overrides.chat || "966500000003@s.whatsapp.net",
    sender: overrides.sender || "966500000002@s.whatsapp.net",
    command: overrides.command || "شازام",
    args: [],
    text: "",
    quoted: overrides.quoted === undefined ? null : overrides.quoted,
    reply: async (t) => {
      replies.push(t);
      return { key: { id: "reply" } };
    },
    react: async (e) => {
      reacts.push(e);
    },
  };
}

function makeConn() {
  const sent = [];
  return {
    sent,
    sendMessage: async (chat, payload, opts) => {
      sent.push({ chat, payload, opts });
      return { key: { id: "msg" } };
    },
  };
}

const SHAZAM_FIXTURE = {
  matches: [{ id: "1", offset: 1, timeSkew: 0 }],
  track: {
    key: "582910234",
    title: "Pan's Labyrinth Lullaby",
    subtitle: "Juliana Chahayed",
    images: { coverart: "https://example.com/cover.jpg", coverarthq: "https://example.com/cover_hq.jpg" },
    url: "https://www.shazam.com/track/582910234",
    share: { href: "https://www.shazam.com/share/582910234" },
    genres: { primary: "Soundtrack" },
    sections: [
      {
        type: "SONG",
        metadata: [
          { title: "Album", text: "Pan's Labyrinth Lullaby" },
          { title: "Label", text: "Soundtrack Records" },
          { title: "Released", text: "2023" },
        ],
      },
    ],
  },
};

test("S1) تسجيل .شازام بأوامر عربية فقط وفئة صحيحة وشرح شفاف", () => {
  assert.ok(shazam.command.length > 0);
  const seen = new Set();
  for (const cmd of shazam.command) {
    assert.doesNotMatch(cmd, /[a-z]/i, `أمر لاتيني: ${cmd}`);
    const key = normalizeArabic(cmd);
    assert.ok(!seen.has(key), `أمر مكرر: ${cmd}`);
    seen.add(key);
  }
  const cats = new Set(CATEGORIES.flatMap((c) => [c.key, ...c.aliases]));
  assert.ok(cats.has(shazam.category));
  for (const u of shazam.usage) {
    const word = u.trim().split(/[\s/]+/)[0];
    assert.ok(shazam.command.includes(word), `usage ميت: ${u}`);
    const doc = getCommandDoc(word);
    assert.ok(doc && !doc.startsWith("تنفيذ أمر"), `شرح مفقود: .${word}`);
  }
});

test("S2) استخراج معلومات الأغنية من استجابة Shazam", () => {
  const info = parseShazamTrack(SHAZAM_FIXTURE);
  assert.ok(info);
  assert.equal(info.title, "Pan's Labyrinth Lullaby");
  assert.equal(info.artist, "Juliana Chahayed");
  assert.equal(info.album, "Pan's Labyrinth Lullaby");
  assert.equal(info.released, "2023");
  assert.equal(info.genre, "Soundtrack");
  assert.match(info.cover, /cover_hq/u);
  assert.equal(parseShazamTrack({ matches: [] }), null);
});

test("S3) .شازام يرفض الطلب دون وسائط صوتية", async () => {
  const m = makeM();
  const conn = makeConn();
  await shazam(m, { conn, command: "شازام" });
  assert.equal(conn.sent.length, 0);
  assert.match(m.replies[0], /ردّ/u);
});

test("S4) مسار التعرف الكامل: بصمة محلية + استجابة Shazam وسيطة", { timeout: 60000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-shazam-"));
  const wavPath = path.join(tmp, "sample.wav");
  execFileSync(ffmpegPath, ["-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=12", "-ar", "16000", "-ac", "1", wavPath]);
  const wavBytes = fs.readFileSync(wavPath);
  fs.rmSync(tmp, { recursive: true, force: true });

  const originalFetch = global.fetch;
  let calledUrl = "";
  global.fetch = async (url, init) => {
    calledUrl = String(url);
    return {
      ok: true,
      status: 200,
      json: async () => SHAZAM_FIXTURE,
    };
  };
  try {
    const info = await recognizeAudioBuffer(wavBytes);
    assert.ok(info, "لم يتعرف على الأغنية");
    assert.equal(info.title, "Pan's Labyrinth Lullaby");
    assert.match(calledUrl, /amp\.shazam\.com\/discovery\/v5\/ar\/SA\/android\/-\/tag\//u);

    const m = makeM({
      quoted: {
        msg: { mimetype: "audio/ogg; codecs=opus" },
        download: async () => wavBytes,
      },
    });
    const conn = makeConn();
    await shazam(m, { conn, command: "شازام" });
    assert.equal(conn.sent.length, 1);
    const payload = conn.sent[0].payload;
    assert.match(payload.caption, /Pan's Labyrinth Lullaby/u);
    assert.match(payload.caption, /Juliana Chahayed/u);
    assert.match(payload.caption, /AHMED MAGDI/u);
    assert.ok(m.reacts.includes("✅"));
  } finally {
    global.fetch = originalFetch;
  }
});
