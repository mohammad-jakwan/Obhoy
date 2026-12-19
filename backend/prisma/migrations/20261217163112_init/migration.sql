-- CreateEnum
CREATE TYPE "Role" AS ENUM ('FAMILY', 'HOSPITAL_STAFF', 'ADMIN');

-- CreateEnum
CREATE TYPE "EmergencyType" AS ENUM ('maternal', 'injury', 'child', 'heart', 'stroke', 'burns', 'dengue', 'snakebite', 'poisoning', 'other');

-- CreateEnum
CREATE TYPE "HospitalKind" AS ENUM ('government', 'private');

-- CreateEnum
CREATE TYPE "Unit" AS ENUM ('emergency', 'icu', 'hdu', 'ccu', 'picu', 'nicu', 'maternity', 'burn', 'dengue');

-- CreateEnum
CREATE TYPE "Specialty" AS ENUM ('obstetrician', 'anaesthetist', 'surgeon', 'paediatrician', 'cardiologist', 'neurologist', 'burn_surgeon', 'medicine', 'emergency_physician');

-- CreateEnum
CREATE TYPE "EquipmentKind" AS ENUM ('operating_theatre', 'xray', 'ct_scan', 'blood_bank', 'ecg', 'cath_lab', 'ventilator', 'atropine');

-- CreateEnum
CREATE TYPE "BloodGroup" AS ENUM ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-');

-- CreateEnum
CREATE TYPE "BloodAnswer" AS ENUM ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown');

-- CreateEnum
CREATE TYPE "AmbulanceKind" AS ENUM ('basic', 'ac_oxygen', 'icu');

-- CreateEnum
CREATE TYPE "Lang" AS ENUM ('bn', 'en');

-- CreateEnum
CREATE TYPE "TypeSource" AS ENUM ('tile', 'ai', 'seed');

-- CreateEnum
CREATE TYPE "Urgency" AS ENUM ('emergency', 'urgent', 'routine', 'general');

-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('asking', 'accepted', 'arrived', 'no_answer', 'no_hospital', 'hold_expired');

-- CreateEnum
CREATE TYPE "MatchKind" AS ENUM ('full', 'partial', 'none');

-- CreateEnum
CREATE TYPE "CloseReason" AS ENUM ('no_hospital_40km', 'no_answer');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('waiting', 'accepted', 'redirected', 'timed_out', 'withdrawn');

-- CreateEnum
CREATE TYPE "PFreeSource" AS ENUM ('ai', 'estimate');

