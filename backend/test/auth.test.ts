import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import request from "supertest";
import jwt from "jsonwebtoken";
import { LoginLimiter } from "../src/auth/loginLimiter.js";
import { ADMIN_PASSWORD, STAFF_PASSWORD, newApp, prisma } from "./helpers.js";

after(() => prisma.$disconnect());

describe("POST /auth/login", () => {
  it("refuses a wrong password, and an unknown email the same way", async () => {
    const app = newApp();
    const wrong = await request(app).post("/auth/login").send({ email: "merul@obhoy.test", password: "not-the-password" });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.body.error, "Wrong email or password");
    assert.equal(wrong.body.token, undefined);

    const unknown = await request(app).post("/auth/login").send({ email: "nobody@obhoy.test", password: "x" });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.body.error, wrong.body.error);
  });

  it("gives staff a 12-hour token with their id, role and hospital", async () => {
    const res = await request(newApp()).post("/auth/login").send({ email: " Merul@Obhoy.test ", password: STAFF_PASSWORD });
    assert.equal(res.status, 200);
    const claims = jwt.decode(res.body.token) as { sub: string; role: string; hid: string; exp: number; iat: number };
    assert.equal(claims.role, "HOSPITAL_STAFF");
    assert.equal(claims.hid, "merul");
    assert.equal(claims.sub, res.body.user.id);
    assert.equal(claims.exp - claims.iat, 12 * 60 * 60);
  });

  it("gives the Radar admin a token with no hospital", async () => {
    const res = await request(newApp()).post("/auth/login").send({ email: "radar@obhoy.test", password: ADMIN_PASSWORD });
    assert.equal(res.status, 200);
    const claims = jwt.decode(res.body.token) as { role: string; hid: string | null };
    assert.equal(claims.role, "ADMIN");
    assert.equal(claims.hid, null);
  });

  it("rejects a token signed with another secret", async () => {
    const forged = jwt.sign({ sub: "x", role: "ADMIN", hid: null }, "a-different-secret-that-is-long-enough!!");
    const res = await request(newApp()).get("/radar/hospitals").set("Authorization", `Bearer ${forged}`);
    assert.equal(res.status, 401);
  });
});

describe("login attempt limit", () => {
  it("refuses the 6th try after 5 wrong passwords, even with the right one", async () => {
    const app = newApp();
    for (let i = 0; i < 5; i++) {
      const res = await request(app).post("/auth/login").send({ email: "ekota@obhoy.test", password: `wrong-${i}` });
      assert.equal(res.status, 401, `try ${i + 1}`);
    }
    const blocked = await request(app).post("/auth/login").send({ email: "ekota@obhoy.test", password: STAFF_PASSWORD });
    assert.equal(blocked.status, 429);
    assert.match(blocked.body.error, /Too many wrong passwords for this email\. Try again in 15 minutes\./);
    assert.ok(Number(blocked.headers["retry-after"]) > 0);

    // Another email is not affected.
    const other = await request(app).post("/auth/login").send({ email: "triangle@obhoy.test", password: STAFF_PASSWORD });
    assert.equal(other.status, 200);
  });

  it("lets the email try again once 15 minutes have passed, and a right password clears the count", () => {
    let now = 1_000_000;
    const limiter = new LoginLimiter(5, 15 * 60 * 1000, () => now);
    for (let i = 0; i < 5; i++) limiter.recordFailure("a@obhoy.test");
    assert.ok(limiter.retryAfterMs("a@obhoy.test") > 0);
    now += 15 * 60 * 1000 + 1;
    assert.equal(limiter.retryAfterMs("a@obhoy.test"), 0);

    for (let i = 0; i < 4; i++) limiter.recordFailure("b@obhoy.test");
    limiter.reset("b@obhoy.test");
    limiter.recordFailure("b@obhoy.test");
    assert.equal(limiter.retryAfterMs("b@obhoy.test"), 0);
  });
});
