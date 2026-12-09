import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Award, CalendarDays, CalendarPlus, Check, CheckCircle2, ChevronLeft,
  CircleAlert, Clock3, Coins, Edit3, Eye, EyeOff, Heart, History,
  KeyRound, LockKeyhole, Pause, Play, RefreshCw, ShieldCheck, Sparkles, UserRound,
  X, XCircle,
} from "lucide-react";
import type { Donation } from "@shared/schema";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Recurring = {
  _id: string;
  amount?: number;
  frequency?: string;
  status?: string;
  type?: string;
  nextChargeDate?: string;
  chargeCount?: number;
  totalCharged?: number;
  duration?: number;
};
type TabKey = "donations" | "recurring" | "points" | "privacy" | "security";

const formatMoney = (value: number) => Number(value || 0).toLocaleString("ar-SA");
const formatDate = (value?: string | Date) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("ar-SA", { year: "numeric", month: "short", day: "numeric" });
};
const donationConfirmed = (item: Donation) =>
  [item.status, item.paymentStatus].some((status) => ["confirmed", "success"].includes(String(status || "").toLowerCase()));
const donationFailed = (item: Donation) =>
  [item.status, item.paymentStatus].some((status) => ["failed", "rejected"].includes(String(status || "").toLowerCase()));
const donationRefunded = (item: Donation) =>
  [item.status, item.paymentStatus].some((status) => String(status || "").toLowerCase() === "refunded");
const typeLabel = (type?: string) => ({
  general: "صدقة عامة", zakat: "زكاة", waqf: "وقف", water: "سقيا الماء",
  "ramadan-basket": "سلة رمضانية", iftar: "إفطار صائم",
}[type || ""] || type || "تبرع عام");

function getTier(points: number) {
  if (points >= 50000) return { label: "بلاتيني", next: 0, floor: 50000 };
  if (points >= 20000) return { label: "ذهبي", next: 50000, floor: 20000 };
  if (points >= 5000) return { label: "فضي", next: 20000, floor: 5000 };
  return { label: "برونزي", next: 5000, floor: 0 };
}

