import { headers } from "next/headers";
import { ADSTERRA_POPUNDER_SRC, shouldLoadAds } from "@/lib/ads";
import { hasActiveSubscription } from "@/lib/member-subscription";
import { getSession } from "@/lib/session";

/**
 * Renders the Adsterra popunder script on public pages for non-subscribers.
 * Carries the request's CSP nonce (set by src/proxy.ts) and keeps
 * `data-cfasync="false"` so Cloudflare Rocket Loader doesn't rewrite it.
 */
export default async function AdsterraPopunder() {
  const h = await headers();
  if (!shouldLoadAds(h.get("x-pathname"))) return null;
  try {
    const session = await getSession();
    if (session && (await hasActiveSubscription(session.user.id))) {
      return null;
    }
  } catch {
    // Fail open for the ad tag if the database isn't configured locally.
  }
  const nonce = h.get("x-nonce") ?? undefined;
  return (
    <script
      async
      data-cfasync="false"
      nonce={nonce}
      src={ADSTERRA_POPUNDER_SRC}
    />
  );
}
