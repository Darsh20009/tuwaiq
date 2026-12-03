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
import {
  mongoUploadStorage, serveStoredUpload, findStoredUpload, deleteStoredUpload,
} from "../server/core/uploadStorage";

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
