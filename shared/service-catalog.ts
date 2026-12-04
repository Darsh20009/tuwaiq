import { z } from "zod";

export const SERVICE_STATUSES = ["draft", "published", "hidden", "archived"] as const;
export const SERVICE_ICONS = ["heart", "home", "users", "baby", "hand-heart", "globe", "droplet", "book", "star"] as const;
export const SERVICE_THEMES = ["emerald", "sky", "amber", "violet", "rose", "blue", "teal", "orange"] as const;

export const serviceInputSchema = z.object({
  title: z.string().trim().min(2).max(100),
  titleEn: z.string().trim().max(100).optional().default(""),
  slug: z.string().trim().min(2).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "استخدم أحرفاً إنجليزية صغيرة وأرقاماً وشرطة فقط"),
  shortDescription: z.string().trim().max(240).optional().default(""),
  description: z.string().trim().min(2).max(3000),
  quote: z.string().trim().max(500).optional().default(""),
  imageUrl: z.string().trim().max(600).optional().default(""),
  icon: z.enum(SERVICE_ICONS).default("heart"),
  theme: z.enum(SERVICE_THEMES).default("emerald"),
  amounts: z.array(z.number().int().min(1).max(1_000_000)).min(1).max(10),
  minAmount: z.number().int().min(1).max(1_000_000).default(1),
  maxAmount: z.number().int().min(1).max(1_000_000).default(1_000_000),
  targetAmount: z.number().int().min(0).max(1_000_000_000).default(0),
  sortOrder: z.number().int().min(0).max(10_000).default(100),
  status: z.enum(SERVICE_STATUSES).default("draft"),
  bankName: z.string().trim().max(120).optional().default(""),
  bankIban: z.string().trim().max(60).optional().default(""),
}).superRefine((service, ctx) => {
  if (service.minAmount > service.maxAmount) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["maxAmount"], message: "الحد الأعلى يجب أن يساوي الحد الأدنى أو يزيد عليه" });
  }
  if (service.amounts.some((amount) => amount < service.minAmount || amount > service.maxAmount)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["amounts"], message: "المبالغ المقترحة يجب أن تقع بين الحدين الأدنى والأعلى" });
  }
  if (service.imageUrl && !service.imageUrl.startsWith("/") && !/^https:\/\/[^/]+/i.test(service.imageUrl)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["imageUrl"], message: "رابط الصورة يجب أن يبدأ بـ / أو https://" });
  }
});

export type ServiceInput = z.infer<typeof serviceInputSchema>;

export const LEGACY_SERVICE_DEFAULTS: ServiceInput[] = [
  {
    title: "كفالة حاج",
    titleEn: "",
    slug: "hajj",
    shortDescription: "اكفل حاجاً مسلماً ليؤدي فريضته ويدعو لك بظهر الغيب",
    description: "ساهم في تيسير أداء فريضة الحج لمن لا يستطيع تحمل تكاليفها.",
    quote: "الحج المبرور ليس له جزاء إلا الجنة",
    imageUrl: "/posters/poster-hajj.png",
    icon: "globe",
    theme: "emerald",
    amounts: [500, 5000, 12000],
    minAmount: 1,
    maxAmount: 1_000_000,
    targetAmount: 500_000,
    sortOrder: 10,
    status: "published",
    bankName: "مصرف الراجحي",
    bankIban: "SA3080 00058960801956792 3",
  },
  {
    title: "كفالة عمرة",
    titleEn: "",
    slug: "umrah",
    shortDescription: "اكفل معتمراً ليؤدي عمرته ويدعو لك.",
    description: "تيسير أداء العمرة للمحتاجين، مع تغطية تكاليف الإجراءات والانتقال والإقامة بالتنسيق مع الجهات المعتمدة.",
    quote: "العمرة إلى العمرة كفارة لما بينهما",
    imageUrl: "/images/service-umrah.png",
    icon: "globe",
    theme: "violet",
    amounts: [300, 500, 1000, 1500, 2000, 3000],
    minAmount: 1,
    maxAmount: 1_000_000,
    targetAmount: 300_000,
    sortOrder: 15,
    status: "published",
    bankName: "مصرف الراجحي",
    bankIban: "SA3080 00058960801956792 3",
  },
  {
    title: "كفالة أسر أرامل ومطلقات",
    titleEn: "",
    slug: "families",
    shortDescription: "أعن أسرة تستحق الدعم لتعيش بكرامة وأمان.",
    description: "دعم الأسر المستحقة بما يعينها على احتياجاتها الأساسية ويمنحها الاستقرار.",
    quote: "الساعي على الأرملة والمسكين كالمجاهد في سبيل الله",
    imageUrl: "/posters/poster-families.png",
    icon: "home",
    theme: "sky",
    amounts: [15, 100, 1250],
    minAmount: 1,
    maxAmount: 1_000_000,
    targetAmount: 800_000,
    sortOrder: 20,
    status: "published",
    bankName: "البنك العربي الوطني (ANB)",
    bankIban: "SA6930 4001080958103900018",
  },
  {
    title: "كفالة يتيم",
    titleEn: "",
    slug: "orphan",
    shortDescription: "كن سنداً ليتيم في رحلة حياته.",
    description: "ساهم في رعاية الأيتام وتوفير الدعم الذي يساعدهم على النمو والتعليم.",
    quote: "أنا وكافل اليتيم في الجنة كهاتين",
    imageUrl: "/posters/poster-orphan.png",
    icon: "baby",
    theme: "amber",
    amounts: [100, 350, 1250],
    minAmount: 1,
    maxAmount: 1_000_000,
    targetAmount: 600_000,
    sortOrder: 30,
    status: "published",
    bankName: "بنك البلاد",
    bankIban: "SA2315 0009991461280000007",
  },
  {
    title: "تفريج كربة",
    titleEn: "",
    slug: "relief",
    shortDescription: "ساهم في تخفيف ضائقة مستحق.",
    description: "مساندة الحالات الإنسانية الطارئة وتخفيف آثارها عن المستفيدين.",
    quote: "من نفّس عن مؤمن كربة نفّس الله عنه كربة من كرب يوم القيامة",
    imageUrl: "/posters/poster-relief.png",
    icon: "hand-heart",
    theme: "violet",
    amounts: [15, 50, 350],
    minAmount: 1,
    maxAmount: 1_000_000,
    targetAmount: 400_000,
    sortOrder: 40,
    status: "published",
    bankName: "مصرف الراجحي",
    bankIban: "SA3080 00058960801956793",
  },
];
