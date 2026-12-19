// Desk reloads that answer out of order (src/triage/fresh.ts).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fresh } from "../src/triage/fresh.ts";

describe("fresh", () => {
  it("drops an older answer that lands after a newer one", () => {
    const seq = { current: { sent: 0, shown: 0 } };
    const poll = fresh(seq); // sent before Accept
    const afterAccept = fresh(seq);
    assert.equal(afterAccept(), true, "the newer answer shows");
    assert.equal(poll(), false, "the older one, landing later, is dropped");
  });

  it("shows answers that land in order", () => {
    const seq = { current: { sent: 0, shown: 0 } };
    const a = fresh(seq);
    const b = fresh(seq);
    assert.equal(a(), true);
    assert.equal(b(), true);
  });
});
