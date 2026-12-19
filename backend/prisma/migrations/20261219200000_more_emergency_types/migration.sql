-- Three more emergency types (additive: new enum values only).
ALTER TYPE "EmergencyType" ADD VALUE IF NOT EXISTS 'breathing';
ALTER TYPE "EmergencyType" ADD VALUE IF NOT EXISTS 'fever';
ALTER TYPE "EmergencyType" ADD VALUE IF NOT EXISTS 'vomiting';
