import assert from "node:assert/strict";
import test from "node:test";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/tuwaiq-test";
const { isWhatsAppProductionEnabled, normalizeWhatsAppPhone } =
  await import("../server/modules/whatsapp/whatsapp-store");

test("WhatsApp outbound gate stays closed outside production", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalFlag = process.env.WHATSAPP_SEND_ENABLED;
  try {
    process.env.NODE_ENV = "development";
    process.env.WHATSAPP_SEND_ENABLED = "true";
    assert.equal(isWhatsAppProductionEnabled(), false);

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
  }
});

test("WhatsApp phone normalization accepts Saudi local and international formats", () => {
  assert.equal(normalizeWhatsAppPhone("050 123 4567"), "966501234567");
  assert.equal(normalizeWhatsAppPhone("+966501234567"), "966501234567");
  assert.equal(normalizeWhatsAppPhone("501234567"), "966501234567");
  assert.equal(normalizeWhatsAppPhone("invalid"), null);
});
