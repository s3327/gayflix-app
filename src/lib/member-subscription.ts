import "server-only";
import type { Kysely, Transaction } from "kysely";
import type Stripe from "stripe";
import { database } from "@/lib/database";
import type { DB } from "@/lib/db-types";
import {
  extractInvoiceSubscriptionId,
  extractSubscriptionPeriodEnd,
  planIdFromStripeSubscription,
} from "@/lib/stripe";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MemberSubscriptionRecord = {
  userId: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripeCheckoutSessionId: string | null;
  stripePriceId: string | null;
  planId: string | null;
  status: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  return value instanceof Date ? value : new Date(value);
}

/** Whether a Stripe subscription status grants Premium member access. */
export function isActiveSubscriptionStatus(
  status: string | null | undefined
): boolean {
  return status === "active" || status === "trialing";
}

/** Reads the member_subscription row for a user, or null if none exists. */
export async function readMemberSubscription(
  userId: string,
  executor: Kysely<DB> | Transaction<DB> = database
): Promise<MemberSubscriptionRecord | null> {
  const row = await executor
    .selectFrom("member_subscription")
    .selectAll()
    .where("userId", "=", userId)
    .executeTakeFirst();
  if (!row) return null;
  return {
    ...row,
    currentPeriodEnd: toDate(row.currentPeriodEnd),
    createdAt: toDate(row.createdAt) ?? new Date(),
    updatedAt: toDate(row.updatedAt) ?? new Date(),
  };
}

/** Whether the given user currently has an active or trialing subscription. */
export async function hasActiveSubscription(
  userId: string,
  executor: Kysely<DB> | Transaction<DB> = database
): Promise<boolean> {
  const row = await executor
    .selectFrom("member_subscription")
    .select("status")
    .where("userId", "=", userId)
    .executeTakeFirst();
  return isActiveSubscriptionStatus(row?.status);
}

/** Returns the user's Stripe Customer ID, creating one idempotently if needed. */
export async function ensureStripeCustomer(
  userId: string,
  email: string,
  stripe: Stripe,
  executor: Kysely<DB> | Transaction<DB> = database
): Promise<string> {
  const existing = await executor
    .selectFrom("member_subscription")
    .select("stripeCustomerId")
    .where("userId", "=", userId)
    .executeTakeFirst();

  if (existing?.stripeCustomerId) {
    return existing.stripeCustomerId;
  }

  const customer = await stripe.customers.create(
    { email, metadata: { userId } },
    { idempotencyKey: `customer:${userId}` }
  );

  const now = new Date();
  const saved = await executor
    .insertInto("member_subscription")
    .values({
      userId,
      stripeCustomerId: customer.id,
      status: "inactive",
      cancelAtPeriodEnd: false,
      updatedAt: now,
    })
    .onConflict((oc) =>
      oc.column("userId").doUpdateSet({
        stripeCustomerId: customer.id,
        updatedAt: now,
      })
    )
    .returning("stripeCustomerId")
    .executeTakeFirstOrThrow();

  return saved.stripeCustomerId ?? customer.id;
}

/** Records a newly created Checkout Session ID on the member's subscription row. */
export async function recordCheckoutSession(
  userId: string,
  stripeCustomerId: string,
  checkoutSessionId: string,
  executor: Kysely<DB> | Transaction<DB> = database
): Promise<void> {
  const now = new Date();
  await executor
    .insertInto("member_subscription")
    .values({
      userId,
      stripeCustomerId,
      stripeCheckoutSessionId: checkoutSessionId,
      status: "inactive",
      cancelAtPeriodEnd: false,
      updatedAt: now,
    })
    .onConflict((oc) =>
      oc.column("userId").doUpdateSet({
        stripeCustomerId,
        stripeCheckoutSessionId: checkoutSessionId,
        updatedAt: now,
      })
    )
    .execute();
}

/**
 * Syncs authoritative state from a freshly retrieved Stripe Subscription
 * into `member_subscription`, refusing customer mismatches and protecting
 * an active subscription from being overwritten by a different canceled one.
 */
