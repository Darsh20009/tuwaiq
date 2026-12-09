import { useRef } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { DonationCard } from "@/components/DonationCard";
import { QuickDonateStrip } from "@/components/QuickDonateStrip";
import { ShieldCheck, Heart, Users, HandHeart, TrendingUp, Flame } from "lucide-react";
import { Link } from "wouter";
import { useLocation, useSearch } from "wouter";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { useSEO } from "@/hooks/use-seo";
import { useQuery } from "@tanstack/react-query";
import applePayLogo from "@assets/image_1774519414670.png";
import madaVisaMcLogo from "@assets/image_1774519438042.png";
import alRajhiLogo from "@assets/image_1774519457437.png";
import donateBannerVideo from "@assets/20260412-2121-15.3281088_1776028904022.mp4";

const BENEFITS = [
  { icon: ShieldCheck, title: "دفع آمن 100%", desc: "جميع المعاملات مشفرة ومؤمّنة" },
  { icon: Heart, title: "يصل لمستحقيه", desc: "شفافية تامة في كل ريال تتبرع به" },
  { icon: Users, title: "+8,350 مستفيد", desc: "أثر حقيقي في حياة المحتاجين" },
  { icon: HandHeart, title: "شهادة تبرع", desc: "احتفظ بشهادتك لكل تبرع" },
];

function LiveSocialProof() {
  const { data: response } = useQuery<any>({
    queryKey: ["/api/donations/top-donors"],
    queryFn: async () => {
      const r = await fetch("/api/donations/top-donors?limit=50");
      return r.ok ? r.json() : null;
    },
    staleTime: 120_000,
    retry: false,
  });

  const topDonors: any[] = Array.isArray(response)
    ? response
    : Array.isArray(response?.donors)
    ? response.donors
    : [];

  if (!topDonors || topDonors.length === 0) return null;

  const totalAmount = topDonors.reduce((sum: number, d: any) => sum + (Number(d.totalDonations) || 0), 0);
  const donorCount = topDonors.length;

  return (
    <div
      className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm"
      style={{ backgroundColor: "hsl(152 42% 93%)", border: "1px solid hsl(152 42% 84%)" }}
    >
      <Flame className="w-4 h-4 shrink-0" style={{ color: "hsl(152 42% 28%)" }} />
      <div className="flex flex-wrap gap-x-4 gap-y-1" style={{ color: "hsl(152 42% 24%)" }}>
        <span className="font-bold">+{donorCount.toLocaleString("ar-SA")} متبرع موثّق</span>
        {totalAmount > 0 && (
          <span className="font-bold">
            {totalAmount.toLocaleString("ar-SA", { maximumFractionDigits: 0 })} ريال
          </span>
        )}
      </div>
    </div>
  );
}