function calendarDate(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}
function calendarLink(record: Recurring) {
  const start = record.nextChargeDate ? new Date(record.nextChargeDate) : new Date();
  start.setHours(10, 0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const daily = record.frequency === "daily";
  const count = record.duration || (daily ? 30 : 12);
  const title = daily ? "تبرع يومي - جمعية طويق" : "تبرع شهري - جمعية طويق";
  const details = `تبرع دوري بمبلغ ${formatMoney(Number(record.amount || 0))} ريال سعودي - ${typeLabel(record.type)}`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${calendarDate(start)}/${calendarDate(end)}&recur=${encodeURIComponent(`RRULE:FREQ=${daily ? "DAILY" : "MONTHLY"};COUNT=${count}`)}&details=${encodeURIComponent(details)}&sf=true&output=xml`;
}
function downloadCalendar(record: Recurring) {
  const start = record.nextChargeDate ? new Date(record.nextChargeDate) : new Date();
  start.setHours(10, 0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const daily = record.frequency === "daily";
  const count = record.duration || (daily ? 30 : 12);
  const title = daily ? "تبرع يومي - جمعية طويق" : "تبرع شهري - جمعية طويق";
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tuwaiq Association//AR", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:tuwaiq-recurring-${record._id}@tuwaiqassociation.sa`, `DTSTART:${calendarDate(start)}`, `DTEND:${calendarDate(end)}`,
    `RRULE:FREQ=${daily ? "DAILY" : "MONTHLY"};COUNT=${count}`, `SUMMARY:${title}`,
    `DESCRIPTION:${typeLabel(record.type)} - ${formatMoney(Number(record.amount || 0))} ريال`, "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `tuwaiq-recurring-${record.frequency || "monthly"}.ics`;
  anchor.click();
  URL.revokeObjectURL(url);
}

const tabs: { key: TabKey; label: string; icon: typeof History }[] = [
  { key: "donations", label: "سجل العطاء", icon: History },
  { key: "recurring", label: "الدعم المنتظم", icon: RefreshCw },
  { key: "points", label: "نقاطي ومستواي", icon: Coins },
  { key: "privacy", label: "الخصوصية", icon: LockKeyhole },
  { key: "security", label: "كلمة المرور", icon: KeyRound },
];

function SectionHeading({ eyebrow, title, detail }: { eyebrow: string; title: string; detail?: string }) {
  return (
    <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-[11px] font-bold tracking-[.14em] text-[#a65c45]">{eyebrow}</p>
        <h2 className="mt-1 text-xl font-black tracking-tight text-[#273a48] md:text-2xl">{title}</h2>
      </div>
      {detail && <p className="text-xs text-[#747e80]">{detail}</p>}
    </div>
  );
}

export default function Profile() {
  const { user, isLoading, togglePrivacy } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<TabKey>("donations");
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const {
    data: donationData = [], isLoading: donationsLoading, isError: donationsError,
    refetch: refetchDonations,
  } = useQuery<Donation[]>({
    queryKey: ["/api/donations"],
    enabled: !!user,
    queryFn: async () => {
      const response = await fetch("/api/donations", { credentials: "include" });
      if (!response.ok) throw new Error("تعذر تحميل سجل التبرعات");
      const json = await response.json();
      return Array.isArray(json) ? json : Array.isArray(json?.donations) ? json.donations : [];
    },
  });
  const donations = Array.isArray(donationData) ? donationData : [];

  const {
    data: recurringData = [], isLoading: recurringLoading, isError: recurringError,
    refetch: refetchRecurring,
  } = useQuery<Recurring[]>({
    queryKey: ["/api/recurring"],
    enabled: !!user,
    queryFn: async () => {
      const response = await fetch("/api/recurring", { credentials: "include" });
      if (!response.ok) throw new Error("تعذر تحميل التبرعات الدورية");
      const json = await response.json();
      return Array.isArray(json?.data) ? json.data : [];
    },
  });
  const recurring = Array.isArray(recurringData) ? recurringData : [];
  const {
    data: passwordStatus,
    isLoading: passwordStatusLoading,
    isError: passwordStatusError,
    refetch: refetchPasswordStatus,
  } = useQuery<{ hasPassword: boolean }>({
    queryKey: ["/api/user/password-status"],
    enabled: !!user,
    queryFn: async () => {
      const response = await fetch("/api/user/password-status", { credentials: "include" });
      if (!response.ok) throw new Error("تعذر تحميل حالة كلمة المرور");
      return response.json();
    },
  });

  const profileMutation = useMutation({
    mutationFn: async (data: { name: string }) => {
      const response = await apiRequest("PATCH", "/api/user/profile", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      setIsEditing(false);
      toast({ title: "تم تحديث بياناتك", description: "حُفظ الاسم الجديد بنجاح." });
    },
    onError: (error: Error) => toast({ title: "تعذر حفظ التعديلات", description: error.message, variant: "destructive" }),
  });
  const passwordMutation = useMutation({
    mutationFn: async (data: typeof passwordForm) => {
      const response = await apiRequest("POST", "/api/user/password", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.setQueryData(["/api/user/password-status"], { hasPassword: true });
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      toast({ title: "تم حفظ كلمة المرور", description: "يمكنك استخدامها كخيار بديل عند الدخول." });
    },
    onError: (error: Error) => toast({ title: "تعذر حفظ كلمة المرور", description: error.message, variant: "destructive" }),
  });
  const recurringMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const response = await apiRequest("PATCH", `/api/recurring/${id}`, { status });
      return response.json();
    },
    onSuccess: () => { refetchRecurring(); toast({ title: "تم تحديث التبرع الدوري" }); },
    onError: (error: Error) => toast({ title: "تعذر تحديث التبرع الدوري", description: error.message, variant: "destructive" }),
  });
  const cancelRecurringMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("DELETE", `/api/recurring/${id}`);
      return response.json();
    },
    onSuccess: () => { refetchRecurring(); toast({ title: "تم إلغاء التبرع الدوري" }); },
    onError: (error: Error) => toast({ title: "تعذر الإلغاء", description: error.message, variant: "destructive" }),
  });

  useEffect(() => {
    if (!isLoading && !user) setLocation("/login");
    if (user) setEditName(user.name || "");
  }, [user, isLoading, setLocation]);

  if (isLoading) {
    return (
      <div className="min-h-[100dvh] bg-[#f3f1eb]" dir="rtl">
        <Navbar />
        <main className="mx-auto max-w-6xl space-y-5 px-4 py-8 md:px-6">
          <Skeleton className="h-12 max-w-sm rounded-xl" />
          <Skeleton className="h-64 rounded-[2rem]" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">{[1, 2, 3].map((item) => <Skeleton key={item} className="h-24 rounded-2xl" />)}</div>
          <Skeleton className="h-14 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" />
        </main>
        <Footer />
      </div>
    );
  }
  if (!user) return null;

  const points = Number(user.points || 0);
  const tier = getTier(points);
  const activeRecurring = recurring.filter((item) => item.status === "active");
  const confirmedAmount = donations.filter(donationConfirmed)
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const progress = tier.next ? Math.min(100, Math.max(0, ((points - tier.floor) / (tier.next - tier.floor)) * 100)) : 100;
  const saveProfile = () => {
    const name = editName.trim();
    if (name.length < 2) {
      toast({ title: "الاسم غير مكتمل", description: "أدخل اسماً من حرفين على الأقل.", variant: "destructive" });
      return;
    }
    profileMutation.mutate({ name });
  };
  const setPrivacy = async (checked: boolean) => {
    try {
      await togglePrivacy(checked);
    } catch {
      toast({ title: "تعذر تحديث الخصوصية", description: "يرجى المحاولة مرة أخرى.", variant: "destructive" });
    }
  };
  const savePassword = (event: React.FormEvent) => {
    event.preventDefault();
    if (passwordForm.newPassword.length < 12 || passwordForm.newPassword.length > 128) {
      toast({ title: "كلمة المرور غير صالحة", description: "اختر كلمة مرور بين 12 و128 حرفاً.", variant: "destructive" });
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast({ title: "كلمتا المرور غير متطابقتين", description: "أعد كتابة كلمة المرور للتأكيد.", variant: "destructive" });
      return;
    }
    if (passwordStatus?.hasPassword && !passwordForm.currentPassword) {
      toast({ title: "كلمة المرور الحالية مطلوبة", description: "أدخل كلمة المرور الحالية قبل تغييرها.", variant: "destructive" });
      return;
    }
    passwordMutation.mutate(passwordForm);
  };

  return (
    <div className="profile-journal min-h-[100dvh] bg-[#f3f1eb] text-[#273a48]" dir="rtl">
      <Navbar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 pt-7 md:px-6 md:pt-10">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold tracking-[.17em] text-[#a65c45]">جمعية طويق للخدمات الإنسانية</p>
            <h1 className="mt-1 text-[1.8rem] font-black leading-tight tracking-tight text-[#273a48] md:text-4xl">مساحة عطائك</h1>
            <p className="mt-2 text-sm text-[#758080]">تفاصيل رحلتك، في مكان واحد.</p>
          </div>
          <Link href="/donate" className="inline-flex h-11 items-center gap-2 rounded-full bg-[#b6634b] px-5 text-sm font-bold text-white shadow-[0_8px_20px_rgba(153,76,55,.16)] transition hover:-translate-y-0.5 hover:bg-[#9f503b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b6634b] focus-visible:ring-offset-2">
            <Heart className="h-4 w-4" /> تبرع جديد
          </Link>
        </header>

        <section className="relative overflow-hidden rounded-[1.8rem] border border-[#e3ded2] bg-[#fcfaf5] shadow-[0_14px_42px_rgba(42,54,54,.055)]">
          <div className="profile-orbit absolute -left-20 -top-32 h-80 w-80 rounded-full border border-[#c9d7d1]/60" aria-hidden="true" />
          <div className="profile-orbit profile-orbit-delay absolute -left-8 -top-20 h-56 w-56 rounded-full border border-[#d7a38c]/40" aria-hidden="true" />
          <div className="relative grid gap-7 p-5 sm:p-7 lg:grid-cols-[1.25fr_.75fr] lg:items-stretch lg:p-9">
            <div className="flex min-w-0 flex-col justify-between">
              <div>
                <div className="mb-5 flex items-center gap-4">
                  <div className="flex h-[3.65rem] w-[3.65rem] shrink-0 items-center justify-center rounded-[1.25rem] bg-[#273a48] text-2xl font-black text-[#e4b79b] shadow-[0_8px_18px_rgba(39,58,72,.13)]">
                    {(user.name || "د").trim().charAt(0)}
                  </div>
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="max-w-md">
                        <Label htmlFor="profile-name" className="mb-1 block text-xs font-bold text-[#687575]">الاسم في حسابك</Label>
                        <Input id="profile-name" autoFocus value={editName} onChange={(event) => setEditName(event.target.value)} placeholder="الاسم الكريم" minLength={2} className="h-11 border-[#d7d3c8] bg-white text-[#273a48]" data-testid="input-edit-name" />
                      </div>
                    ) : (
                      <>
                        <p className="truncate text-2xl font-black leading-tight text-[#273a48] md:text-[1.8rem]">{user.name}</p>
                        <p className="mt-1 flex items-center gap-2 text-sm text-[#78817e]"><UserRound className="h-3.5 w-3.5" /> حساب الداعم</p>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#747e7c] sm:text-sm">
                  <span className="inline-flex items-center gap-2" dir="ltr"><span className="text-[#a4a7a0]">الجوال</span>{user.mobile || "—"}</span>
                  <span className="inline-flex items-center gap-2"><span className="h-1 w-1 rounded-full bg-[#b6634b]" /> مستوى {tier.label}</span>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                {isEditing ? (
                  <>
                    <Button size="sm" className="h-10 rounded-xl bg-[#273a48] px-4 text-white hover:bg-[#1e303d]" onClick={saveProfile} disabled={profileMutation.isPending || editName.trim().length < 2} data-testid="button-save-profile">
                      <Check className="ml-1 h-4 w-4" /> {profileMutation.isPending ? "جارٍ الحفظ" : "حفظ الاسم"}
                    </Button>
                    <Button size="sm" variant="outline" className="h-10 rounded-xl border-[#d7d3c8] bg-transparent text-[#52615f] hover:bg-[#f0ede5]" onClick={() => { setIsEditing(false); setEditName(user.name || ""); }}>
                      <X className="ml-1 h-4 w-4" /> إلغاء
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="outline" className="h-10 rounded-xl border-[#d7d3c8] bg-transparent px-4 text-[#52615f] hover:bg-[#f0ede5]" onClick={() => setIsEditing(true)} data-testid="button-edit-profile">
                    <Edit3 className="ml-1 h-4 w-4" /> تعديل الاسم
                  </Button>
                )}
              </div>
            </div>

            <div className="relative isolate overflow-hidden rounded-[1.4rem] bg-[#273a48] p-5 text-white sm:p-6">
              <div className="profile-grain absolute inset-0 opacity-30" aria-hidden="true" />
              <div className="absolute -left-12 -top-12 h-44 w-44 rounded-full border border-white/10" aria-hidden="true" />
              <div className="relative">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-white/65">رصيد نقاط العطاء</p>
                    <p className="mt-1 text-4xl font-black tabular-nums tracking-tight">{formatMoney(points)} <span className="text-sm font-bold text-white/60">نقطة</span></p>
                  </div>
                  <span className="inline-flex rounded-full border border-[#e3b89a]/35 bg-[#e3b89a]/10 px-3 py-1 text-xs font-bold text-[#f0c5a6]">{tier.label}</span>
                </div>
                <div className="mt-6">
                  <div className="mb-2 flex justify-between gap-3 text-[11px] text-white/65">
                    <span>{tier.next ? "خطوتك التالية في مستويات العطاء" : "أعلى مستوى — أحسنت"}</span>
                    <span className="shrink-0">{tier.next ? `${formatMoney(Math.max(0, tier.next - points))} نقطة` : "بلاتيني"}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/15">
                    <div className="h-full rounded-full bg-[#e3b89a] transition-[width] duration-500" style={{ width: `${progress}%` }} />
                  </div>
                </div>
                <button type="button" onClick={() => setActiveTab("points")} className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-[#f0c5a6] transition hover:text-white">
                  اكتشف مستواك <ChevronLeft className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>

        <section aria-label="ملخص العطاء" className="my-5 grid gap-3 sm:grid-cols-3">
          <article className="flex min-h-[104px] items-center justify-between gap-3 rounded-2xl border border-[#e5dfd3] bg-[#fcfaf5] px-4 py-4 sm:px-5">
            <div><p className="text-xs font-semibold text-[#7d8581]">إجمالي عطائك</p><p className="mt-2 text-2xl font-black leading-none text-[#273a48]">{formatMoney(user.totalDonations || 0)} <span className="text-xs font-bold text-[#929994]">ر.س</span></p></div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f4e6df] text-[#a85c44]"><Heart className="h-[18px] w-[18px]" /></span>
          </article>
          <article className="flex min-h-[104px] items-center justify-between gap-3 rounded-2xl border border-[#e5dfd3] bg-[#fcfaf5] px-4 py-4 sm:px-5">
            <div><p className="text-xs font-semibold text-[#7d8581]">مساهمات مسجلة</p><p className="mt-2 text-2xl font-black leading-none text-[#273a48]">{formatMoney(donations.length)}</p></div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e4ece8] text-[#53766d]"><History className="h-[18px] w-[18px]" /></span>
          </article>
          <article className="flex min-h-[104px] items-center justify-between gap-3 rounded-2xl border border-[#e5dfd3] bg-[#fcfaf5] px-4 py-4 sm:px-5">
            <div><p className="text-xs font-semibold text-[#7d8581]">تبرعات دورية نشطة</p><p className="mt-2 text-2xl font-black leading-none text-[#273a48]">{formatMoney(activeRecurring.length)}</p></div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e7e9ef] text-[#5d6c85]"><RefreshCw className="h-[18px] w-[18px]" /></span>
          </article>
        </section>

        <section className="mt-8">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-[.14em] text-[#a65c45]">تفاصيل حسابك</p>
              <h2 className="mt-1 text-xl font-black text-[#273a48] md:text-2xl">رحلة عطائك</h2>
            </div>
          </div>
          <div role="tablist" aria-label="أقسام حساب الداعم" className="mb-5 flex gap-2 overflow-x-auto border-b border-[#ded9cf] pb-2">
            {tabs.map(({ key, label, icon: Icon }) => (
              <button key={key} type="button" role="tab" aria-selected={activeTab === key} onClick={() => setActiveTab(key)}
                className={cn("inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition-colors sm:px-4 sm:text-sm",
                  activeTab === key ? "bg-[#273a48] text-white shadow-sm" : "text-[#697573] hover:bg-[#e9e6dd] hover:text-[#273a48]")}>
                <Icon className="h-4 w-4" /><span>{label}</span>
              </button>
            ))}
          </div>

          {activeTab === "donations" && (
            <section role="tabpanel" className="rounded-[1.6rem] border border-[#e3ded2] bg-[#fcfaf5] p-4 shadow-[0_8px_28px_rgba(42,54,54,.035)] sm:p-6">
              <SectionHeading eyebrow="كل مساهمة لها حكاية" title="سجل التبرعات" detail={`${formatMoney(donations.length)} مساهمة`} />
              {donationsLoading ? (
                <div className="space-y-3">{[1, 2, 3].map((item) => <Skeleton key={item} className="h-[74px] rounded-xl" />)}</div>
              ) : donationsError ? (
                <div className="rounded-2xl border border-[#e9d4c9] bg-[#fbf3ef] px-5 py-9 text-center">
                  <CircleAlert className="mx-auto h-7 w-7 text-[#ad6148]" />
                  <p className="mt-3 font-bold text-[#744a3c]">تعذر تحميل سجل التبرعات</p>
                  <p className="mt-1 text-sm text-[#8d766d]">تحقق من الاتصال ثم حاول مجدداً.</p>
                  <Button variant="outline" className="mt-4 rounded-xl border-[#d9b5a7] text-[#8f503d]" onClick={() => refetchDonations()}>إعادة المحاولة</Button>
                </div>
              ) : donations.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#d9d5ca] bg-[#f7f5ef] px-5 py-12 text-center">
                  <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f4e6df] text-[#a85c44]"><Heart className="h-6 w-6" /></span>
                  <h3 className="mt-4 font-bold text-[#344a52]">بداية جميلة تبدأ بخطوة</h3>
                  <p className="mt-1 text-sm text-[#818985]">ستجد هنا سجل مساهماتك وتفاصيلها.</p>
                  <Link href="/donate" className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#273a48] px-4 text-sm font-bold text-white transition hover:bg-[#1e303d]"><Heart className="h-4 w-4" /> ابدأ أول تبرع</Link>
                </div>
              ) : (
                <div className="divide-y divide-[#ebe7de]">
                  {donations.map((donation, index) => {
                    const confirmed = donationConfirmed(donation);
                    const failed = donationFailed(donation);
                    const refunded = donationRefunded(donation);
                    const status = confirmed ? "مؤكد" : failed ? "لم يكتمل" : refunded ? "مسترد" : "قيد المعالجة";
                    const tone = confirmed ? "bg-[#e4eee7] text-[#4d7560]" : failed ? "bg-[#f7e8e3] text-[#a25543]" : refunded ? "bg-[#e9e9eb] text-[#656b76]" : "bg-[#f3eadb] text-[#927341]";
                    return (
                      <article key={donation.id || donation._id || index} data-testid={`donation-row-${index}`} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", tone)}>
                            {confirmed ? <CheckCircle2 className="h-[18px] w-[18px]" /> : failed ? <XCircle className="h-[18px] w-[18px]" /> : refunded ? <RefreshCw className="h-[18px] w-[18px]" /> : <Clock3 className="h-[18px] w-[18px]" />}
                          </span>
                          <div className="min-w-0">
                            <p className="font-black text-[#2d414d]">{formatMoney(Number(donation.amount || 0))} <span className="text-xs font-bold text-[#929994]">ريال سعودي</span></p>
                            <p className="mt-1 truncate text-xs text-[#858d88]">{typeLabel(donation.type)} <span className="mx-1 text-[#c1beb5]">·</span>{formatDate(donation.createdAt)}</p>
                          </div>
                        </div>
                        <Badge className={cn("w-fit border-0 px-3 py-1", tone)}>{status}</Badge>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === "recurring" && (
            <section role="tabpanel" className="rounded-[1.6rem] border border-[#e3ded2] bg-[#fcfaf5] p-4 shadow-[0_8px_28px_rgba(42,54,54,.035)] sm:p-6">
              <SectionHeading eyebrow="استمرار الأثر" title="التبرعات الدورية" detail={`${formatMoney(activeRecurring.length)} نشط`} />
              {recurringLoading ? (
                <div className="space-y-3">{[1, 2].map((item) => <Skeleton key={item} className="h-36 rounded-2xl" />)}</div>
              ) : recurringError ? (
                <div className="rounded-2xl border border-[#e9d4c9] bg-[#fbf3ef] px-5 py-9 text-center">
                  <CircleAlert className="mx-auto h-7 w-7 text-[#ad6148]" />
                  <p className="mt-3 font-bold text-[#744a3c]">تعذر تحميل التبرعات الدورية</p>
                  <p className="mt-1 text-sm text-[#8d766d]">يمكنك المحاولة مرة أخرى بعد قليل.</p>
                  <Button variant="outline" className="mt-4 rounded-xl border-[#d9b5a7] text-[#8f503d]" onClick={() => refetchRecurring()}>إعادة المحاولة</Button>
                </div>
              ) : recurring.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#d9d5ca] bg-[#f7f5ef] px-5 py-12 text-center">
                  <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e7e9ef] text-[#5d6c85]"><RefreshCw className="h-6 w-6" /></span>
                  <h3 className="mt-4 font-bold text-[#344a52]">لا يوجد دعم منتظم حالياً</h3>
                  <p className="mt-1 text-sm text-[#818985]">يمكنك اختيار تبرع يومي أو شهري من صفحة التبرع.</p>
                  <Link href="/donate" className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl border border-[#cbd2d4] px-4 text-sm font-bold text-[#405b66] transition hover:bg-[#edf0ee]"><RefreshCw className="h-4 w-4" /> استكشف التبرع الدوري</Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {recurring.map((item, index) => {
                    const state = item.status === "active" ? "نشط" : item.status === "paused" ? "متوقف مؤقتاً" : "ملغي";
                    const stateTone = item.status === "active" ? "bg-[#e4eee7] text-[#4d7560]" : item.status === "paused" ? "bg-[#f3eadb] text-[#927341]" : "bg-[#f0e6e2] text-[#9b5b4a]";
                    return (
                      <article key={item._id || index} data-testid={`recurring-row-${index}`} className="rounded-2xl border border-[#e7e2d8] bg-[#fffdf9] p-4 sm:p-5">
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                          <div className="flex items-start gap-3">
                            <span className={cn("mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", stateTone)}><RefreshCw className="h-[18px] w-[18px]" /></span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-black text-[#2d414d]">{formatMoney(Number(item.amount || 0))} ر.س <span className="font-medium text-[#858d88]">/ {item.frequency === "daily" ? "يوم" : "شهر"}</span></h3>
                                <Badge className={cn("border-0", stateTone)}>{state}</Badge>
                              </div>
                              <p className="mt-1 text-sm text-[#858d88]">{typeLabel(item.type)}</p>
                              {item.nextChargeDate && <p className="mt-2 flex items-center gap-1.5 text-xs text-[#74807e]"><CalendarDays className="h-3.5 w-3.5 text-[#a65c45]" /> التجديد القادم: {formatDate(item.nextChargeDate)}</p>}
                            </div>
                          </div>
                          {item.status !== "cancelled" && item.status !== "canceled" && (
                            <div className="flex flex-wrap gap-2 lg:justify-end">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild><Button size="sm" variant="outline" className="h-9 gap-1.5 rounded-xl border-[#d7dedb] text-[#45645d]" data-testid={`button-calendar-recurring-${index}`}><CalendarPlus className="h-3.5 w-3.5" /> أضف للتقويم</Button></DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-52" style={{ direction: "rtl" }}>
                                  <DropdownMenuLabel>إضافة موعد التجديد</DropdownMenuLabel><DropdownMenuSeparator />
                                  <DropdownMenuItem className="gap-2" onClick={() => window.open(calendarLink(item), "_blank", "noopener,noreferrer")}><CalendarDays className="h-4 w-4" /> Google Calendar</DropdownMenuItem>
                                  <DropdownMenuItem className="gap-2" onClick={() => downloadCalendar(item)}><CalendarPlus className="h-4 w-4" /> تقويم الهاتف (.ics)</DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                              {item.status === "active" ? (
                                <Button size="sm" variant="outline" className="h-9 gap-1.5 rounded-xl" onClick={() => recurringMutation.mutate({ id: item._id, status: "paused" })} disabled={recurringMutation.isPending} data-testid={`button-pause-recurring-${index}`}><Pause className="h-3.5 w-3.5" /> إيقاف مؤقت</Button>
                              ) : item.status === "paused" ? (
                                <Button size="sm" variant="outline" className="h-9 gap-1.5 rounded-xl border-[#c6d8cb] text-[#4d7560]" onClick={() => recurringMutation.mutate({ id: item._id, status: "active" })} disabled={recurringMutation.isPending} data-testid={`button-resume-recurring-${index}`}><Play className="h-3.5 w-3.5" /> استئناف</Button>
                              ) : null}
                              <Button size="sm" variant="ghost" className="h-9 gap-1.5 rounded-xl text-[#a25543] hover:bg-[#f7e8e3] hover:text-[#a25543]" onClick={() => { if (window.confirm("هل تريد إلغاء هذا التبرع الدوري؟")) cancelRecurringMutation.mutate(item._id); }} disabled={cancelRecurringMutation.isPending} data-testid={`button-cancel-recurring-${index}`}><X className="h-3.5 w-3.5" /> إلغاء</Button>
                            </div>
                          )}
                        </div>
                        {(Number(item.chargeCount) > 0 || Number(item.totalCharged) > 0) && (
                          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#eeebe3] pt-4 sm:max-w-sm">
                            <div><p className="text-[11px] text-[#858d88]">عدد الدفعات</p><p className="mt-1 font-bold text-[#2d414d]">{formatMoney(Number(item.chargeCount || 0))}</p></div>
                            <div><p className="text-[11px] text-[#858d88]">إجمالي المدفوع</p><p className="mt-1 font-bold text-[#45645d]">{formatMoney(Number(item.totalCharged || 0))} ر.س</p></div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === "points" && (
            <div role="tabpanel" className="grid gap-4 lg:grid-cols-[.82fr_1.18fr]">
              <section className="overflow-hidden rounded-[1.6rem] border border-[#263a48] bg-[#273a48] text-white shadow-[0_10px_30px_rgba(39,58,72,.12)]">
                <div className="relative overflow-hidden p-6 sm:p-7">
                  <div className="profile-grain absolute inset-0 opacity-35" aria-hidden="true" />
                  <div className="absolute -left-14 -top-16 h-52 w-52 rounded-full border border-white/10" aria-hidden="true" />
                  <div className="relative">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-[#e3b89a]"><Award className="h-5 w-5" /></span>
                    <p className="mt-5 text-sm text-white/65">رصيدك من نقاط العطاء</p>
                    <p className="mt-1 text-4xl font-black">{formatMoney(points)} <span className="text-sm text-white/65">نقطة</span></p>
                    <span className="mt-4 inline-flex rounded-full border border-[#e3b89a]/30 bg-[#e3b89a]/10 px-3 py-1 text-xs font-bold text-[#f0c5a6]">المستوى {tier.label}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 border-t border-white/10 bg-white/[.04] p-5">
                  <div><p className="text-xs text-white/55">نقاط التبرعات المؤكدة</p><p className="mt-1 font-black text-[#f0c5a6]">{formatMoney(confirmedAmount * 10)}</p></div>
                  <div><p className="text-xs text-white/55">المستوى التالي</p><p className="mt-1 font-black text-white">{tier.next ? `${formatMoney(tier.next)} نقطة` : "أعلى مستوى"}</p></div>
                </div>
              </section>
              <section className="rounded-[1.6rem] border border-[#e3ded2] bg-[#fcfaf5] p-5 shadow-[0_8px_28px_rgba(42,54,54,.035)] sm:p-6">
                <SectionHeading eyebrow="محطات عطائك" title="مستويات التقدير" detail="تُحتسب بحسب رصيد نقاطك" />
                <div className="space-y-2">
                  {[
                    { name: "برونزي", range: "0 – 4,999", min: 0, tone: "bg-[#f4e6df] text-[#9d604b]" },
                    { name: "فضي", range: "5,000 – 19,999", min: 5000, tone: "bg-[#e8ebeb] text-[#5b6a6c]" },
                    { name: "ذهبي", range: "20,000 – 49,999", min: 20000, tone: "bg-[#f3eadb] text-[#8b7044]" },
                    { name: "بلاتيني", range: "50,000 فأكثر", min: 50000, tone: "bg-[#e4e9e8] text-[#526965]" },
                  ].map((level) => {
                    const current = points >= level.min && (level.min === 50000 || points < ([5000, 20000, 50000].find((threshold) => threshold > level.min) || Infinity));
                    return (
                      <div key={level.name} className={cn("flex items-center justify-between rounded-xl border px-4 py-3", current ? "border-[#cbd8d0] bg-[#eef3ef]" : "border-[#ebe7de] bg-[#f8f6f0]")}>
                        <div className="flex items-center gap-3"><span className={cn("h-2.5 w-2.5 rounded-full", current ? "bg-[#b6634b]" : "bg-[#c9c8bf]")} /><div><p className="text-sm font-bold text-[#344a52]">{level.name}</p><p className="text-xs text-[#89918c]">{level.range} نقطة</p></div></div>
                        {current && <Badge className={cn("border-0", level.tone)}>مستواك</Badge>}
                      </div>
                    );
                  })}
                </div>
                <p className="mt-4 flex items-center gap-2 text-xs text-[#858d88]"><Sparkles className="h-4 w-4 text-[#b6634b]" /> يتقدم مستوى عطائك مع نمو رصيد النقاط.</p>
              </section>
            </div>
          )}

          {activeTab === "privacy" && (
            <section role="tabpanel" className="rounded-[1.6rem] border border-[#e3ded2] bg-[#fcfaf5] p-5 shadow-[0_8px_28px_rgba(42,54,54,.035)] sm:p-7">
              <SectionHeading eyebrow="قرارك بيدك" title="الخصوصية والظهور" detail="يمكنك تغيير اختيارك في أي وقت" />
              <div className="rounded-2xl border border-[#e7e2d8] bg-[#f7f5ef] p-4 sm:p-5">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e6ece9] text-[#54746b]">{user.isPublicDonor ? <Eye className="h-[18px] w-[18px]" /> : <EyeOff className="h-[18px] w-[18px]" />}</span>
                    <div className="space-y-1">
                      <Label htmlFor="public-profile" className="text-sm font-bold text-[#344a52]">الظهور في قائمة الشرف</Label>
                      <p className="max-w-lg text-xs leading-relaxed text-[#7e8884]">عند التفعيل، يظهر اسمك ضمن قائمة الشرف العامة. لا يظهر رقم جوالك.</p>
                    </div>
                  </div>
                  <Switch id="public-profile" checked={user.isPublicDonor || false} onCheckedChange={setPrivacy} />
                </div>
              </div>
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#e5e2d9] bg-white/70 p-4 text-sm text-[#727e7b]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#54746b]" />
                <p>بيانات حسابك محفوظة، واختيارك للظهور لا يغيّر سجل التبرعات أو تفاصيله الخاصة.</p>
              </div>
            </section>
          )}

          {activeTab === "security" && (
            <section role="tabpanel" className="rounded-[1.6rem] border border-[#e3ded2] bg-[#fcfaf5] p-5 shadow-[0_8px_28px_rgba(42,54,54,.035)] sm:p-7">
              <SectionHeading
                eyebrow="أمان حسابك"
                title={passwordStatus?.hasPassword ? "تغيير كلمة المرور" : "إضافة كلمة مرور"}
                detail="استخدمها كخيار بديل للدخول بجانب رمز واتساب"
              />
              {passwordStatusLoading ? (
                <Skeleton className="h-56 rounded-2xl" />
              ) : passwordStatusError ? (
                <div className="rounded-2xl border border-[#e9d4c9] bg-[#fbf3ef] px-5 py-9 text-center">
                  <CircleAlert className="mx-auto h-7 w-7 text-[#ad6148]" />
                  <p className="mt-3 font-bold text-[#744a3c]">تعذر تحميل إعداد الأمان</p>
                  <Button variant="outline" className="mt-4 rounded-xl border-[#d9b5a7] text-[#8f503d]" onClick={() => refetchPasswordStatus()}>
                    إعادة المحاولة
                  </Button>
                </div>
              ) : (
                <form onSubmit={savePassword} className="max-w-xl space-y-4 rounded-2xl border border-[#e7e2d8] bg-[#f7f5ef] p-4 sm:p-6">
                  <p className="text-sm leading-relaxed text-[#74807e]">
                    {passwordStatus?.hasPassword
                      ? "لحماية حسابك، أدخل كلمة المرور الحالية ثم اختر كلمة جديدة."
                      : "أنشئ كلمة مرور لتستخدمها عند الدخول، أو استمر باستخدام رمز واتساب."}
                  </p>
                  {passwordStatus?.hasPassword && (
                    <div className="space-y-1.5">
                      <Label htmlFor="current-password" className="text-sm font-bold text-[#344a52]">كلمة المرور الحالية</Label>
                      <Input
                        id="current-password"
                        type="password"
                        autoComplete="current-password"
                        maxLength={128}
                        value={passwordForm.currentPassword}
                        onChange={(event) => setPasswordForm((form) => ({ ...form, currentPassword: event.target.value }))}
                        required
                        className="h-11 rounded-xl border-[#d7d3c8] bg-white"
                        data-testid="input-current-password"
                      />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="new-password" className="text-sm font-bold text-[#344a52]">كلمة المرور الجديدة</Label>
                    <Input
                      id="new-password"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      value={passwordForm.newPassword}
                      onChange={(event) => setPasswordForm((form) => ({ ...form, newPassword: event.target.value }))}
                      required
                      className="h-11 rounded-xl border-[#d7d3c8] bg-white"
                      data-testid="input-new-password"
                    />
                    <p className="text-xs text-[#858d88]">يجب أن تتكون من 12 حرفاً على الأقل.</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="confirm-password" className="text-sm font-bold text-[#344a52]">تأكيد كلمة المرور</Label>
                    <Input
                      id="confirm-password"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      value={passwordForm.confirmPassword}
                      onChange={(event) => setPasswordForm((form) => ({ ...form, confirmPassword: event.target.value }))}
                      required
                      className="h-11 rounded-xl border-[#d7d3c8] bg-white"
                      data-testid="input-confirm-password"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={
                      passwordMutation.isPending ||
                      passwordForm.newPassword.length < 12 ||
                      passwordForm.newPassword.length > 128 ||
                      passwordForm.newPassword !== passwordForm.confirmPassword ||
                      Boolean(passwordStatus?.hasPassword && !passwordForm.currentPassword)
                    }
                    className="h-11 rounded-xl bg-[#273a48] px-5 text-white hover:bg-[#1e303d]"
                    data-testid="button-save-password"
                  >
                    {passwordMutation.isPending ? "جارٍ الحفظ" : passwordStatus?.hasPassword ? "حفظ كلمة المرور الجديدة" : "إضافة كلمة مرور"}
                  </Button>
                </form>
              )}
            </section>
          )}
        </section>

        <div className="mt-7 flex flex-col items-start justify-between gap-3 rounded-2xl border border-[#e3ded2] bg-[#eae8df] px-5 py-4 sm:flex-row sm:items-center">
          <div><p className="font-bold text-[#344a52]">شكراً لأنك جزء من أثر طويق</p><p className="mt-1 text-xs text-[#7d8581]">يمكنك متابعة عطائك أو مواصلته متى شئت.</p></div>
          <Link href="/donate" className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#273a48] px-4 text-sm font-bold text-white transition hover:bg-[#1e303d]"><Heart className="h-4 w-4" /> تبرع جديد</Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
