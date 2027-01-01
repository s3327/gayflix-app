import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PayPalSubscription, PayPalWebhookEvent } from "@/lib/paypal";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const PAYPAL_SUB_ID = "I-BW452GLLEP1G";
const PAYPAL_PLAN_6M = "P-6M-TEST";
const APPROVE_URL = "https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=BA-123";

const mockGetVerifiedSession = vi.fn();
const mockReadSiteSettings = vi.fn();
const mockCreatePayPalSubscription = vi.fn();
const mockGetPayPalSubscription = vi.fn();
const mockCancelPayPalSubscription = vi.fn();
const mockVerifyPayPalWebhookSignature = vi.fn();

type SubRow = {
  userId: string;
  paypalSubscriptionId: string | null;
  paypalPayerId: string | null;
  paypalPlanId: string | null;
  planId: string | null;
  status: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  createdAt: Date;
  updatedAt: Date;
};

let subRows: Map<string, SubRow>;
let webhookEvents: Set<string>;

function makeFakeDb() {
  const db = {
    selectFrom(table: string) {
      const filters: Array<{ col: string; val: unknown }> = [];
      const chain = {
        selectAll() {
          return chain;
        },
        select() {
          return chain;
        },
        where(col: string, _op: string, val: unknown) {
          filters.push({ col, val });
          return chain;
        },
        async executeTakeFirst() {
          if (table === "paypal_webhook_event") {
            const id = filters.find((f) => f.col === "id")?.val as string;
            return webhookEvents.has(id) ? { id } : undefined;
          }
          if (table === "member_subscription") {
            for (const row of subRows.values()) {
              const matches = filters.every(
                (f) => (row as Record<string, unknown>)[f.col] === f.val
              );
              if (matches) return { ...row };
            }
          }
          return undefined;
        },
      };
      return chain;
    },
    insertInto(table: string) {
      return {
        values(values: Record<string, unknown>) {
          return {
            onConflict(
              cb: (oc: {
                column: (c: string) => {
                  doUpdateSet: (set: Record<string, unknown>) => unknown;
                  doNothing: () => unknown;
                };
              }) => unknown
            ) {
              let mode: "nothing" | "update" = "nothing";
              let updateSet: Record<string, unknown> = {};
              cb({
                column: () => ({
                  doUpdateSet(set: Record<string, unknown>) {
                    mode = "update";
                    updateSet = set;
                    return {};
                  },
                  doNothing() {
                    mode = "nothing";
                    return {};
                  },
                }),
              });

              const apply = () => {
                if (table === "paypal_webhook_event") {
                  const id = values.id as string;
                  if (webhookEvents.has(id)) {
                    return mode === "nothing" ? undefined : { id };
                  }
                  webhookEvents.add(id);
                  return { id };
                }
                if (table === "member_subscription") {
                  const userId = values.userId as string;
                  const existing = subRows.get(userId);
                  const now = new Date();
                  const next: SubRow = existing
                    ? { ...existing, ...(updateSet as Partial<SubRow>) }
                    : {
                        userId,
                        paypalSubscriptionId:
                          (values.paypalSubscriptionId as string | null) ?? null,
                        paypalPayerId: (values.paypalPayerId as string | null) ?? null,
                        paypalPlanId: (values.paypalPlanId as string | null) ?? null,
                        planId: (values.planId as string | null) ?? null,
                        status: (values.status as string) ?? "inactive",
                        currentPeriodEnd: (values.currentPeriodEnd as Date | null) ?? null,
                        cancelAtPeriodEnd: Boolean(values.cancelAtPeriodEnd),
                        createdAt: now,
                        updatedAt: (values.updatedAt as Date) ?? now,
                      };
                  subRows.set(userId, next);
                  return { ...next };
                }
                return undefined;
              };

              return {
                returning: () => ({
                  executeTakeFirst: async () => apply(),
                  executeTakeFirstOrThrow: async () => apply(),
                }),
                returningAll: () => ({
                  executeTakeFirstOrThrow: async () => apply(),
                }),
                execute: async () => {
                  apply();
                },
              };
            },
          };
        },
      };
    },
    transaction() {
      return {
        async execute<T>(fn: (trx: typeof db) => Promise<T>): Promise<T> {
          return fn(db);
        },
      };
    },
  };
  return db;
}

const fakeDb = makeFakeDb();

