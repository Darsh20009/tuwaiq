import { db } from "../../db";
import {
  enqueueWhatsAppMessage,
  whatsappConversations,
  whatsappMessages,
  whatsappSettings,
} from "./whatsapp-store";

export const DEFAULT_DAILY_REPORT_PHONE = "0505793012";

export function getRiyadhDateParts(now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(now).map((p) => [p.type, p.value]),
  );
  const dateKey = `${parts.year}-${parts.month}-${parts.day}`;
  const hour = Number(parts.hour || 0);
  const minute = Number(parts.minute || 0);
  // Asia/Riyadh is fixed UTC+3 (no DST)
  const dayStartUtc = new Date(`${dateKey}T00:00:00+03:00`);
  const dayEndUtc = new Date(`${dateKey}T23:59:59.999+03:00`);
  return { dateKey, hour, minute, dayStartUtc, dayEndUtc };
}

function formatShortPhone(phone: string) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("966") && digits.length === 12) return `0${digits.slice(3)}`;
  return digits || "غير معروف";
}

export async function buildDailyWhatsAppReport(now = new Date()) {
  const { dateKey, dayStartUtc, dayEndUtc } = getRiyadhDateParts(now);

  const [
    inboundToday,
    outboundToday,
    conversationsToday,
    donationsTodayAgg,
    totalDonationsAgg,
    siteSettings,
  ] = await Promise.all([
    whatsappMessages
      .find({ direction: "inbound", createdAt: { $gte: dayStartUtc, $lte: dayEndUtc } })
      .sort({ createdAt: 1 })
      .toArray(),
    whatsappMessages.countDocuments({
      direction: "outbound",
      createdAt: { $gte: dayStartUtc, $lte: dayEndUtc },
    }),
    whatsappConversations
      .find({ lastMessageAt: { $gte: dayStartUtc, $lte: dayEndUtc } })
      .sort({ lastMessageAt: -1 })
      .toArray(),
    db.collection("donations")
      .aggregate([
        {
          $match: {
            status: { $in: ["confirmed", "success"] },
            isDeleted: { $ne: true },
            createdAt: { $gte: dayStartUtc, $lte: dayEndUtc },
          },
        },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            total: { $sum: { $convert: { input: "$amount", to: "double", onError: 0, onNull: 0 } } },
          },
        },
      ])
      .toArray(),
    db.collection("donations")
      .aggregate([
        {
          $match: {
            status: { $in: ["confirmed", "success"] },
            isDeleted: { $ne: true },
          },
        },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            total: { $sum: { $convert: { input: "$amount", to: "double", onError: 0, onNull: 0 } } },
          },
        },
      ])
      .toArray(),
    db.collection("settings").findOne({}),
  ]);

  const todayDonationsCount = Number(donationsTodayAgg[0]?.count || 0);
  const todayDonationsTotal = Number(donationsTodayAgg[0]?.total || 0);
  const historicalBaseline = Number(siteSettings?.historicalDonationTotal || 0);
  const overallDonationsTotal = historicalBaseline + Number(totalDonationsAgg[0]?.total || 0);
  const overallDonationsCount = Number(totalDonationsAgg[0]?.count || 0);

  // Group conversations by category
  const byCategory = new Map<string, Array<{ phone: string; agent: string; questions: string[]; summary: string }>>();
  const inboundByPhone = new Map<string, string[]>();
  for (const msg of inboundToday) {
    const key = String(msg.conversationId || "");
    if (!inboundByPhone.has(key)) inboundByPhone.set(key, []);
    inboundByPhone.get(key)!.push(String(msg.text || "").trim());
  }

  for (const conv of conversationsToday) {
    const phoneKey = String(conv.phone || "");
    const questions = inboundByPhone.get(phoneKey) || [];
    if (!questions.length) continue;
    const category = String(conv.lastCategory || "استفسار عام");
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category)!.push({
      phone: formatShortPhone(phoneKey),
      agent: String(conv.agentName || "فريق الدعم"),
      questions,
      summary: String(conv.lastTopicSummary || questions[0] || "").slice(0, 100),
    });
  }

  const lines: string[] = [
    `📊 التقرير اليومي الشامل — جمعية طويق للخدمات الإنسانية`,
    `📅 التاريخ: ${dateKey} (بتوقيت الرياض)`,
    ``,
    `💰 ملخص التبرعات:`,
    `• تبرعات اليوم المؤكدة: ${todayDonationsCount} عملية — الإجمالي: ${todayDonationsTotal.toLocaleString("en-US")} ريال`,
    `• إجمالي التبرعات الكلي بالمنصة: ${overallDonationsTotal.toLocaleString("en-US")} ريال (${overallDonationsCount} عملية مسجلة)`,
    ``,
    `💬 ملخص محادثات واتساب اليوم:`,
    `• عدد المحادثات النشطة: ${conversationsToday.filter((c) => inboundByPhone.has(String(c.phone || ""))).length}`,
    `• الرسائل الواردة: ${inboundToday.length} | الردود المرسلة: ${outboundToday}`,
  ];

  if (byCategory.size === 0) {
    lines.push(``, `لم ترد محادثات عملاء جديدة خلال اليوم.`);
  } else {
    lines.push(``, `🗂️ تفاصيل المحادثات حسب التصنيف:`);
    byCategory.forEach((entries, category) => {
      lines.push(``, `▪️ ${category} (${entries.length}):`);
      for (const entry of entries) {
        const joinedQuestions = entry.questions.slice(0, 3).map((q) => `«${q.slice(0, 90)}»`).join(" | ");
        lines.push(`  - ${entry.phone} (ردّ عليه: ${entry.agent}): ${entry.summary}`);
        lines.push(`    الرسائل: ${joinedQuestions}`);
      }
    });
  }

  return { dateKey, text: lines.join("\n") };
}

function splitReportIntoChunks(text: string, maxLen = 3500): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  const lines = text.split("\n");
  let current = "";
  for (const line of lines) {
    if (current.length + line.length + 1 > maxLen && current) {
      chunks.push(current.trim());
      current = line;
    } else {
      current = current ? `${current}\n${line}` : line;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

export async function queueDailyWhatsAppReport(options?: { manual?: boolean; now?: Date }) {
  const now = options?.now || new Date();
  const settings = await whatsappSettings.findOne({ _id: "main" });
  const targetPhone = String(settings?.dailyReportPhone || DEFAULT_DAILY_REPORT_PHONE).trim();
  const { dateKey, text } = await buildDailyWhatsAppReport(now);
  const chunks = splitReportIntoChunks(text);
  const dedupePrefix = options?.manual
    ? `daily-report-manual:${dateKey}:${Date.now()}`
    : `daily-report:${dateKey}`;

  for (let i = 0; i < chunks.length; i += 1) {
    const chunkText = chunks.length > 1 ? `(${i + 1}/${chunks.length})\n${chunks[i]}` : chunks[i];
    await enqueueWhatsAppMessage({
      phone: targetPhone,
      text: chunkText,
      kind: "support",
      dedupeKey: `${dedupePrefix}:${i}`,
      metadata: { dailyReport: true, dateKey },
    });
  }

  if (!options?.manual) {
    await whatsappSettings.updateOne(
      { _id: "main" },
      { $set: { lastDailyReportDate: dateKey, lastDailyReportSentAt: now } },
      { upsert: true },
    );
  }

  return { dateKey, targetPhone, chunks: chunks.length };
}
