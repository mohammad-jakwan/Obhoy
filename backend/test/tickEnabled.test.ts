// TICK_ENABLED: only one server per database runs the round and bed-hold timer.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tickEnabledFrom } from "../src/config.js";

describe("round timer switch (TICK_ENABLED)", () => {
  it("is on by default", () => {
    assert.equal(tickEnabledFrom(undefined), true);
    assert.equal(tickEnabledFrom(""), true);
    assert.equal(tickEnabledFrom("1"), true);
  });

  it("is off with 0, false, no or off", () => {
    for (const v of ["0", "false", "FALSE", " no ", "off"]) assert.equal(tickEnabledFrom(v), false, v);
  });
});
