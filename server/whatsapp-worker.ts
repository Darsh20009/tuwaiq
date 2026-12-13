import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  type AuthenticationState,
} from "@whiskeysockets/baileys";
import { connectToMongo, db } from "./db";
import {
  enqueueWhatsAppMessage,
  ensureWhatsAppIndexes,
  isWhatsAppEnabled,
  whatsappConversations,
  whatsappJobs,
  whatsappMessages,
  whatsappSettings,
  whatsappStatus,
} from "./modules/whatsapp/whatsapp-store";
import { createReplitWhatsAppAuthState } from "./modules/whatsapp/replit-auth-state";
import { generateWhatsAppSupportReply, pickNextPersonaName } from "./modules/whatsapp/whatsapp-ai";
import { getRiyadhDateParts, queueDailyWhatsAppReport } from "./modules/whatsapp/whatsapp-daily-report";
import { isQiroxFallbackEnabled, sendWhatsAppViaQirox } from "./modules/whatsapp/qirox-client";

const workerId = randomUUID();
const authDir = path.resolve(process.env.WHATSAPP_AUTH_DIR || ".data/whatsapp-auth");
const outboundIntervalMs = 2_000;
const leaseCollection = db.collection<any>("whatsapp_worker_leases");
let socket: any = null;
let connected = false;
let starting: Promise<void> | null = null;
let reconnectTimer: NodeJS.Timeout | null = null;
let reconnectAttempt = 0;
let stopping = false;
let sendingMessage = false;
let processingAssistant = false;
let clearAuthState = async () => fs.rm(authDir, { recursive: true, force: true });

function unwrapMessageContent(raw: any): any {
  let content = raw;
  for (let i = 0; i < 4 && content; i += 1) {
    if (content.ephemeralMessage?.message) content = content.ephemeralMessage.message;
    else if (content.viewOnceMessage?.message) content = content.viewOnceMessage.message;
    else if (content.viewOnceMessageV2?.message) content = content.viewOnceMessageV2.message;
    else if (content.documentWithCaptionMessage?.message) content = content.documentWithCaptionMessage.message;
    else break;
  }
  return content;
}

function textFromMessage(message: any): string {
  const content = unwrapMessageContent(message?.message);
  return String(
    content?.conversation ||
      content?.extendedTextMessage?.text ||
      content?.imageMessage?.caption ||
      content?.videoMessage?.caption ||
      "",
  ).trim().slice(0, 4000);
}

function resolveDirectSender(message: any): { conversationKey: string; replyJid: string } | null {
  const remoteJid = String(message?.key?.remoteJid || "");
  const remoteJidAlt = String(message?.key?.remoteJidAlt || "");
  if (!remoteJid || remoteJid.endsWith("@g.us") || remoteJid === "status@broadcast" || remoteJid.endsWith("@newsletter")) {
    return null;
  }
  const phoneJid = remoteJid.endsWith("@s.whatsapp.net")
    ? remoteJid
    : remoteJidAlt.endsWith("@s.whatsapp.net")
      ? remoteJidAlt
      : "";
  if (phoneJid) {
    const digits = phoneJid.split("@")[0].split(":")[0].replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 15) {
      return { conversationKey: digits, replyJid: phoneJid };
    }
  }
  if (remoteJid.endsWith("@lid")) {
    const lidDigits = remoteJid.split("@")[0].split(":")[0].replace(/\D/g, "");
    if (lidDigits.length >= 10 && lidDigits.length <= 15) {
      return { conversationKey: lidDigits, replyJid: remoteJid };
    }
  }
  return null;
}

function isExplicitHumanHandoffRequest(text: string): boolean {
  return /(?:أبغى|ابي|أبي|أريد|أحتاج|احتاج|ممكن|لو سمحت|خلني|أكلم|اكلم|تواصل|كلمني).{0,35}(?:موظف|موظفة|إنسان|انسان|شخص حقيقي|خدمة العملاء|الدعم البشري)|(?:موظف حقيقي|خدمة عملاء بشرية)/i.test(text);
}

function statusCodeFrom(error: any): number | undefined {
  return error?.output?.statusCode || error?.statusCode;
}

