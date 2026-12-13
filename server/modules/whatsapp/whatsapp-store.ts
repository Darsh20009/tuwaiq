import { db } from "../../db";

export type WhatsAppJobKind = "otp" | "receipt" | "support" | "manual";
export type WhatsAppJobStatus = "queued" | "processing" | "sent" | "failed" | "needs_review";
export type WhatsAppDeliveryProvider = "baileys" | "qirox";

export type WhatsAppOutboundJob = {
  phone: string;
  text: string;
  kind: WhatsAppJobKind;
  dedupeKey: string;
  status: WhatsAppJobStatus;
  attempts: number;
  maxAttempts: number;
  createdAt: Date;
  nextAttemptAt: Date;
  workerId?: string;
  lockedUntil?: Date;
  sentAt?: Date;
  providerMessageId?: string;
  deliveryProvider?: WhatsAppDeliveryProvider;
  lastError?: string;
  metadata?: Record<string, unknown>;
};

export const whatsappJobs = db.collection<WhatsAppOutboundJob>("whatsapp_outbox");
export const whatsappMessages = db.collection<any>("whatsapp_messages");
export const whatsappConversations = db.collection<any>("whatsapp_conversations");
export const whatsappStatus = db.collection<any>("whatsapp_status");
export const whatsappSettings = db.collection<any>("whatsapp_settings");
export const whatsappOtpChallenges = db.collection<any>("whatsapp_otp_challenges");

export function isWhatsAppProductionEnabled() {
  return process.env.NODE_ENV === "production" && process.env.WHATSAPP_SEND_ENABLED === "true";
}

export function isWhatsAppEnabled() {
  return (
    isWhatsAppProductionEnabled() ||
    (process.env.NODE_ENV !== "test" && process.env.WHATSAPP_DEV_LIVE_TEST === "true")
  );
}

export async function ensureWhatsAppIndexes() {
  await Promise.all([
    whatsappJobs.createIndex({ dedupeKey: 1 }, { unique: true }),
    whatsappJobs.createIndex({ status: 1, nextAttemptAt: 1, createdAt: 1 }),
    whatsappJobs.createIndex({ lockedUntil: 1 }),
    whatsappMessages.createIndex({ providerMessageId: 1 }, { unique: true, sparse: true }),
    whatsappMessages.createIndex({ conversationId: 1, createdAt: -1 }),
    whatsappConversations.createIndex({ phone: 1 }, { unique: true }),
    whatsappConversations.createIndex({ lastMessageAt: -1 }),
    whatsappOtpChallenges.createIndex({ mobile: 1, createdAt: -1 }),
    whatsappOtpChallenges.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

export function normalizeWhatsAppPhone(value: unknown): string | null {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `966${digits.slice(1)}`;
  if (digits.length === 9) digits = `966${digits}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

export async function enqueueWhatsAppMessage(input: {
  phone: unknown;
  text: string;
  kind: WhatsAppJobKind;
  dedupeKey: string;
  metadata?: Record<string, unknown>;
}) {
  const phone = normalizeWhatsAppPhone(input.phone);
  const text = input.text.trim();
  const dedupeKey = input.dedupeKey.trim();
  if (!phone) throw new Error("رقم واتساب غير صالح");
  if (!text || text.length > 4000) throw new Error("نص رسالة واتساب غير صالح");
  if (!dedupeKey || dedupeKey.length > 180) throw new Error("مفتاح منع التكرار غير صالح");

  const now = new Date();
  try {
    const result = await whatsappJobs.insertOne({
      phone,
      text,
      kind: input.kind,
      dedupeKey,
      status: "queued",
      attempts: 0,
      maxAttempts: 3,
      createdAt: now,
      nextAttemptAt: now,
      metadata: input.metadata,
    });
    return { id: result.insertedId.toString(), duplicate: false };
  } catch (error: any) {
    if (error?.code !== 11000) throw error;
    const existing = await whatsappJobs.findOne({ dedupeKey });
    return { id: existing?._id?.toString?.() || "", duplicate: true };
  }
}
