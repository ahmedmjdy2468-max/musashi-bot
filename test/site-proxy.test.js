/**
 * 🔱 MUSASHI BOT · test/site-proxy.test.js
 * اختبارات تمرير الطلبات غير المعروفة من خادم الألعاب العام إلى موقع التنصيب المدمج.
 */
import { test } from "node:test";
import assert from "node:assert";
import http from "node:http";
import { startGamesWebServer } from "../lib/gamesWeb.js";

const ENV_KEYS = ["SITE_PORT", "SITE_PROXY", "GAMES_PORT", "GAMES_URL", "PUBLIC_WEB_URL"];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

function restoreEnv() {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

function startMockSite() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end("<!doctype html><html dir=\"rtl\"><body>MUSASHI-SITE-MOCK</body></html>");
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function fetchVia(port, requestPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: "127.0.0.1", port, path: requestPath }, (res) => {
      let body = "";
      res.on("data", (d) => (body += d));
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });
    req.on("error", reject);
  });
}

async function startGames() {
  const { server } = startGamesWebServer({ host: "127.0.0.1", port: 0 });
  if (!server.listening) {
    await new Promise((resolve) => server.once("listening", resolve));
  }
  const port = server.address().port;
  return { server, port };
}

test("المسار غير المعروف يُمرَّر إلى الموقع الداخلي المدمج", async () => {
  delete process.env.SITE_PROXY;
  const mock = await startMockSite();
  const sitePort = mock.address().port;
  process.env.SITE_PORT = String(sitePort);
  process.env.GAMES_PORT = "39777";
  const { server, port } = await startGames();
  try {
    const res = await fetchVia(port, "/install");
    assert.equal(res.status, 200);
    assert.ok(res.body.includes("MUSASHI-SITE-MOCK"));
  } finally {
    server.close();
    mock.close();
    restoreEnv();
  }
});

test("مسارات الألعاب والصحة تسبق التمرير ولا تتأثر", async () => {
  delete process.env.SITE_PROXY;
  const mock = await startMockSite();
  process.env.SITE_PORT = String(mock.address().port);
  const { server, port } = await startGames();
  try {
    const health = await fetchVia(port, "/health");
    assert.equal(health.status, 200);
    const parsed = JSON.parse(health.body);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.bot, "MUSASHI");
    const missing = await fetchVia(port, "/games/no-such-game");
    assert.equal(missing.status, 404);
  } finally {
    server.close();
    mock.close();
    restoreEnv();
  }
});

// تحديث مقصود (بعد PR29/تدقيق PR32): مسار موقع تنصيب حقيقي (/) وخادمه الداخلي
// متوقف = 502 SITE_OFFLINE صريح قابل لإعادة المحاولة برسالة عربية، لا 404 صامت
// يخفي العطل ويكسر المشغّل. الـ404 يبقى للمسارات الداخلية المجهولة (/ui/* إلخ).
test("عندما الموقع الداخلي متوقف يعود الرد 502 SITE_OFFLINE صريحًا", async () => {
  delete process.env.SITE_PROXY;
  process.env.SITE_PORT = "39778";
  const { server, port } = await startGames();
  try {
    const res = await fetchVia(port, "/");
    assert.equal(res.status, 502);
    const parsed = JSON.parse(res.body);
    assert.equal(parsed.error, "SITE_OFFLINE");
    assert.equal(parsed.retryable, true);
    assert.ok(parsed.message.includes("لا يستجيب"));
  } finally {
    server.close();
    restoreEnv();
  }
});

test("SITE_PROXY=0 يعطّل التمرير حتى لو الموقع يعمل", async () => {
  const mock = await startMockSite();
  process.env.SITE_PORT = String(mock.address().port);
  process.env.SITE_PROXY = "0";
  const { server, port } = await startGames();
  try {
    const res = await fetchVia(port, "/install");
    // الحماية الأصلية باقية: لا تمرير إطلاقًا (لا 200 من الموقع الوهمي)،
    // والرد 503 بسبب حقيقي معلن بدل 404/رسالة إقلاع مضللة.
    assert.equal(res.status, 503);
    assert.ok(!res.body.includes("MUSASHI-SITE-MOCK"));
    assert.equal(JSON.parse(res.body).error, "SITE_PROXY_DISABLED");
  } finally {
    server.close();
    mock.close();
    restoreEnv();
  }
});

test("حماية من الحلقة: إذا SITE_PORT يساوي منفذ الألعاب نفسه لا يُمرَّر الطلب", async () => {
  delete process.env.SITE_PROXY;
  const { server, port } = await startGames();
  process.env.SITE_PORT = String(port);
  try {
    assert.equal(server.address().port, port);
    const res = await fetchVia(port, "/install");
    // لا حلقة تمرير (الطلب لا يعود لنفس الخادم) + 503 بسبب إعداد حقيقي
    assert.equal(res.status, 503);
    assert.equal(JSON.parse(res.body).error, "SITE_OFFLINE");
    assert.ok(JSON.parse(res.body).message.includes("SITE_PORT"));
  } finally {
    server.close();
    restoreEnv();
  }
});
