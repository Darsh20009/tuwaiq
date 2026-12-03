---
name: Verifying Vercel services
description: Why independent builds do not establish that the multi-service deployment works
---

Verify this app's Vercel setup through the local multi-service router, not just the individual build commands.

**Why:** Independent builds succeeded while the local service orchestrator still failed on development startup and environment assumptions. Only routed requests confirmed that the runtime binding and API/frontend path handling worked together.

**How to apply:** Use `vercel dev --local` with non-production service credentials, then check routed health, HTML delivery through the binding, bot SEO, and isolation of the internal sandbox. Do not infer cloud packaging or provider-callback success from this local check.
