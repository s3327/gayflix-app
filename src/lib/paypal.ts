import "server-only";
import {
  ALL_SUBSCRIPTION_PLAN_IDS,
  type SubscriptionPlanId,
} from "@/lib/subscription-plans";

export const PAYPAL_PLAN_ENV_KEYS: Record<SubscriptionPlanId, string> = {
  "1m": "PAYPAL_PLAN_1M",
  "3m": "PAYPAL_PLAN_3M",
  "6m": "PAYPAL_PLAN_6M",
  "1y": "PAYPAL_PLAN_1Y",
};

export type PayPalSubscription = {
  id: string;
  status: string;
  plan_id?: string;
  custom_id?: string;
  subscriber?: {
    payer_id?: string;
    email_address?: string;
  };
  billing_info?: {
    next_billing_time?: string;
  };
  links?: Array<{ href: string; rel: string; method?: string }>;
};

export type PayPalWebhookEvent = {
  id: string;
  event_type: string;
  resource?: Record<string, unknown>;
};

type TokenCache = {
  cacheKey: string;
  token: string;
  expiresAtMs: number;
};

let cachedToken: TokenCache | null = null;

/** Whether PayPal is configured for live mode (`PAYPAL_ENV=live`). */
export function isPayPalLive(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.PAYPAL_ENV?.trim().toLowerCase() === "live";
}

/** PayPal REST API base URL for sandbox or live mode. */
export function payPalApiBaseUrl(
  env: Record<string, string | undefined> = process.env
): string {
  return isPayPalLive(env)
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

/** PayPal customer autopay management URL for sandbox or live mode. */
export function payPalManageUrl(
  env: Record<string, string | undefined> = process.env
): string {
  return isPayPalLive(env)
    ? "https://www.paypal.com/myaccount/autopay/"
    : "https://www.sandbox.paypal.com/myaccount/autopay/";
}

/** Whether server-side PayPal REST credentials are configured. */
export function isPayPalConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return Boolean(
    env.PAYPAL_CLIENT_ID?.trim() && env.PAYPAL_CLIENT_SECRET?.trim()
  );
}

/** Resolves the configured PayPal Billing Plan ID for a Gayflix plan tier. */
export function resolvePayPalPlanId(
  planId: SubscriptionPlanId,
  env: Record<string, string | undefined> = process.env
): string | null {
  return env[PAYPAL_PLAN_ENV_KEYS[planId]]?.trim() || null;
}

/** Maps a PayPal Billing Plan ID back to a Gayflix SubscriptionPlanId. */
export function planIdFromPayPalPlanId(
  paypalPlanId: string | null | undefined,
  env: Record<string, string | undefined> = process.env
): SubscriptionPlanId | null {
  if (!paypalPlanId) return null;
  for (const id of ALL_SUBSCRIPTION_PLAN_IDS) {
    if (env[PAYPAL_PLAN_ENV_KEYS[id]]?.trim() === paypalPlanId) {
      return id;
    }
  }
  return null;
}

/** Normalizes PayPal subscription statuses into our internal status values. */
export function normalizePayPalStatus(
  status: string | null | undefined
): string {
  switch (status?.toUpperCase()) {
    case "ACTIVE":
      return "active";
    case "APPROVED":
      return "approved";
    case "APPROVAL_PENDING":
      return "pending";
    case "SUSPENDED":
      return "suspended";
    case "CANCELLED":
      return "canceled";
    case "EXPIRED":
      return "expired";
    default:
      return "inactive";
  }
}

/** Fetches and caches an OAuth2 client-credentials access token from PayPal. */
export async function getPayPalAccessToken(
  env: Record<string, string | undefined> = process.env
): Promise<string> {
  const clientId = env.PAYPAL_CLIENT_ID?.trim();
  const clientSecret = env.PAYPAL_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET are required.");
  }

  const baseUrl = payPalApiBaseUrl(env);
  const cacheKey = `${baseUrl}:${clientId}`;
  if (
    cachedToken &&
    cachedToken.cacheKey === cacheKey &&
    cachedToken.expiresAtMs > Date.now()
  ) {
    return cachedToken.token;
  }

  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const res = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`PayPal OAuth token request failed (${res.status}).`);
  }

  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) {
    throw new Error("PayPal OAuth token response missing access_token.");
  }

  const ttlSeconds = Math.max(60, (data.expires_in ?? 300) - 60);
  cachedToken = {
    cacheKey,
    token: data.access_token,
    expiresAtMs: Date.now() + ttlSeconds * 1000,
  };
  return data.access_token;
}

