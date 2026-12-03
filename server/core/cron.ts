import { randomUUID, timingSafeEqual } from "node:crypto";
import type { Express } from "express";
import { db } from "../db";

/** Protect payment maintenance from public requests and overlapping invocations. */
export function registerCron(
  app: Express,
  name: string,
  run: () => Promise<unknown>,
) {
  app.get(`/api/cron/${name}`, async (req, res, next) => {
    const secret = process.env.CRON_SECRET;
    const received = req.get("authorization") || "";
    const expected = `Bearer ${secret}`;
    if (!secret) {
      res.status(503).json({ message: "CRON_SECRET is not configured" });
      return;
    }
    if (
      Buffer.byteLength(received) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(received), Buffer.from(expected))
    ) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    if (process.env.ENABLE_PAYMENT_JOBS !== "true") {
      res.status(503).json({ message: "Payment jobs are disabled; enable only after configuring live services" });
      return;
    }

    const locks = db.collection<{ _id: string; owner: string; expiresAt: Date }>("job_locks");
    const owner = randomUUID();
    try {
      // Longer than Vercel's configured 300s function duration.
      const now = new Date();
      try {
        await locks.updateOne(
          { _id: name, expiresAt: { $lte: now } },
          { $set: { owner, expiresAt: new Date(now.getTime() + 360_000) } },
          { upsert: true },
        );
      } catch (error: any) {
        if (error.code === 11000) {
          res.status(200).json({ skipped: true, reason: "Job already running" });
          return;
        }
        throw error;
      }
      try {
        const result = await run();
        res.json({ ok: true, result });
      } finally {
        await locks.deleteOne({ _id: name, owner });
      }
    } catch (error) {
      next(error);
    }
  });
}
