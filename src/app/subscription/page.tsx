import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import NavMenu from "@/components/NavMenu";
import SubscriptionPlans, {
  type SubscriptionNotice,
} from "@/components/SubscriptionPlans";
import { hasActiveSubscription } from "@/lib/member-subscription";
import { getSession } from "@/lib/session";
import { readSiteSettings } from "@/lib/site-settings";
import {
  ALL_SUBSCRIPTION_PLAN_IDS,
  isSubscriptionPlanId,
} from "@/lib/subscription-plans";
import { ToastProvider } from "@/lib/toast-context";

export const metadata: Metadata = {
  title: "Subscription Plans",
  description:
    "Choose a Gayflix subscription plan — 1 month, 3 months, 6 months, or 1 year. Ad-free streaming and every feature included.",
  alternates: { canonical: "/subscription" },
};

const PRIMARY_BUTTON =
  "flex items-center justify-center rounded-card bg-brand-pink px-4 py-2 text-sm font-bold text-ink-onBrand transition-colors hover:bg-brand-pink-light active:bg-brand-pink-dark sm:px-5";

function parseNotice(
  checkout?: string,
  error?: string
): SubscriptionNotice | null {
  if (checkout === "canceled") return "canceled";
  if (error === "unconfigured") return "unconfigured";
  if (error === "unavailable") return "unavailable";
  if (error === "invalid_plan") return "invalid_plan";
  return null;
}

export default async function SubscriptionPage({
  searchParams,
}: {
  searchParams: Promise<{
    plan?: string;
    checkout?: string;
    error?: string;
    autocheckout?: string;
  }>;
}) {
  await connection();
  const params = await searchParams;

  let enabled = false;
  let planIds: readonly string[] = [];
  let hasActiveSub = false;

  try {
    const settings = await readSiteSettings();
    enabled = settings.subscriptionEnabled;
    planIds = settings.subscriptionPlans;
  } catch {
    // Allow local UI preview when no database env vars are configured.
    if (process.env.NODE_ENV === "development") {
      enabled = true;
      planIds = ALL_SUBSCRIPTION_PLAN_IDS;
    }
  }

  try {
    const session = await getSession();
    if (session) {
      hasActiveSub = await hasActiveSubscription(session.user.id);
    }
  } catch {
    hasActiveSub = false;
  }

  const initialPlanId = isSubscriptionPlanId(params.plan) ? params.plan : null;
  const notice = parseNotice(params.checkout, params.error);
  const showPlans = enabled && planIds.length > 0;

  return (
    <ToastProvider>
      <Header />
      <NavMenu />

      <main className="mx-auto max-w-[1200px] px-4 py-14 sm:px-8 sm:py-20">
        {showPlans ? (
          <>
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-brand">
                Gayflix Membership
              </p>
              <h1 className="mt-3 font-display text-4xl font-bold leading-tight text-ink-primary sm:text-5xl">
                Pick your{" "}
                <span className="bg-linear-to-r from-pride-red-light via-pride-yellow to-pride-blue-light bg-clip-text text-transparent">
                  plan
                </span>
              </h1>
              <p className="mt-4 text-base text-ink-secondary sm:text-lg">
                Support independent queer cinema and unlock ad-free watching with every feature
                included. Save up to 40% with an annual plan.
              </p>
            </div>

            <div className="mt-12 sm:mt-14">
              <SubscriptionPlans
                planIds={planIds}
                initialPlanId={initialPlanId}
                notice={notice}
                hasActiveSub={hasActiveSub}
                autoCheckout={params.autocheckout === "1" && !notice && !hasActiveSub}
              />
            </div>
          </>
        ) : (
          <div className="mx-auto max-w-lg rounded-card border border-border-subtle bg-bg-surface p-8 text-center sm:p-10">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-brand">
              Gayflix Membership
            </p>
            <h1 className="mt-3 font-display text-3xl font-bold text-ink-primary">
              Subscriptions are not currently available
            </h1>
            <p className="mt-3 text-sm text-ink-secondary">
              Check back soon — in the meantime, you can keep browsing and watching on Gayflix.
            </p>
            <div className="mt-6 flex justify-center">
              <Link href="/home" className={PRIMARY_BUTTON}>
                Back to Home
              </Link>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </ToastProvider>
  );
}
