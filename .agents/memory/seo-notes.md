---
name: SEO middleware notes
description: How server/seo.ts static/dynamic lookup is structured; pre-existing TS errors
---

**Rule:** Static SEO map `STATIC_SEO` is checked at TWO points: step 2 (early, before DB) and step 5 (fallback). Both check `!seoData` so no double-apply.

**Why:** Step 2 was added to catch `/service/umrah`, `/service/hajj`, `/service/water` before the DB lookup. Step 5 is the original fallback.

**Routes covered:** `/service/umrah`, `/service/hajj`, `/service/orphan`, `/service/families`, `/service/water` — all added to STATIC_SEO.

**Rule:** Keep Arabic SEO content factual and useful; do not add unsupported rank claims or repetitive keyword lists.

**Why:** Search snippets and structured FAQ content should describe verified services and locations rather than imply an unverified ranking.

**How to apply:** Use natural service terms in titles and descriptions, and use the site's current canonical base URL in metadata and structured data.

**Pre-existing TS errors (safe to ignore):** Profile.tsx `dir` prop, routes.ts ObjectId overload, index.ts duplicate key — all existed before; dev server uses esbuild and ignores them.
