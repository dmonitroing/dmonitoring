ALTER TABLE "User"
ADD COLUMN "notificationEmail" TEXT,
ADD COLUMN "emailNotifications" BOOLEAN NOT NULL DEFAULT true;
