import fs from "node:fs/promises";
import path from "node:path";
import type { Express, RequestHandler } from "express";

type PocConnection = "disconnected" | "connecting" | "connected" | "reconnecting" | "logged_out";
type TestMessage = {
  id: string;
  direction: "inbound";
  sender: string;
  text: string;
  timestamp: number;
};

const sessionDir = path.join(process.cwd(), ".data", "whatsapp-baileys-poc");
const messages: TestMessage[] = [];
const sendAttempts = new Map<string, number[]>();
let socket: any = null;
let startPromise: Promise<void> | null = null;
let reconnectTimer: NodeJS.Timeout | null = null;
let reconnectAttempts = 0;
let intentionallyDisconnecting = false;
let status: {
  connection: PocConnection;
  qr: string | null;
  phone: string | null;
  lastError: string | null;
  connectedAt: string | null;
} = {
  connection: "disconnected",
  qr: null,
  phone: null,
  lastError: null,
  connectedAt: null,
};

function isInternalTestAvailable() {
  return process.env.NODE_ENV !== "production" && process.env.VERCEL !== "1";
}

function maskPhone(value?: string | null) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits ? `••••${digits.slice(-4)}` : null;
}

function getIncomingText(message: any): string {
  return String(
    message?.message?.conversation ||
    message?.message?.extendedTextMessage?.text ||
    message?.message?.imageMessage?.caption ||
    message?.message?.videoMessage?.caption ||
    "",
  ).trim().slice(0, 500);
}

function scheduleReconnect() {
  if (intentionallyDisconnecting || reconnectTimer || !isInternalTestAvailable()) return;
  reconnectAttempts += 1;
  const delay = Math.min(30_000, 1_000 * 2 ** Math.min(reconnectAttempts - 1, 5));
  status.connection = "reconnecting";
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void startSocket().catch(() => {});
  }, delay);
}

async function startSocket(): Promise<void> {
  if (!isInternalTestAvailable()) throw new Error("التجربة متاحة داخل بيئة التطوير فقط.");
  if (socket && (status.connection === "connecting" || status.connection === "connected")) return;
  if (startPromise) return startPromise;

  startPromise = (async () => {
    await fs.mkdir(sessionDir, { recursive: true, mode: 0o700 });
    await fs.chmod(sessionDir, 0o700).catch(() => {});

    const baileys = await import("@whiskeysockets/baileys");
    const { state: auth, saveCreds } = await baileys.useMultiFileAuthState(sessionDir);
    status = { ...status, connection: "connecting", qr: null, lastError: null };

    const nextSocket = baileys.default({
      auth,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
    });
    socket = nextSocket;

    nextSocket.ev.on("creds.update", () => {
      void saveCreds().catch(() => {
        status.lastError = "تعذر حفظ جلسة الاختبار محليًا.";
      });
    });

    nextSocket.ev.on("connection.update", (update: any) => {
      if (update.qr) {
        status.qr = update.qr;
        status.connection = "connecting";
      }

      if (update.connection === "open") {
        reconnectAttempts = 0;
        status.connection = "connected";
        status.qr = null;
        status.phone = maskPhone(nextSocket.user?.id?.split(":")[0]);
        status.connectedAt = new Date().toISOString();
        status.lastError = null;
      }

      if (update.connection === "close") {
        if (socket === nextSocket) socket = null;
        status.qr = null;
        status.connectedAt = null;
        const code = update.lastDisconnect?.error?.output?.statusCode;
        const loggedOut = code === baileys.DisconnectReason.loggedOut ||
          code === baileys.DisconnectReason.forbidden;
        if (loggedOut) {
          status.connection = "logged_out";
          status.lastError = "انتهت جلسة واتساب؛ أعد الربط برمز QR.";
        } else if (!intentionallyDisconnecting) {
          status.lastError = "انقطع الاتصال؛ ستتم محاولة إعادة الاتصال تلقائيًا.";
          scheduleReconnect();
        }
      }
    });

    nextSocket.ev.on("messages.upsert", ({ messages: updates }: any) => {
      for (const item of updates || []) {
        const remoteJid = String(item?.key?.remoteJid || "");
        if (item?.key?.fromMe || !remoteJid.endsWith("@s.whatsapp.net")) continue;
        const text = getIncomingText(item);
        if (!text) continue;
        messages.unshift({
          id: String(item.key.id || `${Date.now()}-${Math.random()}`),
          direction: "inbound",
          sender: maskPhone(remoteJid.split("@")[0]) || "مستخدم",
          text,
          timestamp: Number(item.messageTimestamp || Math.floor(Date.now() / 1000)) * 1000,
        });
      }
      messages.splice(30);
    });
  })().finally(() => {
    startPromise = null;
  });

  return startPromise;
}

