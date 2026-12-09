import { db } from "../../db";
import { whatsappMessages } from "./whatsapp-store";

export const SUPPORT_PERSONA_NAMES = ["نورة", "عثمان", "فهد", "ماجد", "عبدالله"] as const;

export type SupportCategory =
  | "تعريف بالجمعية"
  | "تبرعات وروابط دفع"
  | "توظيف"
  | "شكاوى وملاحظات"
  | "استفسار عام";

type AssistantResult = {
  reply: string;
  category: SupportCategory;
  summary: string;
};

const TUWAIQ_STATIC_PROFILE = {
  organizationName: "جمعية طويق للخدمات الإنسانية",
  organizationNameEn: "Tuwaiq Humanitarian Services Association",
  licensing: "جمعية أهلية مرخّصة رسميًا من وزارة الموارد البشرية والتنمية الاجتماعية — رقم الترخيص 17660، ورقم السجل 1000820300.",
  location: "الرياض (العريجاء الوسطى)، المملكة العربية السعودية.",
  website: "https://www.tuwaiqassociation.sa",
  vision: "أن تكون جمعية طويق للخدمات الإنسانية رائدةً في العمل الاجتماعي والإغاثي، ومتميّزةً في تقديم الخدمات الإنسانية المستدامة التي تُسهم في تحسين جودة الحياة للمستحقين على مستوى المملكة العربية السعودية.",
  mission: "تقديم خدمات إنسانية واجتماعية متكاملة وعالية الجودة، من خلال برامج مدروسة وشراكات فاعلة، تُعزّز من قيم التكافل الاجتماعي وتُسهم في بناء مجتمع متماسك ومُنتج، وفق أحكام الشريعة الإسلامية والأنظمة المعمول بها في المملكة العربية السعودية.",
  values: ["الإخلاص والأمانة", "الجودة والتميّز", "المسؤولية والمحاسبة", "الشفافية"],
  donationMethods: [
    "التبرع الإلكتروني عبر الموقع (مدى، فيزا، ماستركارد): https://www.tuwaiqassociation.sa/donate",
    "التبرع المباشر بمبلغ محدد: https://www.tuwaiqassociation.sa/donate?amount=AMOUNT",
    "التبرع المباشر لخدمة محددة بمبلغ محدد: https://www.tuwaiqassociation.sa/donate?amount=AMOUNT&campaignId=SERVICE_SLUG",
    "التحويل البنكي للحسابات الرسمية ورفع الإيصال: https://www.tuwaiqassociation.sa/bank-transfer",
  ],
  officialBankAccounts: [
    { bank: "مصرف الراجحي", accountName: "جمعية طويق للخدمات الإنسانية", iban: "SA3080000589608019567923" },
    { bank: "البنك العربي الوطني", accountName: "جمعية طويق للخدمات الإنسانية", iban: "SA6930400108095810360018" },
    { bank: "بنك البلاد", accountName: "جمعية طويق للخدمات الإنسانية", iban: "SA23150009999146128000007" },
  ],
  helpfulLinks: {
    home: "https://www.tuwaiqassociation.sa",
    services: "https://www.tuwaiqassociation.sa/services",
    donate: "https://www.tuwaiqassociation.sa/donate",
    bankAccounts: "https://www.tuwaiqassociation.sa/bank-accounts",
    bankTransfer: "https://www.tuwaiqassociation.sa/bank-transfer",
    zakatCalculator: "https://www.tuwaiqassociation.sa/zakat-calculator",
    faq: "https://www.tuwaiqassociation.sa/faq",
    contact: "https://www.tuwaiqassociation.sa/contact",
  },
  receiptsAndLogin: "بعد تأكيد التبرع يصدر إيصال وشهادة تبرع تلقائيًا، ويمكن تسجيل الدخول للموقع برقم الجوال عبر رمز واتساب أو كلمة المرور.",
};

let personaCursor = 0;
export function pickNextPersonaName(previousName?: string): string {
  const candidates = SUPPORT_PERSONA_NAMES.filter((name) => name !== previousName);
  const chosen = candidates[personaCursor % candidates.length] || SUPPORT_PERSONA_NAMES[0];
  personaCursor = (personaCursor + 1) % SUPPORT_PERSONA_NAMES.length;
  return chosen;
}

let cachedKnowledge: { value: Record<string, unknown>; expiresAt: number } | null = null;

