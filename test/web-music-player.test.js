// إصلاح مشغّل الموسيقى: حالة تشغيل/تبديل، MIME موحّدة، ترتيب فريد، Range/بث.
// بلا تبعيات خارجية: ملف WAV مولّد محليًا + خادم HTTP محلي + DOM وهمي
// يحاكي أهم سلوك متصفح: حدث pause يصل غير متزامن بعد pause()/load().
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import {
  canonicalAudioMime, validateAudioUpload, uniqueTrackOrders,
  nextTrackOrder, parseAudioRange, streamAudioFile,
} from "../lib/musicCore.js";

/** WAV حقيقي مولّد: نغمة 440Hz، ربع ثانية، 8kHz أحادي 16-bit. */
function generatedWav() {
  const rate = 8000, samples = rate / 4, data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) data.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / rate) * 12000), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 12); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write("data", 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
const pad = (head) => Buffer.concat([head, Buffer.alloc(2048 - head.length, 3)]);

test("MIME بديلة تُقبل وتُوحَّد حسب بصمة المحتوى، والمزيّفة تُرفض", () => {
  const wav = generatedWav();
  assert.deepEqual(validateAudioUpload("audio/x-wav", wav), { family: "wav", mime: "audio/wav", ext: ".wav" });
  assert.equal(validateAudioUpload("audio/mp3", pad(Buffer.from("ID3"))).mime, "audio/mpeg");
  assert.equal(validateAudioUpload("audio/x-m4a", pad(Buffer.from([0, 0, 0, 24, ...Buffer.from("ftypM4A ") ]))).mime, "audio/mp4");
  assert.equal(validateAudioUpload("audio/x-aac", pad(Buffer.from([0xff, 0xf1, 0x50, 0x80]))).mime, "audio/aac");
  assert.equal(validateAudioUpload("audio/opus", pad(Buffer.from("OggS"))).mime, "audio/ogg");
  // .aac بحاوية MP4 والعكس: تُقبل وتُوحَّد بالبصمة
  assert.equal(validateAudioUpload("audio/aac", pad(Buffer.from([0, 0, 0, 24, ...Buffer.from("ftypM4A ") ]))).mime, "audio/mp4");
  // تزييف: محتوى لا يطابق المعلن، وفيديو MP4 معلن صوتًا
  assert.equal(validateAudioUpload("audio/ogg", pad(Buffer.from("ID3"))), null);
  assert.equal(validateAudioUpload("audio/mp4", pad(Buffer.from([0, 0, 0, 24, ...Buffer.from("ftypavc1")]))), null);
  assert.equal(validateAudioUpload("application/zip", wav), null);
  assert.equal(canonicalAudioMime("audio/mp3"), "audio/mpeg");
  assert.equal(canonicalAudioMime("audio/x-m4a"), "audio/mp4");
  assert.equal(canonicalAudioMime("", "abcdef.m4a"), "audio/mp4");
});

test("ترتيب فريد شامل الأساسي، والجديد بعد الأخير لا بطول القائمة", () => {
  const items = [
    { id: "built-in", order: 0 }, { id: "a", order: 0 },
    { id: "b", order: 2 }, { id: "c", order: 2 },
  ];
  const orders = uniqueTrackOrders(items);
  assert.deepEqual([...orders.values()].sort(), [0, 1, 2, 3]);
  assert.equal(orders.get("built-in"), 0);
  assert.equal(nextTrackOrder(items), 4);
  // بعد حذف وإعادة ترتيب (orders متناثرة) الجديد لا يتعارض
  assert.equal(nextTrackOrder([{ id: "built-in", order: 5 }, { id: "a", order: 9 }]), 2);
});

test("Range: كامل/جزئي/لاحقة/غير قابل للإشباع/صيغة تُتجاهل", () => {
  assert.equal(parseAudioRange("", 100), null);
  assert.deepEqual(parseAudioRange("bytes=0-9", 100), { start: 0, end: 9 });
  assert.deepEqual(parseAudioRange("bytes=90-", 100), { start: 90, end: 99 });
  assert.deepEqual(parseAudioRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(parseAudioRange("bytes=0-9999", 100), { start: 0, end: 99 });
  assert.equal(parseAudioRange("bytes=100-", 100), "unsatisfiable");
  assert.equal(parseAudioRange("bytes=-0", 100), "unsatisfiable");
  assert.equal(parseAudioRange("bytes=0-9,20-29", 100), null);
});

test("بث HTTP محلي لملف مولّد: MIME قياسي + Range + HEAD + ETag", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-music-core-"));
  const file = path.join(dir, "tone.wav");
  const wav = generatedWav();
  fs.writeFileSync(file, wav);
  const server = http.createServer((req, res) => {
    if (!streamAudioFile(req, res, file, { mime: "audio/x-wav" })) { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}/audio`;
  try {
    const full = await fetch(base);
    assert.equal(full.status, 200);
    assert.equal(full.headers.get("content-type"), "audio/wav");
    assert.equal(full.headers.get("accept-ranges"), "bytes");
    assert.equal(Buffer.from(await full.arrayBuffer()).length, wav.length);

    const part = await fetch(base, { headers: { range: "bytes=0-43" } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), `bytes 0-43/${wav.length}`);
    assert.equal(Buffer.from(await part.arrayBuffer()).subarray(0, 4).toString(), "RIFF");

    const suffix = await fetch(base, { headers: { range: "bytes=-16" } });
    assert.equal(suffix.status, 206);
    assert.equal(Buffer.from(await suffix.arrayBuffer()).length, 16);

    assert.equal((await fetch(base, { headers: { range: `bytes=${wav.length}-` } })).status, 416);
    const head = await fetch(base, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get("content-length"), String(wav.length));
    const etag = full.headers.get("etag");
    assert.ok(etag);
    assert.equal((await fetch(base, { headers: { "if-none-match": etag } })).status, 304);
  } finally {
    server.closeAllConnections(); server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* ── مشغّل الواجهة على DOM وهمي ── */
class FakeEl {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = []; this.listeners = {}; this.attrs = {}; this.style = {};
    this.textContent = ""; this.className = ""; this.hidden = false; this.disabled = false;
    const set = new Set();
    this.classList = {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, force) => { if (force === undefined ? !set.has(c) : force) set.add(c); else set.delete(c); },
      contains: (c) => set.has(c),
    };
    this._q = {};
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatch(type, ev = {}) { for (const fn of this.listeners[type] || []) fn({ target: this, ...ev }); }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  prepend(c) { c.parentNode = this; this.children.unshift(c); }
  insertBefore(c) { return this.appendChild(c); }
  remove() {}
  querySelector(sel) { return this._q[sel] ||= new FakeEl("div"); }
  querySelectorAll() { return []; }
  closest() { return null; }
  matches() { return false; }
}
class FakeAudio extends FakeEl {
  constructor() {
    super("audio");
    this.paused = true; this.ended = false; this.currentTime = 5; this.duration = 94;
    this.src = ""; this.volume = 1; this.error = null; this.failPlay = null; this.preload = "";
  }
  load() {
    const wasPlaying = !this.paused;
    this.paused = true; this.ended = false; this.currentTime = 0;
    if (wasPlaying) queueMicrotask(() => this.dispatch("pause")); // كالمتصفح: غير متزامن
    queueMicrotask(() => this.dispatch("loadedmetadata"));
  }
  play() {
    if (this.failPlay) return Promise.reject(this.failPlay);
    this.paused = false; this.ended = false;
    queueMicrotask(() => this.dispatch("play"));
    return Promise.resolve();
  }
  pause() {
    if (!this.paused) { this.paused = true; queueMicrotask(() => this.dispatch("pause")); }
  }
  removeAttribute(name) { if (name === "src") this.src = ""; }
}

const TRACKS = [
  { id: "built-in", name: "الأساسي", url: "/images/musashi/pans-labyrinth-lullaby.mp3", order: 0 },
  { id: "up1", name: "مرفوع مفعّل", url: "/api/music/up1/audio", order: 1 },
  { id: "up2", name: "مرفوع ثانٍ", url: "/api/music/up2/audio", order: 2 },
];

async function bootPlayer(tracks = TRACKS) {
  let liveTracks = tracks;
  const audio = new FakeAudio();
  const docListeners = {};
  const document = {
    body: new FakeEl("body"), head: new FakeEl("head"), readyState: "complete",
    createElement: (tag) => (tag === "audio" ? audio : new FakeEl(tag)),
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    addEventListener: (type, fn) => { (docListeners[type] ||= []).push(fn); },
  };
  const store = {};
  const sandbox = {
    console, URL, URLSearchParams, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    setTimeout, clearTimeout, queueMicrotask, performance,
    document, navigator: {},
    location: { pathname: "/hub", href: "http://localhost/hub", origin: "http://localhost", search: "" },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
    fetch: async () => ({ ok: true, json: async () => ({ tracks: liveTracks, volume: 0.25, maxVolume: 1 }) }),
    MutationObserver: class { observe() {} },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => {},
    dispatchEvent: () => true,
    addEventListener: () => {},
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  const code = fs.readFileSync(new URL("../lib/webgames/musashi-ui.js", import.meta.url), "utf8");
  vm.runInContext(code, sandbox);
  await new Promise((r) => setTimeout(r, 10)); // loadMusicList
  const dock = document.body.children.find((c) => c.className.includes("mst-player-dock"));
  const clickAction = (action) => {
    const button = new FakeEl("button");
    button.setAttribute("data-mst-action", action);
    dock.dispatch("click", { target: { closest: () => button } });
  };
  return { music: sandbox.MusashiMusic, audio, clickAction, setTracks: (t) => { liveTracks = t; } };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

test("التالي أثناء التشغيل يشغّل المرفوع المفعّل فعلًا (لا إيقافًا مقصودًا وهميًا)", async () => {
  const { music, audio } = await bootPlayer();
  assert.equal(music.state().track.id, "built-in");
  await music.play(); await tick();
  assert.equal(music.state().playing, true);
  assert.match(audio.src, /pans-labyrinth/);

  await music.next(); await tick(); // هنا كان العطل: pause غير المتزامن + toggle
  assert.equal(music.state().track.id, "up1");
  assert.match(audio.src, /\/api\/music\/up1\/audio$/);
  assert.equal(music.state().intentPlaying, true);
  assert.equal(music.state().playing, true);
  assert.equal(audio.paused, false);

  await music.next(); await tick();
  assert.equal(music.state().track.id, "up2");
  await music.next(); await tick(); // لفّ يدوي لآخر القائمة
  assert.equal(music.state().track.id, "built-in");
  assert.equal(music.state().playing, true);

  await music.previous(); await tick();
  assert.equal(music.state().track.id, "up2");
  assert.equal(music.state().playing, true);
});

test("إيقاف/استئناف وتبديل أثناء التوقف يغيّر المصدر دون تشغيل", async () => {
  const { music, audio } = await bootPlayer();
  await music.play(); await tick();
  await music.toggle(); await tick();
  assert.equal(music.state().playing, false);
  assert.equal(music.state().intentPlaying, false);

  await music.next(); await tick();
  assert.equal(music.state().track.id, "up1");
  assert.match(audio.src, /up1/);
  assert.equal(music.state().playing, false);
  assert.match(music.state().status, /اضغط تشغيل/);

  await music.toggle(); await tick(); // استئناف على المقطع الجديد لا القديم
  assert.equal(music.state().playing, true);
  assert.match(audio.src, /up1/);
});

test("ended تلقائي: repeat all يلفّ، one يعيد، off ينتهي عند الأخير", async () => {
  const { music, audio, clickAction } = await bootPlayer();
  await music.play(); await tick();
  audio.paused = true; audio.ended = true; audio.dispatch("ended"); await tick();
  assert.equal(music.state().track.id, "up1", "انتهاء الأساسي ينتقل للمرفوع ويشغّله");
  assert.equal(music.state().playing, true);

  clickAction("repeat"); // all -> one
  assert.equal(music.state().repeat, "one");
  audio.paused = true; audio.ended = true; audio.dispatch("ended"); await tick();
  assert.equal(music.state().track.id, "up1");
  assert.equal(music.state().playing, true);

  clickAction("repeat"); // one -> off
  await music.next(); await tick(); // up2 (الأخير) يدويًا
  audio.paused = true; audio.ended = true; audio.dispatch("ended"); await tick();
  assert.equal(music.state().playing, false);
  assert.equal(music.state().intentPlaying, false);
  assert.match(music.state().status, /انتهت قائمة التشغيل/);
  assert.equal(music.state().index, 0, "جاهز للإعادة من الأول");
});

test("shuffle: التالي مختلف دائمًا، والسابق يرجع بالسجل الفعلي", async () => {
  const { music, clickAction } = await bootPlayer();
  await music.play(); await tick();
  clickAction("shuffle");
  assert.equal(music.state().shuffle, true);
  const first = music.state().track.id;
  await music.next(); await tick();
  const second = music.state().track.id;
  assert.notEqual(second, first);
  assert.equal(music.state().playing, true);
  await music.previous(); await tick();
  assert.equal(music.state().track.id, first);
});

test("autoplay مرفوض وصيغة تالفة: رسائل عربية وحالة نظيفة", async () => {
  const { music, audio } = await bootPlayer();
  audio.failPlay = Object.assign(new Error("blocked"), { name: "NotAllowedError" });
  await music.play(); await tick();
  assert.equal(music.state().intentPlaying, false);
  assert.match(music.state().status, /منع التشغيل التلقائي/);

  audio.failPlay = Object.assign(new Error("bad"), { name: "NotSupportedError" });
  await music.play(); await tick();
  assert.match(music.state().status, /غير مدعومة|تالف/);
});

test("خطأ مقطع أثناء التشغيل يتخطاه، واستنفاد الكل يوقف برسالة عربية", async () => {
  const { music, audio } = await bootPlayer();
  await music.play(); await tick();
  audio.error = { code: 4 }; audio.dispatch("error"); await tick();
  assert.equal(music.state().track.id, "up1", "تخطّى التالف للمرفوع");
  assert.equal(music.state().playing, true);

  audio.error = { code: 2 }; audio.dispatch("error"); await tick();
  assert.equal(music.state().track.id, "up2");
  audio.error = { code: 4 }; audio.dispatch("error"); await tick();
  assert.equal(music.state().intentPlaying, false);
  assert.equal(music.state().playing, false);
  assert.match(music.state().status, /تالف|غير مدعومة/);
});

test("رفع أغنية بعد فتح الصفحة: refresh يظهرها والتالي ينتقل إليها", async () => {
  const { music, audio, setTracks } = await bootPlayer([TRACKS[0]]);
  await music.play(); await tick();
  assert.equal(music.state().tracks.length, 1);
  setTracks(TRACKS); // الرفع حدث في الخادم بعد تحميل الصفحة
  assert.equal(await music.refresh(), true);
  assert.equal(music.state().tracks.length, 3);
  assert.match(music.state().status, /أُضيفت أغنية جديدة/);
  await music.next(); await tick();
  assert.equal(music.state().track.id, "up1");
  assert.match(audio.src, /up1/);
  assert.equal(music.state().playing, true);
});

test("أزرار المشغل أيقونات SVG موحدة بلا رموز تعبيرية", () => {
  const code = fs.readFileSync(new URL("../lib/webgames/musashi-ui.js", import.meta.url), "utf8");
  assert.match(code, /function musicIcon\(name/);
  for (const name of ["play", "pause", "prev", "next", "stop", "volume", "mute", "shuffle", "repeat", "refresh", "close"]) {
    assert.match(code, new RegExp(name + ": '<"), name);
  }
  assert.doesNotMatch(code, /[\u{1F500}-\u{1F5FF}\u{23E9}-\u{23ED}]/u);
  assert.match(code, /button:focus-visible/);
  assert.match(code, /button\.active::after/);
});
