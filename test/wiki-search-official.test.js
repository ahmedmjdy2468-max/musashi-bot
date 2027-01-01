import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import handler, {
  wikipediaLang,
  wikipediaPageUrl,
  wikiArticleBody,
  webSearchRefusal,
} from "../modules/search/web.js";

test("رابط ويكيبيديا الرسمي يرمّز العنوان ولا يمر عبر محرك بحث", () => {
  assert.equal(wikipediaLang("ميازاكي"), "ar");
  assert.equal(wikipediaLang("Miyazaki"), "en");
  const url = wikipediaPageUrl("هاياو ميازاكي", "ar");
  assert.match(url, /^https:\/\/ar\.wikipedia\.org\/wiki\//);
  assert.ok(url.includes(encodeURIComponent("هاياو ميازاكي")));
  assert.doesNotMatch(url, /duckduckgo|google\.com\/search/i);
});

test("نص المقالة ورفض البحث بلا رابط خام", () => {
  const body = wikiArticleBody({ title: "ون بيس", extract: "عمل ياباني." });
  assert.match(body, /ون بيس/);
  assert.match(body, /ويكيبيديا الرسمية/);
  assert.doesNotMatch(body, /https?:\/\//);

  const refusal = webSearchRefusal("تاريخ الساموراي");
  assert.match(refusal, /لا يكشط/);
  assert.match(refusal, /\.ويكي/);
  assert.doesNotMatch(refusal, /https?:\/\//);
  assert.doesNotMatch(refusal, /duckduckgo/i);
});

test("أمر البحث لا يطلب الشبكة ولا يطبع رابطاً", async () => {
  const replies = [];
  const m = {
    chat: "wiki-test@g.us",
    reply: async (t) => { replies.push(String(t)); },
    react: async () => {},
  };
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    await handler(m, { conn: {}, command: "بحث", text: "تاريخ الساموراي" });
  } finally {
    global.fetch = original;
  }
  const out = replies.join("\n");
  assert.equal(called, 0, "لا طلب شبكة");
  assert.match(out, /لا يكشط/);
  assert.doesNotMatch(out, /https?:\/\//);
});

test("أمر ويكي يجلب الواجهة الرسمية ويخفي الرابط في الرد", async () => {
  const replies = [];
  const m = {
    chat: "wiki-test@g.us",
    reply: async (t) => { replies.push(String(t)); },
    react: async () => {},
  };
  const urls = [];
  const original = global.fetch;
  global.fetch = async (url) => {
    const href = String(url);
    urls.push(href);
    if (href.includes("/w/api.php")) {
      return { ok: true, json: async () => ({ query: { search: [{ title: "هاياو ميازاكي" }] } }) };
    }
    if (href.includes("/api/rest_v1/page/summary/")) {
      return {
        ok: true,
        json: async () => ({
          title: "هاياو ميازاكي",
          extract: "مخرج ياباني.",
          content_urls: { desktop: { page: "https://ar.wikipedia.org/wiki/هاياو_ميازاكي" } },
        }),
      };
    }
    throw new Error("unexpected " + href);
  };
  try {
    await handler(m, { conn: {}, command: "ويكي", text: "ميازاكي" });
  } finally {
    global.fetch = original;
  }
  const out = replies.join("\n");
  assert.equal(urls.length, 2);
  assert.ok(urls.every((u) => u.startsWith("https://ar.wikipedia.org/")));
  assert.match(out, /هاياو ميازاكي/);
  assert.match(out, /مخرج ياباني/);
  assert.doesNotMatch(out, /https?:\/\//);
});

test("خطأ ويكيبيديا الإنجليزي لا يظهر للمستخدم", async () => {
  const replies = [];
  const m = {
    chat: "wiki-test@g.us",
    reply: async (t) => { replies.push(String(t)); },
    react: async () => {},
  };
  const original = global.fetch;
  global.fetch = async () => {
    throw new Error("ECONNRESET https://ar.wikipedia.org/w/api.php?key=secret");
  };
  try {
    await handler(m, { conn: {}, command: "ويكي", text: "ميازاكي" });
  } finally {
    global.fetch = original;
  }
  const out = replies.join("\n");
  assert.match(out, /تعذّر جلب مقالة ويكيبيديا/);
  assert.doesNotMatch(out, /ECONNRESET|secret|https?:\/\//);
});

test("ملف البحث لا يكشط DuckDuckGo", () => {
  const src = readFileSync(new URL("../modules/search/web.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /duckduckgo|html\.duckduckgo|cheerio/i);
  assert.match(src, /wikipedia\.org\/w\/api\.php/);
  assert.match(src, /ctaUrlButton/);
});
