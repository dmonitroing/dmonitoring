ALTER TABLE "PublicMonitor"
ADD COLUMN "checkIntervalSeconds" INTEGER NOT NULL DEFAULT 60;

CREATE TABLE "PublicMonitorVoteEvent" (
    "id" TEXT NOT NULL,
    "publicMonitorId" TEXT NOT NULL,
    "works" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PublicMonitorVoteEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PublicMonitorVoteEvent_publicMonitorId_createdAt_idx"
ON "PublicMonitorVoteEvent"("publicMonitorId", "createdAt");

ALTER TABLE "PublicMonitorVoteEvent"
ADD CONSTRAINT "PublicMonitorVoteEvent_publicMonitorId_fkey"
FOREIGN KEY ("publicMonitorId") REFERENCES "PublicMonitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
