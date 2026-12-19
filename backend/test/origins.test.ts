// FRONTEND_ORIGIN: the sites allowed to call the API and open live updates.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";
import cors from "cors";
import request from "supertest";
import { parseOrigins } from "../src/config.js";

describe("allowed sites (FRONTEND_ORIGIN)", () => {
  it("reads a comma-separated list, dropping spaces and a slash at the end", () => {
    assert.deepEqual(parseOrigins(" http://localhost:3000/ ,https://obhoy.vercel.app// , "), ["http://localhost:3000", "https://obhoy.vercel.app"]);
    assert.deepEqual(parseOrigins("http://localhost:3000,http://localhost:3000/"), ["http://localhost:3000"]);
  });

  it("falls back to localhost when unset or empty", () => {
    assert.deepEqual(parseOrigins(undefined), ["http://localhost:3000"]);
    assert.deepEqual(parseOrigins(" , "), ["http://localhost:3000"]);
  });

  it("lets every listed site call the API, and no other", async () => {
    const app = express().use(cors({ origin: parseOrigins("http://localhost:3000, https://obhoy.vercel.app/") }));
    app.get("/x", (_req, res) => void res.json({}));
    for (const site of ["http://localhost:3000", "https://obhoy.vercel.app"]) {
      const res = await request(app).get("/x").set("Origin", site);
      assert.equal(res.headers["access-control-allow-origin"], site);
    }
    const other = await request(app).get("/x").set("Origin", "https://evil.example");
    assert.equal(other.headers["access-control-allow-origin"], undefined);
  });

  it("lets every listed site open live updates (Socket.io), and no other", async () => {
    const http = createServer();
    const io = new Server(http, { cors: { origin: parseOrigins("http://localhost:3000, https://obhoy.vercel.app/") } });
    try {
      for (const [site, allowed] of [["http://localhost:3000", true], ["https://obhoy.vercel.app", true], ["https://evil.example", false]] as const) {
        const res = await request(http).get("/socket.io/?EIO=4&transport=polling").set("Origin", site);
        assert.equal(res.headers["access-control-allow-origin"], allowed ? site : undefined, site);
      }
    } finally {
      io.close();
    }
  });
});
