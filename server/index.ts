import express, { type Request, Response, NextFunction } from "express";
import path from "path";
import { registerRoutes } from "./routes";
import { enforceCredentialUpdate } from "./core/credentialUpdate";
import { serveStatic } from "./static";
import { createServer } from "http";
import { connectToMongo } from "./db";
import { connectMongoose } from "./core/database";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { generalLimiter, authLimiter } from "./core/rateLimiter";
import session from "express-session";
import passport from "passport";
import _MongoStore from "connect-mongo";
import {
  noSqlSanitizer,
  requestId,
  additionalSecurityHeaders,
  enforceHttps,
  privatePageNoIndex,
  auditLogger,
  sanitizeErrors,
} from "./core/securityMiddleware";
const MongoStore = (_MongoStore as any).default ?? _MongoStore;

// Module routes
import authRoutes from "./modules/auth/auth.routes";
import usersRoutes from "./modules/users/users.routes";
import campaignsRoutes from "./modules/campaigns/campaigns.routes";
import donationsRoutes from "./modules/donations/donations.routes";
import paymentsRoutes from "./modules/payments/payments.routes";
import beneficiariesRoutes from "./modules/beneficiaries/beneficiaries.routes";
import deliveriesRoutes from "./modules/deliveries/deliveries.routes";
import reportsRoutes from "./modules/reports/reports.routes";
import webauthnRoutes from "./modules/webauthn/webauthn.routes";
import recurringRoutes, { processDueRecurring } from "./modules/recurring/recurring.routes";
import notificationsRoutes from "./modules/notifications/notifications.routes";
import aiRoutes from "./modules/ai/ai.routes";
import casesRoutes from "./modules/cases/cases.routes";
import { setupWebSocket } from "./core/websocket";
import { createSEOMiddleware, registerSEORoutes, registerSitemapRoute } from "./seo";
import { db } from "./db";
import { frontendProxy } from "./core/frontendProxy";
import { registerCron } from "./core/cron";
import { initVapid } from "./core/pushNotifications";
import { getPublicBaseUrl } from "./core/publicUrl";

const isVercel = process.env.VERCEL === "1";

// ── Global crash-guards: prevent unhandled errors from killing the server ──────
process.on("uncaughtException", (err) => {
  console.error("[FATAL] uncaughtException — keeping server alive:", err.message, err.stack);
});
process.on("unhandledRejection", (reason) => {
  console.error("[FATAL] unhandledRejection — keeping server alive:", reason);
});

export const app = express();
app.set("trust proxy", 1);
const httpServer = createServer(app);

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

// ── Apple Pay domain verification (must be served before any auth/security middleware) ──
app.use("/.well-known", express.static(path.join(process.cwd(), "client/public/.well-known"), {
  dotfiles: "allow",
  setHeaders: (res, filePath) => {
    if (filePath.endsWith("assetlinks.json")) {
      res.setHeader("Content-Type", "application/json");
    } else {
      res.setHeader("Content-Type", "text/plain");
    }
  },
}));

// ── Digital Asset Links (Google Play Store TWA verification) ──────────────────
app.get("/.well-known/assetlinks.json", (_req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.sendFile(path.join(process.cwd(), "client/public/.well-known/assetlinks.json"));
});
// Explicit routes for both filename variants Apple may request
app.get("/.well-known/apple-developer-merchantid-domain-association", (_req, res) => {
  res.setHeader("Content-Type", "text/plain");
  res.sendFile(path.join(process.cwd(), "client/public/.well-known/apple-developer-merchantid-domain-association"));
});
app.get("/.well-known/apple-developer-merchantid-domain-association.txt", (_req, res) => {
  res.setHeader("Content-Type", "text/plain");
  res.sendFile(path.join(process.cwd(), "client/public/.well-known/apple-developer-merchantid-domain-association.txt"));
});

