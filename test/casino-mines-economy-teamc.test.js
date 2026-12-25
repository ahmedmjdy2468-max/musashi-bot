import test from "node:test";
import assert from "node:assert/strict";
import {
  minesMultiplier, minesSurvivalProbability,
  MINES_GROWTH, MINES_MAX_MULT, MINES_RTP, MINES_SAFE,
} from "../core/casino.js";

test("القيمة المتوقعة لصالح اللاعب ≥102% عند كل سحب حتى 20 خانة", () => {
  for (let k = 1; k <= 20; k++) {
    const ev = minesSurvivalProbability(k) * minesMultiplier(k);
    assert.ok(ev >= MINES_RTP - 1e-9, `k=${k} ev=${ev}`);
  }
});

test("المضاعف لا يقل عن القديم أبداً، متزايد، ومحمي بسقف", () => {
  let prev = 1;
  for (let k = 1; k <= MINES_SAFE; k++) {
    const mult = minesMultiplier(k);
    const legacy = Math.min(100, Math.round(MINES_GROWTH ** k * 100) / 100);
    assert.ok(mult >= legacy, `k=${k}`);
    // متزايد بصرامة حتى سقف ×250؛ عند k=21 وk=22 يبلغ السقف فلا زيادة بعده
    if (prev < MINES_MAX_MULT) assert.ok(mult > prev, `k=${k} not increasing`);
    else assert.equal(mult, MINES_MAX_MULT, `k=${k} must stay at cap`);
    assert.ok(mult <= MINES_MAX_MULT);
    prev = mult;
  }
  assert.equal(minesMultiplier(21), MINES_MAX_MULT);
  assert.equal(minesMultiplier(22), MINES_MAX_MULT);
  assert.equal(minesMultiplier(0), 1);
  assert.ok(Math.abs(minesSurvivalProbability(1) - 22 / 25) < 1e-12);
});
