import test from "node:test";
import assert from "node:assert/strict";
import { publicArabicFailure, publicFailure, sanitizePublicText } from "../core/publicCopy.js";

test("public copy hides env keys, providers, signed links and phone JIDs", () => {
  const raw = "فشل GIPHY_API_KEY و TENOR_API_KEY عبر OpenAI https://cdn.example/x?token=abc123 https://tenor.googleapis.com/v2/featured?key=secretkey 967700000001@s.whatsapp.net HTTP 503";
  const clean = sanitizePublicText(raw);
  assert.doesNotMatch(clean, /GIPHY_API_KEY|TENOR_API_KEY|OpenAI|token=abc123|key=secretkey|967700000001@s\.whatsapp\.net|HTTP 503/);
  assert.match(clean, /مفتاح الملصقات|المساعد موساشي|رابط مختصر|عضو|تعذّر الاتصال/);
});

test("public copy: empty errors stay honest Arabic", () => {
  assert.match(publicFailure(null), /تعذّر إكمال الطلب/);
});

test("public Arabic failure hides English, links, and keys", () => {
  const fallback = "حاول لاحقاً";
  assert.equal(publicArabicFailure(new Error("connect ECONNREFUSED 127.0.0.1:443"), fallback), fallback);
  assert.equal(
    publicArabicFailure(new Error("failed https://cdn.example/file?token=abc123"), fallback),
    fallback,
  );
  const arabic = publicArabicFailure(
    new Error("تعذّر الجلب من https://cdn.example/x?key=secret عبر GIPHY_API_KEY"),
    fallback,
  );
  assert.match(arabic, /تعذّر الجلب/);
  assert.doesNotMatch(arabic, /https?:\/\/|secret|GIPHY_API_KEY/);
});
