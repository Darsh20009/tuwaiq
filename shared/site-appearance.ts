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

export const HOME_STATS = [
  { id: "beneficiaries", label: "مستفيد", value: "+8,350" },
  { id: "projects", label: "مشروع منجز", value: "+450" },
  { id: "donors", label: "متبرع كريم", value: "+1,200" },
  { id: "donations", label: "إجمالي التبرعات (ر.س)", value: "" },
] as const;

export type HomeStatId = typeof HOME_STATS[number]["id"];
export type HomeStat = { id: HomeStatId; label: string; value: string };

export const DEFAULT_HOME_SECTIONS = HOME_SECTIONS.map(({ id }, order) => ({
  id,
  visible: true,
  order,
}));

const homeStatSchema = z.object({
  id: z.enum(HOME_STATS.map((stat) => stat.id) as [HomeStatId, ...HomeStatId[]]),
  label: z.string().trim().min(1).max(60),
  value: z.string().max(30),
});

export const siteAppearanceSchema = z.object({
  brandPrimaryColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  brandAccentColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  historicalDonationTotal: z.coerce.number().finite().min(0).max(1_000_000_000_000).optional(),
  homeStats: z.array(homeStatSchema).max(HOME_STATS.length).optional(),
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
  const statIds = appearance.homeStats?.map((stat) => stat.id) || [];
  if (new Set(statIds).size !== statIds.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["homeStats"], message: "لا يمكن تكرار إحصائية في الصفحة الرئيسية" });
  }
});
