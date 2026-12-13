import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Bot, CheckCircle2, CircleAlert, Loader2, MessageCircle, RefreshCw, Send, Unlink, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

type WhatsAppStatus = {
  connection: "connected" | "qr" | "connecting" | "disconnected" | "logged_out" | "offline";
  qr?: string | null;
  phone?: string | null;
  lastError?: string | null;
  connectedAt?: string | null;
  workerHeartbeatAt?: string | null;
  assistantEnabled: boolean;
  aiConfigured: boolean;
  qiroxFallbackAvailable?: boolean;
  lastOutboundProvider?: "baileys" | "qirox" | null;
  dailyReportPhone?: string;
  lastDailyReportDate?: string | null;
  queue: { waiting: number; failed: number; needsReview: number };
};

type Conversation = {
  _id: string;
  phone: string;
  lastMessagePreview?: string;
  lastMessageAt?: string;
  unreadCount?: number;
  aiEnabled?: boolean;
  handoffRequested?: boolean;
  automationPausedUntil?: string | null;
};

type ChatMessage = {
  _id: string;
  direction: "inbound" | "outbound";
  text: string;
  createdAt: string;
  aiGenerated?: boolean;
  kind?: string;
};

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      ...(options?.body ? { "Content-Type": "application/json" } : {}),
      ...options?.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || "تعذر تنفيذ الطلب.");
  return payload as T;
}

const connectionNames: Record<WhatsAppStatus["connection"], string> = {
  connected: "متصل",
  qr: "بانتظار مسح QR",
  connecting: "جارٍ الاتصال",
  disconnected: "غير متصل",
  logged_out: "تحتاج الجلسة إلى إعادة ربط",
  offline: "العامل غير متصل",
};

