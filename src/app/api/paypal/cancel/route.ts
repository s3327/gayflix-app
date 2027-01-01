import { NextResponse } from "next/server";
import {
  readMemberSubscription,
  syncPayPalSubscription,
} from "@/lib/member-subscription";
import {
  cancelPayPalSubscription,
  getPayPalSubscription,
  isPayPalConfigured,
} from "@/lib/paypal";
import { getVerifiedSession } from "@/lib/session";
import { siteUrl } from "@/lib/site-url";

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

  if (!isPayPalConfigured()) {
    return NextResponse.redirect(
      new URL("/account/subscription?error=unconfigured", origin),
      303
    );
  }

  const sub = await readMemberSubscription(session.user.id);
  if (!sub?.paypalSubscriptionId) {
    return NextResponse.redirect(new URL("/account/subscription", origin), 303);
  }

  await cancelPayPalSubscription(sub.paypalSubscriptionId);
  const liveSub = await getPayPalSubscription(sub.paypalSubscriptionId);
  await syncPayPalSubscription(session.user.id, liveSub);

  return NextResponse.redirect(
    new URL("/account/subscription?notice=canceled", origin),
    303
  );
}
