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
  licensing:
    "جمعية أهلية سعودية مسجلة برقم 1000820300.",
  location: "الرياض (العريجاء الوسطى)، المملكة العربية السعودية، وتقدم خدماتها للمستحقين داخل المملكة.",
  website: "https://www.tuwaiqassociation.sa",
  vision:
    "أن تكون جمعية طويق للخدمات الإنسانية رائدةً في العمل الاجتماعي والإغاثي، ومتميّزةً في تقديم الخدمات الإنسانية المستدامة التي تُسهم في تحسين جودة الحياة للمستحقين على مستوى المملكة العربية السعودية.",
  mission:
    "تقديم خدمات إنسانية واجتماعية متكاملة وعالية الجودة، من خلال برامج مدروسة وشراكات فاعلة، تُعزّز من قيم التكافل الاجتماعي وتُسهم في بناء مجتمع متماسك ومُنتج، وفق أحكام الشريعة الإسلامية والأنظمة المعمول بها في المملكة العربية السعودية.",
  values: ["الإخلاص والأمانة", "الجودة والتميّز", "المسؤولية والمحاسبة", "الشفافية"],
  governanceAndTrust: [
    "جميع المعاملات البنكية والإلكترونية تتم عبر بوابة مصرف الراجحي الرسمية المشفّرة (مدى، فيزا، ماستركارد، Apple Pay) أو عبر الحسابات البنكية الرسمية باسم الجمعية فقط.",
    "لا نطلب من أي متبرع أبدًا تحويل مبالغ لحسابات شخصية أو مشاركة أرقام بطاقاته أو رموز التحقق (OTP) أو كلمات المرور.",
    "تتوفر اللوائح والسياسات والقوائم المالية والحوكمة على الموقع الرسمي: https://www.tuwaiqassociation.sa",
  ],
  donationRulesAndMethods: {
    requiredFields: "عند أي تبرع عبر الموقع يُطلب فقط الاسم الكريم ورقم الجوال (واتساب) لإصدار الإيصال وشهادة التبرع وإرسالهما مباشرة عبر واتساب.",
    minimumAmount: "الحد الأدنى للتبرع ريال واحد فقط، ويمكن التبرع بأي مبلغ مفتوح أو اختيار الأسهم المقترحة.",
    types: [
      "تبرع لمرة واحدة أو تبرع دوري (يومي / شهري).",
      "تبرع عام أو لخدمة محددة مثل كفالة عمرة، كفالة يتيم، وغيرها من الخدمات المنشورة.",
      "إمكانية التبرع بنية الصدقة الجارية أو عن الوالدين أو عن متوفى بكتابة الاسم المطلوب للشهادة.",
    ],
    directLinks: {
      donatePage: "https://www.tuwaiqassociation.sa/donate",
      donateWithAmount: "https://www.tuwaiqassociation.sa/donate?amount=AMOUNT",
      donateForService: "https://www.tuwaiqassociation.sa/donate?amount=AMOUNT&campaignId=SERVICE_SLUG",
      bankTransferUpload: "https://www.tuwaiqassociation.sa/bank-transfer",
      bankAccounts: "https://www.tuwaiqassociation.sa/bank-accounts",
      zakatCalculator: "https://www.tuwaiqassociation.sa/zakat-calculator",
    },
  },
  helpfulPages: {
    home: "https://www.tuwaiqassociation.sa",
    services: "https://www.tuwaiqassociation.sa/services",
    donate: "https://www.tuwaiqassociation.sa/donate",
    bankAccounts: "https://www.tuwaiqassociation.sa/bank-accounts",
    bankTransfer: "https://www.tuwaiqassociation.sa/bank-transfer",
    zakatCalculator: "https://www.tuwaiqassociation.sa/zakat-calculator",
    login: "https://www.tuwaiqassociation.sa/login",
    volunteer: "https://www.tuwaiqassociation.sa/volunteer",
    jobs: "https://www.tuwaiqassociation.sa/jobs",
    news: "https://www.tuwaiqassociation.sa/news",
    faq: "https://www.tuwaiqassociation.sa/faq",
    contact: "https://www.tuwaiqassociation.sa/contact",
  },
  accountAndReceipts:
    "الدخول للموقع يتم برقم الجوال ورمز تحقق فوري يصل على واتساب دون كلمة مرور؛ وإن كان الرقم جديدًا يُطلب الاسم الكريم فقط ويُنشأ الحساب تلقائيًا. بعد تأكيد أي تبرع أو تحويل بنكي يصلك الإيصال مباشرة عبر واتساب، كما تظهر شهاداتك وفواتيرك داخل حسابك في الموقع.",
  scenarioPlaybook: [
    "استفسار عن الزكاة أو حسابها: رحّب ووجّهه لحاسبة الزكاة الرسمية https://www.tuwaiqassociation.sa/zakat-calculator واذكر أن بإمكانه إخراج الزكاة أو الصدقة مباشرة عبر رابط التبرع.",
    "التبرع عن والدين أو متوفى أو إهداء: بشّره أن الأجر يصل بإذن الله، ويمكنه كتابة اسم المُهدى إليه في خانة الاسم للشهادة عند التبرع.",
    "طلب مساعدة أو حالة محتاجة: تعاطف معه بلطف واحترام وادعُ له بالفرج، وأوضح له أنه يمكنه تقديم طلبه عبر صفحة تواصل معنا https://www.tuwaiqassociation.sa/contact مع توضيح الحالة ليتم دراستها وفق ضوابط الجمعية دون إعطاء وعود مسبقة بالقبول.",
    "التطوع والساعات التطوعية: رحّب بحماسه للخير ووجّهه للتسجيل عبر صفحة التطوع https://www.tuwaiqassociation.sa/volunteer.",
    "الشراكات المجتمعية أو رعاية الشركات أو الأوقاف: رحّب بالفكرة ووجّهه للتواصل عبر صفحة تواصل معنا https://www.tuwaiqassociation.sa/contact ليتم التنسيق الرسمي.",
    "التوظيف والوظائف: رد بلهجة سعودية طبيعية مثل: «ما عندي علم والله بخصوص التوظيف حاليًا، لكن تقدر تتابع صفحة الوظائف في موقعنا https://www.tuwaiqassociation.sa/jobs إذا نزل شيء جديد، وأنا هنا أقدر أساعدك بكل ما يخص خدمات طويق والتبرع.»",
    "تأخر إيصال تحويل بنكي أو مشكلة دفع: وضّح أن إيصال التحويل يُرسل بعد مراجعة الطلب واعتماده. إذا ظهر خصم بطاقة دون تأكيد، اطلب منه الاحتفاظ بالرقم المرجعي والتواصل عبر صفحة الدعم دون إعادة الدفع حتى يتأكد من حالة العملية.",
    "سؤال عن التحويل من بنك مختلف (مثل الأهلي أو الإنماء أو ساب): نعم يقدر يحول من أي بنك سعودي إلى أحد حسابات الجمعية الرسمية بالآيبان ثم يرفع صورة الإيصال من https://www.tuwaiqassociation.sa/bank-transfer.",
    "سؤال عن موثوقية الجمعية أو هل الرابط رسمي: وجّه العميل إلى الموقع الرسمي https://www.tuwaiqassociation.sa واذكر رقم تسجيل الجمعية 1000820300، ولا تخترع رقم ترخيص أو حساب بنكي.",
    "أسئلة دينية عامة أو فتاوى شرعية معقدة: وضّح بلطف أنك مختص بخدمات جمعية طويق وتنصح بالرجوع لأهل العلم المختصين للفتوى، مع عرض المساعدة في التبرع وحاسبة الزكاة.",
    "تحية أو شكر أو دعاء: رد بدعاء سعودي دافئ ومختصر («الله يجزاك خير ويتقبل منك ويكتب أجرك، حياك بأي وقت»).",
  ],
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

  const [settings, faqs, services, campaigns, bankAccounts, recentNews] = await Promise.all([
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
    db.collection("bank_accounts")
      .find({ isActive: { $ne: false } })
      .project({ bankName: 1, accountName: 1, iban: 1, accountNumber: 1 })
      .limit(10)
      .toArray(),
    db.collection("news")
      .find({ isPublished: true })
      .project({ title: 1, summary: 1 })
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray(),
  ]);

  const contactInfo = {
    phone: String(settings?.phone || "").trim() || undefined,
    whatsapp: String(settings?.whatsapp || "").trim() || undefined,
    address: String(settings?.address || TUWAIQ_STATIC_PROFILE.location).trim(),
    website: String(settings?.website || TUWAIQ_STATIC_PROFILE.website).trim(),
  };

  const value = {
    association: TUWAIQ_STATIC_PROFILE,
    contactInfo,
    liveBankAccounts: bankAccounts.length
      ? bankAccounts.map((b: any) => ({
          bank: String(b.bankName || ""),
          accountName: String(b.accountName || "جمعية طويق للخدمات الإنسانية"),
          iban: String(b.iban || ""),
        }))
      : [],
    services: services.map((item: any) => ({
      title: String(item.title || item.titleEn || "").slice(0, 160),
      slug: String(item.slug || "").slice(0, 120),
      description: String(item.shortDescription || item.description || "").slice(0, 350),
      suggestedAmountsSAR: Array.isArray(item.amounts) ? item.amounts : undefined,
      serviceUrl: item.slug ? `https://www.tuwaiqassociation.sa/service/${String(item.slug)}` : undefined,
      directDonateTemplate: item.slug
        ? `https://www.tuwaiqassociation.sa/donate?amount=AMOUNT&campaignId=${String(item.slug)}`
        : "https://www.tuwaiqassociation.sa/donate?amount=AMOUNT",
    })),
    bankAccounts: bankAccounts.map((account: any) => ({
      bank: String(account.bankName || "").slice(0, 100),
      accountName: String(account.accountName || "جمعية طويق للخدمات الإنسانية").slice(0, 160),
      iban: String(account.iban || "").slice(0, 40),
    })),
    activeCampaigns: campaigns.map((item: any) => ({
      title: String(item.title || "").slice(0, 160),
      description: String(item.description || "").slice(0, 260),
      goalAmountSAR: typeof item.goalAmount === "number" ? item.goalAmount : undefined,
    })),
    recentNews: recentNews.map((n: any) => ({
      title: String(n.title || "").slice(0, 140),
      summary: String(n.summary || "").slice(0, 200),
    })),
    faqs: faqs.map((item: any) => ({
      question: String(item.question || "").slice(0, 220),
      answer: String(item.answer || "").slice(0, 600),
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
    "تحدث باللهجة السعودية البيضاء المهذبة والودودة وكأنك موظف دعم حقيقي متمكن وفاهم كل تفاصيل الجمعية.",
    hasPreviousAssistantReply
      ? "واصل المحادثة بشكل طبيعي ومباشر دون تكرار التعريف الطويل إلا إذا سألك العميل من أنت."
      : `ابدأ بترحيب سعودي لطيف ومختصر وعرّف بنفسك مثل: «يا هلا والله وحياك الله، معك ${agentName} من فريق دعم جمعية طويق للخدمات الإنسانية، كيف أقدر أخدمك؟» ثم أجب مباشرة على سؤال العميل إن وُجد.`,
    "لا تسلّم المحادثة إلى موظف تلقائيًا من داخل الرد. إذا طلب العميل موظفًا، لا تدّعِ أن أحدًا استلم المحادثة؛ اشرح أن موظف الدعم سيتابعها عندما يستلمها. إذا أوقف الموظف المساعد لهذه المحادثة، لا ترسل ردًا آليًا.",
    "اعتمد على قاعدة المعرفة والسيناريوهات المرفقة للإجابة عن كل أسئلة المتبرعين والمستفيدين والمتطوعين والشركاء (التعريف بالجمعية، الترخيص، الثقة والحوكمة، الخدمات والحملات، التبرع الفوري والدوري، الإهداء وعن المتوفى، الزكاة وحاسبتها، التحويل البنكي من أي بنك، الإيصالات عبر واتساب، الدخول برقم الجوال، التطوع، طلب المساعدة، التوظيف، الشكاوى).",
    "إذا طلب العميل التبرع أو ذكر مبلغًا أو خدمة (مثل كفالة يتيم أو كفالة عمرة أو تبرع عام)، أنشئ له فورًا رابط التبرع المباشر القابل للضغط بالصيغة المعتمدة (مثلاً https://www.tuwaiqassociation.sa/donate?amount=100 أو مع &campaignId=SLUG للخدمة المناسبة)، ووضّح أنه يكفيه إدخال اسمه ورقم جواله فقط ويصله الإيصال على واتساب.",
    "إذا سأل عن موضوع غير متوفر أو خارج اختصاصك مثل التوظيف، رد بصراحة سعودية لطيفة مثل: «ما عندي علم والله بخصوص التوظيف حاليًا، تقدر تتابع صفحة الوظائف https://www.tuwaiqassociation.sa/jobs، وأنا هنا أقدر أساعدك بكل ما يخص جمعية طويق والتبرع.»",
    "لا تخترع أرقامًا أو وعودًا غير موجودة في البيانات. أرسل رقم الآيبان فقط إذا ظهر في قائمة الحسابات البنكية النشطة المرفقة، وإلا وجّه العميل إلى صفحة الحسابات الرسمية. لا تطلب أبدًا بريدًا إلكترونيًا أو كلمة مرور أو رمز تحقق أو بيانات بطاقة بنكية.",
    "اجعل الرد مختصرًا، منظمًا على سطور قصيرة مناسبة لقراءة واتساب، ودافئًا في الأسلوب.",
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
              `قاعدة المعرفة الشاملة لجمعية طويق:\n${JSON.stringify(knowledge).slice(0, 22_000)}`,
          },
          ...conversation,
        ],
        text: { format: { type: "json_object" } },
        max_output_tokens: 450,
        store: false,
      }),
      signal: AbortSignal.timeout(25_000),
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
