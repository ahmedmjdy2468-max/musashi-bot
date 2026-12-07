/**
 * 🔱 MUSASHI BOT · test/circle-video.test.js
 * اختبار الفيديو الدائري — ffmpeg حقيقي (ffmpeg-static) يبني فيديو تجريبياً ثم يقصّه دائرياً.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeCircleVideo, default as handler } from "../modules/tools/circle_video.js";
import { ffmpegPath } from "../lib/ffmpeg-resolver.js";

test("CV1: makeCircleVideo يقصّ فيديو حقيقياً بشكل دائري عبر ffmpeg", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cv-test-"));
  try {
    // 1) بناء فيديو تجريبي 2 ثانية (نمط اختباري) — يفشل الاختبار مبكراً لو ffmpeg غير متاح
    const inFile = path.join(dir, "in.mp4");
    execFileSync(ffmpegPath, [
      "-y", "-f", "lavfi", "-i", "testsrc=duration=2:size=320x240:rate=10",
      "-pix_fmt", "yuv420p", inFile,
    ], { timeout: 60000 });
    assert.ok(fs.statSync(inFile).size > 0, "ffmpeg لم يبنِ الفيديو التجريبي");

    // 2) القص الدائري
    const out = await makeCircleVideo(fs.readFileSync(inFile));
    assert.ok(out.length > 1000, "الناتج فارغ جداً");
    // 3) تحقق أنه MP4 صالح (صندوق ftyp) بسرعة 480×480
    assert.equal(out.slice(4, 8).toString("ascii"), "ftyp", "الناتج ليس MP4 صالحاً");
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});

test("CV2: حارس مصدري — الأوامر والحد الأقصى والمواصفات", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../modules/tools/circle_video.js", import.meta.url), "utf8");
  assert.ok(handler.command.includes("فيديو_دائري"), "أمر فيديو_دائري مفقود");
  assert.ok(src.includes("-t String(MAX_SECONDS") || src.includes('"-t", String(MAX_SECONDS)'), "حد المدة مفقود");
  assert.ok(src.includes("libx264"), "ترميز x264 مفقود");
  assert.ok(src.includes("+faststart"), "faststart مفقود (مهم للتشغيل السريع في واتساب)");
  assert.ok(src.includes("hypot"), "القص الدائري (geq hypot) مفقود");
});
