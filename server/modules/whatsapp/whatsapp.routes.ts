import { randomInt, randomUUID } from "node:crypto";
import type { Express, Request, RequestHandler } from "express";
import { ObjectId } from "mongodb";
import { UserModel } from "../../models/User.model";
import { normalizeMobileNumber, hashPasswordResetCode, timingSafeHexEqual, toPublicUser } from "../../core/authSecurity";
import {
  enqueueWhatsAppMessage,
  isWhatsAppEnabled,
  normalizeWhatsAppPhone,
  whatsappConversations,
  whatsappJobs,
  whatsappMessages,
  whatsappOtpChallenges,
  whatsappSettings,
  whatsappStatus,
} from "./whatsapp-store";
import { DEFAULT_DAILY_REPORT_PHONE, queueDailyWhatsAppReport } from "./whatsapp-daily-report";
import { isQiroxFallbackEnabled, sendWhatsAppViaQirox } from "./qirox-client";

const otpRequestCounts = new Map<string, { count: number; resetAt: number }>();

function rateLimitOtp(key: string) {
  const now = Date.now();
  if (otpRequestCounts.size > 5000) {
    otpRequestCounts.forEach((entry, entryKey) => {
      if (entry.resetAt <= now) otpRequestCounts.delete(entryKey);
    });
  }
  const current = otpRequestCounts.get(key);
  if (!current || current.resetAt <= now) {
    otpRequestCounts.set(key, { count: 1, resetAt: now + 15 * 60_000 });
    return true;
  }
  if (current.count >= 3) return false;
  current.count += 1;
  return true;
}

function normalizeSaudiLoginMobile(value: unknown) {
  const mobile = normalizeMobileNumber(value);
  return /^5\d{8}$/.test(mobile) ? mobile : null;
}

function userMobileQuery(mobile: string) {
  return {
    $or: [
      { mobile },
      { mobile: `0${mobile}` },
      { mobile: `966${mobile}` },
      { mobile: `+966${mobile}` },
      { phone: mobile },
      { phone: `0${mobile}` },
      { phone: `966${mobile}` },
      { phone: `+966${mobile}` },
    ],
  };
}

function hasFreshWorkerHeartbeat(status: any, now = Date.now()) {
  const heartbeat = status?.workerHeartbeatAt ? new Date(status.workerHeartbeatAt).getTime() : 0;
  return Number.isFinite(heartbeat) && heartbeat > 0 && now - heartbeat < 60_000;
}

async function workerCanDeliver() {
  const status = await whatsappStatus.findOne({ _id: "main" });
  return hasFreshWorkerHeartbeat(status) && (
    status?.connection === "connected" || status?.qiroxFallbackAvailable === true
  );
}

function maskPhone(value?: string | null) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits ? `••••${digits.slice(-4)}` : null;
}

