import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import type { LoginLimiter } from "../auth/loginLimiter.js";
import { signToken } from "../auth/token.js";
import { config } from "../config.js";

const LoginBody = z.object({
  email: z.string().trim().toLowerCase().min(3).max(200),
  password: z.string().min(1).max(200),
});

// Checked when the email is unknown, so a wrong email takes as long as a wrong password.
const dummyHash = hashPassword("obhoy-timing-dummy");

export function authRoutes(prisma: PrismaClient, limiter: LoginLimiter): Router {
  const r = Router();

  /** Staff and admin sign-in. Families never log in. */
  r.post("/login", async (req, res) => {
    const { email, password } = LoginBody.parse(req.body);

    const waitMs = limiter.retryAfterMs(email);
    if (waitMs > 0) {
      const minutes = Math.ceil(waitMs / 60_000);
      res.setHeader("Retry-After", Math.ceil(waitMs / 1000));
      throw new HttpError(429, `Too many wrong passwords for this email. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`, {
        retryAfterSeconds: Math.ceil(waitMs / 1000),
      });
    }

    const user = await prisma.user.findUnique({ where: { email }, include: { hospital: { select: { demo: true } } } });
    // A Radar demo hospital never has a desk, even if a login were made for one.
    const canLogIn = !!user?.passwordHash && (user.role === "HOSPITAL_STAFF" || user.role === "ADMIN") && !user.hospital?.demo;
    const ok = await verifyPassword(password, canLogIn ? user.passwordHash! : await dummyHash);
    if (!canLogIn || !ok || (user.role === "HOSPITAL_STAFF" && !user.hospitalId)) {
      limiter.recordFailure(email);
      throw new HttpError(401, "Wrong email or password");
    }

    limiter.reset(email);
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const role = user.role as "HOSPITAL_STAFF" | "ADMIN";
    const token = signToken({ userId: user.id, role, hospitalId: role === "ADMIN" ? null : user.hospitalId });
    res.json({
      token,
      expiresInSeconds: config.jwtExpiresInSeconds,
      user: { id: user.id, role, hospitalId: user.hospitalId, displayName: user.displayName },
    });
  });

  return r;
}
