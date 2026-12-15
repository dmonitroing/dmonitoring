CREATE TABLE "PublicMonitorVote" (
    "id" TEXT NOT NULL,
    "publicMonitorId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT,
    "works" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PublicMonitorVote_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PublicMonitorComment" (
    "id" TEXT NOT NULL,
    "publicMonitorId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PublicMonitorComment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PublicMonitorVote_publicMonitorId_sessionId_key"
ON "PublicMonitorVote"("publicMonitorId", "sessionId");
CREATE INDEX "PublicMonitorVote_publicMonitorId_works_idx"
ON "PublicMonitorVote"("publicMonitorId", "works");
CREATE INDEX "PublicMonitorComment_publicMonitorId_createdAt_idx"
ON "PublicMonitorComment"("publicMonitorId", "createdAt");

ALTER TABLE "PublicMonitorVote"
ADD CONSTRAINT "PublicMonitorVote_publicMonitorId_fkey"
FOREIGN KEY ("publicMonitorId") REFERENCES "PublicMonitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PublicMonitorComment"
ADD CONSTRAINT "PublicMonitorComment_publicMonitorId_fkey"
FOREIGN KEY ("publicMonitorId") REFERENCES "PublicMonitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PublicMonitorComment"
ADD CONSTRAINT "PublicMonitorComment_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
