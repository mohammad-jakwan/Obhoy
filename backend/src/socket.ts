import type { Server, Socket } from "socket.io";
import type { PrismaClient } from "./generated/prisma/client.js";
import { verifyToken, type AuthUser } from "./auth/token.js";

export const hospitalRoom = (hospitalId: string) => `hospital:${hospitalId}`;
export const caseRoom = (code: string) => `case:${code}`;
export const RADAR_ROOM = "radar";

export interface SocketData {
  user?: AuthUser;
  caseCode?: string;
}

/**
 * Who may connect, checked once on connect:
 *  - staff/admin send `auth: { token }` (the same JWT as the API);
 *    staff join their hospital's room (Triage bell), admin joins the Radar room;
 *  - a family sends `auth: { caseCode }` and joins only that case's room.
 * Anything else is refused.
 */
export function attachSockets(io: Server, prisma: PrismaClient): void {
  io.use(async (socket: Socket, next) => {
    try {
      const { token, caseCode } = (socket.handshake.auth ?? {}) as { token?: unknown; caseCode?: unknown };
      const data = socket.data as SocketData;

      if (typeof token === "string") {
        const user = verifyToken(token);
        const row = user && (await prisma.user.findUnique({ where: { id: user.userId }, select: { role: true, hospitalId: true } }));
        if (!user || !row || row.role !== user.role || row.hospitalId !== user.hospitalId) return next(new Error("unauthorised"));
        data.user = user;
        return next();
      }

      if (typeof caseCode === "string" && /^[A-Za-z0-9_-]{16}$/.test(caseCode)) {
        const c = await prisma.case.findUnique({ where: { code: caseCode }, select: { code: true } });
        if (!c) return next(new Error("unauthorised"));
        data.caseCode = c.code;
        return next();
      }

      next(new Error("unauthorised"));
    } catch (err) {
      next(err instanceof Error ? err : new Error("unauthorised"));
    }
  });

  io.on("connection", (socket) => {
    const data = socket.data as SocketData;
    if (data.user?.role === "HOSPITAL_STAFF") socket.join(hospitalRoom(data.user.hospitalId!));
    else if (data.user?.role === "ADMIN") socket.join(RADAR_ROOM);
    else if (data.caseCode) socket.join(caseRoom(data.caseCode));
  });
}
