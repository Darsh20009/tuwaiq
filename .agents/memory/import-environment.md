---
name: Safe imported-project setup
description: Development database safety and dependency firewall behavior during import setup
---

Use a dedicated development MongoDB database when running this imported app in preview.

**Why:** The user requested running the existing app, not operating live donations. Existing startup jobs can update donation statuses and process recurring payments.

**How to apply:** Warn before requesting the database connection; do not connect a live database or enable live gateway/email credentials just to verify setup.

Dependency installation can fail on multiple independently blocked versions from the imported lockfile.

**Why:** Fixing the first reported blocked dependency exposed additional blocked downloads.

**How to apply:** Inspect all HTTP 403 package-download entries in the install log, update within compatible major versions where possible, and never bypass the package firewall.
