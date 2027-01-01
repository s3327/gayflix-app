"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Gem } from "lucide-react";
import {
  PREMIUM_NAV_ITEM,
  primaryNavItems,
  type NavMenuItem,
} from "@/components/nav-menu-items";

function NavLink({ item, isActive }: { item: NavMenuItem; isActive: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={isActive ? "page" : undefined}
      className={`shrink-0 text-xs font-semibold transition-colors lg:text-sm ${
        isActive ? "text-ink-brand" : "text-ink-secondary hover:text-ink-primary"
      }`}
    >
      {item.label}
    </Link>
  );
}

/**
 * One row of links: Home, Movies, Series, New & Popular, Browse (where
 * genre, country, year and language are filters) and My List.
 *
 * Shown from md (768px, a portrait tablet), where every link fits on
 * one line with the tighter md gaps. Below that the links would run
 * off the edge, so phones and small tablets use the header's menu
 * button instead (MobileNavMenu). overflow-x-auto stays as a safety
 * net for unusually long labels.
 */
export default function NavMenu() {
  const pathname = usePathname();
  const isPremiumActive = pathname === PREMIUM_NAV_ITEM.href;

  return (
    // Hidden below md — the header's hamburger menu takes over
    // navigation at that size instead (see MobileNavMenu.tsx).
    // Sticks directly under the header's own sticky position.
    <div className="sticky top-16 z-40 hidden border-b border-border-subtle bg-bg-base/95 backdrop-blur-sm sm:top-20 md:block">
      <nav
        aria-label="Primary"
        className="mx-auto flex max-w-[1440px] items-center justify-between gap-6 overflow-x-auto px-4 py-2.5 scrollbar-none sm:px-8"
      >
        <div className="flex items-center gap-6 lg:gap-8">
          {primaryNavItems.map((item) => (
            <NavLink key={item.href} item={item} isActive={pathname === item.href} />
          ))}
        </div>

        <Link
          href={PREMIUM_NAV_ITEM.href}
          aria-current={isPremiumActive ? "page" : undefined}
          className={`ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-pill px-3.5 py-1 text-xs font-bold transition-colors lg:text-sm ${
            isPremiumActive
              ? "bg-brand-pink text-ink-onBrand"
              : "border border-brand-pink/50 bg-brand-pink/15 text-ink-brand hover:bg-brand-pink hover:text-ink-onBrand"
          }`}
        >
          <Gem className="h-3.5 w-3.5 shrink-0 lg:h-4 lg:w-4" aria-hidden />
          <span>{PREMIUM_NAV_ITEM.label}</span>
        </Link>
      </nav>
    </div>
  );
}
