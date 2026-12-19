import { Router } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";

/** Public place lists for Obhoy Help (no login): the areas a family can pick by hand. */
export function placeRoutes(prisma: PrismaClient): Router {
  const r = Router();

  r.get("/areas", async (_req, res) => {
    const areas = await prisma.area.findMany({
      orderBy: [{ districtId: "asc" }, { sort: "asc" }],
      select: { id: true, nameBn: true, nameEn: true, lat: true, lng: true, district: { select: { id: true, nameBn: true, nameEn: true } } },
    });
    res.json({ areas });
  });

  return r;
}
