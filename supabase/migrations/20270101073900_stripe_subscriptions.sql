-- Member Stripe subscriptions and idempotent webhook event ledger
CREATE TABLE public.member_subscription (
  "userId" uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  "stripeCustomerId" text UNIQUE,
  "stripeSubscriptionId" text UNIQUE,
  "stripeCheckoutSessionId" text,
  "stripePriceId" text,
  "planId" text,
  "status" text NOT NULL DEFAULT 'inactive',
  "currentPeriodEnd" timestamptz,
  "cancelAtPeriodEnd" boolean NOT NULL DEFAULT false,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX member_subscription_status_idx ON public.member_subscription ("status");
ALTER TABLE public.member_subscription ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.stripe_webhook_event (
  "id" text PRIMARY KEY,
  "type" text NOT NULL,
  "processedAt" timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.stripe_webhook_event ENABLE ROW LEVEL SECURITY;
