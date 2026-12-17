import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import request from "supertest";
import { newApp, prisma, sampleCase } from "./helpers.js";

const app = newApp();
const made: string[] = [];

after(async () => {
  await prisma.case.deleteMany({ where: { code: { in: made } } });
  await prisma.$disconnect();
});

describe("family case status needs the right code", () => {
  it("creates a case without login and gives back a random code", async () => {
    const a = await request(app).post("/cases").send(sampleCase);
    const b = await request(app).post("/cases").send(sampleCase);
    assert.equal(a.status, 201);
    made.push(a.body.code, b.body.code);
    assert.match(a.body.code, /^[A-Za-z0-9_-]{16}$/);
    assert.notEqual(a.body.code, b.body.code);
    assert.equal(a.body.level, "red");
  });

  it("shows the status to the right code, without the phone number", async () => {
    const created = await request(app).post("/cases").send(sampleCase);
    made.push(created.body.code);
    const res = await request(app).get(`/cases/${created.body.code}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.code, created.body.code);
    assert.equal(res.body.status, "asking");
    assert.equal(res.body.phone, undefined);
    assert.ok(!JSON.stringify(res.body).includes(sampleCase.phone));
  });

  it("refuses a wrong or made-up code", async () => {
    const created = await request(app).post("/cases").send(sampleCase);
    made.push(created.body.code);
    const code: string = created.body.code;
    const wrong = code.slice(0, -1) + (code.endsWith("A") ? "B" : "A");
    assert.equal((await request(app).get(`/cases/${wrong}`)).status, 404);
    assert.equal((await request(app).get("/cases/not-a-code")).status, 404);
  });

  it("needs the family's consent and danger answers for the chosen type", async () => {
    const { consent: _drop, ...noConsent } = sampleCase;
    assert.equal((await request(app).post("/cases").send(noConsent)).status, 400);
    assert.equal((await request(app).post("/cases").send({ ...sampleCase, danger: { "heart.pain": true } })).status, 400);
  });
});