export async function syncStripeSubscription(
  userId: string,
  subscription: Stripe.Subscription,
  executor: Kysely<DB> | Transaction<DB> = database,
  env: Record<string, string | undefined> = process.env,
  checkoutSessionId?: string | null
): Promise<MemberSubscriptionRecord> {
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer.id;
  const priceId = subscription.items?.data?.[0]?.price?.id ?? null;
  const planId = planIdFromStripeSubscription(subscription, env);
  const currentPeriodEnd = extractSubscriptionPeriodEnd(subscription);
  const cancelAtPeriodEnd = Boolean(
    subscription.cancel_at_period_end || subscription.cancel_at
  );
  const status = subscription.status;

  const existing = await readMemberSubscription(userId, executor);
  if (existing?.stripeCustomerId && existing.stripeCustomerId !== customerId) {
    throw new Error("Stripe customer mismatch for user.");
  }

  if (
    existing?.stripeSubscriptionId &&
    existing.stripeSubscriptionId !== subscription.id &&
    isActiveSubscriptionStatus(existing.status) &&
    !isActiveSubscriptionStatus(status)
  ) {
    return existing;
  }

  const now = new Date();
  const nextSessionId =
    checkoutSessionId ?? existing?.stripeCheckoutSessionId ?? null;

  const saved = await executor
    .insertInto("member_subscription")
    .values({
      userId,
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscription.id,
      stripeCheckoutSessionId: nextSessionId,
      stripePriceId: priceId,
      planId,
      status,
      currentPeriodEnd,
      cancelAtPeriodEnd,
      updatedAt: now,
    })
    .onConflict((oc) =>
      oc.column("userId").doUpdateSet({
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscription.id,
        stripeCheckoutSessionId: nextSessionId,
        stripePriceId: priceId,
        planId,
        status,
        currentPeriodEnd,
        cancelAtPeriodEnd,
        updatedAt: now,
      })
    )
    .returningAll()
    .executeTakeFirstOrThrow();

  return {
    ...saved,
    currentPeriodEnd: toDate(saved.currentPeriodEnd),
    createdAt: toDate(saved.createdAt) ?? now,
    updatedAt: toDate(saved.updatedAt) ?? now,
  };
}

/**
 * Processes a verified Stripe webhook event idempotently by retrieving the
 * latest Subscription state from Stripe and persisting it in one transaction
 * alongside the `stripe_webhook_event` ledger row.
 */
export async function processStripeWebhookEvent(
  event: Stripe.Event,
  stripe: Stripe,
  executor: Kysely<DB> | Transaction<DB> = database,
  env: Record<string, string | undefined> = process.env
): Promise<{ applied: boolean; duplicate?: boolean }> {
  const seen = await executor
    .selectFrom("stripe_webhook_event")
    .select("id")
    .where("id", "=", event.id)
    .executeTakeFirst();
  if (seen) {
    return { applied: false, duplicate: true };
  }

  let subscriptionId: string | null = null;
  let fallbackUserId: string | null = null;
  let checkoutSessionId: string | null = null;

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode === "subscription") {
        subscriptionId =
          typeof session.subscription === "string"
            ? session.subscription
            : session.subscription?.id ?? null;
        fallbackUserId =
          session.client_reference_id || session.metadata?.userId || null;
        checkoutSessionId = session.id;
      }
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      subscriptionId = sub.id;
      fallbackUserId = sub.metadata?.userId || null;
      break;
    }
    case "invoice.paid":
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      subscriptionId = extractInvoiceSubscriptionId(invoice);
      break;
    }
    default:
      return { applied: false };
  }

  if (!subscriptionId) {
    return { applied: false };
  }

  // Always retrieve authoritative current state from Stripe instead of trusting event payload ordering.
  const liveSub = await stripe.subscriptions.retrieve(subscriptionId);
  const customerId =
    typeof liveSub.customer === "string"
      ? liveSub.customer
      : liveSub.customer.id;

  let userId: string | null = liveSub.metadata?.userId || fallbackUserId;
  if (!userId) {
    const bySub = await executor
      .selectFrom("member_subscription")
      .select("userId")
      .where("stripeSubscriptionId", "=", liveSub.id)
      .executeTakeFirst();
    userId = bySub?.userId ?? null;
  }
  if (!userId) {
    const byCustomer = await executor
      .selectFrom("member_subscription")
      .select("userId")
      .where("stripeCustomerId", "=", customerId)
      .executeTakeFirst();
    userId = byCustomer?.userId ?? null;
  }

  if (!userId || !UUID_REGEX.test(userId)) {
    throw new Error(
      `Unable to resolve user for Stripe subscription ${liveSub.id} (event ${event.id}).`
    );
  }

  const resolvedUserId = userId;
  return executor.transaction().execute(async (trx) => {
    const inserted = await trx
      .insertInto("stripe_webhook_event")
      .values({ id: event.id, type: event.type })
      .onConflict((oc) => oc.column("id").doNothing())
      .returning("id")
      .executeTakeFirst();

    if (!inserted) {
      return { applied: false, duplicate: true };
    }

    await syncStripeSubscription(
      resolvedUserId,
      liveSub,
      trx,
      env,
      checkoutSessionId
    );
    return { applied: true };
  });
}
