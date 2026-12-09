import { Router } from "express";
import { requireAuth } from "../../core/auth.middleware";
import { RecurringDonationModel } from "../../models/RecurringDonation.model";
import { initiateRajhi } from "../payments/payments.service";
import { validateDonationTarget } from "../donations/donations.service";
import { normalizeMobileNumber } from "../../core/authSecurity";
import { enqueueWhatsAppMessage, isWhatsAppEnabled } from "../whatsapp/whatsapp-store";

const router = Router();

// ─── Helpers ─────────────────────────────────────────────────────────────────

function calcNextDate(frequency: "daily" | "monthly", from: Date = new Date()): Date {
  const next = new Date(from);
  if (frequency === "daily") next.setDate(next.getDate() + 1);
  else next.setMonth(next.getMonth() + 1);
  return next;
}

// ─── Core processor (also used by the scheduler) ─────────────────────────────

export async function processDueRecurring(): Promise<{ processed: number; errors: number }> {
  const now = new Date();
  const due = await RecurringDonationModel.find({
    status: "active",
    nextChargeDate: { $lte: now },
    chargesRemaining: { $gt: 0 },
    donorPhone: { $exists: true, $ne: "" },
  });

  let processed = 0;
  let errors = 0;

  for (const item of due) {
    try {
      try {
        await validateDonationTarget({
          amount: item.amount,
          type: item.type || "general",
          serviceId: item.serviceId?.toString(),
          campaignId: item.campaignId?.toString(),
        });
      } catch {
        await RecurringDonationModel.findByIdAndUpdate(item._id, {
          status: "paused",
          nextChargeDate: undefined,
        });
        errors++;
        console.warn(`[Recurring] Paused ${item._id}: donation target is no longer available`);
        continue;
      }
      const { redirectUrl } = await initiateRajhi({
        amount: item.amount,
        donorName: item.donorName || "متبرع كريم",
        donorEmail: item.donorEmail || "",
        donorPhone: item.donorPhone || "",
        donationType: item.type || "general",
        serviceId: item.serviceId?.toString(),
        userId: item.userId?.toString(),
        campaignId: item.campaignId?.toString(),
      });

      if (!isWhatsAppEnabled()) {
        throw new Error("إرسال رابط التبرع عبر واتساب غير مفعّل.");
      }
      await enqueueWhatsAppMessage({
        phone: item.donorPhone,
        text: [
          `حان موعد تبرعك الدوري يا ${item.donorName || "متبرعنا الكريم"}.`,
          `المبلغ: ${item.amount} ريال سعودي.`,
          `الدفعات المتبقية: ${item.chargesRemaining}.`,
          `لإتمام التبرع بأمان عبر مصرف الراجحي: ${redirectUrl}`,
        ].join("\n"),
        kind: "receipt",
        dedupeKey: `recurring-payment:${item._id.toString()}:${item.chargeCount + 1}`,
        metadata: { recurringDonationId: item._id.toString() },
      });

      const newRemaining = item.chargesRemaining - 1;
      const updateData: any = {
        chargeCount: item.chargeCount + 1,
        lastChargeDate: now,
        chargesRemaining: newRemaining,
        totalCharged: (item.totalCharged || 0) + item.amount,
        nextChargeDate: calcNextDate(item.frequency as "daily" | "monthly", now),
      };
      if (newRemaining <= 0) {
        updateData.status = "completed";
      }

      await RecurringDonationModel.findByIdAndUpdate(item._id, updateData);
      processed++;
      console.log(`[Recurring] Queued WhatsApp payment link for ${item._id} — remaining: ${newRemaining}`);
    } catch (err: any) {
      errors++;
      console.error(`[Recurring] Failed for ${item._id}:`, err.message);
    }
  }

  return { processed, errors };
}

// ─── Routes ──────────────────────────────────────────────────────────────────

// GET /api/recurring
router.get("/", requireAuth, async (req, res) => {
  try {
    const items = await RecurringDonationModel.find({ userId: (req.user as any)?._id }).sort({ createdAt: -1 });
    res.json({ success: true, data: items });
  } catch {
    res.status(500).json({ success: false, message: "خطأ في الخادم" });
  }
});

