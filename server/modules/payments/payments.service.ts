import mongoose from "mongoose";
import { PaymentModel, IPayment } from "../../models/Payment.model";
import { DonationModel } from "../../models/Donation.model";
import {
  initiateRajhiPayment,
  inquireRajhiPayment,
  resolveRajhiCredentials,
  resolveRajhiPaymentCredentials,
  RajhiTransportError,
  RajhiGatewayResponseError,
  verifyRajhiCallback,
} from "../../rajhi";
import { updateDonationStatus, createDonation, getDonationById } from "../donations/donations.service";
import { sendEmail } from "../../mail";
import { AppError, ValidationError } from "../../core/errors";
import { db } from "../../db";
import { fireNotifyAdmins } from "../../core/notifications";
import { getPublicBaseUrl } from "../../core/publicUrl";

export class RajhiInitiationUnknownError extends AppError {
  readonly code = "RAJHI_RESULT_UNKNOWN";

  constructor(readonly donationId: string) {
    super(
      "لم يصلنا رد مؤكد من بوابة الدفع. لا تعاود الدفع الآن؛ استخدم رقم المتابعة للتحقق من حالة الطلب.",
      503,
    );
    this.name = "RajhiInitiationUnknownError";
  }
}

export class RajhiGatewayRejectedError extends AppError {
  readonly code = "RAJHI_GATEWAY_REJECTED";

  constructor(
    readonly donationId: string,
    readonly supportId?: string,
  ) {
    super(
      "رفضت بوابة الراجحي طلب بدء الدفع أو أعادت ردًا غير صالح. لا تعاود المحاولة قبل مراجعة حالة الطلب.",
      502,
    );
    this.name = "RajhiGatewayRejectedError";
  }
}

async function getSiteSettings(): Promise<Record<string, any>> {
  try {
    const settings = await db.collection("settings").findOne({});
    return settings || {};
  } catch {
    return {};
  }
}

// ========== Al Rajhi (Neoleap) ==========
export async function initiateRajhi(params: {
  amount: number;
  donorName: string;
  donorEmail: string;
  donorPhone: string;
  donationType: string;
  serviceId?: string;
  userId?: string;
  campaignId?: string;
}): Promise<{ redirectUrl: string; donationId: string }> {
  if (process.env.NODE_ENV !== "production" && process.env.RAJHI_ENVIRONMENT?.trim().toLowerCase() !== "test") {
    throw new AppError(
      "الدفع الحي غير متاح من معاينة Replit. ضع بيانات الإنتاج في Vercel Production، واستخدم بيانات اختبار منفصلة للمعاينة.",
      503,
    );
  }
  const siteSettings = process.env.NODE_ENV === "production" ? await getSiteSettings() : {};
  const credentialResolution = resolveRajhiPaymentCredentials(siteSettings);

  if (!credentialResolution.configured || !credentialResolution.credentials) {
    if (process.env.NODE_ENV !== "production") {
      throw new AppError(
        "بيانات اختبار الراجحي غير مكتملة. استخدم متغيرات RAJHI_TEST_* مع بيئة الاختبار فقط.",
        503,
      );
    }
    throw new ValidationError("إعدادات بوابة الراجحي غير مكتملة");
  }
  const { tranportalId, tranportalPassword, resourceKey } = credentialResolution.credentials;

  const donation = await createDonation({
    amount: params.amount,
    type: params.donationType,
    serviceId: params.serviceId,
    paymentMethod: "rajhi",
    donorName: params.donorName,
    donorEmail: params.donorEmail,
    donorPhone: params.donorPhone,
    userId: params.userId,
    campaignId: params.campaignId,
  });

  const donationId = (donation._id as any).toString();

  // Always use the production domain for Al Rajhi callbacks.
  // REPLIT_DEV_DOMAIN is only for dev previews — using it would send callbacks
  // to an ephemeral URL that may change on restart, causing lost payments.
  const baseUrl = getPublicBaseUrl(process.env.BASE_URL);
  const callbackUrl = `${baseUrl}/api/donations/rajhi-callback`;
  console.log("[Rajhi] Callback URL:", callbackUrl);

  // Server-to-server JSON API call → get PaymentID → return browser redirect URL
  let result;
  try {
    result = await initiateRajhiPayment({
      tranportalId,
      tranportalPassword,
      resourceKey,
      amountSAR: params.amount,
      orderId: donationId,
      approvalUrl: callbackUrl,
      errorUrl: callbackUrl,
    });
  } catch (error) {
    if (error instanceof RajhiTransportError) {
      throw new RajhiInitiationUnknownError(donationId);
    }
    if (error instanceof RajhiGatewayResponseError) {
      throw new RajhiGatewayRejectedError(donationId, error.supportId);
    }
    throw error;
  }

  await DonationModel.findByIdAndUpdate(donation._id, {
    rajhiRef: result.paymentId,
  });

  await PaymentModel.create({
    donationId: donation._id,
    provider: "rajhi",
    transactionId: result.paymentId,
    amount: params.amount,
    status: "pending",
  });

  return { redirectUrl: result.redirectUrl, donationId };
}

