import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import Footer from "@/components/Footer";
import SubscriptionPlans from "@/components/SubscriptionPlans";
import { readSiteSettings } from "@/lib/site-settings";
import { ALL_SUBSCRIPTION_PLAN_IDS } from "@/lib/subscription-plans";

export const metadata: Metadata = {
  title: "Subscription Plans",
  description:
    "Choose a Gayflix subscription plan — 1 month, 3 months, 6 months, or 1 year. Ad-free streaming and every feature included.",
  alternates: { canonical: "/subscription" },
};

const SECONDARY_BUTTON =
  "flex items-center justify-center rounded-card border border-border-strong bg-bg-base/40 px-4 py-2 text-sm font-bold text-ink-primary transition-colors hover:bg-bg-elevated sm:px-5";
const PRIMARY_BUTTON =
  "flex items-center justify-center rounded-card bg-brand-pink px-4 py-2 text-sm font-bold text-ink-onBrand transition-colors hover:bg-brand-pink-light active:bg-brand-pink-dark sm:px-5";

export default async function SubscriptionPage() {
  await connection();

  let enabled = false;
  let planIds: readonly string[] = [];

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

  const showPlans = enabled && planIds.length > 0;

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-border-subtle bg-bg-base/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:h-20 sm:px-8">
          <Link href="/" aria-label="Gayflix home" className="shrink-0 rounded-xs">
            <Image
              src="/brand/gayflix-icon.png"
              alt="Gayflix"
              width={500}
              height={500}
              priority
              className="block h-9 w-9 sm:h-10 sm:w-10 lg:hidden"
            />
            <Image
              src="/brand/gayflix-logo-tagline.png"
              alt="Gayflix — Love. Stories. Ours."
              width={600}
              height={600}
              priority
              className="hidden h-14 w-auto lg:block"
            />
          </Link>

          <nav aria-label="Navigation" className="flex items-center gap-2 sm:gap-3">
            <Link href="/home" className={SECONDARY_BUTTON}>
              Browse
            </Link>
            <Link href="/login" className={PRIMARY_BUTTON}>
              Log In
            </Link>
          </nav>
        </div>
      </header>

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
              <SubscriptionPlans planIds={planIds} />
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
    </>
  );
}
