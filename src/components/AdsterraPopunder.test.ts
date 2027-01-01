import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADSTERRA_POPUNDER_SRC } from "@/lib/ads";

const mockHeaders = vi.fn<() => Promise<Headers>>();
const mockGetSession = vi.fn();
const mockHasActiveSubscription = vi.fn();

vi.mock("next/headers", () => ({
  headers: () => mockHeaders(),
}));
vi.mock("@/lib/session", () => ({
  getSession: () => mockGetSession(),
}));
vi.mock("@/lib/member-subscription", () => ({
  hasActiveSubscription: (userId: string) => mockHasActiveSubscription(userId),
}));

const { default: AdsterraPopunder } = await import("@/components/AdsterraPopunder");

describe("AdsterraPopunder", () => {
  beforeEach(() => {
    mockHeaders.mockReset();
    mockGetSession.mockReset();
    mockHasActiveSubscription.mockReset();
    mockGetSession.mockResolvedValue(null);
    mockHasActiveSubscription.mockResolvedValue(false);
  });

  it("renders an async script with nonce and data-cfasync on public pages", async () => {
    mockHeaders.mockResolvedValue(
      new Headers({ "x-pathname": "/home", "x-nonce": "abc123" })
    );
    const element = await AdsterraPopunder();
    expect(element).not.toBeNull();
    expect(element?.props.async).toBe(true);
    expect(element?.props["data-cfasync"]).toBe("false");
    expect(element?.props.nonce).toBe("abc123");
    expect(element?.props.src).toBe(ADSTERRA_POPUNDER_SRC);
  });

  it("renders nothing on admin pages", async () => {
    mockHeaders.mockResolvedValue(
      new Headers({ "x-pathname": "/admin/dashboard", "x-nonce": "abc123" })
    );
    const element = await AdsterraPopunder();
    expect(element).toBeNull();
  });

  it("renders nothing for users with an active subscription", async () => {
    mockHeaders.mockResolvedValue(
      new Headers({ "x-pathname": "/home", "x-nonce": "abc123" })
    );
    mockGetSession.mockResolvedValue({ user: { id: "user-123" } });
    mockHasActiveSubscription.mockResolvedValue(true);

    const element = await AdsterraPopunder();
    expect(element).toBeNull();
    expect(mockHasActiveSubscription).toHaveBeenCalledWith("user-123");
  });
});
