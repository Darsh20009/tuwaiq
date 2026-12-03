import express from "express";
import { app, initializeApplication } from "./index";

// Share initialization across concurrent requests in one warm function instance.
// Do not listen on a socket or start interval jobs in the Vercel runtime.
let ready: Promise<void> | undefined;

const vercelApp = express();
vercelApp.use(async (req, res) => {
  try {
    ready ??= initializeApplication();
    await ready;
  } catch {
    // A failed, partially initialized app must not accept traffic or add routes twice.
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ message: "Application initialization failed" }));
    return;
  }
  return app(req, res);
});

export default vercelApp;