function normaliseRecipient(value: unknown): string | null {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `966${digits.slice(1)}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

function allowTestMessage(adminId: string) {
  const now = Date.now();
  const recent = (sendAttempts.get(adminId) || []).filter((time) => now - time < 60_000);
  if (recent.length >= 3) return false;
  recent.push(now);
  sendAttempts.set(adminId, recent);
  return true;
}

export function registerWhatsAppBaileysPocRoutes(
  app: Express,
  requireRole: (...roles: string[]) => RequestHandler,
) {
  const adminOnly = requireRole("admin");

  app.get("/api/admin/whatsapp-poc/status", adminOnly, async (_req, res) => {
    if (!isInternalTestAvailable()) {
      res.json({ available: false, message: "تجربة Baileys معطلة خارج بيئة التطوير." });
      return;
    }

    try {
      const entries = await fs.readdir(sessionDir).catch(() => []);
      if (entries.length > 0 && !socket && !startPromise && status.connection !== "logged_out") {
        void startSocket().catch(() => {
          status.lastError = "تعذر استعادة جلسة الاختبار. امسح الجلسة وأعد الربط.";
        });
      }
    } catch {
      // The connection screen remains available even when local session storage is absent.
    }

    res.json({
      available: true,
      connection: status.connection,
      qr: status.qr,
      phone: status.phone,
      lastError: status.lastError,
      connectedAt: status.connectedAt,
      internalTestOnly: true,
    });
  });

  app.post("/api/admin/whatsapp-poc/connect", adminOnly, async (_req, res) => {
    if (!isInternalTestAvailable()) {
      res.status(403).json({ message: "Baileys متاح للتجربة الداخلية فقط." });
      return;
    }
    try {
      intentionallyDisconnecting = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = null;
      await startSocket();
      res.status(202).json({ success: true });
    } catch {
      res.status(503).json({ message: "تعذر بدء جلسة واتساب التجريبية." });
    }
  });

  app.post("/api/admin/whatsapp-poc/send-test", adminOnly, async (req, res) => {
    if (!isInternalTestAvailable()) {
      res.status(403).json({ message: "الإرسال معطل خارج بيئة التطوير." });
      return;
    }
    if (!socket || status.connection !== "connected") {
      res.status(409).json({ message: "اربط جلسة الاختبار أولاً." });
      return;
    }

    const recipient = normaliseRecipient(req.body?.phone);
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!recipient || text.length < 1 || text.length > 500) {
      res.status(400).json({ message: "أدخل رقمًا صحيحًا ورسالة من 1 إلى 500 حرف." });
      return;
    }
    const adminId = String((req.user as any)?.id || req.ip || "admin");
    if (!allowTestMessage(adminId)) {
      res.status(429).json({ message: "حد التجربة ثلاث رسائل في الدقيقة." });
      return;
    }

    try {
      await socket.sendMessage(`${recipient}@s.whatsapp.net`, { text });
      res.json({ success: true });
    } catch {
      res.status(502).json({ message: "تعذر إرسال رسالة الاختبار." });
    }
  });

  app.post("/api/admin/whatsapp-poc/disconnect", adminOnly, async (_req, res) => {
    if (!isInternalTestAvailable()) {
      res.status(403).json({ message: "إدارة الجلسة معطلة خارج بيئة التطوير." });
      return;
    }

    intentionallyDisconnecting = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    try {
      await socket?.logout();
    } catch {
      // Clear the local test session even if the remote logout request fails.
    } finally {
      socket?.end?.(new Error("Internal test disconnected"));
      socket = null;
      await fs.rm(sessionDir, { recursive: true, force: true });
      messages.length = 0;
      status = {
        connection: "disconnected",
        qr: null,
        phone: null,
        lastError: null,
        connectedAt: null,
      };
      intentionallyDisconnecting = false;
    }
    res.json({ success: true });
  });

  app.get("/api/admin/whatsapp-poc/messages", adminOnly, (_req, res) => {
    res.json({ messages: [...messages] });
  });
}
