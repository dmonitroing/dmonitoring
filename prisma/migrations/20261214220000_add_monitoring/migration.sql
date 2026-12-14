CREATE TYPE "MonitorType" AS ENUM ('HTTP', 'TCP');
CREATE TYPE "MonitorStatus" AS ENUM ('UNKNOWN', 'UP', 'DOWN');

CREATE TABLE "Monitor" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "type" "MonitorType" NOT NULL,
    "port" INTEGER,
    "status" "MonitorStatus" NOT NULL DEFAULT 'UNKNOWN',
    "lastCheckedAt" TIMESTAMP(3),
    "responseTimeMs" INTEGER,
    "statusCode" INTEGER,
    "lastError" TEXT,
    "notifyEmail" BOOLEAN NOT NULL DEFAULT true,
    "telegramChatId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Monitor_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Monitor_userId_createdAt_idx" ON "Monitor"("userId", "createdAt");
CREATE INDEX "Monitor_lastCheckedAt_idx" ON "Monitor"("lastCheckedAt");

ALTER TABLE "Monitor"
ADD CONSTRAINT "Monitor_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
