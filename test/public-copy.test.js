import test from "node:test";
import assert from "node:assert/strict";
import { publicFailure, sanitizePublicText } from "../core/publicCopy.js";

test("public copy hides env keys, providers, signed links and phone JIDs", () => {
  const raw = "فشل GIPHY_API_KEY و TENOR_API_KEY عبر OpenAI https://cdn.example/x?token=abc123 https://tenor.googleapis.com/v2/featured?key=secretkey 967700000001@s.whatsapp.net HTTP 503";
  const clean = sanitizePublicText(raw);
  assert.doesNotMatch(clean, /GIPHY_API_KEY|TENOR_API_KEY|OpenAI|token=abc123|key=secretkey|967700000001@s\.whatsapp\.net|HTTP 503/);
  assert.match(clean, /مفتاح الملصقات|المساعد موساشي|رابط مختصر|عضو|تعذّر الاتصال/);
});

test("public copy: empty errors stay honest Arabic", () => {
  assert.match(publicFailure(null), /تعذّر إكمال الطلب/);
});