async function writeStatus(values: Record<string, unknown>) {
  await whatsappStatus.updateOne(
    { _id: "main" },
    { $set: { ...values, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
}

async function storeIncoming(message: any) {
  const providerMessageId = String(message?.key?.id || "");
  if (!providerMessageId || message?.key?.fromMe) return;
  const sender = resolveDirectSender(message);
  const text = textFromMessage(message);
  if (!sender || !text) return;
  const { conversationKey: phone, replyJid } = sender;

  const createdAt = new Date(Number(message.messageTimestamp || Math.floor(Date.now() / 1000)) * 1000);
  try {
    await whatsappMessages.insertOne({
      conversationId: phone,
      providerMessageId,
      direction: "inbound",
      fromMe: false,
      text,
      createdAt,
      aiGenerated: false,
    });
  } catch (error: any) {
    if (error?.code === 11000) return;
    throw error;
  }

  console.log(`[WhatsApp Worker] Stored inbound message (replyJid type: ${replyJid.endsWith("@lid") ? "lid" : "pn"})`);

  const existingConversation = await whatsappConversations.findOne({ phone });
  const lastActivityMs = existingConversation?.lastIncomingAt
    ? new Date(existingConversation.lastIncomingAt).getTime()
    : 0;
  const shouldRotateName = !existingConversation?.agentName || Date.now() - lastActivityMs > 12 * 60 * 60_000;
  const agentName = shouldRotateName
    ? pickNextPersonaName(existingConversation?.agentName)
    : String(existingConversation.agentName);

  await whatsappConversations.updateOne(
    { phone },
    {
      $set: {
        phone,
        replyJid,
        agentName,
        lastMessageAt: createdAt,
        lastIncomingAt: createdAt,
        lastMessagePreview: text.slice(0, 160),
        ...(isExplicitHumanHandoffRequest(text)
          ? { handoffRequested: true, handoffRequestedAt: createdAt }
          : {}),
      },
      $inc: { unreadCount: 1 },
      $setOnInsert: { createdAt, aiEnabled: true },
    },
    { upsert: true },
  );

  const settings = await whatsappSettings.findOne({ _id: "main" });
  const conversation = await whatsappConversations.findOne({ phone });
  const pauseUntil = conversation?.automationPausedUntil
    ? new Date(conversation.automationPausedUntil).getTime()
    : 0;
  if (settings?.assistantEnabled && conversation?.aiEnabled !== false && pauseUntil <= Date.now()) {
    await whatsappConversations.updateOne(
      { phone, lastIncomingAt: createdAt },
      { $set: { aiReplyDueAt: new Date(Date.now() + 400) } },
    );
  }
}

async function processDueAssistantReply() {
  if (processingAssistant || !connected || !process.env.OPENAI_API_KEY) return;
  processingAssistant = true;
  try {
    const settings = await whatsappSettings.findOne({ _id: "main" });
    if (!settings?.assistantEnabled) return;

    const now = new Date();
    const conversation = await whatsappConversations.findOne(
      {
        aiEnabled: { $ne: false },
        aiReplyDueAt: { $lte: now },
        $or: [
          { automationPausedUntil: { $exists: false } },
          { automationPausedUntil: null },
          { automationPausedUntil: { $lte: now } },
        ],
      },
      { sort: { aiReplyDueAt: 1 } },
    );
    if (!conversation?.phone || !conversation.lastIncomingAt) return;

    const lastIncomingAt = new Date(conversation.lastIncomingAt);
    const agentName = String(conversation.agentName || pickNextPersonaName());
    const result = await generateWhatsAppSupportReply(conversation.phone, agentName);
    const stillEligible = await whatsappConversations.findOne({
      _id: conversation._id,
      lastIncomingAt,
      aiEnabled: { $ne: false },
      aiReplyDueAt: { $exists: true },
      $or: [
        { automationPausedUntil: { $exists: false } },
        { automationPausedUntil: null },
        { automationPausedUntil: { $lte: new Date() } },
      ],
    });
    if (!stillEligible) return;

    await enqueueWhatsAppMessage({
      phone: conversation.phone,
      text: result.reply,
      kind: "support",
      dedupeKey: `ai:${conversation.phone}:${lastIncomingAt.getTime()}`,
      metadata: {
        aiGenerated: true,
        agentName,
        category: result.category,
        ...(conversation.replyJid ? { replyJid: conversation.replyJid } : {}),
      },
    });
    await whatsappConversations.updateOne(
      { _id: conversation._id, lastIncomingAt },
      {
        $set: {
          agentName,
          aiReplyDueAt: null,
          aiLastRepliedAt: new Date(),
          lastCategory: result.category,
          lastTopicSummary: result.summary,
        },
      },
    );
  } catch (error: any) {
    console.error("[WhatsApp Worker] AI reply processing failed:", error?.message || "unknown error");
  } finally {
    processingAssistant = false;
  }
}

async function startWhatsAppSocket(): Promise<void> {
  if (stopping || starting || socket) return starting || Promise.resolve();

  starting = (async () => {
    let state: AuthenticationState;
    let saveCreds: () => Promise<void>;
    if (process.env.WHATSAPP_AUTH_STORAGE_PROVIDER === "replit-app-storage") {
      const authState = await createReplitWhatsAppAuthState();
      state = authState.state;
      saveCreds = authState.saveCreds;
      clearAuthState = authState.clearAll;
    } else {
      await fs.mkdir(authDir, { recursive: true, mode: 0o700 });
      await fs.chmod(authDir, 0o700).catch(() => {});
      const authState = await useMultiFileAuthState(authDir);
      state = authState.state;
      saveCreds = authState.saveCreds;
      clearAuthState = () => fs.rm(authDir, { recursive: true, force: true });
    }
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
    await writeStatus({ connection: "connecting", qr: null, lastError: null, workerId });

    const nextSocket = makeWASocket({
      auth: state,
      ...(version ? { version } : {}),
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
    socket = nextSocket;

    nextSocket.ev.on("creds.update", () => {
      void saveCreds().catch(() => {
        void writeStatus({ lastError: "تعذر حفظ جلسة واتساب في التخزين الدائم." });
      });
    });

    nextSocket.ev.on("connection.update", (update: any) => {
      if (socket !== nextSocket || stopping) return;

      if (update.qr) {
        void writeStatus({
          connection: "qr",
          qr: update.qr,
          qrExpiresAt: new Date(Date.now() + 60_000),
          lastError: null,
          workerId,
        });
      }

      if (update.connection === "open") {
        reconnectAttempt = 0;
        connected = true;
        void writeStatus({
          connection: "connected",
          qr: null,
          qrExpiresAt: null,
          phone: nextSocket.user?.id?.split(":")[0] || null,
          connectedAt: new Date(),
          lastError: null,
          workerId,
        });
        console.log("[WhatsApp Worker] Connected");
      }

      if (update.connection === "close") {
        connected = false;
        if (socket === nextSocket) socket = null;
        const code = statusCodeFrom(update.lastDisconnect?.error);
        const loggedOut = code === DisconnectReason.loggedOut || code === DisconnectReason.forbidden;
        void writeStatus({
          connection: loggedOut ? "logged_out" : "disconnected",
          qr: null,
          qrExpiresAt: null,
          connectedAt: null,
          lastError: loggedOut ? "انتهت جلسة واتساب؛ يلزم ربط QR جديد." : "انقطع الاتصال؛ ستتم إعادة المحاولة.",
          workerId,
        });
        if (!loggedOut && !stopping) scheduleReconnect();
      }
    });

    nextSocket.ev.on("messages.upsert", ({ messages, type }: any) => {
      if (type && type !== "notify") return;
      for (const message of messages || []) {
        void storeIncoming(message).catch((error) => {
          console.error("[WhatsApp Worker] Could not store inbound message:", error?.message || "unknown error");
        });
      }
    });
  })()
    .catch((error) => {
      socket = null;
      connected = false;
      void writeStatus({
        connection: "disconnected",
        lastError: "تعذر تشغيل جلسة واتساب؛ تحقق من إعداد العامل.",
        workerId,
      });
      console.error("[WhatsApp Worker] Socket startup failed:", error?.message || "unknown error");
      scheduleReconnect();
    })
    .finally(() => {
      starting = null;
    });

  return starting;
}

function scheduleReconnect() {
  if (reconnectTimer || stopping) return;
  reconnectAttempt += 1;
  const delay = Math.min(60_000, 2_000 * 2 ** Math.min(reconnectAttempt - 1, 5));
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void startWhatsAppSocket();
  }, delay);
}

async function claimWorkerLease(): Promise<boolean> {
  const now = new Date();
  await leaseCollection.updateOne(
    { _id: "baileys" },
    { $setOnInsert: { owner: "", leaseUntil: new Date(0) } },
    { upsert: true },
  );
  const result = await leaseCollection.updateOne(
    { _id: "baileys", $or: [{ leaseUntil: { $lt: now } }, { owner: workerId }] },
    { $set: { owner: workerId, leaseUntil: new Date(now.getTime() + 45_000), heartbeatAt: now } },
  );
  return result.modifiedCount === 1;
}

async function recordOutbound(job: any, providerMessageId: string) {
  const createdAt = new Date();
  const loggedText = job.kind === "otp" ? "تم إرسال رمز الدخول عبر واتساب." : job.text;
  await whatsappMessages.insertOne({
    conversationId: job.phone,
    providerMessageId: providerMessageId ? `out:${providerMessageId}` : `out:${job.dedupeKey}`,
    provider: job.deliveryProvider || "baileys",
    direction: "outbound",
    fromMe: true,
    text: loggedText,
    kind: job.kind,
    createdAt,
    aiGenerated: job.kind === "support" && job.metadata?.aiGenerated === true,
  }).catch((error: any) => {
    if (error?.code !== 11000) throw error;
  });
  await whatsappConversations.updateOne(
    { phone: job.phone },
    {
      $set: { phone: job.phone, lastMessageAt: createdAt, lastMessagePreview: loggedText.slice(0, 160) },
      $setOnInsert: { createdAt, aiEnabled: true },
    },
    { upsert: true },
  );
}

async function sendNextQueuedMessage() {
  const qiroxAvailable = isQiroxFallbackEnabled();
  if (sendingMessage || (!connected && !qiroxAvailable)) return;
  sendingMessage = true;
  try {
    const status = await whatsappStatus.findOne({ _id: "main" });
    const lastAttemptAt = status?.lastMessageAttemptAt
      ? new Date(status.lastMessageAttemptAt).getTime()
      : status?.lastSentAt ? new Date(status.lastSentAt).getTime() : 0;
    const waitMs = outboundIntervalMs - (Date.now() - lastAttemptAt);
    if (waitMs > 0) return;

    const now = new Date();
    const result: any = await whatsappJobs.findOneAndUpdate(
      { status: "queued", nextAttemptAt: { $lte: now } },
      {
        $set: { status: "processing", workerId, lockedUntil: new Date(now.getTime() + 120_000) },
        $inc: { attempts: 1 },
      },
      { sort: { createdAt: 1 }, returnDocument: "after" },
    );
    const job = result?.value ?? result;
    if (!job?._id) return;

    const provider = job.deliveryProvider || (connected && socket ? "baileys" : "qirox");
    if (provider === "qirox" && !qiroxAvailable) {
      await whatsappJobs.updateOne(
        { _id: job._id, workerId, status: "processing" },
        {
          $set: {
            status: "needs_review",
            lastError: "تعذر الإرسال؛ لا يوجد بديل واتساب مهيأ.",
          },
          $unset: { lockedUntil: "", workerId: "" },
        },
      );
      return;
    }
    if (provider === "baileys" && (!connected || !socket)) {
      await whatsappJobs.updateOne(
        { _id: job._id, workerId, status: "processing" },
        {
          $set: {
            status: "needs_review",
            lastError: "انقطع اتصال واتساب بعد محاولة سابقة؛ راجع حالة الرسالة قبل استخدام البديل.",
          },
          $unset: { lockedUntil: "", workerId: "" },
        },
      );
      return;
    }

    if (!job.deliveryProvider) {
      await whatsappJobs.updateOne(
        { _id: job._id, workerId, status: "processing" },
        { $set: { deliveryProvider: provider } },
      );
      job.deliveryProvider = provider;
    }

    let providerAccepted = false;
    try {
      const attemptAt = new Date();
      await writeStatus({ lastMessageAttemptAt: attemptAt, workerId });
      let providerMessageId = "";
      if (provider === "baileys") {
        const targetJid = typeof job.metadata?.replyJid === "string" && job.metadata.replyJid.includes("@")
          ? job.metadata.replyJid
          : `${job.phone}@s.whatsapp.net`;
        const sent = await socket.sendMessage(targetJid, { text: job.text, linkPreview: null });
        providerMessageId = String(sent?.key?.id || "");
      } else {
        const sent = await sendWhatsAppViaQirox(job);
        providerMessageId = sent.providerMessageId;
      }
      providerAccepted = true;
      const sentAt = new Date();
      await whatsappJobs.updateOne(
        { _id: job._id, workerId, status: "processing" },
        {
          $set: { status: "sent", sentAt, providerMessageId, deliveryProvider: provider },
          $unset: { lockedUntil: "", lastError: "", ...(job.kind === "otp" ? { text: "" } : {}) },
        },
      );
      await writeStatus({
        lastSentAt: sentAt,
        lastMessageAttemptAt: sentAt,
        lastOutboundProvider: provider,
        workerId,
      });
      await recordOutbound(job, providerMessageId);
    } catch (error: any) {
      const attempts = Number(job.attempts || 1);
      const ambiguousBaileysFailure = provider === "baileys" && (providerAccepted || !connected || !socket);
      const canRetry = provider === "qirox" && attempts < Number(job.maxAttempts || 3);
      await whatsappJobs.updateOne(
        { _id: job._id, workerId, status: "processing" },
        {
          $set: {
            status: ambiguousBaileysFailure ? "needs_review" : canRetry ? "queued" : "failed",
            nextAttemptAt: new Date(Date.now() + Math.min(60_000, 2_000 * 2 ** attempts)),
            lastError: ambiguousBaileysFailure
              ? "تعذر تأكيد استلام واتساب للرسالة؛ راجعها قبل إعادة الإرسال."
              : provider === "qirox"
                ? "تعذر الإرسال عبر بديل واتساب Qirox."
                : "تعذر إرسال الرسالة عبر واتساب.",
          },
          $unset: { lockedUntil: "", workerId: "" },
        },
      );
      console.error(`[WhatsApp Worker] ${provider} send failed:`, error?.message || "unknown error");
    }
  } finally {
    sendingMessage = false;
  }
}

let handlingReconnectRequest = false;

async function checkReconnectRequest() {
  if (handlingReconnectRequest || stopping) return;
  handlingReconnectRequest = true;
  try {
    const status = await whatsappStatus.findOne({ _id: "main" });
    if (!status?.reconnectRequestedAt) return;
    const resetAuth = status.reconnectResetAuth === true;
    await whatsappStatus.updateOne(
      { _id: "main" },
      { $unset: { reconnectRequestedAt: "", reconnectResetAuth: "" }, $set: { updatedAt: new Date() } },
    );
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    connected = false;
    const prevSocket = socket;
    socket = null;
    if (resetAuth) {
      try {
        await prevSocket?.logout?.("Admin requested a fresh QR pairing");
      } catch {}
      await clearAuthState();
    } else {
      try {
        prevSocket?.end?.(new Error("Reconnect requested by admin"));
      } catch {}
    }
    reconnectAttempt = 0;
    await startWhatsAppSocket();
  } catch (error: any) {
    console.error("[WhatsApp Worker] Reconnect request failed:", error?.message || "unknown error");
  } finally {
    handlingReconnectRequest = false;
  }
}

let checkingDailyReport = false;

async function checkDailyReportSchedule() {
  if (checkingDailyReport || !connected || stopping) return;
  checkingDailyReport = true;
  try {
    const { dateKey, hour, minute } = getRiyadhDateParts();
    // Trigger once per day at 23:55 - 23:59 Riyadh time
    if (hour !== 23 || minute < 55) return;
    const settings = await whatsappSettings.findOne({ _id: "main" });
    if (settings?.lastDailyReportDate === dateKey) return;
    const result = await queueDailyWhatsAppReport();
    console.log(`[WhatsApp Worker] Queued daily report for ${result.dateKey} (${result.chunks} chunk(s))`);
  } catch (error: any) {
    console.error("[WhatsApp Worker] Daily report scheduling failed:", error?.message || "unknown error");
  } finally {
    checkingDailyReport = false;
  }
}

async function main() {
  if (!isWhatsAppEnabled()) {
    throw new Error("Set NODE_ENV=production and WHATSAPP_SEND_ENABLED=true before starting the WhatsApp worker");
  }
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required for the WhatsApp worker");
  await connectToMongo();
  await ensureWhatsAppIndexes();

  let acquired = false;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    acquired = await claimWorkerLease();
    if (acquired) break;
    if (attempt === 0) {
      console.log("[WhatsApp Worker] Waiting for previous worker session lease to clear...");
    }
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
  if (!acquired) throw new Error("Another WhatsApp worker already owns the session lease");

  await whatsappJobs.updateMany(
    { status: "processing", lockedUntil: { $lt: new Date() } },
    {
      $set: {
        status: "needs_review",
        lastError: "توقفت المحاولة قبل تأكيد حالة الإرسال؛ راجعها قبل إعادة المحاولة.",
      },
      $unset: { lockedUntil: "", workerId: "" },
    },
  );
  await writeStatus({
    connection: "connecting",
    workerId,
    workerHeartbeatAt: new Date(),
    aiConfigured: Boolean(process.env.OPENAI_API_KEY),
    qiroxFallbackAvailable: isQiroxFallbackEnabled(),
  });
  await startWhatsAppSocket();

  setInterval(() => {
    void claimWorkerLease().then((ok) => {
      if (!ok) {
        console.error("[WhatsApp Worker] Session lease was lost; stopping to prevent duplicate sends.");
        void shutdown();
      } else {
        void writeStatus({
          workerHeartbeatAt: new Date(),
          workerId,
          aiConfigured: Boolean(process.env.OPENAI_API_KEY),
          qiroxFallbackAvailable: isQiroxFallbackEnabled(),
        });
      }
    }).catch((error) => {
      console.error("[WhatsApp Worker] Lease update failed:", error?.message || "unknown error");
      void shutdown();
    });
  }, 15_000);

  setInterval(() => {
    void sendNextQueuedMessage().catch((error) => {
      console.error("[WhatsApp Worker] Queue processing failed:", error?.message || "unknown error");
    });
  }, 250);

  setInterval(() => {
    void processDueAssistantReply();
  }, 300);

  setInterval(() => {
    void checkReconnectRequest();
  }, 2_000);

  setInterval(() => {
    void checkDailyReportSchedule();
  }, 60_000);

  console.log("[WhatsApp Worker] Ready; one outbound message will be sent at least every two seconds.");
}

async function shutdown() {
  if (stopping) return;
  stopping = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  try {
    socket?.end?.(new Error("Worker shutting down"));
  } catch {}
  await leaseCollection.updateOne(
    { _id: "baileys", owner: workerId },
    { $set: { owner: "", leaseUntil: new Date(0), heartbeatAt: new Date() } },
  ).catch(() => {});
  await writeStatus({ connection: "disconnected", qr: null, workerId, workerHeartbeatAt: new Date() }).catch(() => {});
}

process.on("SIGTERM", () => { void shutdown().finally(() => process.exit(0)); });
process.on("SIGINT", () => { void shutdown().finally(() => process.exit(0)); });
process.on("uncaughtException", (error) => {
  console.error("[WhatsApp Worker] Uncaught exception:", error.message);
  void shutdown().finally(() => process.exit(1));
});
process.on("unhandledRejection", (reason: any) => {
  console.error("[WhatsApp Worker] Unhandled rejection:", reason?.message || "unknown error");
});

void main().catch((error) => {
  console.error("[WhatsApp Worker] Startup failed:", error?.message || "unknown error");
  process.exit(1);
});
