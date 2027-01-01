-- Rename donation setting to subscription setting and add visible plan selection
ALTER TABLE "site_setting" RENAME COLUMN "donationEnabled" TO "subscriptionEnabled";
ALTER TABLE "site_setting" ADD COLUMN "subscriptionPlans" TEXT[] NOT NULL DEFAULT ARRAY['1m', '3m', '6m', '1y']::TEXT[];
