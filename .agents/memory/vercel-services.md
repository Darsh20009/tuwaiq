---
name: Verifying Vercel services
description: Why independent builds do not establish that the multi-service deployment works
---

Verify this app's Vercel setup through the local multi-service router, not just the individual build commands.

**Why:** Independent builds succeeded while the local service orchestrator still failed on development startup and environment assumptions. Only routed requests confirmed that the runtime binding and API/frontend path handling worked together.

**How to apply:** Use `vercel dev --local` with non-production service credentials, then check routed health, HTML delivery through the binding, bot SEO, and isolation of the internal sandbox. Do not infer cloud packaging or provider-callback success from this local check.

Use an external scheduler for this app's Vercel payment-maintenance endpoints.

**Why:** The user explicitly chose external scheduling when confirming the service names, public routes, and runtime binding.

**How to apply:** Keep Vercel's top-level cron configuration absent unless the scheduling decision is changed. Preserve the authenticated job endpoints and document the external scheduler's required frequencies and secret header.

Keep this site's canonical public URL on `https://tuwaiq.tuwaiqassociation.sa`; the user selected this HTTPS subdomain as the primary domain.

**Why:** The user selected the subdomain for the domain/SEO migration, and it currently resolves over HTTPS. The old apex and `www` hosts still serve the existing site and must converge on the selected subdomain.

**How to apply:** Use the subdomain for `APP_URL`, `BASE_URL`, Google/Apple callback registrations, and payment callbacks. Update provider callback registrations before publishing redirects, then test login and payment callbacks to avoid breaking existing integrations.

Keep dependency download URLs portable when publishing outside Replit.

**Why:** Package operations in this environment can persist private registry URLs into lockfiles. An actual Vercel build could not resolve that internal host even though dependency installation and all builds worked inside Replit.

**How to apply:** After package changes, check both service lockfiles before pushing. Normalize internal registry prefixes to public npm tarball URLs without changing versions or integrity hashes; keep the development package firewall enabled.
