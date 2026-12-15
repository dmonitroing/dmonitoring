CREATE TABLE "PublicMonitor" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "status" "MonitorStatus" NOT NULL DEFAULT 'UNKNOWN',
    "lastCheckedAt" TIMESTAMP(3),
    "responseTimeMs" INTEGER,
    "statusCode" INTEGER,
    "lastError" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PublicMonitor_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PublicMonitorCheck" (
    "id" TEXT NOT NULL,
    "publicMonitorId" TEXT NOT NULL,
    "status" "MonitorStatus" NOT NULL,
    "responseTimeMs" INTEGER,
    "statusCode" INTEGER,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PublicMonitorCheck_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PublicMonitor_active_sortOrder_idx" ON "PublicMonitor"("active", "sortOrder");
CREATE INDEX "PublicMonitor_lastCheckedAt_idx" ON "PublicMonitor"("lastCheckedAt");
CREATE INDEX "PublicMonitorCheck_publicMonitorId_checkedAt_idx" ON "PublicMonitorCheck"("publicMonitorId", "checkedAt");

ALTER TABLE "PublicMonitorCheck"
ADD CONSTRAINT "PublicMonitorCheck_publicMonitorId_fkey"
FOREIGN KEY ("publicMonitorId") REFERENCES "PublicMonitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "PublicMonitor" ("id", "name", "target", "status", "active", "sortOrder", "updatedAt")
VALUES
  ('public-google', 'Google', 'https://www.google.com', 'UNKNOWN', true, 10, CURRENT_TIMESTAMP),
  ('public-microsoft', 'Microsoft', 'https://www.microsoft.com', 'UNKNOWN', true, 20, CURRENT_TIMESTAMP),
  ('public-cloudflare', 'Cloudflare', 'https://www.cloudflare.com', 'UNKNOWN', true, 30, CURRENT_TIMESTAMP),
  ('public-github', 'GitHub', 'https://github.com', 'UNKNOWN', true, 40, CURRENT_TIMESTAMP);
