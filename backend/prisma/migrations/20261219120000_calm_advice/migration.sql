-- Calm cases a family took to the 16263 helpline or a clinic instead of a hospital
-- (Radar counts them). Additive only: a new type and a new table.
-- CreateEnum
CREATE TYPE "CalmChoice" AS ENUM ('helpline', 'clinic');

-- CreateTable
CREATE TABLE "calm_advice" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "choice" "CalmChoice" NOT NULL,
    "type" "EmergencyType" NOT NULL,
    "lang" "Lang" NOT NULL,
    "district_id" TEXT,

    CONSTRAINT "calm_advice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "calm_advice_created_at_idx" ON "calm_advice"("created_at");

-- AddForeignKey
ALTER TABLE "calm_advice" ADD CONSTRAINT "calm_advice_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

