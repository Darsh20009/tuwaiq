import { z } from "zod";

export const HOME_SECTIONS = [
  { id: "hero", label: "البانر الرئيسي" },
  { id: "quickDonate", label: "التبرع السريع" },
  { id: "registerPrompt", label: "دعوة إنشاء حساب" },
  { id: "services", label: "الخدمات الإنسانية" },
  { id: "stats", label: "الإحصائيات" },
  { id: "about", label: "عن الجمعية" },
  { id: "leaderboard", label: "قائمة الشرف والتبرع" },
  { id: "news", label: "الأخبار" },
  { id: "jobs", label: "الوظائف" },
  { id: "volunteer", label: "التطوع" },
  { id: "devices", label: "تطبيقات الجوال" },
  { id: "siteBook", label: "ملخص أقسام الموقع" },
  { id: "cta", label: "الدعوة الختامية" },
] as const;

export const HISTORICAL_DONATION_DEFAULT = 3324;

export const DEFAULT_HOME_SECTIONS = HOME_SECTIONS.map(({ id }, order) => ({
  id,
  visible: true,
  order,
}));

export const siteAppearanceSchema = z.object({
  brandPrimaryColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  brandAccentColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  historicalDonationTotal: z.coerce.number().finite().min(0).max(1_000_000_000_000).optional(),
  homeSections: z.array(z.object({
    id: z.enum(HOME_SECTIONS.map((section) => section.id) as [typeof HOME_SECTIONS[number]["id"], ...typeof HOME_SECTIONS[number]["id"][]]),
    visible: z.boolean(),
    order: z.number().int().min(0).max(HOME_SECTIONS.length),
  })).max(HOME_SECTIONS.length).optional(),
}).strict().superRefine((appearance, ctx) => {
  const ids = appearance.homeSections?.map((section) => section.id) || [];
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["homeSections"], message: "لا يمكن تكرار قسم في ترتيب الصفحة" });
  }
});