/** Creates a PayPal Billing Subscription and returns its approval URL. */
export async function createPayPalSubscription(
  {
    paypalPlanId,
    userId,
    email,
    returnUrl,
    cancelUrl,
    requestId,
  }: {
    paypalPlanId: string;
    userId: string;
    email: string;
    returnUrl: string;
    cancelUrl: string;
    requestId: string;
  },
  env: Record<string, string | undefined> = process.env
): Promise<{ id: string; status: string; approveUrl: string }> {
  const token = await getPayPalAccessToken(env);
  const res = await fetch(`${payPalApiBaseUrl(env)}/v1/billing/subscriptions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "PayPal-Request-Id": requestId,
    },
    body: JSON.stringify({
      plan_id: paypalPlanId,
      custom_id: userId,
      subscriber: { email_address: email },
      application_context: {
        brand_name: "Gayflix",
        shipping_preference: "NO_SHIPPING",
        user_action: "SUBSCRIBE_NOW",
        return_url: returnUrl,
        cancel_url: cancelUrl,
      },
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`PayPal subscription create failed (${res.status}).`);
  }

  const data = (await res.json()) as PayPalSubscription;
  const approveUrl = data.links?.find((link) => link.rel === "approve")?.href;
  if (!data.id || !approveUrl) {
    throw new Error("PayPal subscription response missing id or approve link.");
  }
  return { id: data.id, status: data.status, approveUrl };
}

/** Retrieves authoritative current state of a PayPal Billing Subscription. */
export async function getPayPalSubscription(
  subscriptionId: string,
  env: Record<string, string | undefined> = process.env
): Promise<PayPalSubscription> {
  const token = await getPayPalAccessToken(env);
  const res = await fetch(
    `${payPalApiBaseUrl(env)}/v1/billing/subscriptions/${encodeURIComponent(subscriptionId)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new Error(`PayPal subscription retrieve failed (${res.status}).`);
  }
  return (await res.json()) as PayPalSubscription;
}

/** Cancels a PayPal Billing Subscription immediately on PayPal. */
export async function cancelPayPalSubscription(
  subscriptionId: string,
  reason = "Canceled by member from Gayflix account",
  env: Record<string, string | undefined> = process.env
): Promise<void> {
  const token = await getPayPalAccessToken(env);
  const res = await fetch(
    `${payPalApiBaseUrl(env)}/v1/billing/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ reason }),
      cache: "no-store",
    }
  );
  if (!res.ok && res.status !== 204) {
    throw new Error(`PayPal subscription cancel failed (${res.status}).`);
  }
}

/** Verifies a PayPal webhook delivery using PayPal's signature verification API. */
export async function verifyPayPalWebhookSignature(
  headers: Headers,
  rawBody: string,
  env: Record<string, string | undefined> = process.env
): Promise<boolean> {
  const webhookId = env.PAYPAL_WEBHOOK_ID?.trim();
  const transmissionId = headers.get("paypal-transmission-id");
  const transmissionTime = headers.get("paypal-transmission-time");
  const certUrl = headers.get("paypal-cert-url");
  const authAlgo = headers.get("paypal-auth-algo");
  const transmissionSig = headers.get("paypal-transmission-sig");

  if (
    !webhookId ||
    !transmissionId ||
    !transmissionTime ||
    !certUrl ||
    !authAlgo ||
    !transmissionSig
  ) {
    return false;
  }

  let webhookEvent: unknown;
  try {
    webhookEvent = JSON.parse(rawBody);
  } catch {
    return false;
  }

  const token = await getPayPalAccessToken(env);
  const res = await fetch(
    `${payPalApiBaseUrl(env)}/v1/notifications/verify-webhook-signature`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        transmission_id: transmissionId,
        transmission_time: transmissionTime,
        cert_url: certUrl,
        auth_algo: authAlgo,
        transmission_sig: transmissionSig,
        webhook_id: webhookId,
        webhook_event: webhookEvent,
      }),
      cache: "no-store",
    }
  );
  if (!res.ok) {
    return false;
  }
  const data = (await res.json()) as { verification_status?: string };
  return data.verification_status === "SUCCESS";
}
