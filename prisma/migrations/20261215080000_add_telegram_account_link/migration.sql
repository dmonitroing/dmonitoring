ALTER TABLE "User"
ADD COLUMN "telegramChatId" TEXT,
ADD COLUMN "telegramLinkTokenHash" TEXT,
ADD COLUMN "telegramLinkExpiresAt" TIMESTAMP(3),
ADD COLUMN "telegramLinkedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "User_telegramChatId_key" ON "User"("telegramChatId");
CREATE UNIQUE INDEX "User_telegramLinkTokenHash_key" ON "User"("telegramLinkTokenHash");
