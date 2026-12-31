export const ADSTERRA_WEBSITE_ID = "6219661";
export const ADSTERRA_ORIGIN = "https://aarems.org";
export const ADSTERRA_POPUNDER_SRC =
  "https://aarems.org/1/49181f211e71a2e20ce75e21c785bdb5";

const AD_EXCLUDED_PREFIXES = [
  "/admin",
  "/maintenance",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/auth",
];

/**
 * Determines whether ads should load for the given request path (with or
 * without query string). Keeps ads off admin, maintenance, and auth pages.
 */
export function shouldLoadAds(pathnameWithQuery: string | null): boolean {
  if (!pathnameWithQuery) return false;
  const pathname = pathnameWithQuery.split("?")[0];
  if (!pathname) return false;
  return !AD_EXCLUDED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}