-- CreateTable
CREATE TABLE "districts" (
    "id" TEXT NOT NULL,
    "name_bn" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "districts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "areas" (
    "id" TEXT NOT NULL,
    "district_id" TEXT NOT NULL,
    "name_bn" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hospitals" (
    "id" TEXT NOT NULL,
    "name_bn" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "kind" "HospitalKind" NOT NULL,
    "district_id" TEXT NOT NULL,
    "address_bn" TEXT NOT NULL,
    "address_en" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "phone" TEXT NOT NULL,
    "prices_published" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "hospitals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hospital_units" (
    "hospital_id" TEXT NOT NULL,
    "unit" "Unit" NOT NULL,
    "total_beds" INTEGER NOT NULL,
    "free_beds" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hospital_units_pkey" PRIMARY KEY ("hospital_id","unit")
);

-- CreateTable
CREATE TABLE "specialists" (
    "hospital_id" TEXT NOT NULL,
    "specialty" "Specialty" NOT NULL,
    "on_duty" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "specialists_pkey" PRIMARY KEY ("hospital_id","specialty")
);

-- CreateTable
CREATE TABLE "equipment" (
    "hospital_id" TEXT NOT NULL,
    "equipment" "EquipmentKind" NOT NULL,
    "working" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("hospital_id","equipment")
);

-- CreateTable
CREATE TABLE "blood_stock" (
    "hospital_id" TEXT NOT NULL,
    "blood_group" "BloodGroup" NOT NULL,
    "bags" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blood_stock_pkey" PRIMARY KEY ("hospital_id","blood_group")
);

-- CreateTable
CREATE TABLE "antivenom_stock" (
    "hospital_id" TEXT NOT NULL,
    "vials" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "antivenom_stock_pkey" PRIMARY KEY ("hospital_id")
);

-- CreateTable
CREATE TABLE "prices" (
    "hospital_id" TEXT NOT NULL,
    "emergency_type" "EmergencyType" NOT NULL,
    "deposit_bdt" INTEGER NOT NULL,
    "min_bdt" INTEGER NOT NULL,
    "max_bdt" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prices_pkey" PRIMARY KEY ("hospital_id","emergency_type")
);

-- CreateTable
CREATE TABLE "er_load" (
    "hospital_id" TEXT NOT NULL,
    "load" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "er_load_pkey" PRIMARY KEY ("hospital_id")
);

-- CreateTable
CREATE TABLE "ambulances" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "AmbulanceKind" NOT NULL,
    "driver_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "base_lat" DOUBLE PRECISION NOT NULL,
    "base_lng" DOUBLE PRECISION NOT NULL,
    "busy_until" TIMESTAMPTZ,
    "trip" JSONB,

    CONSTRAINT "ambulances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "role" "Role" NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "password_hash" TEXT,
    "display_name" TEXT NOT NULL,
    "hospital_id" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_login_at" TIMESTAMPTZ,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cases" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lang" "Lang" NOT NULL,
    "type" "EmergencyType" NOT NULL,
    "type_source" "TypeSource" NOT NULL,
    "ai" JSONB,
    "urgency" "Urgency",
    "danger" JSONB NOT NULL DEFAULT '{}',
    "red" BOOLEAN NOT NULL,
    "bleeding" BOOLEAN NOT NULL DEFAULT false,
    "blood_group" "BloodAnswer",
    "free_text" TEXT,
    "area_id" TEXT,
    "district_id" TEXT,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "phone" TEXT,
    "phone_wiped_at" TIMESTAMPTZ,
    "consent_at" TIMESTAMPTZ NOT NULL,
    "family_user_id" UUID,
    "demo_mode" BOOLEAN NOT NULL DEFAULT false,
    "round_seconds" INTEGER NOT NULL,
    "status" "CaseStatus" NOT NULL,
    "match" "MatchKind" NOT NULL,
    "plan" JSONB NOT NULL DEFAULT '[]',
    "skipped" JSONB NOT NULL DEFAULT '[]',
    "nearest_er" JSONB,
    "t_max" DOUBLE PRECISION,
    "round" INTEGER NOT NULL DEFAULT 0,
    "round_deadline" TIMESTAMPTZ,
    "accepted_hospital_id" TEXT,
    "accepted_unit" "Unit",
    "accepted_at" TIMESTAMPTZ,
    "doctor_name" TEXT,
    "hold_until" TIMESTAMPTZ,
    "arrived_at" TIMESTAMPTZ,
    "closed_at" TIMESTAMPTZ,
    "closed_reason" "CloseReason",
    "ambulance_id" TEXT,

    CONSTRAINT "cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hospital_requests" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "hospital_id" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL,
    "sent_at" TIMESTAMPTZ NOT NULL,
    "deadline" TIMESTAMPTZ NOT NULL,
    "status" "RequestStatus" NOT NULL,
    "read_at" TIMESTAMPTZ,
    "answered_at" TIMESTAMPTZ,
    "answered_by_id" UUID,
    "doctor_name" TEXT,
    "redirect_reason" TEXT,
    "unit" "Unit",
    "missing" JSONB NOT NULL DEFAULT '[]',
    "score" DOUBLE PRECISION,
    "t_min" DOUBLE PRECISION,
    "km" DOUBLE PRECISION,
    "p_free" DOUBLE PRECISION,
    "p_source" "PFreeSource",

    CONSTRAINT "hospital_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_timeline" (
    "id" BIGSERIAL NOT NULL,
    "case_id" UUID NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "case_timeline_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "areas_district_id_idx" ON "areas"("district_id");

-- CreateIndex
CREATE INDEX "hospitals_district_id_idx" ON "hospitals"("district_id");

-- CreateIndex
CREATE UNIQUE INDEX "ambulances_code_key" ON "ambulances"("code");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE INDEX "users_hospital_id_idx" ON "users"("hospital_id");

-- CreateIndex
CREATE UNIQUE INDEX "cases_code_key" ON "cases"("code");

-- CreateIndex
CREATE INDEX "cases_status_idx" ON "cases"("status");

-- CreateIndex
CREATE INDEX "cases_created_at_idx" ON "cases"("created_at");

-- CreateIndex
CREATE INDEX "cases_district_id_created_at_idx" ON "cases"("district_id", "created_at");

-- CreateIndex
CREATE INDEX "hospital_requests_hospital_id_status_idx" ON "hospital_requests"("hospital_id", "status");

-- CreateIndex
CREATE INDEX "hospital_requests_case_id_idx" ON "hospital_requests"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "hospital_requests_case_id_hospital_id_key" ON "hospital_requests"("case_id", "hospital_id");

-- CreateIndex
CREATE INDEX "case_timeline_case_id_at_idx" ON "case_timeline"("case_id", "at");

-- AddForeignKey
ALTER TABLE "areas" ADD CONSTRAINT "areas_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospitals" ADD CONSTRAINT "hospitals_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_units" ADD CONSTRAINT "hospital_units_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "specialists" ADD CONSTRAINT "specialists_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blood_stock" ADD CONSTRAINT "blood_stock_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "antivenom_stock" ADD CONSTRAINT "antivenom_stock_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prices" ADD CONSTRAINT "prices_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "er_load" ADD CONSTRAINT "er_load_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_family_user_id_fkey" FOREIGN KEY ("family_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_accepted_hospital_id_fkey" FOREIGN KEY ("accepted_hospital_id") REFERENCES "hospitals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_ambulance_id_fkey" FOREIGN KEY ("ambulance_id") REFERENCES "ambulances"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_requests" ADD CONSTRAINT "hospital_requests_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_requests" ADD CONSTRAINT "hospital_requests_hospital_id_fkey" FOREIGN KEY ("hospital_id") REFERENCES "hospitals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_requests" ADD CONSTRAINT "hospital_requests_answered_by_id_fkey" FOREIGN KEY ("answered_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_timeline" ADD CONSTRAINT "case_timeline_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
