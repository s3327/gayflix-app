import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { AlertCircle, Check, ExternalLink, Gem } from "lucide-react";
import { PayPalMonogram } from "@/components/PayPalMark";
import {
  isActiveSubscriptionStatus,
  readMemberSubscription,
  syncPayPalSubscription,
} from "@/lib/member-subscription";
import {
  getPayPalSubscription,
  isPayPalConfigured,
  payPalManageUrl,
} from "@/lib/paypal";
import { requireUser } from "@/lib/session";
import { SUBSCRIPTION_PLANS, formatUsd } from "@/lib/subscription-plans";

export const metadata: Metadata = {
  title: "Subscription",
};

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function statusMeta(status: string) {
  if (isActiveSubscriptionStatus(status)) {
    return {
      label: "Active",
      className: "bg-status-success/15 text-status-success",
    };
  }
  if (status === "pending" || status === "approved") {
    return {
      label: "Pending approval",
      className: "bg-status-warning/15 text-status-warning",
    };
  }
  if (status === "suspended") {
    return {
      label: "Payment suspended",
      className: "bg-status-error/15 text-status-error",
    };
  }
  if (status === "canceled") {
    return {
      label: "Canceled",
      className: "bg-bg-elevated text-ink-muted",
    };
  }
  if (status === "expired") {
    return {
      label: "Expired",
      className: "bg-bg-elevated text-ink-muted",
    };
  }
  return {
    label: "Free",
    className: "bg-bg-elevated text-ink-secondary",
  };
}

export default async function AccountSubscriptionPage({
  searchParams,
}: {
  searchParams: Promise<{
    checkout?: string;
    subscription_id?: string;
    notice?: string;
    error?: string;
  }>;
}) {
  const session = await requireUser("/account/subscription");
  await connection();
  const params = await searchParams;
  const paypalReady = isPayPalConfigured();

  let checkoutConfirmed = false;
  let syncError = false;

  if (
    params.checkout === "success" &&
    typeof params.subscription_id === "string" &&
    params.subscription_id.startsWith("I-") &&
    paypalReady
  ) {
    try {
      const existing = await readMemberSubscription(session.user.id);
      const liveSub = await getPayPalSubscription(params.subscription_id);
      const ownedByUser =
        liveSub.custom_id === session.user.id ||
        existing?.paypalSubscriptionId === params.subscription_id;
      if (ownedByUser) {
        await syncPayPalSubscription(session.user.id, liveSub);
        checkoutConfirmed = true;
      }
    } catch (err) {
      console.error("[account/subscription] sync failed:", (err as Error)?.message ?? err);
      syncError = true;
    }
  }

  const sub = await readMemberSubscription(session.user.id);
  const active = isActiveSubscriptionStatus(sub?.status);
  const plan = sub?.planId
    ? SUBSCRIPTION_PLANS.find((p) => p.id === sub.planId) ?? null
    : null;
  const badge = statusMeta(sub?.status ?? "inactive");
  const periodDate = sub?.currentPeriodEnd ? DATE_FORMAT.format(sub.currentPeriodEnd) : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink-primary sm:text-3xl">
          Subscription
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          View your Gayflix membership status and manage billing through PayPal.
        </p>
      </div>

      {checkoutConfirmed && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-card border border-status-success/40 bg-bg-surface p-4 text-sm"
        >
          <Check className="mt-0.5 h-5 w-5 shrink-0 text-status-success" aria-hidden />
          <div>
            <p className="font-semibold text-ink-primary">
              {active ? "Your Gayflix Premium subscription is active!" : "Checkout received"}
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {active
                ? "Ad-free watching is now enabled across your account."
                : "Your subscription status will update here as soon as PayPal confirms activation."}
            </p>
          </div>
        </div>
      )}

      {params.notice === "canceled" && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-card border border-border-strong bg-bg-surface p-4 text-sm text-ink-secondary"
        >
          <Check className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" aria-hidden />
          <p>Your subscription has been canceled. You can subscribe again anytime.</p>
        </div>
      )}

      {params.notice === "already_active" && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-card border border-brand-pink/40 bg-bg-surface p-4 text-sm text-ink-secondary"
        >
          <Gem className="mt-0.5 h-5 w-5 shrink-0 text-ink-brand" aria-hidden />
          <p>
            You already have an active subscription. You can manage it in PayPal or cancel below.
          </p>
        </div>
      )}

      {(syncError || params.error === "unconfigured") && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-card border border-status-warning/40 bg-bg-surface p-4 text-sm"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-status-warning" aria-hidden />
          <p className="text-ink-secondary">
            {params.error === "unconfigured"
              ? "PayPal is not configured in this environment yet."
              : "We couldn't refresh your subscription status right now. Refresh in a moment once PayPal finishes processing."}
          </p>
        </div>
      )}

      <section className="rounded-card border border-border-subtle bg-bg-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-xl font-bold text-ink-primary">
                {active ? plan?.name ?? "Gayflix Premium" : "Free Account"}
              </h2>
              <span
                className={`rounded-pill px-3 py-0.5 text-xs font-semibold ${badge.className}`}
              >
                {badge.label}
              </span>
            </div>

            {active && plan && (
              <p className="mt-2 text-sm text-ink-secondary">
                {formatUsd(plan.priceUsd)} · {plan.billingLabel}
              </p>
            )}

            {periodDate && (
              <p className="mt-1 text-xs text-ink-muted">
                {active ? `Next billing date: ${periodDate}` : `Last billing date: ${periodDate}`}
              </p>
            )}

            {!active && !sub?.paypalSubscriptionId && (
              <p className="mt-2 text-sm text-ink-secondary">
                Upgrade to Gayflix Premium for ad-free watching and full member perks.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {active && sub?.paypalSubscriptionId && paypalReady && (
              <form action="/api/paypal/cancel" method="POST">
                <button
                  type="submit"
                  className="inline-flex cursor-pointer items-center justify-center rounded-card border border-status-error/50 bg-bg-base px-4 py-2.5 text-sm font-bold text-status-error transition-colors hover:bg-status-error/10"
                >
                  Cancel Subscription
                </button>
              </form>
            )}

            {sub?.paypalSubscriptionId && (
              <a
                href={payPalManageUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-card border border-border-strong bg-bg-base px-4 py-2.5 text-sm font-bold text-ink-primary transition-colors hover:border-brand-pink hover:text-ink-brand"
              >
                <PayPalMonogram className="h-4 w-4 shrink-0 text-ink-brand" />
                <span>Manage in PayPal</span>
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
              </a>
            )}

            {!active && (
              <Link
                href="/subscription"
                className="inline-flex items-center justify-center rounded-card bg-brand-pink px-5 py-2.5 text-sm font-bold text-ink-onBrand transition-colors hover:bg-brand-pink-light active:bg-brand-pink-dark"
              >
                View Subscription Plans
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