export async function handleRajhiCallback(body: any): Promise<string | false> {
  const siteSettings = await getSiteSettings();
  const credentialResolution = resolveRajhiCredentials(siteSettings);
  if (!credentialResolution.configured || !credentialResolution.credentials) return false;
  const { tranportalId, tranportalPassword, resourceKey } = credentialResolution.credentials;

  const result = verifyRajhiCallback(body, resourceKey);
  const orderId = result.orderId
    || body.OrderID || body.orderId
    || body.trackId || body.trackid || body.TrackID
    || body.ref     || body.Ref;

  if (!orderId) return false;

  let finalSuccessful = result.successful;

  // CRITICAL: Never mark as failed without inquiry confirmation from Rajhi.
  // Callback decryption failures or unclear results should always be verified
  // via direct inquiry (action 8) before marking a donation as failed.
  if (!result.successful) {
    try {
      const baseUrl = getPublicBaseUrl(process.env.BASE_URL);
      const cbUrl   = `${baseUrl}/api/donations/rajhi-callback`;
      const donationForInq = await getDonationById(orderId);
      const rajhiRef = (donationForInq as any)?.rajhiRef;
      const inq = await inquireRajhiPayment({
        tranportalId, tranportalPassword, resourceKey, orderId,
        paymentId: rajhiRef && rajhiRef !== orderId ? rajhiRef : undefined,
        errorUrl: cbUrl, responseUrl: cbUrl,
      });
      console.warn("[payments.service] Inquiry for", orderId, "→", inq.queried, inq.successful, inq.result);
      if (inq.queried) {
        finalSuccessful = inq.successful;
      } else {
        // Could not reach Rajhi — leave as pending, never mark failed
        console.warn("[payments.service] Rajhi callback unverified for", orderId, "— leaving pending");
        return false;
      }
    } catch (e) {
      console.error("[payments.service] Inquiry error:", (e as Error).message, "— leaving pending");
      return false;
    }
  }

  // SAFETY: never mark as failed — only confirmed or leave as pending
  if (!finalSuccessful) {
    console.warn("[payments.service] Payment not confirmed for", orderId, "— leaving pending");
    return false;
  }
  const status = "confirmed";
  await updateDonationStatus({ _id: orderId }, status);

  await PaymentModel.findOneAndUpdate(
    { donationId: new mongoose.Types.ObjectId(orderId), provider: "rajhi" },
    {
      status: "success",
      paidAt: new Date(),
    }
  );

  // NOTE: updateDonationStatus (above) already sends confirmation email with PDF attachments,
  // fires push notifications to the donor + admins, AND fires the CAPI event. No need to duplicate here.

  // Return donationId so the controller can include it in the redirect URL.
  return orderId;
}

// ========== Bank Transfer ==========
export async function initiateBankTransfer(params: {
  amount: number;
  donorName: string;
  donorEmail?: string;
  donorPhone?: string;
  donationType: string;
  serviceId?: string;
  bankTransferPhoto?: string;
  userId?: string;
  campaignId?: string;
}): Promise<{ donationId: string; message: string }> {
  const donation = await createDonation({
    amount: params.amount,
    type: params.donationType,
    serviceId: params.serviceId,
    paymentMethod: "bank_transfer",
    donorName: params.donorName,
    donorEmail: params.donorEmail,
    donorPhone: params.donorPhone,
    userId: params.userId,
    campaignId: params.campaignId,
  });

  if (params.bankTransferPhoto) {
    await DonationModel.findByIdAndUpdate(donation._id, { bankTransferPhoto: params.bankTransferPhoto });
  }

  await PaymentModel.create({
    donationId: donation._id,
    provider: "bank_transfer",
    amount: params.amount,
    status: "pending",
  });

  if (params.donorEmail) {
    await sendEmail({
      to: params.donorEmail,
      subject: "استلام طلب التحويل البنكي - جمعية طويق",
      html: `<div dir="rtl"><h2>شكراً ${params.donorName}</h2><p>تم استلام طلب التحويل البنكي بمبلغ ${params.amount} ريال.</p><p>سيتم مراجعة التحويل وتأكيده خلال 24 ساعة.</p></div>`,
    }).catch(() => {});
  }

  return {
    donationId: (donation._id as any).toString(),
    message: "تم إرسال طلب التحويل البنكي بنجاح، سيتم مراجعته وتأكيده",
  };
}

export async function getPayments(filter?: { provider?: string; status?: string }): Promise<IPayment[]> {
  const query: any = {};
  if (filter?.provider) query.provider = filter.provider;
  if (filter?.status) query.status = filter.status;
  return PaymentModel.find(query).sort({ createdAt: -1 }).populate("donationId");
}
