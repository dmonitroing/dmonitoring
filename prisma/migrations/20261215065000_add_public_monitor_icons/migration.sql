ALTER TABLE "PublicMonitor"
ADD COLUMN "iconUrl" TEXT;

UPDATE "PublicMonitor"
SET "iconUrl" = 'https://www.google.com/s2/favicons?domain=' || split_part(replace(replace("target", 'https://', ''), 'http://', ''), '/', 1) || '&sz=64'
WHERE "iconUrl" IS NULL;
