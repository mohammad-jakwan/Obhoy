import jwt from "jsonwebtoken";
import { config } from "../config.js";
import type { Role } from "../generated/prisma/client.js";

/** What a staff or admin token proves. Families never get a token. */
export interface AuthUser {
  userId: string;
  role: Extract<Role, "HOSPITAL_STAFF" | "ADMIN">;
  /** Set for HOSPITAL_STAFF, null for ADMIN. */
  hospitalId: string | null;
}

interface Claims {
  sub: string;
  role: AuthUser["role"];
  hid: string | null;
}

export function signToken(user: AuthUser): string {
  const claims: Claims = { sub: user.userId, role: user.role, hid: user.hospitalId };
  return jwt.sign(claims, config.jwtSecret, { algorithm: "HS256", expiresIn: config.jwtExpiresInSeconds });
}

/** Returns the user, or null for a missing, forged, expired or malformed token. */
export function verifyToken(token: string): AuthUser | null {
  try {
    const c = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] }) as Partial<Claims>;
    if (typeof c.sub !== "string") return null;
    if (c.role === "HOSPITAL_STAFF" && typeof c.hid === "string") {
      return { userId: c.sub, role: c.role, hospitalId: c.hid };
    }
    if (c.role === "ADMIN") return { userId: c.sub, role: c.role, hospitalId: null };
    return null;
  } catch {
    return null;
  }
}
