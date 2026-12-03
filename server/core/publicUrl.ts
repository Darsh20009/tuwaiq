const DEFAULT_PUBLIC_URL = "https://www.tuwaiqassociation.sa";
const SITE_HOSTS = new Set(["tuwaiqassociation.sa", "www.tuwaiqassociation.sa"]);

/**
 * Returns a clean public origin and keeps this site's callbacks on its
 * canonical www hostname. Vercel redirects the apex domain to www.
 */
export function getPublicBaseUrl(candidate?: string): string {
  const value = candidate || process.env.BASE_URL || process.env.APP_URL || DEFAULT_PUBLIC_URL;

  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return DEFAULT_PUBLIC_URL;
    if (SITE_HOSTS.has(url.hostname.toLowerCase())) {
      url.hostname = "www.tuwaiqassociation.sa";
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
