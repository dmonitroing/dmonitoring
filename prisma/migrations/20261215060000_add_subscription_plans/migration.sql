CREATE TYPE "SubscriptionPlan" AS ENUM ('FREE', 'PRO', 'BUSINESS');

ALTER TABLE "User"
ADD COLUMN "plan" "SubscriptionPlan" NOT NULL DEFAULT 'FREE';