export default function AdminWhatsApp() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [selectedId, setSelectedId] = useState("");
  const [reply, setReply] = useState("");

  const statusKey = ["admin", "whatsapp", "status"];
  const conversationsKey = ["admin", "whatsapp", "conversations"];
  const messagesKey = ["admin", "whatsapp", "messages", selectedId];

  const statusQuery = useQuery({
    queryKey: statusKey,
    queryFn: () => requestJson<WhatsAppStatus>("/api/admin/whatsapp/status"),
    refetchInterval: 4000,
    retry: false,
  });
  const conversationsQuery = useQuery({
    queryKey: conversationsKey,
    queryFn: () => requestJson<Conversation[]>("/api/admin/whatsapp/conversations"),
    refetchInterval: 8000,
    retry: false,
  });
  const messagesQuery = useQuery({
    queryKey: messagesKey,
    queryFn: () => requestJson<{ messages: ChatMessage[] }>(`/api/admin/whatsapp/conversations/${selectedId}/messages`),
    enabled: Boolean(selectedId),
    refetchInterval: 5000,
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: ({ url, method, body }: { url: string; method: string; body: Record<string, unknown> }) =>
      requestJson(url, { method, body: JSON.stringify(body) }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: statusKey }),
        queryClient.invalidateQueries({ queryKey: conversationsKey }),
        queryClient.invalidateQueries({ queryKey: messagesKey }),
      ]);
    },
    onError: (error: Error) => toast({ title: "تعذر تنفيذ العملية", description: error.message, variant: "destructive" }),
  });

  const status = statusQuery.data;
  const statusUnavailable = statusQuery.isError;
  const statusErrorMessage = statusQuery.error instanceof Error ? statusQuery.error.message : "";
  const conversations = conversationsQuery.data || [];
  const selectedConversation = useMemo(
    () => conversations.find((conversation) => conversation._id === selectedId),
    [conversations, selectedId],
  );
  const messages = messagesQuery.data?.messages || [];

  const toggleAssistant = () => {
    if (!status) return;
    mutation.mutate({
      url: "/api/admin/whatsapp/assistant",
      method: "PATCH",
      body: { enabled: !status.assistantEnabled },
    });
  };

  const sendReply = () => {
    if (!selectedId || !reply.trim()) return;
    mutation.mutate({
      url: `/api/admin/whatsapp/conversations/${selectedId}/reply`,
      method: "POST",
      body: { text: reply.trim() },
    }, {
      onSuccess: () => {
        setReply("");
        toast({ title: "أُضيف الرد إلى الطابور" });
      },
    } as any);
  };

  const isStaffTakeover = Boolean(
    selectedConversation &&
      (selectedConversation.aiEnabled === false ||
        (selectedConversation.automationPausedUntil &&
          new Date(selectedConversation.automationPausedUntil) > new Date())),
  );

  const setConversationAiEnabled = (enabled: boolean) => {
    if (!selectedConversation) return;
    mutation.mutate(
      {
        url: `/api/admin/whatsapp/conversations/${selectedId}/automation`,
        method: "PATCH",
        body: { enabled },
      },
      {
        onSuccess: () => {
          toast({
            title: enabled
              ? "تم إرجاع المحادثة للذكاء الاصطناعي"
              : "تم استلام المحادثة — يمكنك الرد الآن",
          });
        },
      } as any,
    );
  };

  const requestReconnect = (resetAuth = false) => {
    mutation.mutate(
      {
        url: "/api/admin/whatsapp/reconnect",
        method: "POST",
        body: { resetAuth },
      },
      {
        onSuccess: () => {
          toast({
            title: resetAuth ? "جارٍ إعادة تهيئة الجلسة وتوليد QR جديد" : "جارٍ إعادة الاتصال وتحديث QR",
          });
        },
      } as any,
    );
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-emerald-100 p-3 text-emerald-800"><MessageCircle className="h-6 w-6" /></div>
          <div>
            <h1 className="text-2xl font-bold">واتساب ودعم العملاء</h1>
            <p className="mt-1 text-sm text-muted-foreground">ربط رقم واتساب، إدارة طابور الإرسال، والرد على المحادثات.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm">
          {status?.connection === "connected" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <CircleAlert className="h-4 w-4 text-amber-600" />}
          <span>
            {statusUnavailable
              ? statusErrorMessage.includes("غير مفعّلة") ? "واتساب غير مفعّل" : "تعذّر التحقق"
              : status ? connectionNames[status.connection] : "جارٍ التحقق"}
          </span>
          {status?.phone && <span className="text-muted-foreground">({status.phone})</span>}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">ربط الرقم</h2>
              {!statusUnavailable && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => requestReconnect(status?.connection === "logged_out")}
                    disabled={mutation.isPending}
                    className="gap-1.5 text-xs"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${mutation.isPending ? "animate-spin" : ""}`} />
                    {status?.connection === "connected"
                      ? "إعادة الاتصال"
                      : status?.connection === "qr" || status?.connection === "logged_out"
                        ? "تحديث QR"
                        : "بدء الربط"}
                  </Button>
                  {status?.connection === "connected" && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={mutation.isPending}
                          className="gap-1.5 text-xs"
                        >
                          <Unlink className="h-3.5 w-3.5" />
                          فك الربط
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent dir="rtl">
                        <AlertDialogHeader>
                          <AlertDialogTitle>فك ربط رقم واتساب؟</AlertDialogTitle>
                          <AlertDialogDescription>
                            سيُسجّل خروج الجهاز الحالي ويحذف جلسة الربط المحفوظة، ثم يبدأ إنشاء QR جديد. ستحتاج إلى مسحه بهاتف الجمعية لإعادة الاتصال.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>إلغاء</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => requestReconnect(true)}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          >
                            فك الربط وإنشاء QR
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
              )}
            </div>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">امسح رمز QR بهاتف الجمعية من واتساب ← الأجهزة المرتبطة.</p>
            {status?.qr ? (
              <div className="mt-4 flex flex-col items-center gap-2 rounded-lg border border-dashed p-4">
                <QRCodeSVG value={status.qr} size={208} level="M" />
                <span className="text-center text-xs text-muted-foreground">الرمز مؤقت وسري. لا تحفظه ولا تشاركه.</span>
              </div>
            ) : (
              <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-muted-foreground">
                {statusUnavailable
                  ? (
                    <>
                      <p>{statusErrorMessage || "تعذّر قراءة حالة واتساب من خادم الموقع."}</p>
                      {statusErrorMessage.includes("غير مفعّلة") && (
                        <p className="mt-2">
                          فعّل WHATSAPP_SEND_ENABLED=true على خادم API في بيئة Production ثم أعد نشره.
                        </p>
                      )}
                    </>
                  )
                  : status?.connection === "connected"
                    ? "تم ربط الرقم بنجاح. سيعاد الاتصال تلقائيًا عند إعادة تشغيل العامل."
                    : status?.connection === "qr"
                      ? "انتهت صلاحية QR. اضغط «تحديث QR» لتوليد رمز جديد."
                      : "جارٍ تجهيز الاتصال وعرض رمز QR..."}
              </div>
            )}
            {status?.lastError && <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{status.lastError}</p>}
            <div className={`mt-3 rounded-lg p-3 text-xs ${status?.qiroxFallbackAvailable ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
              {status?.qiroxFallbackAvailable
                ? `الإرسال الاحتياطي إلى Qirox جاهز عند انقطاع QR${status.lastOutboundProvider ? ` · آخر إرسال: ${status.lastOutboundProvider === "qirox" ? "Qirox" : "واتساب المرتبط"}` : ""}.`
                : "الإرسال الاحتياطي إلى Qirox غير مهيأ على عامل Render."}
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-slate-50 p-2"><b className="block text-base">{status?.queue.waiting ?? "—"}</b>في الطابور</div>
              <div className="rounded-lg bg-slate-50 p-2"><b className="block text-base">{status?.queue.failed ?? "—"}</b>فشل الإرسال</div>
              <div className="rounded-lg bg-slate-50 p-2"><b className="block text-base">{status?.queue.needsReview ?? "—"}</b>تحتاج مراجعة</div>
            </div>
          </section>

          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-emerald-700" />
                <h2 className="font-bold">المجيب الذكي</h2>
              </div>
              <Button size="sm" variant={status?.assistantEnabled ? "default" : "outline"} onClick={toggleAssistant}
                disabled={!status?.aiConfigured || mutation.isPending}>
                {status?.assistantEnabled ? "مفعّل" : "متوقف"}
              </Button>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {status?.aiConfigured
                ? "يرد باللهجة السعودية بأسماء فريق الدعم (نورة، عثمان، فهد، ماجد، عبدالله) ويصدر روابط تبرع مباشرة دون تحويل المحادثة."
                : "المجيب الذكي غير مهيّأ على خدمة الإنتاج حاليًا."}
            </p>
          </section>

          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-sm">التقرير اليومي</h2>
              <Button
                size="sm"
                variant="outline"
                disabled={status?.connection !== "connected" || mutation.isPending}
                onClick={() =>
                  mutation.mutate(
                    { url: "/api/admin/whatsapp/daily-report/send", method: "POST", body: {} },
                    { onSuccess: () => toast({ title: "أُضيف التقرير اليومي إلى طابور الإرسال" }) } as any,
                  )
                }
              >
                إرسال الآن
              </Button>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              يُرسل تلقائيًا نهاية كل يوم (11:55 م بتوقيت الرياض) إلى الرقم {status?.dailyReportPhone || "0505793012"} مع تصنيف المحادثات وإجمالي التبرعات.
            </p>
          </section>
        </aside>

        <section className="grid min-h-[620px] overflow-hidden rounded-xl border bg-white shadow-sm md:grid-cols-[290px_minmax(0,1fr)]">
          <div className="border-b md:border-b-0 md:border-l">
            <div className="border-b p-4">
              <h2 className="font-bold">المحادثات</h2>
              <p className="mt-1 text-xs text-muted-foreground">{conversations.length} محادثة حديثة</p>
            </div>
            <div className="max-h-[560px] overflow-y-auto">
              {conversations.map((conversation) => (
                <button
                  key={conversation._id}
                  onClick={() => setSelectedId(conversation._id)}
                  className={`w-full border-b p-3 text-right transition-colors hover:bg-slate-50 ${selectedId === conversation._id ? "bg-emerald-50" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{conversation.phone}</span>
                    {!!conversation.unreadCount && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] text-white">{conversation.unreadCount}</span>}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{conversation.lastMessagePreview || "لا توجد رسالة"}</p>
                  {conversation.handoffRequested && <span className="mt-2 inline-flex items-center gap-1 text-[10px] text-amber-700"><UserRound className="h-3 w-3" />طلب موظفًا</span>}
                </button>
              ))}
              {!conversations.length && <p className="p-4 text-sm text-muted-foreground">ستظهر المحادثات الواردة هنا.</p>}
            </div>
          </div>

          <div className="flex min-h-[620px] flex-col">
            {selectedConversation ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold">{selectedConversation.phone}</h3>
                      {isStaffTakeover ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          <UserRound className="h-3 w-3" />
                          بإشراف الموظف
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                          <Bot className="h-3 w-3" />
                          الذكاء الاصطناعي يرد
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {isStaffTakeover
                        ? "أنت المستلم لهذه المحادثة الآن، والذكاء الاصطناعي متوقف حتى ترجعها له."
                        : "المحادثة في وضع المشاهدة فقط والذكاء الاصطناعي يتواصل مع العميل."}
                    </p>
                  </div>
                  {isStaffTakeover ? (
                    <Button
                      size="sm"
                      className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                      onClick={() => setConversationAiEnabled(true)}
                      disabled={mutation.isPending}
                      data-testid="button-return-to-ai"
                    >
                      <Bot className="h-4 w-4" />
                      إرجاع للذكاء الاصطناعي
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 border-amber-300 text-amber-900 hover:bg-amber-50"
                      onClick={() => setConversationAiEnabled(false)}
                      disabled={mutation.isPending}
                      data-testid="button-takeover-chat"
                    >
                      <UserRound className="h-4 w-4" />
                      استلام المحادثة
                    </Button>
                  )}
                </div>
                <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/60 p-4">
                  {messages.map((message) => (
                    <div key={message._id} className={`max-w-[85%] rounded-xl p-3 text-sm shadow-sm ${message.direction === "outbound" ? "mr-auto bg-emerald-100" : "ml-auto bg-white"}`}>
                      <p className="whitespace-pre-wrap break-words">{message.text}</p>
                      <div className="mt-2 flex justify-between gap-3 text-[10px] text-slate-500">
                        <span>{message.direction === "outbound" ? (message.aiGenerated ? "رد آلي" : "رد موظف/نظام") : "العميل"}</span>
                        <time>{message.createdAt ? new Date(message.createdAt).toLocaleString("ar-SA") : ""}</time>
                      </div>
                    </div>
                  ))}
                  {!messages.length && <p className="text-center text-sm text-muted-foreground">لا توجد رسائل محفوظة لهذه المحادثة.</p>}
                </div>
                <div className="border-t p-3">
                  {isStaffTakeover ? (
                    <>
                      <Textarea value={reply} onChange={(event) => setReply(event.target.value)} maxLength={4000} rows={3} placeholder="اكتب ردك للعميل..." />
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="gap-1.5 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                          onClick={() => setConversationAiEnabled(true)}
                          disabled={mutation.isPending}
                        >
                          <Bot className="h-4 w-4" />
                          إرجاع للذكاء الاصطناعي
                        </Button>
                        <Button onClick={sendReply} disabled={!reply.trim() || mutation.isPending} className="gap-2">
                          {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                          إرسال
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
                      <p className="text-xs text-muted-foreground">
                        أنت تشاهد المحادثة فقط ولم تستلمها. اضغط «استلام المحادثة» لإيقاف الذكاء الاصطناعي والرد بنفسك.
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1.5 border-amber-300 text-amber-900 hover:bg-amber-50"
                        onClick={() => setConversationAiEnabled(false)}
                        disabled={mutation.isPending}
                      >
                        <UserRound className="h-4 w-4" />
                        استلام المحادثة
                      </Button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-muted-foreground">
                <MessageCircle className="h-10 w-10 opacity-30" />
                <p>اختر محادثة لعرض الرسائل والرد عليها.</p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
