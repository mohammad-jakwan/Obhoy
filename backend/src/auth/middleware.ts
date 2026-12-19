import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http.js";
import { verifyToken, type AuthUser } from "./token.js";

/** The signed-in user, set by requireAuth. */
export function authOf(res: Response): AuthUser {
  const user = res.locals.auth as AuthUser | undefined;
  if (!user) throw new Error("authOf() used on a route without requireAuth");
  return user;
}

export function bearerToken(header: string | undefined): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return m ? m[1]! : null;
}

/**
 * Needs a valid `Authorization: Bearer <token>` header. The user must still
 * exist with the same role and hospital (so re-seeding or removing a login
 * ends its old tokens at once).
 */
export function requireAuth(prisma: PrismaClient): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = bearerToken(req.headers.authorization);
    const claimed = token ? verifyToken(token) : null;
    if (!claimed) throw new HttpError(401, "Please sign in");
    const user = await prisma.user.findUnique({ where: { id: claimed.userId }, select: { role: true, hospitalId: true } });
    if (!user || user.role !== claimed.role || user.hospitalId !== claimed.hospitalId) {
      throw new HttpError(401, "Please sign in again");
    }
    res.locals.auth = claimed;
    next();
  };
}

export function requireRole(...roles: AuthUser["role"][]): RequestHandler {
  return (_req, res, next) => {
    if (!roles.includes(authOf(res).role)) throw new HttpError(403, "You do not have access to this");
    next();
  };
}

/**
 * The one authorisation rule for hospital data:
 * staff may read and change only their own hospital; ADMIN may read every
 * hospital (for Radar) but changes nothing.
 */
export function assertHospitalAccess(user: AuthUser, hospitalId: string, mode: "read" | "write"): void {
  if (user.role === "ADMIN" && mode === "read") return;
  if (user.role === "HOSPITAL_STAFF" && user.hospitalId === hospitalId) return;
  throw new HttpError(403, "You can only see your own hospital's data");
}
