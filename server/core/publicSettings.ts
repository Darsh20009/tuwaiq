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
  if (!settings) return {};
  return Object.fromEntries(
    PUBLIC_SETTING_KEYS
      .filter((key) => Object.hasOwn(settings, key))
      .map((key) => [key, settings[key]]),
  );
}