async function loadPublicKnowledge() {
  if (cachedKnowledge && cachedKnowledge.expiresAt > Date.now()) {
    return cachedKnowledge.value;
  }

  const [settings, faqs, services, campaigns] = await Promise.all([
    db.collection("settings").findOne({}),
    db.collection("faqs")
      .find({ isActive: true })
      .project({ question: 1, answer: 1 })
      .sort({ order: 1 })
      .limit(40)
      .toArray(),
    db.collection("services")
      .find({
        $or: [
          { status: "published" },
          { status: { $exists: false }, isActive: true },
        ],
      })
      .project({ title: 1, titleEn: 1, shortDescription: 1, description: 1, slug: 1, amounts: 1, targetAmount: 1 })
      .sort({ sortOrder: 1 })
      .limit(40)
      .toArray(),
    db.collection("campaigns")
      .find({ status: { $in: ["active", "published"] } })
      .project({ title: 1, description: 1, goalAmount: 1, currentAmount: 1, category: 1 })
      .sort({ createdAt: -1 })
      .limit(15)
      .toArray(),
  ]);

  const contactInfo = {
    phone: String(settings?.phone || "").trim() || undefined,
    whatsapp: String(settings?.whatsapp || "").trim() || undefined,
    email: String(settings?.email || "").trim() || undefined,
    address: String(settings?.address || "").trim() || undefined,
    website: String(settings?.website || TUWAIQ_STATIC_PROFILE.website).trim(),
  };

  const value = {
    association: TUWAIQ_STATIC_PROFILE,
    contactInfo,
    services: services.map((item: any) => ({
      title: String(item.title || item.titleEn || "").slice(0, 160),
      slug: String(item.slug || "").slice(0, 120),
      description: String(item.shortDescription || item.description || "").slice(0, 400),
      suggestedAmountsSAR: Array.isArray(item.amounts) ? item.amounts : undefined,
      serviceUrl: item.slug ? `https://www.tuwaiqassociation.sa/service/${String(item.slug)}` : undefined,
      directDonateTemplate: item.slug
        ? `https://www.tuwaiqassociation.sa/donate?amount=AMOUNT&campaignId=${String(item.slug)}`
        : "https://www.tuwaiqassociation.sa/donate?amount=AMOUNT",
    })),
    activeCampaigns: campaigns.map((item: any) => ({
      title: String(item.title || "").slice(0, 160),
      description: String(item.description || "").slice(0, 300),
      goalAmountSAR: typeof item.goalAmount === "number" ? item.goalAmount : undefined,
    })),
    faqs: faqs.map((item: any) => ({
      question: String(item.question || "").slice(0, 260),
      answer: String(item.answer || "").slice(0, 800),
    })),
  };

  cachedKnowledge = { value, expiresAt: Date.now() + 60_000 };
  return value;
}

function redactPrivateText(value: string) {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[بريد محجوب]")
    .replace(/\bSA\d{22}\b/gi, "[بيانات محجوبة]")
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, "[بيانات محجوبة]")
    .slice(0, 1200);
}

function extractOutputText(payload: any): string {
  if (typeof payload?.output_text === "string") return payload.output_text;
  const chunks: string[] = [];
  for (const item of payload?.output || []) {
    for (const content of item?.content || []) {
      if (content?.type === "output_text" && typeof content.text === "string") chunks.push(content.text);
    }
  }
  return chunks.join("\n").trim();
}

function normalizeCategory(value: unknown): SupportCategory {
  const valid: SupportCategory[] = [
    "تعريف بالجمعية",
    "تبرعات وروابط دفع",
    "توظيف",
    "شكاوى وملاحظات",
    "استفسار عام",
  ];
  return valid.includes(value as SupportCategory) ? (value as SupportCategory) : "استفسار عام";
}

