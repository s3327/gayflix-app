import "server-only";
import Stripe from "stripe";
import {
  ALL_SUBSCRIPTION_PLAN_IDS,
  isSubscriptionPlanId,
  planIdFromLookupKey,
  planLookupKey,
  type SubscriptionPlanId,
} from "@/lib/subscription-plans";

export const PRICE_ENV_KEYS: Record<SubscriptionPlanId, string> = {
  "1m": "STRIPE_PRICE_1M",
  "3m": "STRIPE_PRICE_3M",
  "6m": "STRIPE_PRICE_6M",
  "1y": "STRIPE_PRICE_1Y",
};

/** Whether a server-side Stripe secret key is configured. */
export function isStripeConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return Boolean(env.STRIPE_SECRET_KEY?.trim());
}

const globalForStripe = globalThis as unknown as {
  stripeClient?: Stripe;
  stripeClientKey?: string;
};

/** Returns a lazily-initialized Stripe client bound to STRIPE_SECRET_KEY. */
export function getStripeClient(
  env: Record<string, string | undefined> = process.env
): Stripe {
  const key = env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    throw new Error("STRIPE_SECRET_KEY is not configured.");
  }
  if (globalForStripe.stripeClient && globalForStripe.stripeClientKey === key) {
    return globalForStripe.stripeClient;
  }
  const client = new Stripe(key);
  if (process.env.NODE_ENV !== "production") {
    globalForStripe.stripeClient = client;
    globalForStripe.stripeClientKey = key;
  }
  return client;
}

/**
 * Resolves the Stripe Price ID for a plan: prefers the explicit STRIPE_PRICE_*
 * env var when set, otherwise queries Stripe by the stable `gayflix_<planId>` lookup key.
 */
export async function resolveStripePriceId(
  stripe: Stripe,
  planId: SubscriptionPlanId,
  env: Record<string, string | undefined> = process.env
): Promise<string> {
  const configured = env[PRICE_ENV_KEYS[planId]]?.trim();
  if (configured) return configured;

  const list = await stripe.prices.list({
    lookup_keys: [planLookupKey(planId)],
    active: true,
    limit: 1,
  });
  const priceId = list.data[0]?.id;
  if (!priceId) {
    throw new Error(
      `Stripe price not found for plan "${planId}" (env ${PRICE_ENV_KEYS[planId]} or lookup_key "${planLookupKey(planId)}").`
    );
  }
  return priceId;
}

/** Maps a Stripe Subscription back to one of our SubscriptionPlanIds. */
export function planIdFromStripeSubscription(
  subscription: Stripe.Subscription,
  env: Record<string, string | undefined> = process.env
): SubscriptionPlanId | null {
  if (isSubscriptionPlanId(subscription.metadata?.planId)) {
    return subscription.metadata.planId;
  }
  const price = subscription.items?.data?.[0]?.price;
  if (isSubscriptionPlanId(price?.metadata?.plan_id)) {
    return price.metadata.plan_id;
  }
  const fromLookup = planIdFromLookupKey(price?.lookup_key);
  if (fromLookup) return fromLookup;

  if (price?.id) {
    for (const id of ALL_SUBSCRIPTION_PLAN_IDS) {
      if (env[PRICE_ENV_KEYS[id]]?.trim() === price.id) {
        return id;
      }
    }
  }
  return null;
}

/** Extracts the current billing period end as a Date from a Stripe Subscription. */
export function extractSubscriptionPeriodEnd(
  subscription: Stripe.Subscription
): Date | null {
  const itemEnd = subscription.items?.data?.[0]?.current_period_end;
  const legacyEnd = (
    subscription as unknown as { current_period_end?: number | null }
  ).current_period_end;
  const seconds = typeof itemEnd === "number" ? itemEnd : legacyEnd;
  return typeof seconds === "number" && Number.isFinite(seconds)
    ? new Date(seconds * 1000)
    : null;
}

/** Extracts the subscription ID from a Stripe Invoice (supporting both API shapes). */
export function extractInvoiceSubscriptionId(
  invoice: Stripe.Invoice
): string | null {
  const parentSub = invoice.parent?.subscription_details?.subscription;
  if (typeof parentSub === "string") return parentSub;
  if (parentSub && typeof parentSub === "object" && typeof parentSub.id === "string") {
    return parentSub.id;
  }
  const legacySub = (
    invoice as unknown as { subscription?: string | { id?: string } | null }
  ).subscription;
  if (typeof legacySub === "string") return legacySub;
  if (legacySub && typeof legacySub === "object" && typeof legacySub.id === "string") {
    return legacySub.id;
  }
  return null;
}
