/**
 * 🔱 MUSASHI BOT · scripts/check-syntax.js
 * فحص سلامة الصياغة لجميع ملفات المشروع.
 */
import { readdir, stat } from "node:fs/promises";
import { join, extname, relative } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".git", "session", "sub", "tmp", "temp", "state", "assets", "fonts"]);
const CHECK_EXT = new Set([".js", ".mjs", ".cjs"]);

async function* walk(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      yield* walk(full);
    } else if (entry.isFile() && CHECK_EXT.has(extname(entry.name).toLowerCase())) {
      yield full;
    }
  }
}

async function main() {
  const started = Date.now();
  let ok = 0;
  const failed = [];

  for await (const file of walk(ROOT)) {
    const info = await stat(file).catch(() => null);
    if (!info) continue;
    if (info.size > 900_000 && file.includes("meowsab")) continue;

    const res = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    if (res.status === 0) ok += 1;
    else failed.push({ file: relative(ROOT, file), error: (res.stderr || "").split("\n").slice(0, 3).join(" ") });
  }

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (failed.length) {
    console.error(`\n❌ فشل ${failed.length} ملف — صحيح: ${ok} — المدة: ${seconds}s`);
    for (const f of failed) console.error(`• ${f.file}: ${f.error}`);
    process.exitCode = 1;
    return;
  }
  console.log(`✅ فحص الصياغة ناجح (${ok} ملف) — المدة: ${seconds}s`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
