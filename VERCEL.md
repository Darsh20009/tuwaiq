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
| `APP_URL`, `BASE_URL` | Canonical public domain for links, SEO and callbacks: `https://tuwaiq.tuwaiqassociation.sa`. The apex and `www` alias redirect to this subdomain. |
| `WHATSAPP_SEND_ENABLED` | Set to `true` in Production only after the Render WhatsApp worker is deployed and uses the same production MongoDB. Required for WhatsApp OTP and the admin QR page; keep unset in Preview and development. |
| `RAJHI_ENVIRONMENT` | Optional gateway environment: `live` (default) or `test`. Use `test` only with the bank's test credentials and a reachable, non-production callback deployment. |
| `RAJHI_TRANPORTAL_ID`, `RAJHI_TRANPORTAL_PASSWORD`, `RAJHI_RESOURCE_KEY` | Complete Al Rajhi credential set for the selected environment. In Vercel, this set takes priority over values saved in admin settings. |
| `RAJHI_TEST_TRANPORTAL_ID`, `RAJHI_TEST_TRANPORTAL_PASSWORD`, `RAJHI_TEST_RESOURCE_KEY` | Test-only credential names for non-production runtimes. Never put live credentials in Replit or preview environments. |
| `CRON_SECRET` | Strong secret used to authorize scheduled requests with `Authorization: Bearer …`. |
| `ENABLE_PAYMENT_JOBS` | Set to `true` **only** in Production after deliberately configuring and testing the payment and email services. Otherwise scheduled requests return 503 without processing donations. |

Configure the app's existing email transport, OAuth, payment gateway and Web
Push credentials only for the services you intend to use. Keep them in Vercel's
secret environment settings, not source code. Before publishing the domain
change, register `https://tuwaiq.tuwaiqassociation.sa/api/auth/google/callback`
with Google and `https://tuwaiq.tuwaiqassociation.sa/api/auth/apple/callback`
with Apple, and update the payment provider callback to
`https://tuwaiq.tuwaiqassociation.sa/api/donations/rajhi-callback`. Use the
same canonical host for `BASE_URL` and `APP_URL`. Test login callbacks and the
payment provider's test mode before switching production traffic. MongoDB must allow connections
from the Vercel environment. Payment providers may require approved outbound IPs.

## Preserving visual-editor changes

The visual editor saves page content and site settings in MongoDB; edits remain
local in the editor until you press **Save changes**. A code deployment does not
overwrite those database records. Keep the same production `MONGODB_URI` across
deployments. If the new deployment points to a different database, the site can
appear to have reverted to its defaults.

For Rajhi payments, configure all three `RAJHI_*` variables together. If any of
them is set, the app uses the environment set exclusively and reports missing
fields instead of mixing it with admin-database credentials. Admin settings are
used only when none of the Rajhi environment variables is set.

The live payment initiation endpoint is
`https://digitalpayments.alrajhibank.com.sa/pg/payment/hosted.htm?param=paymentInit`.
Action 8 inquiries use
`https://digitalpayments.alrajhibank.com.sa/pg/payment/tranportal.htm`.

Do not use live gateway/email credentials to test Preview deployments. The
Replit development preview is private and must not be used for a real payment
or as a bank callback URL. Use the canonical subdomain for production
callbacks; for a test deployment, use a publicly reachable callback on that
test deployment and keep it separate from the production database.

## Scheduled jobs

The confirmed setup uses an **external scheduler**, not Vercel Cron Jobs.
There is intentionally no top-level `crons` entry in `vercel.json`.
Configure your scheduler to send HTTPS **GET** requests to the production
domain at the existing job frequencies:

| Endpoint | UTC cron expression | Frequency |
| --- | --- | --- |
| `/api/cron/recurring` | `0 * * * *` | Hourly |
| `/api/cron/expire-payments` | `*/30 * * * *` | Every 30 minutes |
| `/api/cron/recover-payments` | `*/10 * * * *` | Every 10 minutes |

For each request, configure this header in the scheduler's **secret settings**:

```text
Authorization: Bearer <CRON_SECRET>
```

`<CRON_SECRET>` is a placeholder for the same secret configured in Vercel.
Never place the actual value in a URL, source code, or chat. For example, the
recurring job's target URL is `https://<your-production-domain>/api/cron/recurring`;
replace the example domain only after your deployment URL is known.

Set the scheduler timeout to at least 300 seconds if supported. Monitor
failures rather than rapidly retrying payment operations. A successful response
has `ok: true`, or `skipped: true` when another invocation already owns the lock.
An unauthorized request returns 401. Missing `CRON_SECRET` or disabled payment
jobs returns 503, intentionally without processing donations.

The scheduler must be able to reach your production deployment. If Vercel
Deployment Protection is enabled, configure the scheduler's supported
protection-bypass mechanism separately; the app's bearer token alone does not
bypass Vercel's outer protection.

This avoids requiring Vercel Pro's frequent built-in cron support; it does not
remove Vercel Functions limits or the external scheduler's own limits.

The endpoints check `CRON_SECRET` and activation before doing work, and use
MongoDB locks to prevent overlapping scheduled invocations. The function's
maximum execution time is 300 seconds; locks expire after 360 seconds if an
instance terminates. This does not turn multi-step external gateway/email
operations into atomic transactions. Monitor errors and test provider
idempotency before processing real donations at scale.

Point the external scheduler at Production only, not Preview deployments.
`vercel dev` does not execute live payment jobs automatically. No external
scheduler account or jobs have been created by these repository changes.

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
- The public `/api/settings` endpoint now returns only an allowlist of public
  fields; full settings require the protected admin endpoint. Verify this again
  after deploying, and keep all provider secrets in protected settings.
- Verify sign-in, role-restricted screens, payment callbacks and email with
  test accounts/providers before enabling production payment jobs.

## Dependency download failures

If a build reports `ENOTFOUND package-firewall.replit.internal`, a lockfile
contains registry URLs that are only accessible inside Replit. Both the root
and sandbox lockfiles must use portable npm tarball URLs for external builds.
Normalize only the registry URL prefix to `https://registry.npmjs.org/`,
preserving each package's version and integrity hash. Do not disable the
development package firewall or delete the lockfiles.

The `deployment lockfiles` regression test checks both files for internal-only
hosts. After pushing the fix, start a new Vercel build from the updated commit;
do not retry an older deployment's source snapshot.

If the error persists while this check passes, verify that Vercel is building
the expected Git commit and that `NPM_CONFIG_REGISTRY` is not set to a
Replit-only registry. Unset that override or set it to
`https://registry.npmjs.org/` in the Vercel project settings.

References:
- https://vercel.com/docs/services
- https://vercel.com/docs/services/bindings
- https://vercel.com/docs/frameworks/backend/express
- https://vercel.com/docs/cron-jobs/usage-and-pricing
