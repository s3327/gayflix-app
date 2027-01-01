import { beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CUSTOMER_ID = "cus_test_123";
const SUB_ID = "sub_test_123";
const PRICE_6M = "price_test_6m";

const mockGetVerifiedSession = vi.fn();
const mockReadSiteSettings = vi.fn();
const mockStripe = {
  customers: { create: vi.fn() },
  prices: { list: vi.fn() },
  checkout: { sessions: { create: vi.fn() } },
  billingPortal: { sessions: { create: vi.fn() } },
  subscriptions: { retrieve: vi.fn() },
  webhooks: { constructEvent: vi.fn() },
};

type SubRow = {
  userId: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripeCheckoutSessionId: string | null;
  stripePriceId: string | null;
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
          if (table === "stripe_webhook_event") {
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
                if (table === "stripe_webhook_event") {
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
                        stripeCustomerId: (values.stripeCustomerId as string | null) ?? null,
                        stripeSubscriptionId:
                          (values.stripeSubscriptionId as string | null) ?? null,
                        stripeCheckoutSessionId:
                          (values.stripeCheckoutSessionId as string | null) ?? null,
                        stripePriceId: (values.stripePriceId as string | null) ?? null,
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
vi.mock("@/lib/stripe", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/stripe")>();
  return {
    ...actual,
    getStripeClient: () => mockStripe,
  };
});

const { POST: checkoutPost } = await import("@/app/api/stripe/checkout/route");
const { POST: webhookPost } = await import("@/app/api/webhooks/stripe/route");
const { processStripeWebhookEvent } = await import("@/lib/member-subscription");

function makeSub(overrides: Partial<Stripe.Subscription> = {}): Stripe.Subscription {
  return {
    id: SUB_ID,
    customer: CUSTOMER_ID,
    status: "active",
    cancel_at_period_end: false,
    cancel_at: null,
    metadata: { userId: USER_ID, planId: "6m" },
    items: {
      data: [
        {
          current_period_end: 1800000000,
          price: {
            id: PRICE_6M,
            lookup_key: "gayflix_6m",
            metadata: { plan_id: "6m" },
          },
        },
      ],
    },
    ...overrides,
  } as unknown as Stripe.Subscription;
}

function makeCheckoutRequest(planId: string, attemptKey = "attempt_12345678") {
  const form = new FormData();
  form.set("planId", planId);
  form.set("attemptKey", attemptKey);
  return new Request("http://localhost:3000/api/stripe/checkout", {
    method: "POST",
    body: form,
  });
}

describe("Stripe checkout & webhook integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subRows = new Map();
    webhookEvents = new Set();
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_mock");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test_mock");
    vi.stubEnv("STRIPE_PRICE_6M", PRICE_6M);
    mockReadSiteSettings.mockResolvedValue({
      subscriptionEnabled: true,
      subscriptionPlans: ["1m", "3m", "6m", "1y"],
    });
    mockGetVerifiedSession.mockResolvedValue({
      user: { id: USER_ID, email: "member@gayflix.test", role: "user", name: null },
    });
    mockStripe.customers.create.mockResolvedValue({ id: CUSTOMER_ID });
    mockStripe.checkout.sessions.create.mockResolvedValue({
      id: "cs_test_1",
      url: "https://checkout.stripe.com/c/pay/cs_test_1",
    });
  });

  it("redirects guests from POST /api/stripe/checkout to login with return path", async () => {
    mockGetVerifiedSession.mockResolvedValue(null);
    const res = await checkoutPost(makeCheckoutRequest("6m"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain(
      "/login?next=%2Fsubscription%3Fplan%3D6m%26autocheckout%3D1"
    );
    expect(mockStripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("creates customer and checkout session idempotently and redirects to Stripe", async () => {
    const res = await checkoutPost(makeCheckoutRequest("6m", "key_abcdef12"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://checkout.stripe.com/c/pay/cs_test_1");

    expect(mockStripe.customers.create).toHaveBeenCalledWith(
      { email: "member@gayflix.test", metadata: { userId: USER_ID } },
      { idempotencyKey: `customer:${USER_ID}` }
    );
    expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "subscription",
        customer: CUSTOMER_ID,
        client_reference_id: USER_ID,
        line_items: [{ price: PRICE_6M, quantity: 1 }],
      }),
      { idempotencyKey: `checkout:${USER_ID}:6m:key_abcdef12` }
    );
    expect(subRows.get(USER_ID)?.stripeCheckoutSessionId).toBe("cs_test_1");
  });

  it("reuses customer and idempotency key when checkout request is retried", async () => {
    await checkoutPost(makeCheckoutRequest("6m", "same_key_9999"));
    await checkoutPost(makeCheckoutRequest("6m", "same_key_9999"));

    expect(mockStripe.customers.create).toHaveBeenCalledTimes(1);
    expect(mockStripe.checkout.sessions.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ customer: CUSTOMER_ID }),
      { idempotencyKey: `checkout:${USER_ID}:6m:same_key_9999` }
    );
  });

  it("redirects instead of creating a second subscription when already active", async () => {
    subRows.set(USER_ID, {
      userId: USER_ID,
      stripeCustomerId: CUSTOMER_ID,
      stripeSubscriptionId: SUB_ID,
      stripeCheckoutSessionId: "cs_old",
      stripePriceId: PRICE_6M,
      planId: "6m",
      status: "active",
      currentPeriodEnd: new Date(1800000000 * 1000),
      cancelAtPeriodEnd: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await checkoutPost(makeCheckoutRequest("6m"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("/account/subscription?notice=already_active");
    expect(mockStripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("rejects webhooks with an invalid signature", async () => {
    mockStripe.webhooks.constructEvent.mockImplementation(() => {
      throw new Error("bad sig");
    });

    const req = new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "invalid" },
      body: "{}",
    });
    const res = await webhookPost(req);
    expect(res.status).toBe(400);
  });

  it("activates subscription from checkout.session.completed before local save finishes", async () => {
    mockStripe.subscriptions.retrieve.mockResolvedValue(makeSub());
    const event = {
      id: "evt_completed_1",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_early",
          mode: "subscription",
          subscription: SUB_ID,
          client_reference_id: USER_ID,
          metadata: { userId: USER_ID, planId: "6m" },
        },
      },
    } as unknown as Stripe.Event;

    const result = await processStripeWebhookEvent(
      event,
      mockStripe as unknown as Stripe,
      fakeDb as never
    );
    expect(result).toEqual({ applied: true });
    expect(mockStripe.subscriptions.retrieve).toHaveBeenCalledWith(SUB_ID);
    const saved = subRows.get(USER_ID);
    expect(saved?.status).toBe("active");
    expect(saved?.planId).toBe("6m");
    expect(saved?.stripeCheckoutSessionId).toBe("cs_early");
  });

  it("ignores duplicate webhook events idempotently", async () => {
    mockStripe.subscriptions.retrieve.mockResolvedValue(makeSub());
    const event = {
      id: "evt_dup_1",
      type: "customer.subscription.updated",
      data: { object: makeSub() },
    } as unknown as Stripe.Event;

    const first = await processStripeWebhookEvent(
      event,
      mockStripe as unknown as Stripe,
      fakeDb as never
    );
    const second = await processStripeWebhookEvent(
      event,
      mockStripe as unknown as Stripe,
      fakeDb as never
    );
    expect(first).toEqual({ applied: true });
    expect(second).toEqual({ applied: false, duplicate: true });
    expect(mockStripe.subscriptions.retrieve).toHaveBeenCalledTimes(1);
  });

  it("uses fresh Stripe subscription state when an older event arrives late", async () => {
    // Event payload carries stale "past_due", while Stripe's current state is "active".
    mockStripe.subscriptions.retrieve.mockResolvedValue(
      makeSub({ status: "active", cancel_at_period_end: false })
    );
    const staleEvent = {
      id: "evt_stale_1",
      type: "customer.subscription.updated",
      data: { object: makeSub({ status: "past_due", cancel_at_period_end: true }) },
    } as unknown as Stripe.Event;

    await processStripeWebhookEvent(
      staleEvent,
      mockStripe as unknown as Stripe,
      fakeDb as never
    );
    const saved = subRows.get(USER_ID);
    expect(saved?.status).toBe("active");
    expect(saved?.cancelAtPeriodEnd).toBe(false);
  });
});
