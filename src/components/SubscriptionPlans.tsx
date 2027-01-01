"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Sparkles, AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { authHref } from "@/lib/safe-redirect";
import { PayPalMonogram, PayPalTrustBar } from "@/components/PayPalMark";
import {
  ALL_SUBSCRIPTION_PLAN_IDS,
  SUBSCRIPTION_PERKS,
  filterVisibleSubscriptionPlans,
  formatUsd,
  monthlyEquivalent,
  originalPriceUsd,
  savingsPercent,
  type SubscriptionPlan,
  type SubscriptionPlanId,
} from "@/lib/subscription-plans";

export type SubscriptionNotice =
  | "canceled"
  | "unconfigured"
  | "unavailable"
  | "invalid_plan";

function gridClassForCount(count: number): string {
  if (count === 1) return "mx-auto grid max-w-sm grid-cols-1 gap-5";
  if (count === 2) return "mx-auto grid max-w-2xl grid-cols-1 gap-5 sm:grid-cols-2";
  if (count === 3) return "mx-auto grid max-w-4xl grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3";
  return "grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4";
}

function makeAttemptKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `attempt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

const NOTICE_COPY: Record<SubscriptionNotice, { title: string; body: string }> = {
  canceled: {
    title: "Checkout was canceled",
    body: "No charge was made. You can select a plan below whenever you're ready.",
  },
  unconfigured: {
    title: "PayPal Checkout is not configured yet",
    body: "Set PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, and PAYPAL_PLAN_* in this environment to start checkout sessions.",
  },
  unavailable: {
    title: "Plan unavailable",
    body: "That subscription plan is currently unavailable. Please choose from the available plans below.",
  },
  invalid_plan: {
    title: "Invalid plan selection",
    body: "Please select one of the available subscription plans below.",
  },
};

const FAQS: { question: string; answer: string }[] = [
  {
    question: "Can I cancel or switch plans anytime?",
    answer:
      "Yes. Manage upgrades, switches, payment methods, and cancellations anytime from your account's Subscription page. Cancellations keep access active until the end of your current billing period.",
  },
  {
    question: "Do all plans include the same features?",
    answer:
      "Yes. Every plan unlocks the exact same benefits — the longer the duration, the lower your monthly cost.",
  },
  {
    question: "What payment methods are accepted?",
    answer:
      "Checkout is powered by PayPal, accepting PayPal balances and supported debit/credit cards securely on PayPal's checkout page.",
  },
];

export default function SubscriptionPlans({
  planIds = ALL_SUBSCRIPTION_PLAN_IDS,
  initialPlanId = null,
  notice = null,
  hasActiveSub = false,
  autoCheckout = false,
}: {
  planIds?: readonly string[];
  initialPlanId?: SubscriptionPlanId | null;
  notice?: SubscriptionNotice | null;
  hasActiveSub?: boolean;
  autoCheckout?: boolean;
}) {
  const { isLoggedIn } = useAuth();
  const visiblePlans = filterVisibleSubscriptionPlans(planIds);
  const defaultSelected = initialPlanId
    ? visiblePlans.find((p) => p.id === initialPlanId) ?? null
    : null;

  const shouldAutoStart = Boolean(
    autoCheckout && isLoggedIn && !hasActiveSub && !notice && defaultSelected
  );
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(
    defaultSelected
  );
  const [attemptKey, setAttemptKey] = useState<string>(() => makeAttemptKey());
  const [isSubmitting, setIsSubmitting] = useState(shouldAutoStart);
  const formRef = useRef<HTMLFormElement>(null);
  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    if (!shouldAutoStart || autoSubmittedRef.current || !selectedPlan) {
      return;
    }
    autoSubmittedRef.current = true;
    window.history.replaceState(null, "", `/subscription?plan=${selectedPlan.id}`);
    formRef.current?.requestSubmit();
  }, [shouldAutoStart, selectedPlan]);

  const selectPlan = (plan: SubscriptionPlan) => {
    if (selectedPlan?.id !== plan.id) {
      setSelectedPlan(plan);
      setAttemptKey(makeAttemptKey());
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-16 sm:space-y-20">
      {/* Notices */}
      <div className="space-y-4">
        {hasActiveSub && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-status-success/40 bg-bg-surface p-4 text-sm">
            <div className="flex items-start gap-3">
              <Check className="mt-0.5 h-5 w-5 shrink-0 text-status-success" aria-hidden />
              <div>
                <p className="font-semibold text-ink-primary">
                  You already have an active Gayflix Premium subscription
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Manage your billing cycle, payment method, or plan changes from your account.
                </p>
              </div>
            </div>
            <Link
              href="/account/subscription"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-card border border-border-strong bg-bg-base px-4 py-2 text-xs font-bold text-ink-primary transition-colors hover:border-brand-pink hover:text-ink-brand"
            >
              Manage Subscription
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        )}

        {notice && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-card border border-status-warning/40 bg-bg-surface p-4 text-sm"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-status-warning" aria-hidden />
            <div>
              <p className="font-semibold text-ink-primary">
                {NOTICE_COPY[notice].title}
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {NOTICE_COPY[notice].body}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Plan cards */}
      <section aria-labelledby="plans-heading">
        <h2 id="plans-heading" className="sr-only">
          Available subscription plans
        </h2>
        <div className={gridClassForCount(visiblePlans.length)}>
          {visiblePlans.map((plan) => {
            const savings = savingsPercent(plan);
            const originalPrice = originalPriceUsd(plan);
            const perMonth = monthlyEquivalent(plan);
            const isSelected = selectedPlan?.id === plan.id;
            const isActiveHighlight = selectedPlan ? isSelected : Boolean(plan.highlighted);

            return (
              <article
                key={plan.id}
                onClick={() => selectPlan(plan)}
                className={`relative flex cursor-pointer flex-col rounded-card border p-6 transition-colors ${
                  isActiveHighlight
                    ? "border-brand-pink bg-bg-elevated ring-1 ring-brand-pink"
                    : "border-border-subtle bg-bg-surface hover:border-border-strong"
                }`}
              >
                <div className="flex min-h-[26px] items-center justify-between gap-2">
                  {plan.badge ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-pill px-3 py-1 text-xs font-semibold ${
                        plan.badge === "Best Value"
                          ? "bg-brand-orange/20 text-brand-orange-light"
                          : "bg-brand-pink/15 text-ink-brand"
                      }`}
                    >
                      {plan.badge === "Best Value" && (
                        <Sparkles className="h-3 w-3" aria-hidden />
                      )}
                      {plan.badge}
                    </span>
                  ) : (
                    <span />
                  )}

                  {isSelected && (
                    <span
                      aria-hidden
                      className="ml-auto flex h-6 w-6 items-center justify-center rounded-full bg-brand-pink text-ink-onBrand"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>

                <h3 className="mt-4 font-display text-2xl font-bold text-ink-primary">
                  {plan.name}
                </h3>

                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-display text-4xl font-bold tracking-tight text-ink-primary">
                    {formatUsd(plan.priceUsd)}
                  </span>
                </div>

                <div className="mt-2 flex min-h-[24px] items-center gap-2">
                  {savings > 0 && (
                    <>
                      <span className="sr-only">Original price </span>
                      <s className="text-sm font-medium text-ink-muted line-through">
                        {formatUsd(originalPrice)}
                      </s>
                      <span className="rounded-pill bg-status-success/15 px-2.5 py-0.5 text-xs font-semibold text-status-success">
                        Save {savings}%
                      </span>
                    </>
                  )}
                </div>

                <p className="mt-1 text-xs text-ink-muted">{plan.billingLabel}</p>

                <p className="mt-4 border-t border-border-subtle pt-4 text-sm text-ink-secondary">
                  <span className="font-semibold text-ink-primary">
                    {formatUsd(perMonth)}
                  </span>{" "}
                  per month
                </p>

                <div className="mt-6 flex-1" />

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    selectPlan(plan);
                  }}
                  aria-pressed={isSelected}
                  className={`mt-6 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-card px-4 py-3 text-sm font-bold transition-colors ${
                    isActiveHighlight
                      ? "bg-brand-pink text-ink-onBrand hover:bg-brand-pink-light active:bg-brand-pink-dark"
                      : "border border-border-strong bg-bg-base text-ink-primary hover:border-brand-pink hover:text-ink-brand"
                  }`}
                >
                  {isSelected ? (
                    <>
                      <Check className="h-4 w-4 shrink-0" aria-hidden />
                      <span>Selected</span>
                    </>
                  ) : (
                    `Choose ${plan.name}`
                  )}
                </button>
              </article>
            );
          })}
        </div>

        {/* Selected plan checkout bar */}
        {selectedPlan && !hasActiveSub && (() => {
          const returnNext = `/subscription?plan=${selectedPlan.id}&autocheckout=1`;
          return (
            <div
              role="status"
              aria-live="polite"
              className="mt-6 flex flex-col gap-4 rounded-card border border-brand-pink/40 bg-bg-surface p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-base font-bold text-ink-primary">
                  Selected: {selectedPlan.name} — {formatUsd(selectedPlan.priceUsd)}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {isLoggedIn
                    ? `${selectedPlan.billingLabel} · Secure checkout powered by PayPal. Cancel anytime.`
                    : "Create a free account or log in first — you'll continue straight to PayPal Checkout."}
                </p>
              </div>
              {isLoggedIn ? (
                <form
                  ref={formRef}
                  action="/api/paypal/checkout"
                  method="POST"
                  onSubmit={() => setIsSubmitting(true)}
                  className="shrink-0"
                >
                  <input type="hidden" name="planId" value={selectedPlan.id} />
                  <input type="hidden" name="attemptKey" value={attemptKey} />
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-card bg-brand-pink px-6 py-3 text-sm font-bold text-ink-onBrand transition-colors hover:bg-brand-pink-light active:bg-brand-pink-dark disabled:cursor-wait disabled:opacity-75 sm:w-auto"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                        <span>Redirecting to PayPal…</span>
                      </>
                    ) : (
                      <>
                        <PayPalMonogram className="h-4 w-4 shrink-0" />
                        <span>Continue with PayPal — {formatUsd(selectedPlan.priceUsd)}</span>
                        <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row sm:items-center">
                  <Link
                    href={authHref("/login", returnNext)}
                    className="inline-flex items-center justify-center rounded-card border border-border-strong bg-bg-base px-5 py-3 text-sm font-bold text-ink-primary transition-colors hover:border-brand-pink hover:text-ink-brand"
                  >
                    Log In
                  </Link>
                  <Link
                    href={authHref("/signup", returnNext)}
                    className="inline-flex items-center justify-center gap-2 rounded-card bg-brand-pink px-6 py-3 text-sm font-bold text-ink-onBrand transition-colors hover:bg-brand-pink-light active:bg-brand-pink-dark"
                  >
                    <span>Sign Up to Subscribe — {formatUsd(selectedPlan.priceUsd)}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                  </Link>
                </div>
              )}
            </div>
          );
        })()}

        <PayPalTrustBar />
      </section>

      {/* Perks */}
      <section
        aria-labelledby="perks-heading"
        className="rounded-card border border-border-subtle bg-bg-surface p-6 sm:p-8"
      >
        <h2
          id="perks-heading"
          className="font-display text-2xl font-bold text-ink-primary"
        >
          Included in every plan
        </h2>
        <p className="mt-2 text-sm text-ink-muted">
          No hidden tiers or feature locks — pick the billing cycle that works best for you.
        </p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {SUBSCRIPTION_PERKS.map((perk) => (
            <li key={perk} className="flex items-start gap-3 text-sm text-ink-secondary">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-pink/15 text-ink-brand">
                <Check className="h-3.5 w-3.5" aria-hidden />
              </span>
              <span>{perk}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* FAQ */}
      <section aria-labelledby="faq-heading">
        <h2
          id="faq-heading"
          className="font-display text-2xl font-bold text-ink-primary"
        >
          Frequently asked questions
        </h2>
        <dl className="mt-6 grid gap-4 md:grid-cols-3">
          {FAQS.map((item) => (
            <div
              key={item.question}
              className="rounded-card border border-border-subtle bg-bg-surface p-6"
            >
              <dt className="font-display text-base font-semibold text-ink-primary">
                {item.question}
              </dt>
              <dd className="mt-2 text-sm leading-relaxed text-ink-secondary">
                {item.answer}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
