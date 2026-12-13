import assert from "node:assert/strict";
import test from "node:test";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/tuwaiq-test";
const { isWhatsAppEnabled, isWhatsAppProductionEnabled, normalizeWhatsAppPhone } =
  await import("../server/modules/whatsapp/whatsapp-store");
const { isQiroxFallbackEnabled, qiroxIdempotencyKey, sendWhatsAppViaQirox } =
  await import("../server/modules/whatsapp/qirox-client");

test("WhatsApp outbound gate stays closed outside production", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalFlag = process.env.WHATSAPP_SEND_ENABLED;
  const originalDevFlag = process.env.WHATSAPP_DEV_LIVE_TEST;
  try {
    process.env.NODE_ENV = "development";
    process.env.WHATSAPP_SEND_ENABLED = "true";
    assert.equal(isWhatsAppProductionEnabled(), false);
    process.env.WHATSAPP_DEV_LIVE_TEST = "true";
    assert.equal(isWhatsAppEnabled(), false);

    process.env.NODE_ENV = "production";
    delete process.env.WHATSAPP_SEND_ENABLED;
    assert.equal(isWhatsAppProductionEnabled(), false);

    process.env.WHATSAPP_SEND_ENABLED = "true";
    assert.equal(isWhatsAppProductionEnabled(), true);
    process.env.WHATSAPP_SEND_ENABLED = "1";
    assert.equal(isWhatsAppProductionEnabled(), false);
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalFlag === undefined) delete process.env.WHATSAPP_SEND_ENABLED;
    else process.env.WHATSAPP_SEND_ENABLED = originalFlag;
    if (originalDevFlag === undefined) delete process.env.WHATSAPP_DEV_LIVE_TEST;
    else process.env.WHATSAPP_DEV_LIVE_TEST = originalDevFlag;
  }
});

test("WhatsApp phone normalization accepts Saudi local and international formats", () => {
  assert.equal(normalizeWhatsAppPhone("050 123 4567"), "966501234567");
  assert.equal(normalizeWhatsAppPhone("+966501234567"), "966501234567");
  assert.equal(normalizeWhatsAppPhone("501234567"), "966501234567");
  assert.equal(normalizeWhatsAppPhone("invalid"), null);
});

test("Qirox fallback is production-only and needs both its key and project ID", () => {
  assert.equal(isQiroxFallbackEnabled({
    NODE_ENV: "development",
    WHATSAPP_SEND_ENABLED: "true",
    QIROX_WHATSAPP_API_KEY: "test-key",
    QIROX_WHATSAPP_PROJECT_ID: "test-project",
  }), false);
  assert.equal(isQiroxFallbackEnabled({
    NODE_ENV: "production",
    WHATSAPP_SEND_ENABLED: "true",
    QIROX_WHATSAPP_API_KEY: "test-key",
    QIROX_WHATSAPP_PROJECT_ID: "test-project",
  }), true);
  assert.equal(isQiroxFallbackEnabled({
    NODE_ENV: "production",
    WHATSAPP_SEND_ENABLED: "true",
    QIROX_WHATSAPP_PROJECT_ID: "test-project",
  }), false);
});

test("Qirox sends normalize recipients and use stable idempotency keys", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(JSON.stringify({ success: true, messageId: "qirox-message-1" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const job = {
    phone: "966501234567",
    text: "رمز دخولك إلى جمعية طويق: 123456",
    kind: "otp",
    dedupeKey: "otp:challenge-123",
  };
  const result = await sendWhatsAppViaQirox(job, {
    env: {
      NODE_ENV: "production",
      WHATSAPP_SEND_ENABLED: "true",
      QIROX_WHATSAPP_API_KEY: "test-only-key",
      QIROX_WHATSAPP_PROJECT_ID: "test-project",
    },
    fetcher,
  });
  const headers = new Headers(capturedInit?.headers);
  const body = JSON.parse(String(capturedInit?.body));

  assert.match(capturedUrl, /\/projects\/test-project\/whatsapp$/);
  assert.equal(headers.get("authorization"), "Bearer test-only-key");
  assert.equal(headers.get("idempotency-key"), qiroxIdempotencyKey(job.dedupeKey));
  assert.equal(body.recipient.phone, "+966501234567");
  assert.equal(body.code, "123456");
  assert.equal(body.message, job.text);
  assert.equal(result.providerMessageId, "qirox-message-1");
});
