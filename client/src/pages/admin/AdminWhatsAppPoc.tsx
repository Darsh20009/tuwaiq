import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { AlertTriangle, CheckCircle2, Loader2, MessageCircle, Power, RefreshCw, Send, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

type PocStatus = {
  available: boolean;
  message?: string;
  connection?: "disconnected" | "connecting" | "connected" | "reconnecting" | "logged_out";
  qr?: string | null;
  phone?: string | null;
  lastError?: string | null;
  connectedAt?: string | null;
  internalTestOnly?: boolean;
};

type TestMessage = {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
};

const statusLabels: Record<NonNullable<PocStatus["connection"]>, string> = {
  disconnected: "غير متصل",
  connecting: "بانتظار الربط",
  connected: "متصل",
  reconnecting: "يحاول إعادة الاتصال",
  logged_out: "انتهت الجلسة",
};

async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      ...(options?.body ? { "Content-Type": "application/json" } : {}),
      ...options?.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.message || "تعذر تنفيذ الطلب.");
  }
  return payload as T;
}

export default function AdminWhatsAppPoc() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [phone, setPhone] = useState("");
  const [text, setText] = useState("هذه رسالة اختبار داخلية من جمعية طويق.");
  const statusKey = ["admin", "whatsapp-poc", "status"];
  const messagesKey = ["admin", "whatsapp-poc", "messages"];

  const statusQuery = useQuery({
    queryKey: statusKey,
    queryFn: () => apiRequest<PocStatus>("/api/admin/whatsapp-poc/status"),
    refetchInterval: 2500,
    retry: false,
  });
  const messagesQuery = useQuery({
    queryKey: messagesKey,
    queryFn: () => apiRequest<{ messages: TestMessage[] }>("/api/admin/whatsapp-poc/messages"),
    refetchInterval: 4000,
    retry: false,
  });

  const actionMutation = useMutation({
    mutationFn: ({ endpoint, body }: { endpoint: string; body?: Record<string, string> }) =>
      apiRequest<{ success: boolean }>(`/api/admin/whatsapp-poc/${endpoint}`, {
        method: "POST",
        body: body ? JSON.stringify(body) : undefined,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: statusKey }),
        queryClient.invalidateQueries({ queryKey: messagesKey }),
      ]);
    },
    onError: (error: Error) => {
      toast({ title: "تعذر تنفيذ العملية", description: error.message, variant: "destructive" });
    },
  });

  const status = statusQuery.data;
  const connected = status?.connection === "connected";
  const messages = messagesQuery.data?.messages || [];
  const connectionText = useMemo(() => {
    if (!status?.connection) return "جارٍ تحميل الحالة";
    return statusLabels[status.connection];
  }, [status?.connection]);

  const connect = () => actionMutation.mutate({ endpoint: "connect" });
  const sendTest = () => {
    actionMutation.mutate({
      endpoint: "send-test",
      body: { phone, text },
    }, {
      onSuccess: () => {
        toast({ title: "تم إرسال رسالة الاختبار يدويًا" });
        setText("");
      },
    });
  };
  const disconnect = () => {
    const confirmed = window.confirm("سيتم تسجيل خروج الجلسة وحذف ملف ربط الاختبار من هذه البيئة. هل تريد المتابعة؟");
    if (confirmed) actionMutation.mutate({ endpoint: "disconnect" });
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-6" dir="rtl">
      <header>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-emerald-100 p-3 text-emerald-800">
            <MessageCircle className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">تجربة واتساب الداخلية</h1>
            <p className="mt-1 text-sm text-muted-foreground">ربط QR واختبار يدوي محدود عبر Baileys.</p>
          </div>
        </div>
      </header>

      <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-1 text-sm leading-6">
            <p className="font-bold">هذه تجربة داخلية وليست نظام إنتاج.</p>
            <p>لا تستخدم رقم الجمعية الأساسي أو بيانات المتبرعين. لا توجد رسائل تلقائية أو تسجيل دخول للعملاء أو حملات. Baileys غير رسمي وقد تتوقف جلسته أو يتقيّد الرقم.</p>
          </div>
        </div>
      </section>

      {status?.available === false ? (
        <section className="rounded-xl border bg-white p-6 text-sm text-muted-foreground">
          {status.message || "تجربة Baileys متاحة في بيئة التطوير فقط."}
        </section>
      ) : (
        <>
          <section className="grid gap-4 md:grid-cols-[1fr_320px]">
            <div className="space-y-4 rounded-xl border bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm text-muted-foreground">حالة الاتصال</p>
                  <div className="mt-1 flex items-center gap-2 font-semibold">
                    {connected ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <Smartphone className="h-5 w-5 text-slate-500" />}
                    <span>{connectionText}</span>
                    {status?.phone && <span className="text-sm font-normal text-muted-foreground">({status.phone})</span>}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={connect}
                    disabled={actionMutation.isPending || connected || status?.connection === "connecting"}
                    className="gap-2"
                  >
                    {actionMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    ابدأ الربط
                  </Button>
                  <Button
                    variant="outline"
                    onClick={disconnect}
                    disabled={actionMutation.isPending || status?.connection === "disconnected"}
                    className="gap-2"
                  >
                    <Power className="h-4 w-4" />
                    فصل ومسح الجلسة
                  </Button>
                </div>
              </div>

              {status?.lastError && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{status.lastError}</p>}

              {status?.qr && (
                <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-5 text-center">
                  <p className="font-semibold">افتح واتساب في هاتف الاختبار ثم الأجهزة المرتبطة ثم ربط جهاز.</p>
                  <div className="rounded-lg bg-white p-3">
                    <QRCodeSVG value={status.qr} size={220} level="M" />
                  </div>
                  <p className="max-w-md text-xs leading-5 text-muted-foreground">
                    رمز الربط مؤقت وسري. لا تشاركه ولا تحفظ صورة له. بعد المسح ستظهر حالة الاتصال هنا.
                  </p>
                </div>
              )}

              {!status?.qr && !connected && (
                <p className="rounded-lg bg-slate-50 p-4 text-sm text-muted-foreground">
                  {statusQuery.isLoading ? "جارٍ التحقق من جلسة الاختبار..." : "اضغط «ابدأ الربط» لإظهار رمز QR."}
                </p>
              )}
            </div>

            <div className="rounded-xl border bg-white p-5 shadow-sm">
              <h2 className="font-bold">رسالة اختبار يدوية</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">تُرسل فقط بعد ضغطك على الزر، وبحد أقصى 3 رسائل في الدقيقة.</p>
              <label className="mt-4 block text-sm font-medium" htmlFor="whatsapp-test-phone">رقم هاتف الاختبار</label>
              <Input
                id="whatsapp-test-phone"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+9665xxxxxxxx"
                dir="ltr"
                className="mt-2 text-left"
              />
              <label className="mt-4 block text-sm font-medium" htmlFor="whatsapp-test-text">نص الرسالة</label>
              <Textarea
                id="whatsapp-test-text"
                value={text}
                onChange={(event) => setText(event.target.value)}
                maxLength={500}
                rows={4}
                className="mt-2"
              />
              <Button
                onClick={sendTest}
                disabled={!connected || !phone.trim() || !text.trim() || actionMutation.isPending}
                className="mt-3 w-full gap-2"
              >
                <Send className="h-4 w-4" />
                إرسال رسالة اختبار
              </Button>
            </div>
          </section>

          <section className="rounded-xl border bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-bold">الرسائل الواردة في هذه الجلسة</h2>
                <p className="mt-1 text-xs text-muted-foreground">تظهر الرسائل النصية المباشرة فقط، وتُحفظ في ذاكرة التشغيل مؤقتًا.</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => void messagesQuery.refetch()}>
                تحديث
              </Button>
            </div>
            {messages.length ? (
              <div className="mt-4 space-y-3">
                {messages.map((message) => (
                  <article key={message.id} className="rounded-lg bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                      <span>{message.sender}</span>
                      <time>{new Date(message.timestamp).toLocaleString("ar-SA")}</time>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm">{message.text}</p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-muted-foreground">لا توجد رسائل اختبار واردة بعد.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
