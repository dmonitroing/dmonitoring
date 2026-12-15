CREATE TYPE "RegionalProbeStatus" AS ENUM ('UP', 'DOWN', 'ERROR');
CREATE TYPE "RegionalProbeHealthStatus" AS ENUM ('ONLINE', 'OFFLINE', 'UNKNOWN');
CREATE TYPE "RegionalAvailabilityRunStatus" AS ENUM ('RUNNING', 'COMPLETED');

CREATE TABLE "RegionalProbeServer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "port" INTEGER NOT NULL DEFAULT 22,
    "hostKeyFingerprint" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "healthStatus" "RegionalProbeHealthStatus" NOT NULL DEFAULT 'UNKNOWN',
    "lastHealthCheckedAt" TIMESTAMP(3),
    "lastHealthError" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RegionalProbeServer_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RegionalProbeServer_active_region_idx"
ON "RegionalProbeServer"("active", "region");

CREATE TABLE "AdminSshKey" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "secretCiphertext" TEXT NOT NULL,
    "secretIv" TEXT NOT NULL,
    "secretTag" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminSshKey_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdminSshKey_name_key" ON "AdminSshKey"("name");

ALTER TABLE "RegionalProbeServer"
ADD COLUMN "sshKeyId" TEXT NOT NULL;

CREATE INDEX "RegionalProbeServer_sshKeyId_idx"
ON "RegionalProbeServer"("sshKeyId");

ALTER TABLE "RegionalProbeServer"
ADD CONSTRAINT "RegionalProbeServer_sshKeyId_fkey"
FOREIGN KEY ("sshKeyId") REFERENCES "AdminSshKey"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "RegionalAvailabilityRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "monitorId" TEXT NOT NULL,
    "sessionFingerprint" TEXT NOT NULL,
    "status" "RegionalAvailabilityRunStatus" NOT NULL DEFAULT 'RUNNING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RegionalAvailabilityRun_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RegionalAvailabilityRun_sessionFingerprint_key"
ON "RegionalAvailabilityRun"("sessionFingerprint");
CREATE INDEX "RegionalAvailabilityRun_userId_createdAt_idx"
ON "RegionalAvailabilityRun"("userId", "createdAt");

ALTER TABLE "RegionalAvailabilityRun"
ADD CONSTRAINT "RegionalAvailabilityRun_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RegionalAvailabilityRun"
ADD CONSTRAINT "RegionalAvailabilityRun_monitorId_fkey"
FOREIGN KEY ("monitorId") REFERENCES "Monitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "RegionalProbeResult" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "serverId" TEXT,
    "serverName" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "status" "RegionalProbeStatus" NOT NULL,
    "latencyMs" INTEGER,
    "statusCode" INTEGER,
    "error" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RegionalProbeResult_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RegionalProbeResult_runId_serverId_key"
ON "RegionalProbeResult"("runId", "serverId");
CREATE INDEX "RegionalProbeResult_runId_idx"
ON "RegionalProbeResult"("runId");

ALTER TABLE "RegionalProbeResult"
ADD CONSTRAINT "RegionalProbeResult_runId_fkey"
FOREIGN KEY ("runId") REFERENCES "RegionalAvailabilityRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RegionalProbeResult"
ADD CONSTRAINT "RegionalProbeResult_serverId_fkey"
FOREIGN KEY ("serverId") REFERENCES "RegionalProbeServer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
