// The desk's case order (src/triage/sort.ts): Critical, Serious, Stable, and
// within a level the least time left first. Plain Node runs the .ts file.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { urgentFirst } from "../src/triage/sort.ts";

const at = (s) => new Date(Date.UTC(2026, 11, 19, 10, 0, s)).toISOString();
const row = (id, level, end) => ({ id, level, end });
const order = (rows) => urgentFirst(rows, (r) => r.level, (r) => r.end).map((r) => r.id);

describe("urgentFirst", () => {
  it("puts Critical, then Serious, then Stable", () => {
    assert.deepEqual(order([row("g", "green", at(1)), row("a", "amber", at(2)), row("r", "red", at(3))]), ["r", "a", "g"]);
  });

  it("within a level, the least time left first", () => {
    assert.deepEqual(order([row("r60", "red", at(60)), row("r10", "red", at(10)), row("r30", "red", at(30))]), ["r10", "r30", "r60"]);
  });

  it("a Stable case about to run out still comes after a Serious one with more time", () => {
    assert.deepEqual(order([row("g", "green", at(1)), row("a", "amber", at(170))]), ["a", "g"]);
  });

  it("a missing time goes last in its level, and the input is not changed", () => {
    const rows = [row("none", "red", null), row("soon", "red", at(5)), row("amber", "amber", at(1))];
    assert.deepEqual(order(rows), ["soon", "none", "amber"]);
    assert.deepEqual(rows.map((r) => r.id), ["none", "soon", "amber"]);
  });
});
