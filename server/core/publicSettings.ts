import { DEFAULT_CONTACT_PHONE } from "../../shared/contact-settings";

const PUBLIC_SETTING_KEYS = [
  "associationName",
  "associationNameEn",
  "siteName",
  "siteNameEn",
  "phone",
  "email",
  "address",
  "website",
  "whatsapp",
  "twitter",
  "instagram",
  "facebook",
  "youtube",
  "logoUrl",
  "brandPrimaryColor",
  "brandAccentColor",
  "homeSections",
  "homeStats",
  "bankName",
  "bankAccountName",
  "bankIban",
  "showDonationStats",
  "enableRajhiPayment",
  "enableBankTransfer",
  "facebookPixelId",
  "snapchatPixelId",
  "tiktokPixelId",
  "umrahCost",
  "umrahEnabled",
  "hajjCost",
  "hajjEnabled",
] as const;

export function pickPublicSettings(settings: Record<string, unknown> | null | undefined) {
  return { phone: DEFAULT_CONTACT_PHONE, whatsapp: DEFAULT_CONTACT_PHONE, ...Object.fromEntries(
    PUBLIC_SETTING_KEYS
      .filter((key) => settings && Object.hasOwn(settings, key))
      .map((key) => [key, settings![key]]),
  ) };
}