// POST /api/recurring
router.post("/", requireAuth, async (req, res) => {
  try {
      const {
        amount, type, serviceId, campaignId, frequency, duration,
        paymentMethod, donorName, donorPhone,
      } = req.body;
      const effectiveName = String(donorName || (req.user as any)?.name || "").trim();
      const effectivePhone = normalizeMobileNumber(donorPhone || (req.user as any)?.mobile || (req.user as any)?.phone || "");

      if (effectiveName.length < 2) {
        return res.status(400).json({ success: false, message: "الاسم الكريم مطلوب لإتمام التبرع الدوري." });
      }
      if (!/^5\d{8}$/.test(effectivePhone)) {
        return res.status(400).json({ success: false, message: "رقم الجوال (واتساب) مطلوب لإتمام التبرع الدوري." });
      }

    if (!amount || !frequency || !duration) {
      return res.status(400).json({ success: false, message: "المبلغ والتكرار والمدة مطلوبة" });
    }
    if (!["daily", "monthly"].includes(frequency)) {
      return res.status(400).json({ success: false, message: "نوع التكرار غير صحيح" });
    }
    const maxDuration = frequency === "daily" ? 365 : 24;
    if (duration < 1 || duration > maxDuration) {
      return res.status(400).json({ success: false, message: "المدة خارج النطاق المسموح به" });
    }

    const linkedService = await validateDonationTarget({
      amount: Number(amount),
      type: type || "general",
      serviceId: serviceId ? String(serviceId) : undefined,
      campaignId: campaignId ? String(campaignId) : undefined,
    });
    const nextChargeDate = calcNextDate(frequency as "daily" | "monthly");

    const item = await RecurringDonationModel.create({
      userId: (req.user as any)?._id,
      amount,
      type: type || "general",
      campaignId: campaignId || undefined,
      serviceId: linkedService?._id,
      serviceKey: linkedService?.key,
      serviceTitleSnapshot: linkedService?.title,
      serviceSlugSnapshot: linkedService?.slug,
      frequency,
      duration,
      chargesRemaining: duration - 1,
      paymentMethod: paymentMethod || "rajhi",
      donorName: effectiveName,
      donorPhone: effectivePhone,
      nextChargeDate,
      status: "active",
      totalCharged: 0,
      chargeCount: 0,
    });

    res.json({ success: true, data: item });
  } catch (err: any) {
    console.error("[Recurring] create error:", err);
    res.status(err?.statusCode || 400).json({ success: false, message: err?.message || "خطأ في الخادم" });
  }
});

// PATCH /api/recurring/:id
router.patch("/:id", requireAuth, async (req, res) => {
  try {
    const { status } = req.body;
    const item = await RecurringDonationModel.findOneAndUpdate(
      { _id: req.params.id, userId: (req.user as any)?._id },
      { status },
      { new: true }
    );
    if (!item) return res.status(404).json({ success: false, message: "لم يُعثر على الاشتراك" });
    res.json({ success: true, data: item });
  } catch {
    res.status(500).json({ success: false, message: "خطأ في الخادم" });
  }
});

// DELETE /api/recurring/:id
router.delete("/:id", requireAuth, async (req, res) => {
  try {
    await RecurringDonationModel.findOneAndDelete({ _id: req.params.id, userId: (req.user as any)?._id });
    res.json({ success: true });
  } catch {
    res.status(500).json({ success: false, message: "خطأ في الخادم" });
  }
});

// POST /api/recurring/process-due — admin-triggerable
router.post("/process-due", async (req, res) => {
  const adminKey = req.headers["x-admin-key"];
  if (!process.env.JWT_SECRET || adminKey !== process.env.JWT_SECRET) {
    return res.status(403).json({ success: false, message: "غير مصرح" });
  }
  try {
    const result = await processDueRecurring();
    res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: "خطأ داخلي — يرجى المحاولة مرة أخرى" });
  }
});

export default router;
