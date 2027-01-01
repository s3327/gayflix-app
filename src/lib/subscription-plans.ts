export type SubscriptionPlanId = "1m" | "3m" | "6m" | "1y";

export const ALL_SUBSCRIPTION_PLAN_IDS: readonly SubscriptionPlanId[] = [
  "1m",
  "3m",
  "6m",
  "1y",
];

export type SubscriptionPlan = {
  id: SubscriptionPlanId;
  name: string;
  months: number;
  priceUsd: number;
  billingLabel: string;
  badge?: "Most Popular" | "Best Value";
  highlighted?: boolean;
};

export const SUBSCRIPTION_PLANS: readonly SubscriptionPlan[] = [
  {
    id: "1m",
    name: "1 Month",
    months: 1,
    priceUsd: 9.99,
    billingLabel: "Billed every month",
  },
  {
    id: "3m",
    name: "3 Months",
    months: 3,
    priceUsd: 26.99,
    billingLabel: "Billed every 3 months",
  },
  {
    id: "6m",
    name: "6 Months",
    months: 6,
    priceUsd: 44.99,
    billingLabel: "Billed every 6 months",
    badge: "Most Popular",
  },
  {
    id: "1y",
    name: "1 Year",
    months: 12,
    priceUsd: 71.99,
    billingLabel: "Billed annually",
    badge: "Best Value",
    highlighted: true,
  },
];

export const SUBSCRIPTION_PERKS: readonly string[] = [
  "Ad-free watching across every movie and series",
  "Full HD playback with multi-language subtitles",
  "Unlimited favorites, lists, and watch history synced on every device",
  "Early access to curated collections and new releases",
  "Cancel anytime — keep access until the end of your period",
];

/** Rounded monthly equivalent price in USD (e.g. 26.99 / 3 -> 9.00). */
export function monthlyEquivalent(plan: SubscriptionPlan): number {
  return Math.round((plan.priceUsd / plan.months) * 100) / 100;
}

/** Undiscounted total price in USD at the 1-month rate (e.g. 9.99 * 12 -> 119.88). */
export function originalPriceUsd(plan: SubscriptionPlan): number {
  return Math.round(SUBSCRIPTION_PLANS[0].priceUsd * plan.months * 100) / 100;
}

/** Percentage saved compared to paying the 1-month rate for the same duration. */
export function savingsPercent(plan: SubscriptionPlan): number {
  const fullPrice = originalPriceUsd(plan);
  if (fullPrice <= 0) return 0;
  const pct = Math.round(((fullPrice - plan.priceUsd) / fullPrice) * 100);
  return Math.max(0, pct);
}

/** Formats a USD dollar amount with two decimal places (e.g. 9.99 -> "$9.99"). */
export function formatUsd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

/** Type guard for valid subscription plan IDs. */
export function isSubscriptionPlanId(value: unknown): value is SubscriptionPlanId {
  return (
    typeof value === "string" &&
    (ALL_SUBSCRIPTION_PLAN_IDS as readonly string[]).includes(value)
  );
}

/**
 * Validates and deduplicates plan IDs (array or comma-separated string),
 * returning them in canonical ALL_SUBSCRIPTION_PLAN_IDS order.
 */
export function sanitizeSubscriptionPlanIds(input: unknown): SubscriptionPlanId[] {
  let raw: unknown[];
  if (Array.isArray(input)) {
    raw = input;
  } else if (typeof input === "string") {
    raw = input
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    return [];
  }

  const valid = new Set<SubscriptionPlanId>();
  for (const item of raw) {
    if (isSubscriptionPlanId(item)) {
      valid.add(item);
    }
  }
  return ALL_SUBSCRIPTION_PLAN_IDS.filter((id) => valid.has(id));
}

/** Filters SUBSCRIPTION_PLANS to the enabled IDs in display order. */
export function filterVisibleSubscriptionPlans(
  enabledIds: readonly string[]
): SubscriptionPlan[] {
  const allowed = new Set(enabledIds);
  return SUBSCRIPTION_PLANS.filter((plan) => allowed.has(plan.id));
}

/** Stripe-hosted origins that POST form redirects may navigate to. */
export const STRIPE_HOSTED_ORIGINS = [
  "https://checkout.stripe.com",
  "https://billing.stripe.com",
] as const;

/** Stable Stripe Price lookup key for a given plan ID. */
export function planLookupKey(planId: SubscriptionPlanId): string {
  return `gayflix_${planId}`;
}

/** Extracts a valid SubscriptionPlanId from a Stripe Price lookup key, or null. */
export function planIdFromLookupKey(
  key: string | null | undefined
): SubscriptionPlanId | null {
  if (!key || !key.startsWith("gayflix_")) return null;
  const candidate = key.slice("gayflix_".length);
  return isSubscriptionPlanId(candidate) ? candidate : null;
}
