import { z } from "zod";

export const DEFAULT_CONTACT_PHONE = "053 010 6176";

export function contactNumber(value: unknown): string {
  if (typeof value !== "string") return "";
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00966")) digits = digits.slice(2);
  if (/^05\d{8}$/.test(digits)) digits = `966${digits.slice(1)}`;
  else if (/^5\d{8}$/.test(digits)) digits = `966${digits}`;
  return /^9665\d{8}$/.test(digits) ? digits : "";
}

export function contactLinks(settings: { phone?: unknown; whatsapp?: unknown }) {
  const phone = contactNumber(settings.phone);
  const whatsapp = contactNumber(settings.whatsapp);
  return {
    phone: typeof settings.phone === "string" ? settings.phone : "",
    telephoneUrl: phone ? `tel:+${phone}` : "",
    whatsappUrl: whatsapp ? `https://wa.me/${whatsapp}` : "",
  };
}

const phoneSetting = z.string().trim().max(40).refine(
  (value) => value === "" || Boolean(contactNumber(value)),
  "أدخل رقم جوال سعودي صحيحاً أو اترك الخانة فارغة لإخفائه",
);
export const contactSettingsSchema = z.object({
  phone: phoneSetting.optional(),
  whatsapp: phoneSetting.optional(),
});