// ── Favicon & PWA icons (explicit routes to guarantee correct Content-Type) ───
app.get("/favicon.ico", (_req, res) => {
  res.setHeader("Content-Type", "image/x-icon");
  res.setHeader("Cache-Control", "public, max-age=604800");
  res.sendFile(path.join(process.cwd(), "client/public/favicon.ico"));
});
app.get("/favicon.png", (_req, res) => {
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=604800");
  res.sendFile(path.join(process.cwd(), "client/public/favicon.png"));
});
app.get("/favicon-64.png", (_req, res) => {
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=604800");
  res.sendFile(path.join(process.cwd(), "client/public/favicon-64.png"));
});
app.get("/favicon-32.png", (_req, res) => {
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=604800");
  res.sendFile(path.join(process.cwd(), "client/public/favicon-32.png"));
});
app.get("/favicon-16.png", (_req, res) => {
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=604800");
  res.sendFile(path.join(process.cwd(), "client/public/favicon-16.png"));
});
// Explicit routes for all PWA icons — ensures Content-Type is always image/png
const PWA_ICON_SIZES = [72, 96, 128, 144, 152, 192, 384, 512];
for (const size of PWA_ICON_SIZES) {
  app.get(`/images/icon-${size}.png`, (_req, res) => {
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=604800");
    res.sendFile(path.join(process.cwd(), `client/public/images/icon-${size}.png`));
  });
}
// Explicit routes for PWA screenshots — ensures Content-Type is image/jpeg
app.get("/images/screenshot-wide.jpg", (_req, res) => {
  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.sendFile(path.join(process.cwd(), "client/public/images/screenshot-wide.jpg"));
});
app.get("/images/screenshot-narrow.jpg", (_req, res) => {
  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.sendFile(path.join(process.cwd(), "client/public/images/screenshot-narrow.jpg"));
});

// ── PCI DSS Security hardening ────────────────────────────────────────────────
app.use(enforceHttps);
app.use(privatePageNoIndex);
app.use(requestId);
app.use(additionalSecurityHeaders);
app.use(noSqlSanitizer);

// Security
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https:"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https:"],
        imgSrc: ["'self'", "data:", "https:", "blob:"],
        fontSrc: ["'self'", "https:", "data:"],
        // media-src: allow HTTPS + blob for video/audio (critical for Safari/WebView)
        mediaSrc: ["'self'", "https:", "blob:", "data:"],
        // connectSrc: include wss: always (needed by WebSocket in any env/WebView)
        connectSrc: ["'self'", "https:", "ws:", "wss:"],
        // worker-src: allow service-workers + blob workers
        workerSrc: ["'self'", "blob:"],
        frameSrc: ["'self'", "https://payment.alrajhibank.com.sa", "https://digitalpayments.alrajhibank.com.sa", "https://accounts.google.com"],
        formAction: ["'self'", "https://securepayments.alrajhibank.com.sa", "https://digitalpayments.alrajhibank.com.sa", "https:"],
        frameAncestors: ["*"], // Allow embedding in any iframe (Snapchat / WhatsApp WebView)
      },
    },
    crossOriginEmbedderPolicy: false,
    frameguard: false, // X-Frame-Options removed — frameAncestors in CSP handles embedding
  })
);

// Cookie parser for JWT
app.use(cookieParser());

// Rate limiting on API routes (PCI DSS 6.4: brute-force protection)
app.use("/api", generalLimiter);
app.use("/api", auditLogger);
// Strict rate limit on all auth paths
app.use("/api/auth", authLimiter);
app.use("/api/v2/auth", authLimiter);

app.use(
  express.json({
    limit: "10mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: true, limit: "10mb" }));

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      // Response bodies can contain credentials and personal information.
      log(`${req.method} ${path} ${res.statusCode} in ${duration}ms`);
    }
  });

  next();
});

// ── Track DB readiness so routes can guard against pre-init requests ──────────
let _dbReady = false;
app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: _dbReady ? "ok" : "starting", ts: Date.now() });
});

app.get("/api/runtime", (_req, res) => {
  res.json({
    websocket: !isVercel,
    maxUploadBytes: isVercel ? 4 * 1024 * 1024 : null,
  });
});

