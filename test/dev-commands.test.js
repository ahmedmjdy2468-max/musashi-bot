import test from "node:test";
import assert from "node:assert/strict";

import shellHandler from "../modules/owner/shell.js";
import evalHandler from "../modules/owner/eval.js";
import versionHandler from "../modules/system/version.js";
import ramHandler from "../modules/system/ram.js";
import joinHandler from "../modules/owner/join.js";
import stopHandler from "../modules/owner/stop.js";
import { getCommandDoc } from "../core/commandDocs.js";

test("developer commands: registration, owner guard and aliases", () => {
  assert.deepEqual(shellHandler.command, ["شرنق", "ترمينال", "تنفيذ_امر"]);
  assert.equal(shellHandler.category, "owner");
  assert.equal(shellHandler.owner, true);

  assert.deepEqual(evalHandler.command, ["تقييم", "ايفال", "جافا_سكربت"]);
  assert.equal(evalHandler.owner, true);

  assert.ok(versionHandler.command.includes("نسخه_البوت"));
  assert.ok(ramHandler.command.includes("رام"));
  assert.ok(joinHandler.command.includes("انضمو"));
  assert.ok(stopHandler.command.includes("ايقاف_تنصيب"));

  for (const name of ["نسخه_البوت", "شرنق", "تقييم", "استيك"]) {
    assert.ok(getCommandDoc(name), `commandDocs missing: ${name}`);
  }
});

test("guidance outputs carry AHMED MAGDI credit", async () => {
  const replies = [];
  const fake = {
    async reply(t) {
      replies.push(String(t));
    },
    async react() {},
  };
  const OWNER = "966500000099@s.whatsapp.net";
  global.db = { users: {}, groups: {}, settings: { ownerJid: OWNER, systemCommandsEnabled: true }, securityLogs: [], touch() {}, flushSync() {} };

  await shellHandler({ ...fake, chat: "x@s.whatsapp.net", sender: OWNER }, { conn: {}, text: "", bot: { isSubBot: false } });
  await evalHandler({ ...fake, chat: "x@s.whatsapp.net", sender: OWNER }, { conn: {}, text: "", bot: { isSubBot: false } });

  for (const r of replies) {
    assert.match(r, /BY \| AHMED MAGDI/u);
    assert.match(r, /✧❖/u);
  }
});
