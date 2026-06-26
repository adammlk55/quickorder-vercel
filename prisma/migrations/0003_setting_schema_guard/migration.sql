-- Repair production databases imported from older QuickOrder schemas so
-- Prisma can execute `setting.upsert({ where: { id: 1 } })`.
-- The Setting model is intentionally a singleton row addressed by id = 1.

ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "id" INTEGER;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "logoUrl" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "bannerUrl" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "phone" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "whatsapp" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "currency" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "taxRate" DECIMAL(5,2);
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "serviceCharge" DECIMAL(5,2);
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "openingHours" JSONB;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "primaryColor" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "secondaryColor" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "accentColor" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "backgroundColor" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "textColor" TEXT;
ALTER TABLE "Setting" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

WITH numbered AS (
  SELECT ctid, row_number() OVER (ORDER BY ctid) AS row_number
  FROM "Setting"
)
UPDATE "Setting"
SET "id" = numbered.row_number
FROM numbered
WHERE "Setting".ctid = numbered.ctid
  AND ("Setting"."id" IS NULL OR "Setting"."id" IN (
    SELECT "id"
    FROM "Setting"
    WHERE "id" IS NOT NULL
    GROUP BY "id"
    HAVING count(*) > 1
  ));

UPDATE "Setting"
SET
  "id" = COALESCE("id", 1),
  "name" = COALESCE("name", 'QuickOrder'),
  "currency" = COALESCE("currency", 'MAD'),
  "taxRate" = COALESCE("taxRate", 0),
  "serviceCharge" = COALESCE("serviceCharge", 0),
  "primaryColor" = COALESCE("primaryColor", '#059669'),
  "secondaryColor" = COALESCE("secondaryColor", '#047857'),
  "accentColor" = COALESCE("accentColor", '#10b981'),
  "backgroundColor" = COALESCE("backgroundColor", '#f9fafb'),
  "textColor" = COALESCE("textColor", '#111827'),
  "updatedAt" = COALESCE("updatedAt", CURRENT_TIMESTAMP);

ALTER TABLE "Setting" ALTER COLUMN "id" SET DEFAULT 1;
ALTER TABLE "Setting" ALTER COLUMN "id" SET NOT NULL;
ALTER TABLE "Setting" ALTER COLUMN "name" SET NOT NULL;
ALTER TABLE "Setting" ALTER COLUMN "currency" SET DEFAULT 'MAD';
ALTER TABLE "Setting" ALTER COLUMN "currency" SET NOT NULL;
ALTER TABLE "Setting" ALTER COLUMN "taxRate" SET DEFAULT 0;
ALTER TABLE "Setting" ALTER COLUMN "taxRate" SET NOT NULL;
ALTER TABLE "Setting" ALTER COLUMN "serviceCharge" SET DEFAULT 0;
ALTER TABLE "Setting" ALTER COLUMN "serviceCharge" SET NOT NULL;
ALTER TABLE "Setting" ALTER COLUMN "primaryColor" SET DEFAULT '#059669';
ALTER TABLE "Setting" ALTER COLUMN "primaryColor" SET NOT NULL;
ALTER TABLE "Setting" ALTER COLUMN "secondaryColor" SET DEFAULT '#047857';
ALTER TABLE "Setting" ALTER COLUMN "secondaryColor" SET NOT NULL;
ALTER TABLE "Setting" ALTER COLUMN "accentColor" SET DEFAULT '#10b981';
ALTER TABLE "Setting" ALTER COLUMN "accentColor" SET NOT NULL;
ALTER TABLE "Setting" ALTER COLUMN "backgroundColor" SET DEFAULT '#f9fafb';
ALTER TABLE "Setting" ALTER COLUMN "backgroundColor" SET NOT NULL;
ALTER TABLE "Setting" ALTER COLUMN "textColor" SET DEFAULT '#111827';
ALTER TABLE "Setting" ALTER COLUMN "textColor" SET NOT NULL;
ALTER TABLE "Setting" ALTER COLUMN "updatedAt" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Setting_id_key" ON "Setting"("id");
