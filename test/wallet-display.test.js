import test from "node:test";
import assert from "node:assert/strict";
import { getBalance } from "../lib/economy/currency.js";
import { readFileSync } from "node:fs";

test("migrated wallets read mon after cookies is removed", () => {
  assert.equal(getBalance({ mon: 240 }), 240);
  assert.equal(getBalance({ cookies: 15 }), 15);
  assert.equal(getBalance({ mon: 10, cookies: 5 }), 15);
});

test("games hub, casino and weapons portal show the unified mon wallet", () => {
  for (const file of ["modules/games/hub.js", "modules/games/casino.js", "modules/weapons/portal.js"]) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.match(src, /getBalance\(user\)/);
    assert.doesNotMatch(src, /user\.cookies \|\| 0/);
    assert.doesNotMatch(src, /GAMES_URL/);
  }
});

test("gacha portal shows the unified mon wallet", () => {
  const src = readFileSync(new URL("../modules/gacha/gachaPortal.js", import.meta.url), "utf8");
  assert.match(src, /getBalance\(/);
  assert.doesNotMatch(src, /users\?\.\[m\.sender\]\?\.cookies \|\| 0/);
});
