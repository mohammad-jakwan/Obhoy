-- The family can cancel a request on Help (additive: one new enum value).
ALTER TYPE "CaseStatus" ADD VALUE IF NOT EXISTS 'cancelled';