vi.mock("@/lib/database", () => ({ database: fakeDb }));
vi.mock("@/lib/session", () => ({
  getVerifiedSession: () => mockGetVerifiedSession(),
}));
vi.mock("@/lib/site-settings", () => ({
  readSiteSettings: () => mockReadSiteSettings(),
}));
vi.mock("@/lib/paypal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/paypal")>();
  return {
    ...actual,
    createPayPalSubscription: (...args: unknown[]) => mockCreatePayPalSubscription(...args),
    getPayPalSubscription: (...args: unknown[]) => mockGetPayPalSubscription(...args),
    cancelPayPalSubscription: (...args: unknown[]) => mockCancelPayPalSubscription(...args),
    verifyPayPalWebhookSignature: (...args: unknown[]) =>
      mockVerifyPayPalWebhookSignature(...args),
  };
});

const { POST: checkoutPost } = await import("@/app/api/paypal/checkout/route");
const { POST: cancelPost } = await import("@/app/api/paypal/cancel/route");
const { POST: webhookPost } = await import("@/app/api/webhooks/paypal/route");
const { processPayPalWebhookEvent } = await import("@/lib/member-subscription");

function makeSub(overrides: Partial<PayPalSubscription> = {}): PayPalSubscription {
  return {
    id: PAYPAL_SUB_ID,
    status: "ACTIVE",
    plan_id: PAYPAL_PLAN_6M,
    custom_id: USER_ID,
    subscriber: { payer_id: "PAYER123", email_address: "member@gayflix.test" },
    billing_info: { next_billing_time: "2027-07-01T00:00:00Z" },
    ...overrides,
  };
}

function makeCheckoutRequest(planId: string, attemptKey = "attempt_12345678") {
  const form = new FormData();
  form.set("planId", planId);
  form.set("attemptKey", attemptKey);
  return new Request("http://localhost:3000/api/paypal/checkout", {
    method: "POST",
    body: form,
  });
}

