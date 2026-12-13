import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import express from "express";
import multer from "multer";
import { frontendProxy } from "../server/core/frontendProxy";
import { registerCron } from "../server/core/cron";
import { db, connectToMongo } from "../server/db";
import { enforceHttps } from "../server/core/securityMiddleware";
import { getPublicBaseUrl } from "../server/core/publicUrl";
import { pickPublicSettings } from "../server/core/publicSettings";
import { calculateDonationTotals } from "../shared/donation-totals";
import { DonationModel } from "../server/models/Donation.model";
import { updateDonationStatus } from "../server/modules/donations/donations.service";
import {
  aesEncryptVariant,
  getRajhiGatewayEndpoints,
  initiateRajhiPayment,
  inquireRajhiPayment,
  RajhiGatewayResponseError,
  RajhiTransportError,
  resolveRajhiCredentials,
  resolveRajhiPaymentCredentials,
  verifyRajhiCallback,
} from "../server/rajhi";
import {
  mongoUploadStorage, serveStoredUpload, findStoredUpload, deleteStoredUpload,
} from "../server/core/uploadStorage";

test("donation totals include the historical baseline without inventing a transaction", () => {
  assert.deepEqual(calculateDonationTotals({
    historicalTotal: 3324,
    confirmedTotal: 0,
    confirmedAfterBaseline: 0,
    hasBaselineAt: true,
  }), {
    totalDonations: 3324,
    historicalDonationTotal: 3324,
    donationsSinceBaseline: 0,
    confirmedDonationTotal: 0,
  });

  assert.deepEqual(calculateDonationTotals({
    historicalTotal: 3324,
    confirmedTotal: 900,
    confirmedAfterBaseline: 500,
    hasBaselineAt: true,
  }), {
    totalDonations: 3824,
    historicalDonationTotal: 3324,
    donationsSinceBaseline: 500,
    confirmedDonationTotal: 900,
  });
});

test("donation totals preserve legacy no-baseline-date behavior", () => {
  assert.deepEqual(calculateDonationTotals({
    historicalTotal: 3324,
    confirmedTotal: 4000,
    hasBaselineAt: false,
  }), {
    totalDonations: 4000,
    historicalDonationTotal: 3324,
    donationsSinceBaseline: 676,
    confirmedDonationTotal: 4000,
  });

  assert.equal(calculateDonationTotals({
    historicalTotal: 3324,
    confirmedTotal: "not-a-number",
    hasBaselineAt: false,
  }).totalDonations, 3324);
});

