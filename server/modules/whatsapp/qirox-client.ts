import { createHash } from "node:crypto";

type QiroxMessage = {
  phone: string;
  text: string;
  kind: string;
  dedupeKey: string;
  metadata?: Record<string, unknown>;
};

type QiroxEnvironment = Record<string, string | undefined>;

export function isQiroxFallbackEnabled(env: QiroxEnvironment = process.env): boolean {
  return env.NODE_ENV === "production"
    && env.WHATSAPP_SEND_ENABLED === "true"
    && Boolean(env.QIROX_WHATSAPP_API_KEY?.trim())
    && Boolean(env.QIROX_WHATSAPP_PROJECT_ID?.trim());
}

export function qiroxIdempotencyKey(dedupeKey: string): string {
  return createHash("sha256").update(dedupeKey).digest("hex");
}

export async function sendWhatsAppViaQirox(
  job: QiroxMessage,
  options: { env?: QiroxEnvironment; fetcher?: typeof fetch } = {},
): Promise<{ providerMessageId: string }> {
  const env = options.env || process.env;
  const apiKey = env.QIROX_WHATSAPP_API_KEY?.trim();
  const projectId = env.QIROX_WHATSAPP_PROJECT_ID?.trim();
  if (!apiKey || !projectId || !isQiroxFallbackEnabled(env)) {
    throw new Error("Qirox WhatsApp fallback is not configured for production.");
  }

  const phone = String(job.phone || "").replace(/\D/g, "");
  if (phone.length < 10 || phone.length > 15) {
    throw new Error("Qirox WhatsApp recipient is invalid.");
  }

  const idempotencyKey = qiroxIdempotencyKey(job.dedupeKey);
  const recipientName = String(job.metadata?.recipientName || "عميل جمعية طويق").slice(0, 120);
  const otpCode = job.kind === "otp"
    ? job.text.match(/(?:^|\D)(\d{6})(?:\D|$)/)?.[1]
    : undefined;
  const fetcher = options.fetcher || fetch;

  let response: Response;
  let responseText = "";
  try {
    response = await fetcher(
      `https://qiroxstudio.online/api/v1/projects/${encodeURIComponent(projectId)}/whatsapp`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          recipient: { phone: `+${phone}`, name: recipientName },
          platformName: "جمعية طويق للخدمات الإنسانية",
          clientName: "جمعية طويق للخدمات الإنسانية",
          ...(otpCode ? { code: otpCode } : {}),
          message: job.text,
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    responseText = await response.text();
  } catch (error: any) {
    const code = String(error?.cause?.code || error?.code || "NETWORK_ERROR");
    throw new Error(`Qirox transport error: ${code}`);
  }

  let payload: any = null;
  if (responseText) {
    try {
      payload = JSON.parse(responseText);
    } catch {
      payload = null;
    }
  }
  if (!response.ok || payload?.success === false) {
    throw new Error(`Qirox rejected WhatsApp request (${response.status}).`);
  }

  const providerMessageId = String(
    payload?.messageId || payload?.id || payload?.data?.messageId || payload?.data?.id || `qirox-${idempotencyKey}`,
  ).slice(0, 180);
  return { providerMessageId };
}
