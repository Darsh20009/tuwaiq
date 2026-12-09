import { db } from "../../db";
import { whatsappMessages } from "./whatsapp-store";

type AssistantResult = { reply: string; handoff: boolean };

function redactPrivateText(value: string) {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[بريد محجوب]")
    .replace(/\bSA\d{22}\b/gi, "[بيانات محجوبة]")
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, "[بيانات محجوبة]")
    .replace(/(?:\+?\d[\d\s().-]{8,}\d)/g, "[رقم محجوب]")
    .slice(0, 1200);
}

async function loadPublicKnowledge() {
  const [faqs, services] = await Promise.all([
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
      .project({ title: 1, titleEn: 1, shortDescription: 1, description: 1, slug: 1 })
      .sort({ sortOrder: 1 })
      .limit(60)
      .toArray(),
  ]);

  return {
    faqs: faqs.map((item: any) => ({
      question: String(item.question || "").slice(0, 300),
      answer: String(item.answer || "").slice(0, 1000),
    })),
    services: services.map((item: any) => ({
      title: String(item.title || item.titleEn || "").slice(0, 160),
      description: String(item.shortDescription || item.description || "").slice(0, 600),
      slug: String(item.slug || "").slice(0, 100),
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
    "أنت مساعد دعم عربي لجمعية طويق للخدمات الإنسانية.",
    "أجب باختصار وبأسلوب مهذب، مستندًا فقط إلى المعلومات العامة المعتمدة المرفقة.",
    "لا تخمّن المبالغ أو المواعيد أو السياسات، ولا تعد العميل بنتيجة أو إجراء غير مؤكد.",
    "لا تطلب كلمات مرور أو رموز تحقق. لا تكشف بيانات متبرع أو تبرع أو حساب.",
    "إذا طلب العميل حالة تبرع أو حسابًا شخصيًا، أو لم تكفِ المعلومات، اجعل handoff=true.",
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
            content: `معلومات عامة منشورة للجمعية:\n${JSON.stringify(knowledge).slice(0, 18_000)}`,
          },
          ...conversation,
        ],
        text: { format: { type: "json_object" } },
        max_output_tokens: 300,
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
    const reply = typeof parsed.reply === "string" ? parsed.reply.trim().slice(0, 1200) : "";
    if (!reply) return { reply: "سأحوّل استفسارك إلى فريق خدمة العملاء للرد عليك.", handoff: true };
    return { reply, handoff: parsed.handoff === true };
  } catch {
    return { reply: "سأحوّل استفسارك إلى فريق خدمة العملاء للرد عليك.", handoff: true };
  }
}