async function withServer(app: express.Express, run: (url: string) => Promise<void>) {
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("canonical subdomain redirects do not create a hostname loop", async () => {
  const oldNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const check = (host: string, proto: string) => {
      let redirect: { status: number; location: string } | undefined;
      let continued = false;
      enforceHttps(
        { headers: { host, "x-forwarded-proto": proto }, url: "/api/health?check=1" } as any,
        { redirect: (status: number, location: string) => { redirect = { status, location }; } } as any,
        () => { continued = true; },
      );
      return { redirect, continued };
    };

    assert.deepEqual(check("tuwaiq.tuwaiqassociation.sa", "https"), { redirect: undefined, continued: true });
    assert.deepEqual(check("tuwaiqassociation.sa", "https"), {
      redirect: { status: 308, location: "https://tuwaiq.tuwaiqassociation.sa/api/health?check=1" },
      continued: false,
    });
    assert.deepEqual(check("www.tuwaiqassociation.sa", "https"), {
      redirect: { status: 308, location: "https://tuwaiq.tuwaiqassociation.sa/api/health?check=1" },
      continued: false,
    });
    assert.deepEqual(check("tuwaiq.tuwaiqassociation.sa", "http"), {
      redirect: { status: 308, location: "https://tuwaiq.tuwaiqassociation.sa/api/health?check=1" },
      continued: false,
    });
  } finally {
    if (oldNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldNodeEnv;
  }
});

test("public base URLs and settings keep canonical hosts and private fields", () => {
  assert.equal(
    getPublicBaseUrl("https://tuwaiqassociation.sa/nested?secret=no"),
    "https://tuwaiq.tuwaiqassociation.sa",
  );
  assert.equal(
    getPublicBaseUrl("https://www.tuwaiqassociation.sa/path"),
    "https://tuwaiq.tuwaiqassociation.sa",
  );
  assert.equal(
    getPublicBaseUrl("https://preview.example.test/path"),
    "https://preview.example.test",
  );

  const publicSettings = pickPublicSettings({
    associationName: "جمعية تجريبية",
    enableRajhiPayment: true,
    facebookPixelId: "public-pixel-id",
    rajhiTranportalPassword: "must-not-leak",
    rajhiResourceKey: "must-not-leak",
    facebookCAPIToken: "must-not-leak",
    vapidPrivateKey: "must-not-leak",
  });
  assert.deepEqual(publicSettings, {
    phone: "053 010 6176",
    whatsapp: "053 010 6176",
    associationName: "جمعية تجريبية",
    enableRajhiPayment: true,
    facebookPixelId: "public-pixel-id",
  });
  assert.equal(JSON.stringify(publicSettings).includes("must-not-leak"), false);
});

test("static SEO metadata and robots point to the canonical subdomain", async () => {
  const html = await readFile(new URL("../client/index.html", import.meta.url), "utf8");
  const robots = await readFile(new URL("../client/public/robots.txt", import.meta.url), "utf8");

  assert.match(html, /<link rel="canonical" href="https:\/\/tuwaiq\.tuwaiqassociation\.sa\/"/);
  assert.match(html, /https:\/\/tuwaiq\.tuwaiqassociation\.sa\/#organization/);
  assert.doesNotMatch(html, /https:\/\/(?:www\.)?tuwaiqassociation\.sa/);
  assert.match(robots, /Sitemap: https:\/\/tuwaiq\.tuwaiqassociation\.sa\/sitemap\.xml/);
  assert.doesNotMatch(robots, /Sitemap: https:\/\/(?:www\.)?tuwaiqassociation\.sa/);
});

test("repeated donation status updates use a single atomic status transition", async () => {
  const originalFindOneAndUpdate = DonationModel.findOneAndUpdate;
  const originalFindOne = DonationModel.findOne;
  let currentStatus = "pending";
  let transitionAttempts = 0;

  (DonationModel as any).findOneAndUpdate = async (filter: any, update: any) => {
    transitionAttempts++;
    assert.deepEqual(filter, { _id: "test-donation-id", status: { $ne: "failed" } });
    if (currentStatus === update.$set.status) return null;
    const before = { _id: "test-donation-id", status: currentStatus };
    currentStatus = update.$set.status;
    return before;
  };
  (DonationModel as any).findOne = async () => ({ _id: "test-donation-id", status: currentStatus });

  try {
    const first = await updateDonationStatus({ _id: "test-donation-id" }, "failed");
    const duplicate = await updateDonationStatus({ _id: "test-donation-id" }, "failed");
    assert.equal(first?.status, "failed");
    assert.equal(duplicate?.status, "failed");
    assert.equal(transitionAttempts, 2);
  } finally {
    (DonationModel as any).findOneAndUpdate = originalFindOneAndUpdate;
    (DonationModel as any).findOne = originalFindOne;
  }
});

test("Rajhi callback requires encrypted provider data and ignores simulation claims", () => {
  const key = "12345678901234567890123456789012";
  const simulated = verifyRajhiCallback(
    { TrxToken: "SIMULATED", Response: "A", OrderID: "test-order-id" },
    key,
  );
  assert.equal(simulated.valid, false);
  assert.equal(simulated.successful, false);

  const trandata = aesEncryptVariant(
    JSON.stringify([{ result: "CAPTURED", trackId: "test-order-id", paymentId: "test-payment-id", amt: "12.00" }]),
    key,
    "aes-256-cbc",
  );
  const verified = verifyRajhiCallback({ trandata }, key);
  assert.equal(verified.valid, true);
  assert.equal(verified.successful, true);
  assert.equal(verified.orderId, "test-order-id");
  assert.equal(verified.amount, 12);
});

test("Rajhi inquiry uses the action 8 tranportal endpoint for each environment", () => {
  assert.deepEqual(getRajhiGatewayEndpoints("live"), {
    hostedUrl: "https://digitalpayments.alrajhibank.com.sa/pg/payment/hosted.htm?param=paymentInit",
    inquiryUrl: "https://digitalpayments.alrajhibank.com.sa/pg/payment/tranportal.htm",
    paymentPageUrl: "https://digitalpayments.alrajhibank.com.sa/pg/paymentpage.htm",
  });
  assert.deepEqual(getRajhiGatewayEndpoints("test"), {
    hostedUrl: "https://securepayments.alrajhibank.com.sa/pg/payment/hosted.htm",
    inquiryUrl: "https://securepayments.alrajhibank.com.sa/pg/payment/tranportal.htm",
    paymentPageUrl: "https://securepayments.alrajhibank.com.sa/pg/paymentpage.htm",
  });
});

test("Rajhi credentials prefer a complete environment set over admin settings", () => {
  const result = resolveRajhiCredentials({
    rajhiTranportalId: "old-admin-id",
    rajhiTranportalPassword: "old-admin-password",
    rajhiResourceKey: "old-admin-resource-key",
  }, {
    RAJHI_TRANPORTAL_ID: "  live-env-id  ",
    RAJHI_TRANPORTAL_PASSWORD: "live-env-password",
    RAJHI_RESOURCE_KEY: "live-env-resource-key",
  });

  assert.equal(result.configured, true);
  assert.equal(result.source, "environment");
  assert.deepEqual(result.credentials, {
    tranportalId: "live-env-id",
    tranportalPassword: "live-env-password",
    resourceKey: "live-env-resource-key",
  });
});

test("partial Rajhi environment settings do not mix with admin credentials", () => {
  const result = resolveRajhiCredentials({
    rajhiTranportalId: "admin-id",
    rajhiTranportalPassword: "admin-password",
    rajhiResourceKey: "admin-resource-key",
  }, {
    RAJHI_TRANPORTAL_ID: "env-id",
    RAJHI_TRANPORTAL_PASSWORD: "",
  });

  assert.equal(result.configured, false);
  assert.equal(result.source, "environment");
  assert.equal(result.credentials, undefined);
  assert.deepEqual(result.missingFields, ["Tranportal password", "resource key"]);
});

test("Rajhi credentials fall back to a complete admin set only when env is empty", () => {
  const result = resolveRajhiCredentials({
    rajhiTranportalId: " admin-id ",
    rajhiTranportalPassword: "admin-password",
    rajhiResourceKey: "admin-resource-key",
  }, {});

  assert.equal(result.configured, true);
  assert.equal(result.source, "admin_settings");
  assert.equal(result.credentials?.tranportalId, "admin-id");
});

test("development payment resolution never uses production Rajhi credentials", () => {
  const liveValues = {
    NODE_ENV: "development",
    RAJHI_TRANPORTAL_ID: "live-id",
    RAJHI_TRANPORTAL_PASSWORD: "live-password",
    RAJHI_RESOURCE_KEY: "live-resource-key",
  };
  const blocked = resolveRajhiPaymentCredentials({
    rajhiTranportalId: "admin-live-id",
    rajhiTranportalPassword: "admin-live-password",
    rajhiResourceKey: "admin-live-key",
  }, liveValues);
  assert.equal(blocked.configured, false);
  assert.equal(blocked.source, "none");

  const testResolution = resolveRajhiPaymentCredentials({}, {
    ...liveValues,
    RAJHI_ENVIRONMENT: "test",
    RAJHI_TEST_TRANPORTAL_ID: "sandbox-id",
    RAJHI_TEST_TRANPORTAL_PASSWORD: "sandbox-password",
    RAJHI_TEST_RESOURCE_KEY: "sandbox-resource-key",
  });
  assert.equal(testResolution.configured, true);
  assert.equal(testResolution.source, "test_environment");
  assert.deepEqual(testResolution.credentials, {
    tranportalId: "sandbox-id",
    tranportalPassword: "sandbox-password",
    resourceKey: "sandbox-resource-key",
  });
});

test("Rajhi admin diagnostic never submits a payment or renders credential values", async () => {
  const source = await readFile(
    new URL("../server/modules/donations/donations.controller.ts", import.meta.url),
    "utf8",
  );
  const start = source.indexOf("export async function rajhiDebug");
  const end = source.indexOf("export async function serveRajhiPaymentPage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const diagnostic = source.slice(start, end);

  assert.doesNotMatch(diagnostic, /\bfetch\s*\(/);
  assert.doesNotMatch(diagnostic, /tranportalPassword|resourceKey/);
  assert.match(diagnostic, /gatewayRequestSent:\s*false/);
});

test("Rajhi action 8 inquiry posts to the live tranportal endpoint without exposing credentials", async () => {
  const originalFetch = globalThis.fetch;
  const originalEnvironment = process.env.RAJHI_ENVIRONMENT;
  delete process.env.RAJHI_ENVIRONMENT;
  let capturedRequest: { url: string; body: string } | undefined;
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    capturedRequest = { url: String(input), body: String(init?.body || "") };
    return new Response(JSON.stringify([{ status: "1", result: "CAPTURED" }]), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const result = await inquireRajhiPayment({
      tranportalId: "test-portal-id",
      tranportalPassword: "test-only-password",
      resourceKey: "12345678901234567890123456789012",
      orderId: "test-order-id",
      errorUrl: "https://tuwaiq.tuwaiqassociation.sa/api/donations/rajhi-callback",
      responseUrl: "https://tuwaiq.tuwaiqassociation.sa/api/donations/rajhi-callback",
    });

    assert.equal(capturedRequest?.url, "https://digitalpayments.alrajhibank.com.sa/pg/payment/tranportal.htm");
    assert.equal(capturedRequest?.body.includes("test-only-password"), false);
    assert.equal(result.queried, true);
    assert.equal(result.successful, true);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEnvironment === undefined) delete process.env.RAJHI_ENVIRONMENT;
    else process.env.RAJHI_ENVIRONMENT = originalEnvironment;
  }
});

test("payment result screen trusts persisted status, not a success query parameter", async () => {
  const source = await readFile(new URL("../client/src/pages/PaymentResult.tsx", import.meta.url), "utf8");
  assert.match(source, /if \(!paymentConfirmed\) return;/);
  assert.doesNotMatch(source, /urlStatus\s*===\s*["']success["']/);
});

test("Rajhi payment initiation redirects through the provider without a live request", async () => {
  const originalFetch = globalThis.fetch;
  const originalEnvironment = process.env.RAJHI_ENVIRONMENT;
  delete process.env.RAJHI_ENVIRONMENT;
  let capturedRequest: { url: string; body: string } | undefined;
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    capturedRequest = { url: String(input), body: String(init?.body || "") };
    return new Response(JSON.stringify([{
      status: "1",
      result: "test-payment-id:https://digitalpayments.alrajhibank.com.sa/pg/paymentpage.htm",
    }]), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  try {
    const payment = await initiateRajhiPayment({
      tranportalId: "test-portal-id",
      tranportalPassword: "test-only-password",
      resourceKey: "12345678901234567890123456789012",
      amountSAR: 12,
      orderId: "test-order-id",
      approvalUrl: "https://tuwaiq.tuwaiqassociation.sa/api/donations/rajhi-callback",
      errorUrl: "https://tuwaiq.tuwaiqassociation.sa/api/donations/rajhi-callback",
    });
    assert.equal(payment.redirectUrl, "https://digitalpayments.alrajhibank.com.sa/pg/paymentpage.htm?PaymentID=test-payment-id");
    assert.equal(capturedRequest?.url, "https://digitalpayments.alrajhibank.com.sa/pg/payment/hosted.htm?param=paymentInit");
    assert.equal(capturedRequest?.body.includes("test-only-password"), false);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEnvironment === undefined) delete process.env.RAJHI_ENVIRONMENT;
    else process.env.RAJHI_ENVIRONMENT = originalEnvironment;
  }
});

test("Rajhi transport failures are reported safely without retrying payment", async () => {
  const originalFetch = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = (async () => {
    attempts++;
    const error = new TypeError("fetch failed");
    (error as any).cause = { code: "ECONNRESET" };
    throw error;
  }) as typeof fetch;

  try {
    await assert.rejects(
      () => initiateRajhiPayment({
        tranportalId: "test-portal-id",
        tranportalPassword: "test-only-password",
        resourceKey: "12345678901234567890123456789012",
        amountSAR: 12,
        orderId: "test-order-id",
        approvalUrl: "https://tuwaiq.tuwaiqassociation.sa/api/donations/rajhi-callback",
        errorUrl: "https://tuwaiq.tuwaiqassociation.sa/api/donations/rajhi-callback",
      }),
      (error: any) => {
        assert.ok(error instanceof RajhiTransportError);
        assert.equal(error.transportCode, "ECONNRESET");
        assert.doesNotMatch(error.message, /test-only-password|1234567890/);
        return true;
      },
    );
    assert.equal(attempts, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Rajhi WAF HTML is classified without logging or returning its body", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(
    "<html>Request Rejected. Support ID is: 987654321</html>",
    { status: 200, headers: { "content-type": "text/html" } },
  )) as typeof fetch;

  try {
    await assert.rejects(
      () => initiateRajhiPayment({
        tranportalId: "test-portal-id",
        tranportalPassword: "test-only-password",
        resourceKey: "12345678901234567890123456789012",
        amountSAR: 12,
        orderId: "test-order-id",
        approvalUrl: "https://tuwaiq.tuwaiqassociation.sa/api/donations/rajhi-callback",
        errorUrl: "https://tuwaiq.tuwaiqassociation.sa/api/donations/rajhi-callback",
      }),
      (error: any) => {
        assert.ok(error instanceof RajhiGatewayResponseError);
        assert.equal(error.httpStatus, 200);
        assert.equal(error.responseKind, "invalid_response");
        assert.equal(error.supportId, "987654321");
        assert.doesNotMatch(error.message, /Request Rejected|987654321/);
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("deployment lockfiles do not depend on private registry hosts", async () => {
  for (const filename of ["../package-lock.json", "../artifacts/mockup-sandbox/package-lock.json"]) {
    const lock = JSON.parse(await readFile(new URL(filename, import.meta.url), "utf8"));
    let resolvedCount = 0;
    for (const [name, entry] of Object.entries(lock.packages) as [string, any][]) {
      if (!entry.resolved?.startsWith("http")) continue;
      const host = new URL(entry.resolved).hostname;
      assert.equal(host.endsWith(".internal"), false, `${filename}: ${name} uses an internal-only registry`);
      resolvedCount++;
    }
    assert.ok(resolvedCount > 0, `${filename} should retain resolved package URLs`);
  }
});

test("confirmed services, binding, and public routing remain consistent", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(config.services), ["app", "api", "mockup-sandbox"]);
  assert.deepEqual(config.services.api.bindings, [
    { type: "service", service: "app", format: "url", env: "FRONTEND_URL" },
  ]);
  assert.equal(config.rewrites.some((rule: any) => rule.destination.service === "mockup-sandbox"), false);
  const route = (url: string) => config.rewrites.find((rule: any) => new RegExp("^" + rule.source + "$").test(url))?.destination.service;
  for (const url of ["/api/health", "/uploads/cases/a.pdf", "/login", "/sitemap.xml", "/news/item", "/__mockup/preview"]) {
    assert.equal(route(url), "api", url);
  }
  assert.equal(route("/assets/app.js"), "app");
  assert.equal(route("/.well-known/assetlinks.json"), "app");
  assert.equal(Object.hasOwn(config, "crons"), false, "Scheduling is owned by an external scheduler");
});

test("API function fetches the frontend through its binding and blocks internal previews", async () => {
  const oldBinding = process.env.FRONTEND_URL;
  const frontend = express();
  let calls = 0;
  frontend.use((req, res) => {
    calls++;
    assert.equal(req.originalUrl, "/login?next=%2Fprofile");
    res.type("html").send("<main>Bound frontend</main>");
  });
  try {
    await withServer(frontend, async boundUrl => {
      process.env.FRONTEND_URL = boundUrl;
      const gateway = express();
      gateway.use(frontendProxy);
      await withServer(gateway, async url => {
        const response = await fetch(url + "/login?next=%2Fprofile");
        assert.equal(response.status, 200);
        assert.match(await response.text(), /Bound frontend/);
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        for (const blocked of ["/__mockup", "/__mockup/preview", "/api/unknown"]) {
          assert.equal((await fetch(url + blocked)).status, 404);
        }
        assert.equal((await fetch(url + "/login", { method: "POST" })).status, 405);
        assert.equal(calls, 1);
      });
    });
  } finally {
    if (oldBinding === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = oldBinding;
  }
});

test("cron routes reject missing credentials, require activation, and skip overlapping work", async () => {
  const oldSecret = process.env.CRON_SECRET;
  const oldEnabled = process.env.ENABLE_PAYMENT_JOBS;
  const originalCollection = db.collection;
  let calls = 0;
  let locked = false;
  const fakeLocks = {
    async updateOne() { if (locked) throw Object.assign(new Error("Already locked"), { code: 11000 }); locked = true; },
    async deleteOne() { locked = false; },
  };
  Object.defineProperty(db, "collection", { configurable: true, writable: true, value: () => fakeLocks });
  try {
    const app = express();
    registerCron(app, "test", async () => { calls++; return { processed: 0 }; });
    await withServer(app, async url => {
      delete process.env.CRON_SECRET;
      assert.equal((await fetch(url + "/api/cron/test")).status, 503);
      process.env.CRON_SECRET = "test-only-not-a-real-credential";
      assert.equal((await fetch(url + "/api/cron/test")).status, 401);
      const options = { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } };
      delete process.env.ENABLE_PAYMENT_JOBS;
      assert.equal((await fetch(url + "/api/cron/test", options)).status, 503);
      process.env.ENABLE_PAYMENT_JOBS = "true";
      assert.equal((await fetch(url + "/api/cron/test", options)).status, 200);
      assert.equal(calls, 1);
      assert.equal(locked, false);
      locked = true;
      const overlapping = await fetch(url + "/api/cron/test", options);
      assert.equal((await overlapping.json()).skipped, true);
      assert.equal(calls, 1);
    });
  } finally {
    db.collection = originalCollection;
    if (oldSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = oldSecret;
    if (oldEnabled === undefined) delete process.env.ENABLE_PAYMENT_JOBS; else process.env.ENABLE_PAYMENT_JOBS = oldEnabled;
  }
});

test("uploads survive a new reader, stream exact contents, and delete cleanly", {
  skip: process.env.RUN_UPLOAD_STORAGE_TESTS !== "true",
}, async () => {
  await connectToMongo();
  let storedPath: string | undefined;
  try {
    const writer = express();
    writer.post("/upload", multer({ storage: mongoUploadStorage("deployment-check/") }).single("file"), (req, res) => {
      storedPath = req.file!.path;
      res.json({ url: "/uploads/" + storedPath });
    });
    let fileUrl = "";
    await withServer(writer, async url => {
      const form = new FormData();
      form.append("file", new Blob(["Vercel upload persistence check"], { type: "text/plain" }), "check.txt");
      const response = await fetch(url + "/upload", { method: "POST", body: form });
      assert.equal(response.status, 200);
      fileUrl = (await response.json()).url;
    });
    // A separate Express reader has no local files or process upload state.
    const reader = express();
    reader.use("/uploads", serveStoredUpload);
    await withServer(reader, async url => {
      const response = await fetch(url + fileUrl);
      assert.equal(await response.text(), "Vercel upload persistence check");
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.equal(response.headers.get("content-type"), "text/plain");
      assert.equal(response.headers.get("content-disposition"), "attachment");
    });
    await deleteStoredUpload(storedPath!);
    assert.equal(await findStoredUpload(storedPath!), null);
  } finally {
    if (storedPath) await deleteStoredUpload(storedPath);
    await db.client.close();
  }
});