describe("PayPal checkout, cancel & webhook integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subRows = new Map();
    webhookEvents = new Set();
    vi.stubEnv("PAYPAL_ENV", "sandbox");
    vi.stubEnv("PAYPAL_CLIENT_ID", "test_client_id");
    vi.stubEnv("PAYPAL_CLIENT_SECRET", "test_client_secret");
    vi.stubEnv("PAYPAL_WEBHOOK_ID", "WH-TEST-123");
    vi.stubEnv("PAYPAL_PLAN_6M", PAYPAL_PLAN_6M);
    mockReadSiteSettings.mockResolvedValue({
      subscriptionEnabled: true,
      subscriptionPlans: ["1m", "3m", "6m", "1y"],
    });
    mockGetVerifiedSession.mockResolvedValue({
      user: { id: USER_ID, email: "member@gayflix.test", role: "user", name: null },
    });
    mockCreatePayPalSubscription.mockResolvedValue({
      id: PAYPAL_SUB_ID,
      status: "APPROVAL_PENDING",
      approveUrl: APPROVE_URL,
    });
    mockGetPayPalSubscription.mockResolvedValue(makeSub());
    mockCancelPayPalSubscription.mockResolvedValue(undefined);
    mockVerifyPayPalWebhookSignature.mockResolvedValue(true);
  });

  it("redirects guests from POST /api/paypal/checkout to login with autocheckout", async () => {
    mockGetVerifiedSession.mockResolvedValue(null);
    const res = await checkoutPost(makeCheckoutRequest("6m"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain(
      "/login?next=%2Fsubscription%3Fplan%3D6m%26autocheckout%3D1"
    );
    expect(mockCreatePayPalSubscription).not.toHaveBeenCalled();
  });

  it("creates a PayPal subscription idempotently, stores pending state, and redirects", async () => {
    const res = await checkoutPost(makeCheckoutRequest("6m", "key_abcdef12"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(APPROVE_URL);

    expect(mockCreatePayPalSubscription).toHaveBeenCalledWith(
      expect.objectContaining({
        paypalPlanId: PAYPAL_PLAN_6M,
        userId: USER_ID,
        email: "member@gayflix.test",
        requestId: `sub-${USER_ID}-6m-key_abcdef12`,
      })
    );
    const saved = subRows.get(USER_ID);
    expect(saved?.paypalSubscriptionId).toBe(PAYPAL_SUB_ID);
    expect(saved?.status).toBe("pending");
    expect(saved?.planId).toBe("6m");
  });

  it("redirects instead of creating a second subscription when already active", async () => {
    subRows.set(USER_ID, {
      userId: USER_ID,
      paypalSubscriptionId: PAYPAL_SUB_ID,
      paypalPayerId: "PAYER123",
      paypalPlanId: PAYPAL_PLAN_6M,
      planId: "6m",
      status: "active",
      currentPeriodEnd: new Date("2027-07-01T00:00:00Z"),
      cancelAtPeriodEnd: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await checkoutPost(makeCheckoutRequest("6m"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("/account/subscription?notice=already_active");
    expect(mockCreatePayPalSubscription).not.toHaveBeenCalled();
  });

  it("cancels an active PayPal subscription and syncs canceled status", async () => {
    subRows.set(USER_ID, {
      userId: USER_ID,
      paypalSubscriptionId: PAYPAL_SUB_ID,
      paypalPayerId: "PAYER123",
      paypalPlanId: PAYPAL_PLAN_6M,
      planId: "6m",
      status: "active",
      currentPeriodEnd: new Date("2027-07-01T00:00:00Z"),
      cancelAtPeriodEnd: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mockGetPayPalSubscription.mockResolvedValue(makeSub({ status: "CANCELLED" }));

    const res = await cancelPost(
      new Request("http://localhost:3000/api/paypal/cancel", { method: "POST" })
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("/account/subscription?notice=canceled");
    expect(mockCancelPayPalSubscription).toHaveBeenCalledWith(PAYPAL_SUB_ID);
    expect(subRows.get(USER_ID)?.status).toBe("canceled");
  });

  it("rejects webhooks with an invalid signature", async () => {
    mockVerifyPayPalWebhookSignature.mockResolvedValue(false);

    const res = await webhookPost(
      new Request("http://localhost:3000/api/webhooks/paypal", {
        method: "POST",
        body: "{}",
      })
    );
    expect(res.status).toBe(400);
  });

  it("activates subscription on BILLING.SUBSCRIPTION.ACTIVATED", async () => {
    const event: PayPalWebhookEvent = {
      id: "WH-EVT-1",
      event_type: "BILLING.SUBSCRIPTION.ACTIVATED",
      resource: { id: PAYPAL_SUB_ID },
    };

    const result = await processPayPalWebhookEvent(
      event,
      fakeDb as never,
      process.env,
      mockGetPayPalSubscription
    );
    expect(result).toEqual({ applied: true });
    expect(mockGetPayPalSubscription).toHaveBeenCalledWith(PAYPAL_SUB_ID, process.env);
    expect(subRows.get(USER_ID)?.status).toBe("active");
    expect(subRows.get(USER_ID)?.planId).toBe("6m");
    expect(subRows.get(USER_ID)?.paypalPayerId).toBe("PAYER123");
  });

  it("handles PAYMENT.SALE.COMPLETED via billing_agreement_id", async () => {
    const event: PayPalWebhookEvent = {
      id: "WH-SALE-1",
      event_type: "PAYMENT.SALE.COMPLETED",
      resource: { billing_agreement_id: PAYPAL_SUB_ID },
    };

    const result = await processPayPalWebhookEvent(
      event,
      fakeDb as never,
      process.env,
      mockGetPayPalSubscription
    );
    expect(result).toEqual({ applied: true });
    expect(mockGetPayPalSubscription).toHaveBeenCalledWith(PAYPAL_SUB_ID, process.env);
    expect(subRows.get(USER_ID)?.status).toBe("active");
  });

  it("ignores duplicate webhook events idempotently", async () => {
    const event: PayPalWebhookEvent = {
      id: "WH-DUP-1",
      event_type: "BILLING.SUBSCRIPTION.UPDATED",
      resource: { id: PAYPAL_SUB_ID },
    };

    const first = await processPayPalWebhookEvent(
      event,
      fakeDb as never,
      process.env,
      mockGetPayPalSubscription
    );
    const second = await processPayPalWebhookEvent(
      event,
      fakeDb as never,
      process.env,
      mockGetPayPalSubscription
    );
    expect(first).toEqual({ applied: true });
    expect(second).toEqual({ applied: false, duplicate: true });
    expect(mockGetPayPalSubscription).toHaveBeenCalledTimes(1);
  });

  it("uses fresh PayPal subscription state when a stale event arrives late", async () => {
    mockGetPayPalSubscription.mockResolvedValue(makeSub({ status: "ACTIVE" }));
    const staleEvent: PayPalWebhookEvent = {
      id: "WH-STALE-1",
      event_type: "BILLING.SUBSCRIPTION.SUSPENDED",
      resource: { id: PAYPAL_SUB_ID, status: "SUSPENDED" },
    };

    await processPayPalWebhookEvent(
      staleEvent,
      fakeDb as never,
      process.env,
      mockGetPayPalSubscription
    );
    expect(subRows.get(USER_ID)?.status).toBe("active");
  });
});