export default function Donate() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const cardRef = useRef<HTMLDivElement>(null);

  useSEO({
    title: "تبرع الآن",
    description: "ساهم في دعم المحتاجين عبر بوابة التبرع الآمنة — Visa / Mastercard / Apple Pay / Google Pay / مدى",
    image: "/images/og-banner2.png",
  });

  const handleAmountSelect = (amount: number, serviceSlug: string) => {
    const url = serviceSlug
      ? `/donate?amount=${amount}&campaignId=${serviceSlug}`
      : amount > 0 ? `/donate?amount=${amount}` : `/donate?campaignId=${serviceSlug}`;
    setLocation(url);
    setTimeout(() => {
      cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#f6f5ef]">
      <Navbar />

      <main className="flex-1" dir="rtl">

        {/* ── Hero band ── */}
        <section className="relative isolate overflow-hidden bg-[#194a3b] py-10 text-right md:py-[4.5rem]">
          <video
            src={donateBannerVideo}
            autoPlay
            muted
            loop
            playsInline
            className="absolute inset-0 h-full w-full object-cover opacity-40"
          />
          <div className="islamic-pattern absolute inset-0 opacity-60" />
          <div className="absolute inset-0 bg-gradient-to-l from-[#123e32]/95 via-[#164537]/75 to-[#164537]/40" />
          <div className="container relative z-10 mx-auto grid gap-8 px-4 md:grid-cols-[1fr_auto] md:items-end">
            <div className="max-w-2xl">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-bold text-[#f1d8a7] backdrop-blur-sm">
                <Heart className="h-3.5 w-3.5" /> عطاء يترك أثراً
              </div>
              <h1 className="mb-3 text-4xl font-black leading-[1.2] tracking-tight text-white md:text-6xl">
                اجعل عطاؤك <span className="text-[#e4c58e]">بداية أثر</span>
              </h1>
              <p className="max-w-xl text-sm leading-7 text-white/75 md:text-base">
                اختر وجهة مساهمتك، وحدد المبلغ المناسب لك. كل خطوة تبدأ بنية طيبة.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-semibold text-white/55">طرق الدفع المتاحة</span>
                <div className="flex items-center rounded-lg bg-white px-3 py-1.5"><img src={madaVisaMcLogo} alt="مدى / Visa / Mastercard" className="h-5 object-contain" /></div>
                <div className="flex items-center rounded-lg bg-white px-3 py-1.5"><img src={applePayLogo} alt="Apple Pay" className="h-5 object-contain" /></div>
                <div className="flex items-center rounded-lg bg-white px-3 py-1.5"><img src={alRajhiLogo} alt="مصرف الراجحي" className="h-5 object-contain" /></div>
              </div>
            </div>
            <div className="hidden max-w-[230px] border-r border-white/20 pr-5 text-white/75 md:block">
              <ShieldCheck className="mb-3 h-6 w-6 text-[#e4c58e]" />
              <p className="text-sm font-bold text-white">بوابة التبرع</p>
              <p className="mt-1 text-xs leading-5">جمعية طويق للخدمات الإنسانية</p>
              <p className="mt-2 font-mono text-xs text-white/55" dir="ltr">1000820300</p>
            </div>
          </div>
          <div className="absolute -bottom-24 -left-16 h-72 w-72 rounded-full border border-[#d9bd84]/20" />
        </section>

        {/* ── Quick Donate Strip ── */}
        <QuickDonateStrip onAmountSelect={handleAmountSelect} />

        {/* ── Content ── */}
        <div ref={cardRef} className="container mx-auto px-4 py-8 md:py-12">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-7 lg:grid-cols-5 lg:gap-10">

            {/* Left: info (desktop only) */}
            <div className="hidden lg:flex lg:col-span-2 flex-col gap-6">
              <div className="rounded-[1.5rem] border border-[#e7e2d6] bg-[#fffefa] p-6">
                <p className="section-label mb-2">لماذا طويق؟</p>
                <h2 className="mb-4 text-2xl font-black font-heading leading-tight" style={{ color: "hsl(210 22% 14%)" }}>
                  ثقتكم أمانة<br />نحملها بمسؤولية
                </h2>
                <p className="text-sm leading-relaxed" style={{ color: "hsl(215 15% 42%)" }}>
                  جمعية طويق للخدمات الإنسانية جمعية سعودية مرخصة تضمن وصول تبرعاتكم لمستحقيها مباشرة وبكل شفافية.
                </p>
              </div>

              <LiveSocialProof />

              <div className="space-y-3">
                {BENEFITS.map((b, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 rounded-2xl border border-[#e7e2d6] bg-[#fffefa] p-4 transition hover:border-[#cad9cb] hover:shadow-[0_10px_24px_rgba(41,56,44,.06)]"
                    style={{ border: "1px solid hsl(35 15% 88%)" }}
                  >
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: "hsl(152 42% 93%)" }}
                    >
                      <b.icon className="w-5 h-5" style={{ color: "hsl(152 42% 28%)" }} />
                    </div>
                    <div>
                      <p className="font-bold text-sm" style={{ color: "hsl(210 22% 14%)" }}>{b.title}</p>
                      <p className="text-xs" style={{ color: "hsl(215 15% 52%)" }}>{b.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* License info */}
              <div
                className="rounded-2xl p-4 text-xs leading-relaxed"
                style={{ backgroundColor: "hsl(152 42% 95%)", border: "1px solid hsl(152 42% 84%)", color: "hsl(152 42% 28%)" }}
              >
                <p className="font-bold mb-1">جمعية طويق للخدمات الإنسانية</p>
                <p>رقم السجل: 1000820300</p>
                <p>ترخيص: 6573 — المقر: الرياض</p>
                <p className="mt-2">
                  <Link href="/bank-transfer" className="inline-flex items-center gap-1 font-bold underline">التحويل البنكي المباشر <span aria-hidden="true">←</span></Link>
                </p>
              </div>
            </div>

            {/* Right: Donation Card — key=search forces remount when URL params change */}
            <div className="lg:col-span-3">
              <DonationCard key={search} />

              {/* Mobile-only benefits */}
              <div className="lg:hidden mt-6 grid grid-cols-2 gap-3">
                {BENEFITS.map((b, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-2.5 p-3 rounded-xl bg-white"
                    style={{ border: "1px solid hsl(35 15% 88%)" }}
                  >
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{ backgroundColor: "hsl(152 42% 93%)" }}
                    >
                      <b.icon className="w-4 h-4" style={{ color: "hsl(152 42% 28%)" }} />
                    </div>
                    <div>
                      <p className="font-bold text-xs" style={{ color: "hsl(210 22% 14%)" }}>{b.title}</p>
                      <p className="text-[10px]" style={{ color: "hsl(215 15% 52%)" }}>{b.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
      <WhatsAppButton />
    </div>
  );
}