export function registerWhatsAppRoutes(app: Express, requireRole: (...roles: string[]) => RequestHandler) {
  const adminOnly = requireRole("admin");
  const staffOnly = requireRole("admin", "manager");
  const productionEnabled: RequestHandler = (_req, res, next) => {
    if (!isWhatsAppEnabled()) {
      return res.status(503).json({ message: "خدمة واتساب غير مفعّلة في هذه البيئة." });
    }
    next();
  };

  app.post("/api/auth/request-whatsapp-otp", productionEnabled, async (req: Request, res) => {
    try {
    const mobile = normalizeSaudiLoginMobile(req.body?.mobile);
    if (!mobile) return res.status(400).json({ message: "رقم الجوال غير صحيح." });
    const rateKey = `${req.ip || "unknown"}:${mobile}`;
    if (!rateLimitOtp(rateKey)) {
      return res.status(429).json({ message: "تجاوزت عدد طلبات الرمز. حاول بعد 15 دقيقة." });
    }
    if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
      return res.status(503).json({ message: "خدمة رمز الدخول غير مهيأة." });
    }
    const workerOnlineAndReady = await workerCanDeliver();
    const directQiroxReady = !workerOnlineAndReady && isQiroxFallbackEnabled();
    if (!workerOnlineAndReady && !directQiroxReady) {
      return res.status(503).json({ message: "واتساب غير متصل حاليًا. حاول لاحقًا." });
    }

    const user = await UserModel.findOne(userMobileQuery(mobile));
    if (user && user.status && user.status !== "active") {
      return res.json({ message: "إذا كان الرقم مؤهلاً للدخول، سيصلك رمز التحقق على واتساب." });
    }

    const recentCount = await whatsappOtpChallenges.countDocuments({
      mobile,
      createdAt: { $gt: new Date(Date.now() - 15 * 60_000) },
    });
    if (recentCount >= 3) {
      return res.status(429).json({ message: "تجاوزت عدد طلبات الرمز. حاول بعد 15 دقيقة." });
    }

    await whatsappOtpChallenges.updateMany(
      { mobile, consumedAt: { $exists: false } },
      { $set: { consumedAt: new Date() } },
    );
    const code = String(randomInt(100_000, 1_000_000));
    const now = new Date();
    const challenge = await whatsappOtpChallenges.insertOne({
      mobile,
      userId: user?._id || null,
      isNewUser: !user,
      codeHash: hashPasswordResetCode(mobile, code, process.env.SESSION_SECRET),
      attempts: 0,
      createdAt: now,
      expiresAt: new Date(now.getTime() + 5 * 60_000),
    });

    const targetPhone = normalizeWhatsAppPhone(user?.mobile || user?.phone || `966${mobile}`);
    const otpText = `رمز دخولك إلى جمعية طويق: ${code}\nصالح لمدة 5 دقائق. لا تشاركه مع أي شخص.`;
    const dedupeKey = `otp:${challenge.insertedId.toString()}`;
    const metadata = user?._id
      ? { userId: user._id.toString(), recipientName: user.name || undefined }
      : { newRegistration: true };

    try {
      if (workerOnlineAndReady) {
        await enqueueWhatsAppMessage({
          phone: targetPhone || `966${mobile}`,
          text: otpText,
          kind: "otp",
          dedupeKey,
          metadata,
        });
      } else {
        const sent = await sendWhatsAppViaQirox({
          phone: targetPhone || `966${mobile}`,
          text: otpText,
          kind: "otp",
          dedupeKey,
          metadata,
        });
        const sentAt = new Date();
        await whatsappJobs.insertOne({
          phone: targetPhone || `966${mobile}`,
          text: "",
          kind: "otp",
          dedupeKey,
          status: "sent",
          attempts: 1,
          maxAttempts: 1,
          createdAt: now,
          nextAttemptAt: now,
          sentAt,
          providerMessageId: sent.providerMessageId,
          deliveryProvider: "qirox",
          metadata,
        }).catch(() => {});
        await whatsappStatus.updateOne(
          { _id: "main" },
          {
            $set: {
              lastSentAt: sentAt,
              lastMessageAttemptAt: sentAt,
              lastOutboundProvider: "qirox",
              qiroxFallbackAvailable: true,
              updatedAt: sentAt,
            },
          },
          { upsert: true },
        ).catch(() => {});
      }
    } catch (error) {
      await whatsappOtpChallenges.updateOne(
        { _id: challenge.insertedId },
        { $set: { deliveryFailedAt: new Date() } },
      );
      throw error;
    }

    res.json({ message: "تم إرسال رمز التحقق إلى واتساب الخاص بك." });
    } catch (error: any) {
      console.error("[WhatsApp OTP] Request failed:", error?.message || "unknown error");
      if (!res.headersSent) {
        res.status(503).json({
          message: "تعذر إرسال رمز واتساب الآن. تأكد من اتصال واتساب وحاول مرة أخرى بعد قليل.",
        });
      }
    }
  });

  app.post("/api/auth/verify-whatsapp-otp", async (req: Request, res) => {
    try {
    const mobile = normalizeSaudiLoginMobile(req.body?.mobile);
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    const requestedName = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (!mobile || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ message: "رقم الجوال أو الرمز غير صحيح." });
    }
    const now = new Date();
    const challenge = await whatsappOtpChallenges.findOne(
      { mobile, expiresAt: { $gt: now }, consumedAt: { $exists: false }, attempts: { $lt: 5 } },
      { sort: { createdAt: -1 } },
    );
    if (!challenge || !timingSafeHexEqual(
      hashPasswordResetCode(mobile, code, process.env.SESSION_SECRET || ""),
      String(challenge.codeHash || ""),
    )) {
      if (challenge) {
        await whatsappOtpChallenges.updateOne(
          { _id: challenge._id, attempts: challenge.attempts, consumedAt: { $exists: false } },
          { $inc: { attempts: 1 } },
        );
      }
      return res.status(400).json({ message: "رقم الجوال أو الرمز غير صحيح، أو انتهت صلاحيته." });
    }

    let user = await UserModel.findOne(userMobileQuery(mobile));

    const needsName = !user || String(user.name || "").trim().length < 2;
    if (needsName) {
      if (requestedName.length < 2) {
        // Keep the verified challenge alive for 10 minutes so the user can enter their name
        await whatsappOtpChallenges.updateOne(
          { _id: challenge._id, consumedAt: { $exists: false } },
          { $set: { expiresAt: new Date(now.getTime() + 10 * 60_000), verifiedAt: now } },
        );
        return res.json({
          needsName: true,
          message: "تم التحقق من رقمك! أدخل اسمك الكريم لإكمال إنشاء حسابك.",
        });
      }

      const consumed = await whatsappOtpChallenges.updateOne(
        { _id: challenge._id, attempts: challenge.attempts, consumedAt: { $exists: false }, expiresAt: { $gt: now } },
        { $set: { consumedAt: now } },
      );
      if (consumed.modifiedCount !== 1) {
        return res.status(409).json({ message: "انتهت صلاحية الرمز أو استُخدم من قبل." });
      }

      if (!user) {
        user = await UserModel.create({
          name: requestedName.slice(0, 120),
          mobile,
          phone: mobile,
          role: "donor",
          status: "active",
          isPublicDonor: true,
          verifiedFlag: true,
        });
      } else {
        await UserModel.updateOne({ _id: user._id }, { $set: { name: requestedName.slice(0, 120) } });
        user = await UserModel.findById(user._id);
      }
    } else {
      const consumed = await whatsappOtpChallenges.updateOne(
        { _id: challenge._id, attempts: challenge.attempts, consumedAt: { $exists: false }, expiresAt: { $gt: now } },
        { $set: { consumedAt: now } },
      );
      if (consumed.modifiedCount !== 1) {
        return res.status(409).json({ message: "انتهت صلاحية الرمز أو استُخدم من قبل." });
      }
      if (user.status && user.status !== "active") {
        return res.status(401).json({ message: "تعذر إتمام تسجيل الدخول." });
      }
    }

    req.session.regenerate((sessionError) => {
      if (sessionError) return res.status(500).json({ message: "تعذر إنشاء جلسة الدخول." });
      req.login(user!, (loginError) => {
        if (loginError) return res.status(500).json({ message: "تعذر إتمام تسجيل الدخول." });
        res.json(toPublicUser(user!));
      });
    });
    } catch (error: any) {
      console.error("[WhatsApp OTP] Verification failed:", error?.message || "unknown error");
      if (!res.headersSent) {
        res.status(503).json({ message: "تعذر إكمال التحقق الآن. أعد إرسال الرمز وحاول مرة أخرى." });
      }
    }
  });

  app.get("/api/admin/whatsapp/status", productionEnabled, adminOnly, async (_req, res) => {
    const [status, settings, queued, failed, review] = await Promise.all([
      whatsappStatus.findOne({ _id: "main" }),
      whatsappSettings.findOne({ _id: "main" }),
      whatsappJobs.countDocuments({ status: { $in: ["queued", "processing"] } }),
      whatsappJobs.countDocuments({ status: "failed" }),
      whatsappJobs.countDocuments({ status: "needs_review" }),
    ]);
    const now = Date.now();
    const workerOnline = hasFreshWorkerHeartbeat(status, now);
    const qrExpiresAt = status?.qrExpiresAt ? new Date(status.qrExpiresAt).getTime() : 0;
    res.json({
      connection: workerOnline ? status?.connection || "offline" : "offline",
      qr: workerOnline && qrExpiresAt > now ? status?.qr || null : null,
      phone: maskPhone(status?.phone),
      lastError: status?.lastError || null,
      connectedAt: status?.connectedAt || null,
      workerHeartbeatAt: status?.workerHeartbeatAt || null,
      assistantEnabled: settings?.assistantEnabled === true,
      aiConfigured: status?.aiConfigured === true,
      qiroxFallbackAvailable: (workerOnline && status?.qiroxFallbackAvailable === true) || isQiroxFallbackEnabled(),
      lastOutboundProvider: status?.lastOutboundProvider || null,
      dailyReportPhone: settings?.dailyReportPhone || DEFAULT_DAILY_REPORT_PHONE,
      lastDailyReportDate: settings?.lastDailyReportDate || null,
      queue: { waiting: queued, failed, needsReview: review },
    });
  });

  app.get("/api/admin/whatsapp/conversations", productionEnabled, staffOnly, async (_req, res) => {
    const conversations = await whatsappConversations
      .find({})
      .sort({ lastMessageAt: -1 })
      .limit(100)
      .toArray();
    res.json(conversations.map((conversation: any) => ({
      ...conversation,
      _id: conversation._id?.toString?.(),
      phone: maskPhone(conversation.phone),
    })));
  });

  app.get("/api/admin/whatsapp/conversations/:chatId/messages", productionEnabled, staffOnly, async (req, res) => {
    const chatId = String(req.params.chatId || "");
    if (!ObjectId.isValid(chatId)) return res.status(400).json({ message: "معرّف المحادثة غير صحيح." });
    const conversation = await whatsappConversations.findOne({ _id: new ObjectId(chatId) });
    const phone = normalizeWhatsAppPhone(conversation?.phone);
    if (!phone) return res.status(404).json({ message: "المحادثة غير موجودة." });
    const [messages] = await Promise.all([
      whatsappMessages.find({ conversationId: phone }, { projection: { conversationId: 0 } }).sort({ createdAt: -1 }).limit(100).toArray(),
      whatsappConversations.updateOne({ phone }, { $set: { unreadCount: 0 } }),
    ]);
    res.json({ messages: messages.reverse() });
  });

  app.post("/api/admin/whatsapp/conversations/:chatId/reply", productionEnabled, staffOnly, async (req, res) => {
    const chatId = String(req.params.chatId || "");
    if (!ObjectId.isValid(chatId)) return res.status(400).json({ message: "معرّف المحادثة غير صحيح." });
    const conversation = await whatsappConversations.findOne({ _id: new ObjectId(chatId) });
    const phone = normalizeWhatsAppPhone(conversation?.phone);
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!phone || !text || text.length > 4000) {
      return res.status(400).json({ message: "معرّف المحادثة أو نص الرد غير صالح." });
    }
    const staffId = String((req.user as any)?.id || (req.user as any)?._id || "staff");
    const queued = await enqueueWhatsAppMessage({
      phone,
      text,
      kind: "manual",
      dedupeKey: `manual:${staffId}:${randomUUID()}`,
      metadata: {
        staffId,
        ...(conversation?.replyJid ? { replyJid: conversation.replyJid } : {}),
      },
    });
    const now = new Date();
    await whatsappConversations.updateOne(
      { phone },
      {
        $set: {
          phone,
          aiEnabled: false,
          automationPausedUntil: null,
          aiReplyDueAt: null,
          staffAssigned: staffId,
          handoffRequested: false,
          lastMessageAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );
    res.status(202).json({ queued: true, duplicate: queued.duplicate });
  });

  app.patch("/api/admin/whatsapp/conversations/:chatId/automation", productionEnabled, staffOnly, async (req, res) => {
    const chatId = String(req.params.chatId || "");
    if (!ObjectId.isValid(chatId)) return res.status(400).json({ message: "معرّف المحادثة غير صحيح." });
    const conversation = await whatsappConversations.findOne({ _id: new ObjectId(chatId) });
    const phone = normalizeWhatsAppPhone(conversation?.phone);
    if (!phone || typeof req.body?.enabled !== "boolean") {
      return res.status(400).json({ message: "بيانات إعداد المجيب غير صالحة." });
    }
    const staffId = String((req.user as any)?.id || (req.user as any)?._id || "staff");
    const now = new Date();
    await whatsappConversations.updateOne(
      { phone },
      {
        $set: {
          phone,
          aiEnabled: req.body.enabled,
          automationPausedUntil: null,
          aiReplyDueAt: null,
          updatedAt: now,
          ...(req.body.enabled
            ? { handoffRequested: false, staffAssigned: null }
            : { staffAssigned: staffId }),
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );
    res.json({ enabled: req.body.enabled });
  });

  app.post("/api/admin/whatsapp/reconnect", productionEnabled, adminOnly, async (req, res) => {
    const resetAuth = req.body?.resetAuth === true;
    const now = new Date();
    await whatsappStatus.updateOne(
      { _id: "main" },
      {
        $set: {
          reconnectRequestedAt: now,
          reconnectResetAuth: resetAuth,
          connection: "connecting",
          qr: null,
          qrExpiresAt: null,
          phone: null,
          connectedAt: null,
          lastError: null,
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );
    res.json({ requested: true, resetAuth });
  });

  app.post("/api/admin/whatsapp/daily-report/send", productionEnabled, adminOnly, async (_req, res) => {
    if (!(await workerCanDeliver())) {
      return res.status(503).json({ message: "عامل واتساب غير متصل حاليًا." });
    }
    const result = await queueDailyWhatsAppReport({ manual: true });
    res.json({ queued: true, dateKey: result.dateKey, chunks: result.chunks });
  });

  app.patch("/api/admin/whatsapp/assistant", productionEnabled, adminOnly, async (req, res) => {
    if (typeof req.body?.enabled !== "boolean") {
      return res.status(400).json({ message: "إعداد المجيب غير صالح." });
    }
    if (req.body.enabled) {
      const workerStatus = await whatsappStatus.findOne({ _id: "main" });
      if (!workerStatus?.aiConfigured) {
        return res.status(503).json({ message: "المجيب الذكي غير مهيّأ في بيئة العامل حاليًا." });
      }
    }
    await whatsappSettings.updateOne(
      { _id: "main" },
      { $set: { assistantEnabled: req.body.enabled, updatedAt: new Date(), updatedBy: String((req.user as any)?.id || "") } },
      { upsert: true },
    );
    res.json({ enabled: req.body.enabled });
  });
}
