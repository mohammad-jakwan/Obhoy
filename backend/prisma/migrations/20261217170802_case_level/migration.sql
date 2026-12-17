-- CreateEnum
CREATE TYPE "CaseLevel" AS ENUM ('red', 'amber', 'green');

-- AlterTable
ALTER TABLE "cases" ADD COLUMN     "level" "CaseLevel" NOT NULL DEFAULT 'amber';
