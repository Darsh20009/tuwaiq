import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { Input } from "@/components/ui/input";
import { Loader2, ArrowLeft, ChevronLeft } from "lucide-react";
import { api } from "@shared/routes";
import { useToast } from "@/hooks/use-toast";
import { motion } from "framer-motion";
import { isValidSaudiMobile } from "@/lib/phone";

const STARS = Array.from({ length: 45 }, (_, i) => ({
  id: i,
  size: Math.random() * 2.5 + 0.5,
  top: Math.random() * 70,
  left: Math.random() * 100,
  dur: 1.8 + Math.random() * 2.5,
  delay: Math.random() * 3,
}));

function VisualPanel() {
  return (
    <div
      className="hidden lg:flex flex-col items-center justify-center relative overflow-hidden"
      style={{
        background: "linear-gradient(160deg, hsl(152 50% 7%) 0%, hsl(152 46% 14%) 45%, hsl(152 42% 24%) 100%)",
        minHeight: "100vh",
      }}
    >
      {/* Stars */}
      <div className="absolute inset-0 pointer-events-none">
        {STARS.map((s) => (
          <motion.div
            key={s.id}
            className="absolute rounded-full bg-white"
            style={{ width: s.size, height: s.size, top: `${s.top}%`, left: `${s.left}%` }}
            animate={{ opacity: [0.1, 0.9, 0.1] }}
            transition={{ repeat: Infinity, duration: s.dur, delay: s.delay }}
          />
        ))}
      </div>

      {/* Moon */}
      <motion.div
        className="absolute rounded-full"
        style={{
          width: 80, height: 80, top: "8%", right: "12%",
          background: "radial-gradient(circle at 35% 35%, #fffdf0 0%, #e8f5e9 40%, #a5d6a7 100%)",
          boxShadow: "0 0 50px rgba(200,255,220,0.55), 0 0 100px rgba(200,255,220,0.2)",
        }}
        initial={{ opacity: 0, scale: 0.3, y: 30 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 1.2, ease: "easeOut" }}
      />
      <motion.div
        className="absolute rounded-full"
        style={{
          width: 80, height: 80, top: "8%", right: "12%",
          background: "radial-gradient(circle at 68% 35%, hsl(152 45% 10% / 0.5) 38%, transparent 65%)",
        }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 1.0, delay: 0.6 }}
      />

      {/* Far mountains */}
      <motion.div className="absolute inset-x-0 bottom-0" initial={{ y: 220 }} animate={{ y: 0 }} transition={{ duration: 1.4, ease: [0.25, 0.46, 0.45, 0.94] }}>
        <svg viewBox="0 0 1440 420" preserveAspectRatio="none" className="w-full" style={{ height: 420, display: "block" }}>
          <path d="M0,420 L0,300 Q80,180 200,260 Q320,340 440,190 Q560,40 680,180 Q800,320 920,150 Q1040,-20 1160,130 Q1280,280 1440,210 L1440,420 Z" fill="rgba(255,255,255,0.038)" />
        </svg>
      </motion.div>

      {/* Back mountains */}
      <motion.div className="absolute inset-x-0 bottom-0" initial={{ y: 280 }} animate={{ y: 0 }} transition={{ duration: 1.2, delay: 0.2, ease: [0.25, 0.46, 0.45, 0.94] }}>
        <svg viewBox="0 0 1440 360" preserveAspectRatio="none" className="w-full" style={{ height: 360, display: "block" }}>
          <path d="M0,360 L0,270 Q110,170 240,240 Q370,310 500,175 Q630,40 760,170 Q890,300 1020,140 Q1150,-20 1290,120 L1440,180 L1440,360 Z" fill="hsl(152 44% 18% / 0.95)" />
        </svg>
      </motion.div>

      {/* Mid mountains */}
      <motion.div className="absolute inset-x-0 bottom-0" initial={{ y: 310 }} animate={{ y: 0 }} transition={{ duration: 1.05, delay: 0.35, ease: [0.25, 0.46, 0.45, 0.94] }}>
        <svg viewBox="0 0 1440 300" preserveAspectRatio="none" className="w-full" style={{ height: 300, display: "block" }}>
          <path d="M0,300 L0,235 Q70,150 155,205 Q240,260 330,150 Q420,40 520,135 Q620,230 720,100 Q820,-30 920,100 Q1020,230 1115,125 Q1210,20 1320,130 L1440,155 L1440,300 Z" fill="hsl(152 46% 13% / 1)" />
        </svg>
      </motion.div>

      {/* Front mountains */}
      <motion.div className="absolute inset-x-0 bottom-0" initial={{ y: 360 }} animate={{ y: 0 }} transition={{ duration: 0.95, delay: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}>
        <svg viewBox="0 0 1440 240" preserveAspectRatio="none" className="w-full" style={{ height: 240, display: "block" }}>
          <path d="M0,240 L0,205 Q40,160 80,188 Q120,216 165,160 Q210,104 265,150 Q320,196 385,120 Q450,44 525,108 Q600,172 675,78 Q750,-16 835,80 Q920,176 1005,90 Q1090,4 1175,108 Q1235,175 1305,128 Q1365,90 1440,138 L1440,240 Z" fill="hsl(152 48% 9% / 1)" />
          <ellipse cx="720" cy="238" rx="820" ry="14" fill="rgba(255,255,255,0.025)" />
        </svg>
      </motion.div>

      {/* Center content */}
      <div className="relative z-10 flex flex-col items-center text-center px-10 mb-48">
        <motion.div
          className="relative mb-8"
          initial={{ opacity: 0, y: -30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.4 }}
        >
          <motion.div
            animate={{ y: [0, -8, 0] }}
            transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
            className="relative"
          >
            <div
              className="w-28 h-28 rounded-3xl overflow-hidden shadow-2xl mx-auto"
              style={{
                border: "2.5px solid rgba(255,255,255,0.28)",
                boxShadow: "0 12px 50px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.06), 0 0 60px hsl(152 60% 40% / 0.3)",
              }}
            >
              <img src="/images/logo.jpeg" alt="طويق" className="w-full h-full object-cover" />
            </div>
            <div className="absolute -inset-3 rounded-3xl blur-2xl opacity-25" style={{ background: "hsl(152 60% 50%)" }} />
          </motion.div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.7 }}>
          <h1
            className="text-white font-black text-3xl mb-1"
            style={{ fontFamily: "Cairo, Tajawal, sans-serif", textShadow: "0 2px 20px rgba(0,0,0,0.5)" }}
          >
            جمعية طويق
          </h1>
          <p className="text-white/70 text-sm tracking-widest mb-8" style={{ fontFamily: "Cairo, Tajawal, sans-serif" }}>
            للخدمات الإنسانية
          </p>

          <div className="flex items-center justify-center gap-4 mb-10">
            <div className="h-px bg-white/20 w-16" />
            <div className="w-1.5 h-1.5 rounded-full bg-white/35" />
            <div className="h-px bg-white/20 w-16" />
          </div>

          <div className="grid grid-cols-2 gap-4 max-w-xs mx-auto">
            {[
              { num: "+8,350", label: "مستفيد" },
              { num: "+450", label: "مشروع منجز" },
              { num: "+1,200", label: "متبرع كريم" },
              { num: "+50", label: "شريك نجاح" },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-2xl p-3 text-center"
                style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(8px)" }}
              >
                <p className="text-white font-black text-lg" style={{ fontFamily: "Cairo, Tajawal, sans-serif" }}>{s.num}</p>
                <p className="text-white/60 text-[11px] mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default function Login() {
  const [whatsappOtpCode, setWhatsappOtpCode] = useState("");
  const [whatsappOtpSent, setWhatsappOtpSent] = useState(false);
  const [whatsappNeedsName, setWhatsappNeedsName] = useState(false);
  const [whatsappOtpBusy, setWhatsappOtpBusy] = useState(false);
  const [whatsappOtpError, setWhatsappOtpError] = useState("");
  const [authMode, setAuthMode] = useState<"whatsapp" | "password">("whatsapp");
  const [password, setPassword] = useState("");
  const { isPending, login } = useAuth();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [formData, setFormData] = useState({ name: "", mobile: "" });

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { id, value } = e.target;
    if (id === "mobile") {
      let digits = value.replace(/\D/g, "");
      if (digits.startsWith("966")) digits = digits.slice(3);
      if (digits.startsWith("0")) digits = digits.slice(1);
      digits = digits.slice(0, 9);
      let formatted = digits;
      if (digits.length > 2) {
        formatted = `${digits.slice(0, 2)} ${digits.slice(2, 5)}`;
        if (digits.length > 5) formatted += ` ${digits.slice(5, 9)}`;
      }
      setFormData((p) => ({ ...p, mobile: formatted }));
      setWhatsappOtpSent(false);
      setWhatsappNeedsName(false);
      setWhatsappOtpCode("");
      setWhatsappOtpError("");
      setPassword("");
    } else {
      setFormData((p) => ({ ...p, [id]: value }));
    }
  };

  const redirectAfterAuth = (role?: string) => {
    if (["admin", "manager"].includes(role || "")) setLocation("/admin");
    else if (role === "delivery") setLocation("/delivery");
    else if (["employee", "accountant", "programmer", "sales"].includes(role || "")) setLocation("/employee");
    else setLocation("/");
  };

  const handleRequestWhatsAppOtp = async () => {
    setWhatsappOtpBusy(true);
    setWhatsappOtpError("");
    try {
      const response = await fetch("/api/auth/request-whatsapp-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ mobile: formData.mobile }),
      });
      const responseText = await response.text();
      let payload: any = {};
      try { payload = responseText ? JSON.parse(responseText) : {}; } catch {}
      if (!response.ok) throw new Error(payload.message || "تعذر إرسال رمز واتساب.");
      setWhatsappOtpSent(true);
      setWhatsappNeedsName(false);
      toast({ title: "تم إرسال الرمز", description: payload.message || "تحقق من رسائل واتساب لإدخال رمز التحقق." });
    } catch (error: any) {
      const message = error.message || "تعذر إرسال رمز واتساب. تحقق من اتصال الرقم وحاول مجددًا.";
      setWhatsappOtpError(message);
      toast({ title: "تعذر إرسال الرمز", description: message, variant: "destructive" });
    } finally {
      setWhatsappOtpBusy(false);
    }
  };

  const handleVerifyWhatsAppOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whatsappOtpSent) {
      await handleRequestWhatsAppOtp();
      return;
    }
    if (whatsappNeedsName && formData.name.trim().length < 2) {
      toast({ title: "الاسم مطلوب", description: "يرجى إدخال اسمك الكريم لإكمال إنشاء حسابك.", variant: "destructive" });
      return;
    }
    setWhatsappOtpBusy(true);
    try {
      const response = await fetch("/api/auth/verify-whatsapp-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          mobile: formData.mobile,
          code: whatsappOtpCode,
          ...(whatsappNeedsName ? { name: formData.name.trim() } : {}),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "رقم الجوال أو الرمز غير صحيح.");
      if (payload.needsName) {
        setWhatsappNeedsName(true);
        toast({ title: "أهلاً بك في طويق", description: payload.message || "أدخل اسمك الكريم لإكمال إنشاء حسابك." });
        return;
      }
      queryClient.setQueryData([api.auth.me.path], payload);
      sessionStorage.setItem("biometric_just_logged_in", "true");
      toast({
        title: whatsappNeedsName ? "تم إنشاء حسابك بنجاح" : "تم تسجيل الدخول بنجاح",
        description: `مرحباً بك، ${payload.name || ""}`,
      });
      redirectAfterAuth(payload.role);
    } catch (error: any) {
      toast({ title: "تعذر تسجيل الدخول", description: error.message || "تحقق من الرمز وحاول مرة أخرى.", variant: "destructive" });
    } finally {
      setWhatsappOtpBusy(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidSaudiMobile(formData.mobile) || !password) return;
    try {
      const user = await login({ mobile: formData.mobile, password });
      redirectAfterAuth(user.role);
    } catch {
      // useAuth displays the server's sign-in error in a toast.
    }
  };

  const switchAuthMode = (mode: "whatsapp" | "password") => {
    setAuthMode(mode);
    setWhatsappOtpSent(false);
    setWhatsappNeedsName(false);
    setWhatsappOtpCode("");
    setWhatsappOtpError("");
    setPassword("");
  };

  const inputCls = "h-11 border-gray-200 rounded-xl focus:border-primary focus:ring-primary/20 bg-white text-sm font-medium";
  const labelCls = "text-sm font-semibold text-gray-700 mb-1.5 block";

  return (
    <div className="min-h-screen flex" dir="rtl">
      {/* Left visual panel */}
      <VisualPanel />

      {/* Right form panel */}
      <div className="flex-1 flex flex-col min-h-screen bg-[#f8f7f5] lg:bg-white relative">
        {/* Mobile header */}
        <div
          className="lg:hidden flex items-center justify-between px-5 py-4"
          style={{ background: "hsl(152 42% 28%)" }}
        >
          <Link href="/" className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl overflow-hidden shadow border border-white/20">
              <img src="/images/logo.jpeg" alt="طويق" className="w-full h-full object-cover" />
            </div>
            <span className="text-white font-black text-lg" style={{ fontFamily: "Cairo, Tajawal, sans-serif" }}>طويق</span>
          </Link>
          <Link href="/" className="flex items-center gap-1 text-white/80 text-sm hover:text-white transition-colors">
            <ChevronLeft className="w-4 h-4" />
            الرئيسية
          </Link>
        </div>

        {/* Form area */}
        <div className="flex-1 flex items-center justify-center p-6 lg:p-10">
          <div className="w-full max-w-[420px]">

            {/* Desktop back + logo */}
            <div className="hidden lg:flex items-center justify-between mb-8">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl overflow-hidden shadow border border-gray-100">
                  <img src="/images/logo.jpeg" alt="طويق" className="w-full h-full object-cover" />
                </div>
                <div>
                  <p className="font-black text-base leading-none" style={{ color: "hsl(152 42% 22%)", fontFamily: "Cairo, Tajawal, sans-serif" }}>جمعية طويق</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">للخدمات الإنسانية</p>
                </div>
              </div>
              <Link href="/" className="flex items-center gap-1 text-gray-400 text-sm hover:text-primary transition-colors">
                <ArrowLeft className="w-4 h-4" />
                الرئيسية
              </Link>
            </div>

            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
              <div className="mb-6">
                <h1 className="text-2xl font-black text-gray-900" style={{ fontFamily: "Cairo, Tajawal, sans-serif" }}>
                  {authMode === "password" ? "الدخول برقم الجوال وكلمة المرور" : "الدخول برقم الجوال"}
                </h1>
                <p className="text-sm text-gray-500 mt-1">
                  {authMode === "password"
                    ? "أدخل بيانات الحساب المسجل. إذا لم تضبط كلمة مرور لحسابك، يمكنك الدخول برمز واتساب."
                    : "أدخل رقم جوالك وسيصلك رمز التحقق على واتساب. إذا لم يكن لديك حساب، أنشئه بعد التحقق من رقمك."}
                </p>
              </div>

              <form onSubmit={authMode === "password" ? handlePasswordLogin : handleVerifyWhatsAppOtp} className="space-y-4">
                <div>
                  <label className={labelCls} htmlFor="mobile">
                    {authMode === "password" ? "رقم الجوال" : "رقم الجوال (واتساب)"}
                  </label>
                  <div className="relative">
                    <Input
                      id="mobile"
                      placeholder="5x xxx xxxx"
                      dir="ltr"
                      className={`${inputCls} pl-16 text-left`}
                      autoComplete="tel-national"
                      value={formData.mobile}
                      onChange={handleInputChange}
                      required
                      readOnly={whatsappNeedsName}
                      data-testid="input-mobile"
                    />
                    <div className="absolute left-0 top-0 h-full flex items-center px-3 border-r border-gray-200 bg-gray-50 text-gray-500 text-sm rounded-l-xl" dir="ltr">
                      +966
                    </div>
                  </div>
                  {whatsappOtpError && (
                    <div className="mt-2 space-y-1 text-xs font-medium text-red-600" role="alert">
                      <p>{whatsappOtpError}</p>
                      {authMode === "whatsapp" && (
                        <button
                          type="button"
                          onClick={() => switchAuthMode("password")}
                          className="font-bold text-primary underline underline-offset-2"
                        >
                          جرّب الدخول بكلمة المرور إذا كانت مضبوطة لحسابك
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {authMode === "password" && (
                  <div>
                    <label className={labelCls} htmlFor="login-password">كلمة المرور</label>
                    <Input
                      id="login-password"
                      type="password"
                      autoComplete="current-password"
                      maxLength={128}
                      className={inputCls}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                      data-testid="input-login-password"
                    />
                  </div>
                )}

                {!whatsappNeedsName && whatsappOtpSent && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-sm font-semibold text-gray-700" htmlFor="whatsapp-login-code">رمز التحقق من واتساب</label>
                      <button
                        type="button"
                        className="text-xs font-semibold text-primary hover:underline"
                        onClick={handleRequestWhatsAppOtp}
                        disabled={whatsappOtpBusy}
                      >
                        إعادة إرسال الرمز
                      </button>
                    </div>
                    <Input
                      id="whatsapp-login-code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      dir="ltr"
                      placeholder="••••••"
                      className={`${inputCls} text-left tracking-[0.4em]`}
                      value={whatsappOtpCode}
                      onChange={(event) => setWhatsappOtpCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                      required
                      autoFocus
                    />
                    <p className="mt-1 text-xs text-muted-foreground">أدخل الرمز المكوّن من 6 أرقام المرسل إليك عبر واتساب.</p>
                  </div>
                )}

                {whatsappNeedsName && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                    <p className="text-xs font-bold text-emerald-800">
                      تم التحقق من رقم جوالك. أدخل اسمك الكريم لإكمال إنشاء الحساب.
                    </p>
                    <div>
                      <label className={labelCls} htmlFor="name">الاسم الكريم *</label>
                      <Input
                        id="name"
                        placeholder="أدخل اسمك الكامل"
                        className={inputCls}
                        value={formData.name}
                        onChange={handleInputChange}
                        required
                        autoFocus
                        data-testid="input-new-user-name"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    isPending ||
                    whatsappOtpBusy ||
                    !isValidSaudiMobile(formData.mobile) ||
                    (authMode === "password"
                      ? !password
                      : (whatsappOtpSent && !whatsappNeedsName && whatsappOtpCode.length !== 6) ||
                        (whatsappNeedsName && formData.name.trim().length < 2))
                  }
                  className="w-full h-11 rounded-xl text-white font-bold text-sm transition-all duration-200 hover:opacity-90 hover:shadow-lg active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
                  style={{ background: "linear-gradient(135deg, hsl(152 42% 32%) 0%, hsl(152 42% 24%) 100%)", boxShadow: "0 4px 20px hsl(152 42% 28% / 0.4)" }}
                  data-testid="button-login"
                >
                  {isPending || whatsappOtpBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : authMode === "password" ? (
                    "دخول"
                  ) : !whatsappOtpSent ? (
                    "إرسال رمز التحقق عبر واتساب"
                  ) : whatsappNeedsName ? (
                    "إنشاء الحساب والدخول"
                  ) : (
                    "تحقق ودخول"
                  )}
                </button>
              </form>

              <div className="mt-5">
                <div className="relative mb-4">
                  <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-gray-200" /></div>
                  <div className="relative flex justify-center"><span className="bg-white px-3 text-xs text-gray-400">أو</span></div>
                </div>
                <button
                  type="button"
                  onClick={() => switchAuthMode(authMode === "whatsapp" ? "password" : "whatsapp")}
                  className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-bold text-gray-700 transition hover:border-primary/40 hover:bg-primary/[.03] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                  data-testid="button-toggle-auth-mode"
                >
                  {authMode === "whatsapp" ? "الدخول برقم الجوال وكلمة المرور" : "العودة للدخول برمز واتساب"}
                </button>
              </div>
            </motion.div>

            <p className="text-center text-xs text-gray-400 mt-6">
              بتسجيلك، أنت توافق على{" "}
              <Link href="/privacy-policy" className="text-primary hover:underline">سياسة الخصوصية</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