export async function initializeApplication() {
  const port = parseInt(process.env.PORT || "5000", 10);

  // =====================
  // Session + Passport (must be before ALL routes so req.isAuthenticated() works everywhere)
  // =====================
  // [PCI DSS 8.2.4] Session secret must be set via environment — never fall back to a weak default
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret || sessionSecret.length < 32) {
    console.error("[SECURITY] SESSION_SECRET is missing or too short (<32 chars). Set it in environment variables.");
    if (process.env.NODE_ENV === "production") {
      process.exit(1); // Refuse to start in production without a proper secret
    }
  }

  app.use(
    session({
      secret: sessionSecret || "dev_only_fallback_set_SESSION_SECRET_in_prod",
      resave: false,
      saveUninitialized: false,
      rolling: true,                // Reset cookie maxAge on every request — session never expires while active
      name: "twq.sid",
      cookie: {
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days rolling — customer is never logged out mid-journey
        secure: process.env.NODE_ENV === "production",
        httpOnly: true,
        sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
      },
      store: MongoStore.create({
        mongoUrl: process.env.MONGODB_URI,
        collectionName: "sessions",
        ttl: 30 * 24 * 60 * 60,    // 30 days — match cookie maxAge
        autoRemove: "native",
        touchAfter: 24 * 60 * 60,  // Re-save once per day max (rolling resets timer)
      }),
    })
  );
  app.use(passport.initialize());
  app.use(passport.session());
  app.use(enforceCredentialUpdate);

  // =====================
  // SEO middleware (bot detection for social media sharing)
  // =====================
  app.use(createSEOMiddleware(db));

  // =====================
  // New Module Routes (prefixed to avoid conflicts with legacy Passport auth routes)
  // =====================
  app.use("/api/v2/auth", authRoutes);
  app.use("/api/users", usersRoutes);
  app.use("/api/campaigns", campaignsRoutes);
  app.use("/api/donations", donationsRoutes);
  app.use("/api/payments", paymentsRoutes);
  app.use("/api/beneficiaries", beneficiariesRoutes);
  app.use("/api/deliveries", deliveriesRoutes);
  app.use("/api/reports", reportsRoutes);
  app.use("/api/auth/webauthn", webauthnRoutes);
  app.use("/api/recurring", recurringRoutes);
  app.use("/api/notifications", notificationsRoutes);
  app.use("/api/ai", aiRoutes);
  app.use("/api", casesRoutes);

  // Setup WebSocket
  if (!isVercel) setupWebSocket(httpServer);

  // ── Connect to MongoDB (required for routes below) ─────────────────────────
  await connectToMongo();
  await connectMongoose();
  await initVapid();
  _dbReady = true;

  // =====================
  // Legacy Routes (CMS, HR, Admin, etc.)
  // =====================
  await registerRoutes(httpServer, app);
  registerSEORoutes(app, db);
  registerSitemapRoute(app, db);

  registerCron(app, "recurring", runRecurringScheduler);
  registerCron(app, "expire-payments", expireStalePendingPayments);
  registerCron(app, "recover-payments", autoRecoverPendingRajhi);

  if (isVercel) {
    app.use(frontendProxy);
  } else if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // [PCI DSS 6.2.4] Sanitized error handler — never expose stack traces or internals
  app.use((error: any, _req: Request, res: Response, next: NextFunction) => {
    if (error?.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ message: "File exceeds this deployment's upload size limit" });
      return;
    }
    next(error);
  });
  app.use(sanitizeErrors);

  // ── Start listening — after ALL middleware & routes are registered ─────────
  // keepAliveTimeout/headersTimeout MUST be set before listen().
  // Render recommends ≥120s; headersTimeout MUST be > keepAliveTimeout.
  httpServer.keepAliveTimeout = 120_000;
  httpServer.headersTimeout  = 121_000;
  if (!isVercel) {
    httpServer.listen({ port, host: "0.0.0.0", reusePort: true }, () => {
      log(`serving on port ${port}`);
    });
  }

  // ── Recurring Donations Scheduler ─────────────────────────────────────────
  // Runs every hour: generates Al Rajhi payment links for due recurring donations
  // and emails them automatically to donors.
  const RECURRING_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
  async function runRecurringScheduler() {
    try {
      const { processed, errors } = await processDueRecurring();
      if (processed > 0 || errors > 0) {
        log(`[Recurring Scheduler] processed=${processed} errors=${errors}`);
      }
      if (errors) throw new Error("Some recurring donations could not be processed");
      return { processed, errors };
    } catch (err: any) {
      console.error("[Recurring Scheduler] unexpected error:", err.message);
      throw err;
    }
  }
  // Run once on startup (catches any missed charges), then every hour
  if (!isVercel) {
    const run = () => { void runRecurringScheduler().catch(() => {}); };
    setTimeout(run, 30_000);
    setInterval(run, RECURRING_INTERVAL_MS);
  }

  // ── Expire stale pending payments after 3 hours ──────────────────────────
  // IMPORTANT: We ONLY auto-expire donations where the donor never reached Al Rajhi's
  // payment page (rajhiRef is absent/null/empty). If rajhiRef IS set, the donor was
  // redirected to the gateway and money may have been captured — we NEVER auto-fail
  // those. Admins can recover them via the batch-recovery tool.
  async function expireStalePendingPayments() {
    try {
      const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000);
      const result = await db.collection("donations").updateMany(
        {
          status: "pending",
          paymentMethod: { $in: ["online", "rajhi"] },
          createdAt: { $lt: threeHoursAgo },
          // Only expire donations that never reached the gateway (no PaymentID stored).
          // If rajhiRef exists & is non-empty, the user reached Al Rajhi's payment page
          // and may have paid — leave those for manual/admin recovery.
          $or: [
            { paymentMethod: "online" },
            { rajhiRef: { $exists: false } },
            { rajhiRef: null },
            { rajhiRef: "" },
          ],
        },
        { $set: { status: "failed", expiredAt: new Date() } }
      );
      if (result.modifiedCount > 0) {
        log(`[Payment Expiry] Expired ${result.modifiedCount} stale pending donations (no gateway reach)`);
      }
    } catch (err: any) {
      console.error("[Payment Expiry] Error:", err.message);
      throw err;
    }
  }
  // Run once 5 minutes after startup, then every 30 minutes
  if (!isVercel) {
    const run = () => { void expireStalePendingPayments().catch(() => {}); };
    setTimeout(run, 5 * 60 * 1000);
    setInterval(run, 30 * 60 * 1000);
  }
  // ──────────────────────────────────────────────────────────────────────────

  // ── Auto-recovery: inquiry on stuck pending Rajhi donations ──────────────
  // If Al Rajhi's callback never arrived (network issue, wrong IP whitelist, etc.),
  // this cron queries the gateway directly for every pending Rajhi donation
  // older than 8 minutes and auto-confirms it if payment was captured.
  // This means no donation can stay stuck in PENDING forever — they self-recover.
  async function autoRecoverPendingRajhi() {
    try {
      const s = await db.collection("settings").findOne({}) as any;
      const { inquireRajhiPayment, resolveRajhiPaymentCredentials } = await import("./rajhi");
      const credentialResolution = resolveRajhiPaymentCredentials(s);
      if (!credentialResolution.configured || !credentialResolution.credentials) return;
      const { tranportalId: tId, tranportalPassword: tPwd, resourceKey: rKey } =
        credentialResolution.credentials;

      const eightMinutesAgo = new Date(Date.now() - 8 * 60 * 1000);
      const stuckDonations = await db.collection("donations").find({
        status: "pending",
        paymentMethod: "rajhi",
        rajhiRef: { $exists: true, $nin: [null, ""] },
        createdAt: { $lt: eightMinutesAgo },
      }).limit(20).toArray();

      if (stuckDonations.length === 0) return;
      log(`[Auto-Recovery] Checking ${stuckDonations.length} stuck Rajhi donations...`);

      const { updateDonationStatus } = await import("./modules/donations/donations.service");
      const baseUrl = getPublicBaseUrl(process.env.BASE_URL);
      const cbUrl = `${baseUrl}/api/donations/rajhi-callback`;

      for (const donation of stuckDonations) {
        try {
          const result = await inquireRajhiPayment({
            tranportalId: tId,
            tranportalPassword: tPwd,
            resourceKey: rKey,
            orderId: donation._id.toString(),
            paymentId: donation.rajhiRef && donation.rajhiRef !== donation._id.toString()
              ? donation.rajhiRef : undefined,
            errorUrl: cbUrl,
            responseUrl: cbUrl,
          });
          if (result.successful) {
            await updateDonationStatus({ _id: donation._id.toString() }, "confirmed");
            log(`[Auto-Recovery] ✅ Recovered donation ${donation._id} — inquiry confirmed capture`);
          }
        } catch (e: any) {
          console.error(`[Auto-Recovery] Inquiry failed for ${donation._id}:`, e.message);
        }
      }
    } catch (err: any) {
      console.error("[Auto-Recovery] Cron error:", err.message);
      throw err;
    }
  }
  // Run first time 2 minutes after startup, then every 10 minutes
  if (!isVercel) {
    const run = () => { void autoRecoverPendingRajhi().catch(() => {}); };
    setTimeout(run, 2 * 60 * 1000);
    setInterval(run, 10 * 60 * 1000);
  }
  // ──────────────────────────────────────────────────────────────────────────
}

if (!isVercel) {
  initializeApplication().catch(() => {
    console.error("[Startup] Application initialization failed");
    process.exit(1);
  });
}
