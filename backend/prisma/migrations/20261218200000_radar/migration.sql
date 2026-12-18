-- Obhoy Radar. Additive only: new tables and columns, nothing dropped or renamed.
-- divisions + districts.division_id: Bangladesh's 8 divisions.
-- hospitals.demo: fictional Radar hospitals; never matched, no desk, no cases.
-- district_days: daily district snapshots for trends (real and demo rows kept apart).
-- mass_casualties: alerts a planner raises; they ring the district's desks.

-- AlterTable
ALTER TABLE "districts" ADD COLUMN     "division_id" TEXT;

-- AlterTable
ALTER TABLE "hospitals" ADD COLUMN     "demo" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "divisions" (
    "id" TEXT NOT NULL,
    "name_bn" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "sort" INTEGER NOT NULL,

    CONSTRAINT "divisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "district_days" (
    "district_id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "demo" BOOLEAN NOT NULL DEFAULT false,
    "icu_beds" INTEGER NOT NULL,
    "icu_free" INTEGER NOT NULL,
    "icu_need" INTEGER NOT NULL,
    "hospitals" INTEGER NOT NULL,
    "reporting" INTEGER NOT NULL,
    "unplaced" JSONB NOT NULL DEFAULT '{}',
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "district_days_pkey" PRIMARY KEY ("district_id","day","demo")
);

-- CreateTable
CREATE TABLE "mass_casualties" (
    "id" UUID NOT NULL,
    "district_id" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ,

    CONSTRAINT "mass_casualties_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "district_days_day_idx" ON "district_days"("day");

-- CreateIndex
CREATE INDEX "mass_casualties_district_id_ended_at_idx" ON "mass_casualties"("district_id", "ended_at");

-- CreateIndex
CREATE INDEX "districts_division_id_idx" ON "districts"("division_id");

-- CreateIndex
CREATE INDEX "hospitals_demo_idx" ON "hospitals"("demo");

-- AddForeignKey
ALTER TABLE "districts" ADD CONSTRAINT "districts_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "district_days" ADD CONSTRAINT "district_days_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mass_casualties" ADD CONSTRAINT "mass_casualties_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mass_casualties" ADD CONSTRAINT "mass_casualties_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

