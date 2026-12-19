// The bell's panel (src/triage/bell.ts): new case, blood answer, family arrived,
// newest first, with an unread count since the panel was last opened.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bellEvents, unreadSince } from "../src/triage/bell.ts";

const at = (m) => new Date(Date.UTC(2026, 11, 19, 10, m)).toISOString();
const row = (id, sent, extra = {}) => ({
  id,
  sentAt: at(sent),
  case: { id: `c-${id}`, level: "amber", arrivedAt: null, acceptedHere: false, bloodGroupAsk: null, ...extra },
});

describe("bellEvents", () => {
  it("lists new cases newest first", () => {
    const ev = bellEvents([row("a", 1), row("b", 5), row("c", 3)]);
    assert.deepEqual(ev.map((e) => e.key), ["new:b", "new:c", "new:a"]);
  });

  it("adds the family's blood answer and arrival, only for this hospital", () => {
    const ask = { here: true, answered: true, answer: "O+", answeredAt: at(8) };
    const ev = bellEvents([
      row("a", 1, { bloodGroupAsk: ask, acceptedHere: true, arrivedAt: at(9) }),
      row("b", 2, { bloodGroupAsk: { ...ask, here: false }, acceptedHere: false, arrivedAt: at(10) }),
    ]);
    assert.deepEqual(ev.map((e) => e.kind), ["arrived", "blood", "new", "new"]);
    assert.equal(ev[1].group, "O+");
  });

  it("skips an unanswered ask and keeps one event per case when a row repeats", () => {
    const pending = { here: true, answered: false, answer: null, answeredAt: null };
    const r = row("a", 1, { bloodGroupAsk: pending });
    assert.deepEqual(bellEvents([r, r]).map((e) => e.key), ["new:a"]);
  });

  it("keeps at most the limit", () => {
    const rows = Array.from({ length: 30 }, (_, i) => row(`r${i}`, i));
    assert.equal(bellEvents(rows, 5).length, 5);
    assert.equal(bellEvents(rows, 5)[0].key, "new:r29");
  });
});

describe("donor asks on the bell", () => {
  it("lists the desk's ask and the family's answer", () => {
    const r = { ...row("a", 1), status: "accepted", bloodRequests: [{ at: at(6), group: "B+", reply: { answer: "coming", at: at(7) } }, { at: at(3), group: "B+", reply: null }] };
    const ev = bellEvents([r]);
    assert.deepEqual(ev.map((e) => e.kind), ["donors", "donorAsk", "donorAsk", "new"]);
    assert.equal(ev[0].answer, "coming");
    assert.equal(ev[1].group, "B+");
  });
});

describe("unreadSince", () => {
  it("counts events after the last open", () => {
    const ev = bellEvents([row("a", 1), row("b", 5), row("c", 9)]);
    assert.equal(unreadSince(ev, Date.parse(at(4))), 2);
    assert.equal(unreadSince(ev, Date.parse(at(9))), 0);
  });
});
