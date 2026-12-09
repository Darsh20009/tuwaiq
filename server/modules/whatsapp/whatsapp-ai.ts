import { db } from "../../db";
import { whatsappMessages } from "./whatsapp-store";

type AssistantResult = { reply: string; handoff: boolean };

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
    "التحويل البنكي إلى الحسابات الرسمية المعتمدة للجمعية مع إمكانية رفع إيصال التحويل عبر: https://www.tuwaiqassociation.sa/bank-transfer",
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
  receiptsAndLogin: "بعد تأكيد التبرع يصدر إيصال وشهادة تبرع، ويمكن تسجيل الدخول للموقع برقم الجوال عبر رمز واتساب أو كلمة المرور لمتابعة التبرعات والشهادات.",
};

function redactPrivateText(value: string) {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[بريد محجوب]")
    .replace(/\bSA\d{22}\b/gi, "[بيانات محجوبة]")
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, "[بيانات محجوبة]")
    .replace(/(?:\+?\d[\d\s().-]{8,}\d)/g, "[رقم محجوب]")
    .slice(0, 1200);
}

async function loadPublicKnowledge() {
  const [settings, faqs, services, campaigns] = await Promise.all([
    db.collection("settings").findOne({}),
    db.collection("faqs")
      .find({ isActive: true })
      .project({ question: 1, answer: 1 })
      .sort({ order: 1 })
      .limit(60)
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
      .limit(60)
      .toArray(),
    db.collection("campaigns")
      .find({ status: { $in: ["active", "published"] } })
      .project({ title: 1, description: 1, goalAmount: 1, currentAmount: 1, category: 1 })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray(),
  ]);

  const contactInfo = {
    phone: String(settings?.phone || "").trim() || undefined,
    whatsapp: String(settings?.whatsapp || "").trim() || undefined,
    email: String(settings?.email || "").trim() || undefined,
    address: String(settings?.address || "").trim() || undefined,
    website: String(settings?.website || TUWAIQ_STATIC_PROFILE.website).trim(),
  };

  return {
    association: TUWAIQ_STATIC_PROFILE,
    contactInfo,
    services: services.map((item: any) => ({
      title: String(item.title || item.titleEn || "").slice(0, 160),
      description: String(item.shortDescription || item.description || "").slice(0, 600),
      suggestedAmountsSAR: Array.isArray(item.amounts) ? item.amounts : undefined,
      url: item.slug ? `https://www.tuwaiqassociation.sa/service/${String(item.slug)}` : undefined,
    })),
    activeCampaigns: campaigns.map((item: any) => ({
      title: String(item.title || "").slice(0, 160),
      description: String(item.description || "").slice(0, 400),
      goalAmountSAR: typeof item.goalAmount === "number" ? item.goalAmount : undefined,
    })),
    faqs: faqs.map((item: any) => ({
      question: String(item.question || "").slice(0, 300),
      answer: String(item.answer || "").slice(0, 1000),
    })),
  };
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

export async function generateWhatsAppSupportReply(phone: string): Promise<AssistantResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return { reply: "سأحوّل استفسارك إلى فريق خدمة العملاء للرد عليك.", handoff: true };
  }

  const [knowledge, recentMessages] = await Promise.all([
    loadPublicKnowledge(),
    whatsappMessages.find({ conversationId: phone })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray(),
  ]);
  const conversation = recentMessages.reverse().map((message: any) => ({
    message,
  })).filter(({ message }) =>
    message.direction === "inbound" || message.aiGenerated === true,
  ).map(({ message }) => ({
    role: message.direction === "outbound" ? "assistant" : "user",
    content: redactPrivateText(String(message.text || "")),
  }));

  const instructions = [
    "أنت المساعد الرسمي الذكي لجمعية طويق للخدمات الإنسانية على واتساب.",
    "رحّب بالعملاء بحفاوة ولطف (مثل رد التحية بأحسن منها) وأجب بالعربية الواضحة والمختصرة والمهذبة.",
    "استند فقط إلى المعلومات الرسمية المعتمدة المرفقة عن جمعية طويق: الهوية، الترخيص، الرؤية والرسالة والقيم، الخدمات المنشورة، الحملات النشطة، الحسابات البنكية الرسمية، طرق التبرع، الروابط، وبيانات التواصل.",
    "عند سؤال العميل «من أنتم؟» أو عن الجمعية، عرّف بجمعية طويق للخدمات الإنسانية، ترخيصها الرسمي، رسالتها، وأبرز خدماتها المتاحة مع رابط الموقع.",
    "عند رغبة العميل في التبرع، اعرض له الخدمات المتاحة ورابط التبرع المباشر أو الحسابات البنكية الرسمية بوضوح.",
    "لا تخمّن معلومات أو مبالغ أو مواعيد غير موجودة، ولا تعد العميل بنتيجة أو استثناء غير مؤكد.",
    "لا تطلب كلمات مرور أو رموز تحقق أو بيانات بطاقات بنكية، ولا تكشف أي بيانات خاصة بمتبرع أو حساب.",
    "إذا استفسر العميل عن حالة تبرعه الشخصي أو استرداد مبلغ أو طلب مساعدة كحالة مستفيد أو طلب موظفًا، أو لم تكفِ المعلومات المتاحة، أجب بلطف أنك ستحوّل طلبه لفريق خدمة العملاء واجعل handoff=true.",
    "أعد JSON فقط بالشكل: {\"reply\":\"نص الرد بالعربية\",\"handoff\":false}.",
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
            content: `المعلومات الرسمية المعتمدة لجمعية طويق للخدمات الإنسانية:\n${JSON.stringify(knowledge).slice(0, 22_000)}`,
          },
          ...conversation,
        ],
        text: { format: { type: "json_object" } },
        max_output_tokens: 450,
        store: false,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      return { reply: "سأحوّل استفسارك إلى فريق خدمة العملاء للرد عليك.", handoff: true };
    }
    const payload: any = await response.json();
    const raw = extractOutputText(payload);
    const parsed = JSON.parse(raw);
    const reply = typeof parsed.reply === "string" ? parsed.reply.trim().slice(0, 1500) : "";
    if (!reply) return { reply: "سأحوّل استفسارك إلى فريق خدمة العملاء للرد عليك.", handoff: true };
    return { reply, handoff: parsed.handoff === true };
  } catch {
    return { reply: "سأحوّل استفسارك إلى فريق خدمة العملاء للرد عليك.", handoff: true };
  }
}
