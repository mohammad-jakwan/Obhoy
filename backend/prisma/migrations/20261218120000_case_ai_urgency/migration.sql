-- The case keeps two fields: `level` (what the family and the desk act on)
-- and `ai_urgency` (the AI's own reading of the words, for a small note).
ALTER TABLE "cases" RENAME COLUMN "urgency" TO "ai_urgency";

-- Before this, a red case stored "emergency" here whatever the AI said.
-- Keep only readings that came from an AI.
UPDATE "cases"
SET "ai_urgency" = CASE
  WHEN "ai" IS NULL OR "ai"->>'urgency' IS NULL OR "ai"->>'urgency' = 'unsure' THEN NULL
  WHEN ("ai"->>'raisedBySafetyNet')::boolean THEN NULL
  ELSE ("ai"->>'urgency')::"Urgency"
END;
