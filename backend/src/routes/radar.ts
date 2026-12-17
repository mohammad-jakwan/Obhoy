import { Router } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";

/** Obhoy Radar: ADMIN only (enforced where this router is mounted). Read-only. */
export function radarRoutes(prisma: PrismaClient): Router {
  const r = Router();

  r.get("/hospitals", async (_req, res) => {
    const hospitals = await prisma.hospital.findMany({
      orderBy: { id: "asc" },
      include: { units: true, specialists: true, equipment: true, bloodStock: true, antivenom: true, erLoad: true, district: true },
    });
    res.json({ hospitals });
  });

  return r;
}
