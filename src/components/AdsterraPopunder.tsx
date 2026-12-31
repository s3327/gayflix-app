import { headers } from "next/headers";
import { ADSTERRA_POPUNDER_SRC, shouldLoadAds } from "@/lib/ads";

/**
 * Renders the Adsterra popunder script on public pages only.
 * Carries the request's CSP nonce (set by src/proxy.ts) and keeps
 * `data-cfasync="false"` so Cloudflare Rocket Loader doesn't rewrite it.
 */
export default async function AdsterraPopunder() {
  const h = await headers();
  if (!shouldLoadAds(h.get("x-pathname"))) return null;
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
