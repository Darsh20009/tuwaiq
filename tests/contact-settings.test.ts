import assert from "node:assert/strict";
import { test } from "node:test";
import { contactLinks, contactNumber, contactSettingsSchema, DEFAULT_CONTACT_PHONE } from "../shared/contact-settings";
import { pickPublicSettings } from "../server/core/publicSettings";

test("contact numbers normalize local and international Saudi formats", () => {
  for (const phone of ["053 010 6176", "530106176", "+966 53 010 6176", "00966530106176"]) {
    assert.equal(contactNumber(phone), "966530106176");
  }
  assert.equal(contactLinks({ phone: DEFAULT_CONTACT_PHONE, whatsapp: DEFAULT_CONTACT_PHONE }).whatsappUrl, "https://wa.me/966530106176");
});

test("clearing settings hides contact links without restoring defaults", () => {
  assert.deepEqual(contactLinks({ phone: "", whatsapp: "" }), { phone: "", telephoneUrl: "", whatsappUrl: "" });
  assert.equal(pickPublicSettings({ phone: "", whatsapp: "" }).whatsapp, "");
  assert.equal(pickPublicSettings(null).phone, DEFAULT_CONTACT_PHONE);
  assert.equal(contactSettingsSchema.safeParse({ phone: "", whatsapp: "" }).success, true);
});

test("edited numbers replace old links and unsafe values are rejected", () => {
  assert.equal(contactLinks({ phone: "0501234567", whatsapp: "0501234567" }).telephoneUrl, "tel:+966501234567");
  assert.equal(contactSettingsSchema.safeParse({ whatsapp: "javascript:alert(1)" }).success, false);
  assert.equal(contactSettingsSchema.safeParse({ phone: 530106176 }).success, false);
  assert.equal(contactLinks({ whatsapp: "invalid" }).whatsappUrl, "");
});
