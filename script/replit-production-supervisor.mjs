import { spawn } from "node:child_process";

const isProduction = process.env.NODE_ENV === "production";
const childEnv = { ...process.env, NODE_ENV: "production" };
const workerEnabled = isProduction
  && process.env.WHATSAPP_SEND_ENABLED === "true"
  && Boolean(process.env.MONGODB_URI);

let apiProcess = null;
let workerProcess = null;
let workerRestartTimer = null;
let workerRestartAttempt = 0;
let shutdownPromise = null;
let shuttingDown = false;

function spawnNode(args, env = childEnv) {
  return spawn(process.execPath, args, {
    cwd: process.cwd(),
    env,
    stdio: "inherit",
  });
}

function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timeout = setTimeout(() => child.kill("SIGKILL"), 10_000);
    child.once("exit", () => {
      clearTimeout(timeout);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

function scheduleWorkerRestart() {
  if (shuttingDown || workerRestartTimer) return;
  workerRestartAttempt += 1;
  const delay = Math.min(60_000, 2_000 * 2 ** Math.min(workerRestartAttempt - 1, 5));
  console.error(`[Replit Supervisor] WhatsApp worker will restart in ${Math.ceil(delay / 1000)}s.`);
  workerRestartTimer = setTimeout(() => {
    workerRestartTimer = null;
    startWorker();
  }, delay);
}

function startWorker() {
  if (shuttingDown || workerProcess) return;
  const startedAt = Date.now();
  const env = {
    ...childEnv,
    WHATSAPP_AUTH_STORAGE_PROVIDER: "replit-app-storage",
  };
  const child = spawnNode(["dist/whatsapp-worker.mjs"], env);
  workerProcess = child;

  child.once("error", (error) => {
    if (workerProcess !== child) return;
    workerProcess = null;
    console.error("[Replit Supervisor] WhatsApp worker could not start:", error.message);
    scheduleWorkerRestart();
  });
  child.once("exit", (code, signal) => {
    if (workerProcess !== child) return;
    workerProcess = null;
    if (shuttingDown) return;
    if (Date.now() - startedAt > 60_000) workerRestartAttempt = 0;
    console.error(
      `[Replit Supervisor] WhatsApp worker exited (${signal || `code ${code ?? "unknown"}`}).`,
    );
    scheduleWorkerRestart();
  });
}

function shutdown(exitCode = 0) {
  if (shutdownPromise) return shutdownPromise;
  shuttingDown = true;
  process.exitCode = exitCode;
  if (workerRestartTimer) clearTimeout(workerRestartTimer);
  workerRestartTimer = null;
  shutdownPromise = Promise.all([stopChild(workerProcess), stopChild(apiProcess)]);
  return shutdownPromise;
}

process.on("SIGTERM", () => { void shutdown(0); });
process.on("SIGINT", () => { void shutdown(0); });

if (isProduction) {
  apiProcess = spawnNode(["dist/index.cjs"]);
  apiProcess.once("error", (error) => {
    console.error("[Replit Supervisor] Application could not start:", error.message);
    void shutdown(1);
  });
  apiProcess.once("exit", (code, signal) => {
    if (shuttingDown) return;
    console.error(`[Replit Supervisor] Application exited (${signal || `code ${code ?? "unknown"}`}).`);
    void shutdown(1);
  });

  if (workerEnabled) {
    startWorker();
  } else {
    console.warn("[Replit Supervisor] WhatsApp worker is disabled until production messaging is configured.");
  }
} else {
  console.error("[Replit Supervisor] Use this entry point only from the Replit production VM command.");
  process.exitCode = 1;
}
