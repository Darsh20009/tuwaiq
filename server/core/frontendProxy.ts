import type { RequestHandler } from "express";

/**
 * Runs in the API function, not in edge middleware or the browser.
 * Vercel injects FRONTEND_URL through the api -> app service binding.
 */
export const frontendProxy: RequestHandler = async (req, res, next) => {
  if (req.path === "/__mockup" || req.path.startsWith("/__mockup/")) {
    res.status(404).json({ message: "Not found" });
    return;
  }
  if (req.path === "/api" || req.path.startsWith("/api/")) {
    res.status(404).json({ message: "API route not found" });
    return;
  }
  if (req.path === "/ws") {
    res.status(426).json({ message: "Use notification polling on this deployment" });
    return;
  }
  if (!["GET", "HEAD"].includes(req.method)) {
    res.status(405).end();
    return;
  }
  try {
    const binding = process.env.FRONTEND_URL;
    if (!binding) throw new Error("FRONTEND_URL service binding is missing");
    // Never resolve an untrusted //host path against the binding.
    const url = new URL(binding);
    const requestUrl = new URL(req.originalUrl, "http://request.invalid");
    url.pathname = requestUrl.pathname;
    url.search = requestUrl.search;
    const upstream = await fetch(url, {
      method: req.method,
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
    res.status(upstream.status);
    for (const header of ["content-type", "cache-control", "etag", "last-modified"]) {
      const value = upstream.headers.get(header);
      if (value) res.setHeader(header, value);
    }
    if (upstream.headers.get("content-type")?.includes("text/html")) {
      res.setHeader("Cache-Control", "private, no-store");
    }
    const location = upstream.headers.get("location");
    if (location) {
      const target = new URL(location, url);
      res.setHeader("Location", target.pathname + target.search + target.hash);
    }
    // The same page can return bot-specific SEO HTML from the middleware.
    res.vary("User-Agent");
    res.end(req.method === "HEAD" ? undefined : Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    next(error);
  }
};
