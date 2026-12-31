import { describe, expect, it } from "vitest";
import { shouldLoadAds } from "@/lib/ads";

describe("shouldLoadAds", () => {
  it("allows ads on public browsing and content routes", () => {
    expect(shouldLoadAds("/")).toBe(true);
    expect(shouldLoadAds("/home")).toBe(true);
    expect(shouldLoadAds("/movie/123?ref=x")).toBe(true);
    expect(shouldLoadAds("/browse")).toBe(true);
  });

  it("blocks ads on admin, maintenance, auth, and missing paths", () => {
    expect(shouldLoadAds("/admin")).toBe(false);
    expect(shouldLoadAds("/admin/dashboard")).toBe(false);
    expect(shouldLoadAds("/admin?tab=1")).toBe(false);
    expect(shouldLoadAds("/login")).toBe(false);
    expect(shouldLoadAds("/signup")).toBe(false);
    expect(shouldLoadAds("/forgot-password")).toBe(false);
    expect(shouldLoadAds("/reset-password")).toBe(false);
    expect(shouldLoadAds("/maintenance")).toBe(false);
    expect(shouldLoadAds("/verify-email")).toBe(false);
    expect(shouldLoadAds("/auth/callback")).toBe(false);
    expect(shouldLoadAds(null)).toBe(false);
    expect(shouldLoadAds("")).toBe(false);
  });
});
