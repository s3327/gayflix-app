import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  ensureStripeCustomer,
  isActiveSubscriptionStatus,
  readMemberSubscription,
  recordCheckoutSession,
} from "@/lib/member-subscription";
import { getVerifiedSession } from "@/lib/session";
import { readSiteSettings } from "@/lib/site-settings";
import { siteUrl } from "@/lib/site-url";
import {
  getStripeClient,
  isStripeConfigured,
  resolveStripePriceId,
} from "@/lib/stripe";
import { isSubscriptionPlanId } from "@/lib/subscription-plans";

const ATTEMPT_KEY_REGEX = /^[A-Za-z0-9_-]{8,64}$/;

function resolveOrigin(request: Request): string {
  return process.env.NODE_ENV === "development"
    ? new URL(request.url).origin
    : siteUrl().origin;
}

export async function POST(request: Request) {
  const origin = resolveOrigin(request);

  let rawPlanId: unknown;
  let rawAttemptKey: unknown;
  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as Record<string, unknown>;
      rawPlanId = body?.planId;
      rawAttemptKey = body?.attemptKey;
    } else {
      const form = await request.formData();
      rawPlanId = form.get("planId");
      rawAttemptKey = form.get("attemptKey");
    }
  } catch {
    return NextResponse.redirect(
      new URL("/subscription?error=invalid_plan", origin),
      303
    );
  }

  if (!isSubscriptionPlanId(rawPlanId)) {
    return NextResponse.redirect(
      new URL("/subscription?error=invalid_plan", origin),
      303
    );
  }

  const planId = rawPlanId;
  const attemptKey =
    typeof rawAttemptKey === "string" && ATTEMPT_KEY_REGEX.test(rawAttemptKey)
      ? rawAttemptKey
      : randomUUID();

  const session = await getVerifiedSession();
  if (!session) {
    const nextPath = `/subscription?plan=${planId}&autocheckout=1`;
    return NextResponse.redirect(
      new URL(`/login?next=${encodeURIComponent(nextPath)}`, origin),
      303
    );
  }

  const settings = await readSiteSettings();
  if (
    !settings.subscriptionEnabled ||
    !settings.subscriptionPlans.includes(planId)
  ) {
    return NextResponse.redirect(
      new URL("/subscription?error=unavailable", origin),
      303
    );
  }

  if (!isStripeConfigured()) {
    return NextResponse.redirect(
      new URL(`/subscription?plan=${planId}&error=unconfigured`, origin),
      303
    );
  }

  const existing = await readMemberSubscription(session.user.id);
  if (existing && isActiveSubscriptionStatus(existing.status)) {
    return NextResponse.redirect(
      new URL("/account/subscription?notice=already_active", origin),
      303
    );
  }

  const stripe = getStripeClient();
  const customerId = await ensureStripeCustomer(
    session.user.id,
    session.user.email,
    stripe
  );
  const priceId = await resolveStripePriceId(stripe, planId);

  const checkout = await stripe.checkout.sessions.create(
    {
      mode: "subscription",
      customer: customerId,
      client_reference_id: session.user.id,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: { userId: session.user.id, planId },
      subscription_data: {
        metadata: { userId: session.user.id, planId },
      },
      success_url: `${origin}/account/subscription?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/subscription?plan=${planId}&checkout=canceled`,
    },
    { idempotencyKey: `checkout:${session.user.id}:${planId}:${attemptKey}` }
  );

  await recordCheckoutSession(session.user.id, customerId, checkout.id);

  if (!checkout.url) {
    return NextResponse.redirect(
      new URL(`/subscription?plan=${planId}&error=unavailable`, origin),
      303
    );
  }

  return NextResponse.redirect(checkout.url, 303);
}