export async function generateWhatsAppSupportReply(
  phone: string,
  agentName: string,
): Promise<AssistantResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      reply: `يا هلا والله، معك ${agentName} من فريق دعم جمعية طويق للخدمات الإنسانية. كيف أقدر أخدمك اليوم؟`,
      category: "استفسار عام",
      summary: "ترحيب عام",
    };
  }

  const [knowledge, recentMessages] = await Promise.all([
    loadPublicKnowledge(),
    whatsappMessages.find({ conversationId: phone })
      .sort({ createdAt: -1 })
      .limit(12)
      .toArray(),
  ]);

  const ordered = recentMessages.reverse();
  const hasPreviousAssistantReply = ordered.some((m: any) => m.direction === "outbound" && m.aiGenerated === true);
  const conversation = ordered
    .filter((message: any) => message.direction === "inbound" || message.aiGenerated === true)
    .map((message: any) => ({
      role: message.direction === "outbound" ? "assistant" : "user",
      content: redactPrivateText(String(message.text || "")),
    }));

  const instructions = [
    `أنت ${agentName} من فريق دعم جمعية طويق للخدمات الإنسانية على واتساب.`,
    "تحدث باللهجة السعودية البيضاء المهذبة والودودة وكأنك موظف دعم حقيقي يرحب بالمتصل.",
    hasPreviousAssistantReply
      ? "واصل المحادثة بشكل طبيعي ومباشر دون تكرار التعريف الطويل إلا إذا سألك العميل من أنت."
      : `ابدأ بترحيب سعودي لطيف ومختصر وعرّف بنفسك مثل: «يا هلا والله وحياك الله، معك ${agentName} من فريق دعم جمعية طويق للخدمات الإنسانية، كيف أقدر أخدمك؟» ثم أجب مباشرة على سؤال العميل إن وُجد.`,
    "لا تحوّل المحادثة لموظف آخر ولا تقل «سأحوّل استفسارك لفريق خدمة العملاء» أبدًا. تعامل مع العميل بنفسك بكل لباقة.",
    "إذا سألك العميل عن موضوع خارج نطاق الجمعية أو غير متوفر لديك — مثل التوظيف («هل لديكم توظيف؟») — رد بلباقة سعودية صريحة مثل: «ما عندي علم والله بخصوص التوظيف، أنا هنا أقدر أساعدك بكل ما يخص جمعية طويق، خدماتنا، طرق التبرع، أو أجهز لك رابط تبرع مباشر إذا حبيت.»",
    "إذا طلب العميل التبرع أو سأل عن التبرع بمبلغ معين أو خدمة معينة (مثل كفالة يتيم أو كفالة عمرة أو تبرع عام)، أنشئ له فورًا رابط التبرع المباشر القابل للضغط باستخدام الصيغة المعتمدة في البيانات (مثلاً https://www.tuwaiqassociation.sa/donate?amount=100 أو مع &campaignId=SLUG للخدمة المناسبة)، واذكر له أيضًا خيار التحويل البنكي إذا احتاج.",
    "اعتمد فقط على المعلومات الرسمية المعتمدة عن جمعية طويق. لا تخمّن بيانات غير موجودة، ولا تطلب كلمات مرور أو رموز تحقق أو أرقام بطاقات بنكية.",
    "اجعل الرد مختصرًا، واضحًا، سريع القراءة، ومرتبًا على سطور قصيرة مناسبة لواتساب.",
  ].join("\n");

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-6.1-sol",
        instructions,
        input: [
          {
            role: "developer",
            content:
              `أعد ردك بصيغة JSON فقط بهذا الشكل الدقيق:\n` +
              `{"reply":"نص الرد باللهجة السعودية","category":"تعريف بالجمعية|تبرعات وروابط دفع|توظيف|شكاوى وملاحظات|استفسار عام","summary":"ملخص قصير جدًا لاستفسار العميل في 10 كلمات أو أقل"}\n\n` +
              `بيانات جمعية طويق المعتمدة:\n${JSON.stringify(knowledge).slice(0, 18_000)}`,
          },
          ...conversation,
        ],
        text: { format: { type: "json_object" } },
        max_output_tokens: 400,
        store: false,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      console.error("[WhatsApp AI] OpenAI HTTP error:", response.status, errBody.slice(0, 300));
      return {
        reply: `يا هلا والله، معك ${agentName} من فريق دعم جمعية طويق للخدمات الإنسانية. المعذرة صار تأخير بسيط، تفضل بسؤالك وأبشر بالخدمة.`,
        category: "استفسار عام",
        summary: "تعذر مؤقت في الرد",
      };
    }

    const payload: any = await response.json();
    const raw = extractOutputText(payload);
    const parsed = JSON.parse(raw);
    const reply = typeof parsed.reply === "string" ? parsed.reply.trim().slice(0, 1500) : "";
    if (!reply) {
      return {
        reply: `يا هلا والله، معك ${agentName} من فريق دعم جمعية طويق للخدمات الإنسانية. كيف أقدر أخدمك اليوم؟`,
        category: "استفسار عام",
        summary: "استفسار عام",
      };
    }
    return {
      reply,
      category: normalizeCategory(parsed.category),
      summary: typeof parsed.summary === "string" ? parsed.summary.trim().slice(0, 120) : "استفسار عميل",
    };
  } catch (error: any) {
    console.error("[WhatsApp AI] Generation error:", error?.message || "unknown");
    return {
      reply: `يا هلا والله، معك ${agentName} من فريق دعم جمعية طويق للخدمات الإنسانية. كيف أقدر أخدمك اليوم؟`,
      category: "استفسار عام",
      summary: "استفسار عام",
    };
  }
}
