import { describe, expect, it } from "vitest";
import {
  SUBSCRIPTION_PLANS,
  filterVisibleSubscriptionPlans,
  formatUsd,
  monthlyEquivalent,
  originalPriceUsd,
  sanitizeSubscriptionPlanIds,
  savingsPercent,
} from "@/lib/subscription-plans";

describe("SUBSCRIPTION_PLANS", () => {
  it("defines the four requested pricing tiers", () => {
    expect(SUBSCRIPTION_PLANS.map((p) => ({ id: p.id, months: p.months, priceUsd: p.priceUsd }))).toEqual([
      { id: "1m", months: 1, priceUsd: 9.99 },
      { id: "3m", months: 3, priceUsd: 26.99 },
      { id: "6m", months: 6, priceUsd: 44.99 },
      { id: "1y", months: 12, priceUsd: 71.99 },
    ]);
  });

  it("computes monthly equivalent rates accurately", () => {
    expect(SUBSCRIPTION_PLANS.map(monthlyEquivalent)).toEqual([9.99, 9.0, 7.5, 6.0]);
  });

  it("computes undiscounted original prices at the 1-month rate", () => {
    expect(SUBSCRIPTION_PLANS.map(originalPriceUsd)).toEqual([9.99, 29.97, 59.94, 119.88]);
  });

  it("computes savings percentages against the 1-month rate", () => {
    expect(SUBSCRIPTION_PLANS.map(savingsPercent)).toEqual([0, 10, 25, 40]);
  });

  it("formats USD amounts to two decimal places", () => {
    expect(formatUsd(9.99)).toBe("$9.99");
    expect(formatUsd(9)).toBe("$9.00");
    expect(formatUsd(71.99)).toBe("$71.99");
  });

  it("sanitizes, deduplicates, and canonically orders plan IDs", () => {
    expect(sanitizeSubscriptionPlanIds(["1y", "1m", "1y", "invalid", 42])).toEqual([
      "1m",
      "1y",
    ]);
    expect(sanitizeSubscriptionPlanIds("6m, 3m, bad")).toEqual(["3m", "6m"]);
    expect(sanitizeSubscriptionPlanIds(null)).toEqual([]);
  });

  it("filters visible plans in canonical display order", () => {
    expect(filterVisibleSubscriptionPlans(["1y", "3m"]).map((p) => p.id)).toEqual([
      "3m",
      "1y",
    ]);
    expect(filterVisibleSubscriptionPlans([])).toEqual([]);
  });
});
