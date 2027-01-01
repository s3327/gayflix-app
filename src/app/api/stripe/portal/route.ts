import { NextResponse } from "next/server";
import { readMemberSubscription } from "@/lib/member-subscription";
import { getVerifiedSession } from "@/lib/session";
import { siteUrl } from "@/lib/site-url";
import { getStripeClient, isStripeConfigured } from "@/lib/stripe";

function resolveOrigin(request: Request): string {
  return process.env.NODE_ENV === "development"
    ? new URL(request.url).origin
    : siteUrl().origin;
}

export async function POST(request: Request) {
  const origin = resolveOrigin(request);
  const session = await getVerifiedSession();
  if (!session) {
    return NextResponse.redirect(
      new URL(`/login?next=${encodeURIComponent("/account/subscription")}`, origin),
      303
    );
  }

  if (!isStripeConfigured()) {
    return NextResponse.redirect(
      new URL("/account/subscription?error=unconfigured", origin),
      303
    );
  }

  const sub = await readMemberSubscription(session.user.id);
  if (!sub?.stripeCustomerId) {
    return NextResponse.redirect(new URL("/subscription", origin), 303);
  }

  const stripe = getStripeClient();
  const portal = await stripe.billingPortal.sessions.create({
    customer: sub.stripeCustomerId,
    return_url: `${origin}/account/subscription`,
  });

  return NextResponse.redirect(portal.url, 303);
}
