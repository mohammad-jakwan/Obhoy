import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { Server } from "socket.io";
import { io as connect, type Socket } from "socket.io-client";
import request from "supertest";
import { attachSockets, caseRoom, hospitalRoom } from "../src/socket.js";
import { STAFF_PASSWORD, login, newApp, prisma, sampleCase } from "./helpers.js";

const app = newApp();
const http = createServer(app);
const io = new Server(http);
attachSockets(io, prisma);
let url: string;
let caseCode: string;
const open: Socket[] = [];

before(async () => {
  await new Promise<void>((done) => http.listen(0, done));
  url = `http://localhost:${(http.address() as AddressInfo).port}`;
  caseCode = (await request(app).post("/cases").send(sampleCase)).body.code;
});

after(async () => {
  open.forEach((s) => s.close());
  await new Promise((done) => io.close(done));
  await prisma.case.deleteMany({ where: { code: caseCode } });
  await prisma.$disconnect();
});

/** Resolves with the socket once connected, or rejects with the refusal. */
function join(auth: Record<string, string>): Promise<Socket> {
  const s = connect(url, { auth, transports: ["websocket"], reconnection: false });
  open.push(s);
  return new Promise((ok, fail) => {
    s.on("connect", () => ok(s));
    s.on("connect_error", (e) => fail(e));
  });
}

function next(s: Socket, event: string): Promise<unknown> {
  return new Promise((ok) => s.once(event, ok));
}

describe("Socket.io rooms", () => {
  it("puts staff in their own hospital's room only", async () => {
    const s = await join({ token: await login(app, "merul@obhoy.test", STAFF_PASSWORD) });
    const got = next(s, "bell");
    io.to(hospitalRoom("triangle")).emit("bell", "not for merul");
    io.to(hospitalRoom("merul")).emit("bell", "for merul");
    assert.equal(await got, "for merul");
  });

  it("puts a family in their case's room with the right code", async () => {
    const s = await join({ caseCode });
    const got = next(s, "status");
    io.to(caseRoom(caseCode)).emit("status", "accepted");
    assert.equal(await got, "accepted");
  });

  it("refuses a bad token, a wrong case code, and no credentials", async () => {
    await assert.rejects(join({ token: "not.a.jwt" }), /unauthorised/);
    await assert.rejects(join({ caseCode: "AAAAAAAAAAAAAAAA" }), /unauthorised/);
    await assert.rejects(join({}), /unauthorised/);
  });
});
