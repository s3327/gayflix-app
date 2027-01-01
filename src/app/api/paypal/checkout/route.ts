import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  isActiveSubscriptionStatus,
  readMemberSubscription,
  recordPendingPayPalSubscription,
} from "@/lib/member-subscription";
import {
  createPayPalSubscription,
  isPayPalConfigured,
  resolvePayPalPlanId,
} from "@/lib/paypal";
import { getVerifiedSession } from "@/lib/session";
import { readSiteSettings } from "@/lib/site-settings";
import { siteUrl } from "@/lib/site-url";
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

  const paypalPlanId = resolvePayPalPlanId(planId);
  if (!isPayPalConfigured() || !paypalPlanId) {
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

  const requestId = `sub-${session.user.id}-${planId}-${attemptKey}`.slice(0, 108);
  const created = await createPayPalSubscription({
    paypalPlanId,
    userId: session.user.id,
    email: session.user.email,
    returnUrl: `${origin}/account/subscription?checkout=success`,
    cancelUrl: `${origin}/subscription?plan=${planId}&checkout=canceled`,
    requestId,
  });

  await recordPendingPayPalSubscription(
    session.user.id,
    created.id,
    paypalPlanId,
    planId
  );

  return NextResponse.redirect(created.approveUrl, 303);
}
