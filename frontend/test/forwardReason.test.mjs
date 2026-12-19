// The forward reason (src/lib/forwardReason.ts): the desk sends a key, each
// reader sees it in their own language; typed notes and older plain text as saved.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decodeForwardReason, encodeForwardReason, forwardReasonText } from "../src/lib/forwardReason.ts";

describe("forward reason", () => {
  it("saves a chip as a key, with any typed note after it", () => {
    assert.equal(encodeForwardReason("bed", ""), "key:bed");
    assert.equal(encodeForwardReason("bed", "  Only the ICU is left "), "key:bed Only the ICU is left");
    assert.equal(encodeForwardReason(null, "Lift broken"), "Lift broken");
  });

  it("shows a key in the reader's language, whatever language the desk used", () => {
    assert.equal(forwardReasonText("bn", "key:bed"), "খালি বেড নেই");
    assert.equal(forwardReasonText("en", "key:bed"), "No free bed");
    assert.equal(forwardReasonText("en", "key:full ER on diversion"), "Emergency room is full, ER on diversion");
  });

  it("shows typed text and older plain-text rows as they are", () => {
    assert.equal(forwardReasonText("bn", "No ER bed right now"), "No ER bed right now");
    assert.equal(forwardReasonText("en", "key:unknown"), "key:unknown");
    assert.equal(forwardReasonText("en", null), "");
    assert.deepEqual(decodeForwardReason("key:blood"), { key: "blood", note: "" });
  });
});
