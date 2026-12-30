#!/usr/bin/env node
/**
 * مشرف إعادة تشغيل آمن لـMusashi.
 * يعيد تشغيل العملية عند segfault/انهيار، ويبطئ عند ENOSPC،
 * ولا يحذف أي ملف ولا يمس session أو قاعدة البيانات.
 */
import { spawn } from "node:child_process";
import { restartDecision } from "../lib/watchdog.js";

let child = null;
let failures = [];
let stopping = false;
let timer = null;

function start() {
  const startedAt = Date.now();
  let stderrTail = "";
  child = spawn(process.execPath, ["--env-file-if-exists=.env", "index.js"], {
    cwd: process.cwd(),
    env: process.env,
    stdio: ["inherit", "inherit", "pipe"],
  });
  child.stderr.on("data", (chunk) => {
    process.stderr.write(chunk);
    stderrTail = (stderrTail + chunk.toString()).slice(-4000);
  });
  child.on("error", (error) => {
    console.error(`[watchdog] spawn error: ${error.message}`);
  });
  child.on("exit", (code, signal) => {
    child = null;
    if (stopping) return;
    const decision = restartDecision({
      code, signal, uptimeMs: Date.now() - startedAt, failures, stderrTail,
    });
    failures = decision.failures;
    if (!decision.restart) {
      console.error(`[watchdog] not restarting: ${decision.reason}`);
      process.exitCode = code || 1;
      return;
    }
    if (decision.reason === "enospc") {
      console.error("[watchdog] ENOSPC: القرص ممتلئ — حرّر مساحة يدويًا؛ لن أحذف بيانات أو session.");
    }
    console.error(`[watchdog] ${decision.reason}; restart in ${decision.delayMs}ms`);
    timer = setTimeout(start, decision.delayMs);
  });
}

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    stopping = true;
    if (timer) clearTimeout(timer);
    if (child) child.kill(signal);
    else process.exit(0);
  });
}

start();
