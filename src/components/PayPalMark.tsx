import { Lock } from "lucide-react";

const BADGE_CLASS =
  "inline-flex h-7 items-center justify-center rounded border border-border-subtle bg-bg-base px-2.5";

/**
 * Compact inline double-P PayPal monogram using `currentColor` so it adapts
 * cleanly to buttons and dark surfaces without hardcoded hex colors or external JS.
 */
export function PayPalMonogram({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Back offset P */}
      <path
        d="M9.6 6.5h6.1c2.5 0 3.9 1.4 3.4 3.8-.6 2.8-2.6 4.2-5.4 4.2h-1.8l-.9 5.5H8.2l1.4-13.5Z"
        fill="currentColor"
        fillOpacity="0.55"
      />
      {/* Front P */}
      <path
        d="M6.8 3.5h6.4c2.6 0 4 1.4 3.5 3.9-.6 2.9-2.7 4.4-5.6 4.4H9.1l-1 5.7H5L6.8 3.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * Compact "Secure checkout powered by PayPal" trust strip shown beneath the
 * subscription plans on /subscription.
 */
export function PayPalTrustBar() {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-card border border-border-subtle bg-bg-surface/60 px-4 py-3 text-xs text-ink-muted">
      <span className="inline-flex items-center gap-1.5">
        <Lock className="h-3.5 w-3.5 shrink-0 text-status-success" aria-hidden />
        <span>Secure checkout powered by</span>
      </span>

      <span className="inline-flex items-center gap-1 font-display text-sm font-bold text-ink-primary">
        <PayPalMonogram className="h-4 w-4 shrink-0 text-ink-brand" />
        <span>PayPal</span>
      </span>

      <span aria-hidden className="hidden text-border-strong sm:inline">
        ·
      </span>

      <ul aria-label="Accepted payment methods" className="flex flex-wrap items-center justify-center gap-1.5">
        <li className={BADGE_CLASS}>
          <PayPalMonogram className="h-3.5 w-3.5 text-pride-blue-light" />
          <span className="ml-1 text-[11px] font-bold tracking-tight text-ink-primary">
            PayPal
          </span>
        </li>

        <li className={BADGE_CLASS}>
          <svg
            viewBox="0 0 42 14"
            className="h-3.5 w-auto text-ink-primary"
            aria-hidden="true"
          >
            <text
              x="21"
              y="11.5"
              textAnchor="middle"
              fill="currentColor"
              fontFamily="var(--font-body), sans-serif"
              fontSize="13"
              fontWeight="800"
              fontStyle="italic"
              letterSpacing="0.5"
            >
              VISA
            </text>
          </svg>
          <span className="sr-only">Visa</span>
        </li>

        <li className={BADGE_CLASS}>
          <svg
            viewBox="0 0 28 18"
            className="h-4 w-auto"
            aria-hidden="true"
          >
            <circle cx="10.5" cy="9" r="7.5" className="fill-pride-red" />
            <circle
              cx="17.5"
              cy="9"
              r="7.5"
              className="fill-brand-orange"
              fillOpacity="0.88"
            />
          </svg>
          <span className="sr-only">Mastercard</span>
        </li>

        <li className={BADGE_CLASS}>
          <span className="text-[10px] font-extrabold uppercase tracking-tight text-pride-blue-light">
            AMEX
          </span>
          <span className="sr-only">American Express</span>
        </li>
      </ul>
    </div>
  );
}
