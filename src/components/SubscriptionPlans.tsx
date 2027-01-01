"use client";

import { useState } from "react";
import { Check, Info, Sparkles } from "lucide-react";
import {
  ALL_SUBSCRIPTION_PLAN_IDS,
  SUBSCRIPTION_PERKS,
  filterVisibleSubscriptionPlans,
  formatUsd,
  monthlyEquivalent,
  originalPriceUsd,
  savingsPercent,
  type SubscriptionPlan,
} from "@/lib/subscription-plans";

function gridClassForCount(count: number): string {
  if (count === 1) return "mx-auto grid max-w-sm grid-cols-1 gap-5";
  if (count === 2) return "mx-auto grid max-w-2xl grid-cols-1 gap-5 sm:grid-cols-2";
  if (count === 3) return "mx-auto grid max-w-4xl grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3";
  return "grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4";
}

const FAQS: { question: string; answer: string }[] = [
  {
    question: "Can I cancel or switch plans anytime?",
    answer:
      "Yes. You can cancel or change your plan at any time. Your access stays active until the end of your current billing period.",
  },
  {
    question: "Do all plans include the same features?",
    answer:
      "Yes. Every plan unlocks the exact same benefits — the longer the duration, the lower your monthly cost.",
  },
  {
    question: "What payment methods are accepted?",
    answer:
      "Online checkout is currently being finalized. Once connected, you'll be able to complete your subscription securely right from this page.",
  },
];

export default function SubscriptionPlans({
  planIds = ALL_SUBSCRIPTION_PLAN_IDS,
}: {
  planIds?: readonly string[];
}) {
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const visiblePlans = filterVisibleSubscriptionPlans(planIds);

  return (
    <div className="space-y-16 sm:space-y-20">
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
            const isHighlighted = Boolean(plan.highlighted);

            return (
              <article
                key={plan.id}
                className={`relative flex flex-col rounded-card border p-6 transition-colors ${
                  isHighlighted
                    ? "border-brand-pink bg-bg-elevated"
                    : isSelected
                      ? "border-border-strong bg-bg-elevated"
                      : "border-border-subtle bg-bg-surface hover:border-border-strong"
                }`}
              >
                <div className="flex min-h-[26px] items-center gap-2">
                  {plan.badge && (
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
                  onClick={() => setSelectedPlan(plan)}
                  aria-pressed={isSelected}
                  className={`mt-6 flex w-full cursor-pointer items-center justify-center rounded-card px-4 py-3 text-sm font-bold transition-colors ${
                    isHighlighted
                      ? "bg-brand-pink text-ink-onBrand hover:bg-brand-pink-light active:bg-brand-pink-dark"
                      : "border border-border-strong bg-bg-base text-ink-primary hover:border-brand-pink hover:text-ink-brand"
                  }`}
                >
                  Choose {plan.name}
                </button>
              </article>
            );
          })}
        </div>

        {/* Inline selection notice */}
        {selectedPlan && (
          <div
            role="status"
            aria-live="polite"
            className="mt-6 flex items-start gap-3 rounded-card border border-brand-pink/40 bg-bg-surface p-4 text-sm text-ink-secondary"
          >
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-ink-brand" aria-hidden />
            <div>
              <p className="font-semibold text-ink-primary">
                Selected: {selectedPlan.name} — {formatUsd(selectedPlan.priceUsd)}{" "}
                <span className="font-normal text-ink-muted">
                  ({selectedPlan.billingLabel})
                </span>
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Payment checkout is not connected yet. Once a payment provider is configured,
                this button will take you directly to secure checkout.
              </p>
            </div>
          </div>
        )}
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
