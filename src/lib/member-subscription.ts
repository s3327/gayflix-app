import "server-only";
import type { Kysely, Transaction } from "kysely";
import { database } from "@/lib/database";
import type { DB } from "@/lib/db-types";
import {
  getPayPalSubscription,
  normalizePayPalStatus,
  planIdFromPayPalPlanId,
  type PayPalSubscription,
  type PayPalWebhookEvent,
} from "@/lib/paypal";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MemberSubscriptionRecord = {
  userId: string;
  paypalSubscriptionId: string | null;
  paypalPayerId: string | null;
  paypalPlanId: string | null;
  planId: string | null;
  status: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Whether a subscription status grants Premium member access. */
export function isActiveSubscriptionStatus(
  status: string | null | undefined
): boolean {
  return status === "active";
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

/** Whether the given user currently has an active subscription. */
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

/**
 * Records a pending PayPal subscription right after creating it, without
 * overwriting an already-active subscription for the same user.
 */
export async function recordPendingPayPalSubscription(
  userId: string,
  paypalSubscriptionId: string,
  paypalPlanId: string,
  planId: string,
  executor: Kysely<DB> | Transaction<DB> = database
): Promise<void> {
  const existing = await readMemberSubscription(userId, executor);
  if (existing && isActiveSubscriptionStatus(existing.status)) {
    return;
  }

  const now = new Date();
  await executor
    .insertInto("member_subscription")
    .values({
      userId,
      paypalSubscriptionId,
      paypalPlanId,
      planId,
      status: "pending",
      cancelAtPeriodEnd: false,
      updatedAt: now,
    })
    .onConflict((oc) =>
      oc.column("userId").doUpdateSet({
        paypalSubscriptionId,
        paypalPlanId,
        planId,
        status: "pending",
        cancelAtPeriodEnd: false,
        updatedAt: now,
      })
    )
    .execute();
}

/**
 * Syncs authoritative state from a freshly retrieved PayPal Subscription
 * into `member_subscription`, refusing user mismatches and protecting an
 * active subscription from being overwritten by a different non-active one.
 */
export async function syncPayPalSubscription(
  userId: string,
  subscription: PayPalSubscription,
  executor: Kysely<DB> | Transaction<DB> = database,
  env: Record<string, string | undefined> = process.env
): Promise<MemberSubscriptionRecord> {
  if (subscription.custom_id && subscription.custom_id !== userId) {
    throw new Error("PayPal subscription user mismatch.");
  }

  const existing = await readMemberSubscription(userId, executor);
  const status = normalizePayPalStatus(subscription.status);

  if (
    existing?.paypalSubscriptionId &&
    existing.paypalSubscriptionId !== subscription.id &&
    isActiveSubscriptionStatus(existing.status) &&
    !isActiveSubscriptionStatus(status)
  ) {
    return existing;
  }

  const paypalPlanId = subscription.plan_id ?? existing?.paypalPlanId ?? null;
  const planId =
    planIdFromPayPalPlanId(paypalPlanId, env) ?? existing?.planId ?? null;
  const paypalPayerId =
    subscription.subscriber?.payer_id ?? existing?.paypalPayerId ?? null;
  const currentPeriodEnd =
    toDate(subscription.billing_info?.next_billing_time) ??
    existing?.currentPeriodEnd ??
    null;
  const now = new Date();

  const saved = await executor
    .insertInto("member_subscription")
    .values({
      userId,
      paypalSubscriptionId: subscription.id,
      paypalPayerId,
      paypalPlanId,
      planId,
      status,
      currentPeriodEnd,
      cancelAtPeriodEnd: false,
      updatedAt: now,
    })
    .onConflict((oc) =>
      oc.column("userId").doUpdateSet({
        paypalSubscriptionId: subscription.id,
        paypalPayerId,
        paypalPlanId,
        planId,
        status,
        currentPeriodEnd,
        cancelAtPeriodEnd: false,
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
 * Processes a verified PayPal webhook event idempotently by retrieving the
 * latest Subscription state from PayPal and persisting it in one transaction
 * alongside the `paypal_webhook_event` ledger row.
 */
export async function processPayPalWebhookEvent(
  event: PayPalWebhookEvent,
  executor: Kysely<DB> | Transaction<DB> = database,
  env: Record<string, string | undefined> = process.env,
  fetchSubscription: (
    id: string,
    env: Record<string, string | undefined>
  ) => Promise<PayPalSubscription> = getPayPalSubscription
): Promise<{ applied: boolean; duplicate?: boolean }> {
  const seen = await executor
    .selectFrom("paypal_webhook_event")
    .select("id")
    .where("id", "=", event.id)
    .executeTakeFirst();
  if (seen) {
    return { applied: false, duplicate: true };
  }

  let subscriptionId: string | null = null;
  if (
    event.event_type.startsWith("BILLING.SUBSCRIPTION.") &&
    typeof event.resource?.id === "string"
  ) {
    subscriptionId = event.resource.id;
  } else if (
    event.event_type === "PAYMENT.SALE.COMPLETED" &&
    typeof event.resource?.billing_agreement_id === "string"
  ) {
    subscriptionId = event.resource.billing_agreement_id;
  }

  if (!subscriptionId) {
    return { applied: false };
  }

  // Always retrieve authoritative current state from PayPal instead of trusting event payload ordering.
  const liveSub = await fetchSubscription(subscriptionId, env);

  let userId: string | null = liveSub.custom_id ?? null;
  if (!userId) {
    const bySub = await executor
      .selectFrom("member_subscription")
      .select("userId")
      .where("paypalSubscriptionId", "=", liveSub.id)
      .executeTakeFirst();
    userId = bySub?.userId ?? null;
  }

  if (!userId || !UUID_REGEX.test(userId)) {
    throw new Error(
      `Unable to resolve user for PayPal subscription ${liveSub.id} (event ${event.id}).`
    );
  }

  const resolvedUserId = userId;
  return executor.transaction().execute(async (trx) => {
    const inserted = await trx
      .insertInto("paypal_webhook_event")
      .values({ id: event.id, type: event.event_type })
      .onConflict((oc) => oc.column("id").doNothing())
      .returning("id")
      .executeTakeFirst();

    if (!inserted) {
      return { applied: false, duplicate: true };
    }

    await syncPayPalSubscription(resolvedUserId, liveSub, trx, env);
    return { applied: true };
  });
}
