export const CANONICAL_PUBLIC_URL = "https://tuwaiq.tuwaiqassociation.sa";
const DEFAULT_PUBLIC_URL = CANONICAL_PUBLIC_URL;
const CANONICAL_PUBLIC_HOST = new URL(CANONICAL_PUBLIC_URL).hostname;
const SITE_HOSTS = new Set([
  "tuwaiqassociation.sa",
  "www.tuwaiqassociation.sa",
  CANONICAL_PUBLIC_HOST,
]);

/**
 * Returns a clean public origin and normalizes all production aliases to the
 * selected canonical subdomain.
 */
export function getPublicBaseUrl(candidate?: string): string {
  const value = candidate || process.env.BASE_URL || process.env.APP_URL || DEFAULT_PUBLIC_URL;

  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return DEFAULT_PUBLIC_URL;
    if (SITE_HOSTS.has(url.hostname.toLowerCase())) {
      url.hostname = CANONICAL_PUBLIC_HOST;
      url.protocol = "https:";
    }
    url.pathname = "";
    url.search = "";
    url.hash = "";
    return url.origin;
  } catch {
    return DEFAULT_PUBLIC_URL;
  }
}
