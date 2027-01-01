-- Replace Stripe subscription schema with PayPal Subscriptions schema
TRUNCATE TABLE public.member_subscription;

ALTER TABLE public.member_subscription
  DROP COLUMN IF EXISTS "stripeCustomerId",
  DROP COLUMN IF EXISTS "stripeSubscriptionId",
  DROP COLUMN IF EXISTS "stripeCheckoutSessionId",
  DROP COLUMN IF EXISTS "stripePriceId",
  ADD COLUMN "paypalSubscriptionId" text UNIQUE,
  ADD COLUMN "paypalPayerId" text,
  ADD COLUMN "paypalPlanId" text;

DROP TABLE IF EXISTS public.stripe_webhook_event;

CREATE TABLE public.paypal_webhook_event (
  "id" text PRIMARY KEY,
  "type" text NOT NULL,
  "processedAt" timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.paypal_webhook_event ENABLE ROW LEVEL SECURITY;
