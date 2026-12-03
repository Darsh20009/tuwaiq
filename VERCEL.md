# Vercel Services deployment

This repository supports Vercel Services without replacing the existing Replit
workflow. No cloud deployment has been performed by the setup scripts.

## Services and routing

- **app**: builds the Vite frontend to `dist/public`.
- **api**: the Express function at `server/vercel.ts`. It handles `/api/*`,
  `/uploads/*`, sitemap/SEO, and page requests. It does not open a listening
  socket or start interval jobs in Vercel.
- **mockup-sandbox**: builds independently and has **no public rewrite**.
  Requests to `/__mockup` and `/__mockup/*` return 404 through the API.
- Assets under `/assets/*`, `/images/*`, and `/.well-known/*` go directly to
  `app`. Other requests enter `api`. After backend/SEO handling, ordinary page
  requests fetch their frontend response through the private `api → app`
  binding.

Vercel injects **FRONTEND_URL** into the **api** function at runtime. Do not set
this variable manually, expose it as a `VITE_*` variable, or use it during
builds. The static frontend continues to call same-origin `/api/*` URLs.
There are no calls to the mockup sandbox and no bindings to it.

HTML responses handled by the API are not shared-cacheable, to avoid caching
a bot's SEO response as an ordinary visitor's page.

## Vercel environment settings

Set these directly in the Vercel project's environment settings for each target
environment. Replit Secrets are not automatically copied to Vercel.

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Existing MongoDB connection; use a dedicated development database for Preview deployments. |
| `SESSION_SECRET` | Strong session signing secret, at least 32 characters. |
| `JWT_SECRET` | Required for the existing token-based authentication and privileged recurring-donation processing endpoint. |
| `APP_URL`, `BASE_URL` | Actual public Vercel/custom domain for links, SEO and callbacks. Do not leave these pointing at an unrelated deployment. |
| `CRON_SECRET` | Strong secret used to authorize scheduled requests with `Authorization: Bearer …`. |
| `ENABLE_PAYMENT_JOBS` | Set to `true` **only** in Production after deliberately configuring and testing the payment and email services. Otherwise scheduled requests return 503 without processing donations. |

Configure the app's existing email transport, OAuth, payment gateway and Web
Push credentials only for the services you intend to use. Keep them in Vercel's
secret environment settings, not source code. Register the new public callback
URLs with the corresponding providers. MongoDB must allow connections from the
Vercel environment. Payment providers may require approved outbound IPs.

Do not use live gateway/email credentials to test Preview deployments.

## Scheduled jobs

The top-level `crons` use the existing job frequencies:

| Endpoint | UTC schedule |
| --- | --- |
| `/api/cron/recurring` | Hourly |
| `/api/cron/expire-payments` | Every 30 minutes |
| `/api/cron/recover-payments` | Every 10 minutes |

These frequencies require **Vercel Pro or Enterprise**. Vercel Hobby permits
only daily cron execution and rejects these expressions at deployment. If
using Hobby, remove `crons` and configure an external scheduler to call the
same authenticated endpoints at these frequencies; do not silently change
donation maintenance to a daily schedule.

The endpoints check `CRON_SECRET` and activation before doing work, and use
MongoDB locks to prevent overlapping scheduled invocations. The function's
maximum execution time is 300 seconds; locks expire after 360 seconds if an
instance terminates. This does not turn multi-step external gateway/email
operations into atomic transactions. Monitor errors and test provider
idempotency before processing real donations at scale.

Cron jobs run against Production deployments. `vercel dev` does not execute
live payment jobs automatically.

## Notifications

Vercel Functions do not act as this application's persistent WebSocket server.
`/api/runtime` tells the client to poll persisted notifications every 15
seconds on Vercel. Web Push remains available when configured. The existing
Replit server keeps its WebSocket behavior.

## Upload persistence and limits

New uploads use **GridFS in the existing MongoDB database**, not Vercel's
ephemeral filesystem. Existing MongoDB-backed `/api/upload` URLs keep working.
No database provider has been replaced.

**Vercel uploads through this API are limited to 4 MB per file**, with the
whole multipart request still subject to Vercel's default 4.5 MB request limit.
Large videos and APK/IPA installers need a separate direct-to-object-storage
upload solution before those large-file workflows can work on Vercel. The app
installer admin screen displays this restriction and rejects oversized files
before submitting them. The normal Replit runtime retains its larger limits.

Existing files on disk are **not** automatically copied or deleted.
To preserve existing `/uploads/*` and `/uploads/cases/*` links, run the following
with `MONGODB_URI` securely configured for the intended target database:

```sh
npm run migrate:uploads              # Lists what would be copied; no writes
npm run migrate:uploads -- --apply   # Explicitly copies files to MongoDB
```

The copy is repeatable and leaves the original files unchanged. Vercel excludes
the old local upload directories from deployment; migrate the needed files
before switching production traffic.

## Local verification

```sh
npm ci
npm --prefix artifacts/mockup-sandbox ci
npm run build
npm run build:api
npm --prefix artifacts/mockup-sandbox run build
npm run test:vercel
RUN_UPLOAD_STORAGE_TESTS=true npm run test:vercel
npx vercel dev --local
```

The optional upload integration test writes a temporary, uniquely named GridFS
test file, verifies that another reader can fetch it, and removes it. It does
not create donations or call payment/email providers.

`vercel dev --local` runs all three services and injects the frontend binding
without requiring a Vercel account. Service-root builds alone do not validate
cross-service routing.

Checked locally: all three builds, routed health/runtime responses, private
sandbox 404, unauthenticated login API rejection, bot SEO, bound frontend
delivery, cron authorization/locking, and persistent-upload read/delete.
Signed-in screens, provider callbacks, live payments and actual Vercel cloud
packaging have **not** been verified. The repository also retains pre-existing
TypeScript errors in `Profile.tsx` and legacy routes; they are not introduced
by the deployment adapter.

## Before going live

- Confirm the service names, public routing and binding in `vercel.json`.
- Configure Vercel environment variables and scheduler support.
- Migrate any existing local uploads you need to retain.
- Address the existing public `/api/settings` response exposing private settings
  before publishing. The adapter no longer logs API response bodies, but this
  is not a full security remediation or audit.
- Verify sign-in, role-restricted screens, payment callbacks and email with
  test accounts/providers before enabling production payment jobs.

References:
- https://vercel.com/docs/services
- https://vercel.com/docs/services/bindings
- https://vercel.com/docs/frameworks/backend/express
- https://vercel.com/docs/cron-jobs/usage-and-pricing
