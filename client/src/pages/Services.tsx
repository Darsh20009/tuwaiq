import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Link } from "wouter";
import { motion } from "framer-motion";
import {
  Globe2, Home, Baby, HandHeart, ArrowLeft, Users, Target,
  CheckCircle2, Star, Heart, Quote,
} from "lucide-react";
import { useSEO } from "@/hooks/use-seo";
import { useQuery } from "@tanstack/react-query";
import { getServiceIcon, getServiceTheme, type ManagedService } from "@/lib/serviceCatalog";

function ServiceCard({ service, index }: { service: ManagedService; index: number }) {
  const Icon = getServiceIcon(service.icon);
  const theme = getServiceTheme(service.theme);
  const image = service.imageUrl || service.image;
  const amounts = service.amounts || [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.1 }}
    >
      <Link href={`/services/${service.slug}`}>
        <Card
          className="group overflow-hidden hover:shadow-2xl transition-all duration-500 border-0 bg-white rounded-2xl cursor-pointer hover:-translate-y-1"
          data-platform-editor-entity="service"
          data-platform-editor-id={String(service.id || service.slug)}
          data-platform-editor-label={`خدمة: ${service.title}`}
          data-platform-editor-route="/admin/services"
        >
          <div className="relative h-52 overflow-hidden">
            {/* Poster image as background */}
            <img
              src={image || "/images/og-banner1.png"}
              alt={`بوستر ${service.title}`}
              className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-700"
            />
            {/* Gradient overlay on hover */}
            <div className={`absolute inset-0 bg-gradient-to-t ${theme.gradient} opacity-0 group-hover:opacity-70 transition-opacity duration-500`} />
            {/* Always-present bottom gradient for readability */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
            {/* Icon badge */}
            <div className="absolute top-3 right-3 w-10 h-10 bg-white/90 backdrop-blur-sm rounded-xl flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform duration-300">
              <Icon className="w-5 h-5" style={{ color: theme.accent }} />
            </div>
            {/* Title overlay */}
            <div className="absolute bottom-0 inset-x-0 p-4">
              <p className="font-black text-xl font-heading text-white drop-shadow-lg">{service.title}</p>
            </div>
          </div>

          <CardContent className="p-5">
            <div className="flex items-start gap-2 mb-3 bg-amber-50 rounded-xl p-3 border border-amber-100">
              <Quote className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-700 font-medium leading-relaxed italic">{service.quote || "ساهم في الأثر وكن سبباً في الخير."}</p>
            </div>

            <p className="text-muted-foreground text-sm mb-4 leading-relaxed">{service.shortDescription || service.description}</p>

            <div className="flex items-center justify-between text-xs text-muted-foreground mb-4">
              <div className="flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                <span>{Number(service.currentAmount || 0).toLocaleString("ar-SA")} ر.س مُحصّلة</span>
              </div>
              <div className="flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{service.targetAmount ? `الهدف ${Number(service.targetAmount).toLocaleString("ar-SA")} ر.س` : "تبرع مفتوح"}</span>
              </div>
            </div>

            <div className="flex gap-1.5 mb-4">
              {amounts.slice(0, 3).map((amount) => (
                <span key={amount} className="flex-1 text-center text-[10px] font-bold px-1 py-1.5 rounded-lg bg-gray-50 border text-muted-foreground">
                  {amount.toLocaleString("ar-SA")} ر.س
                </span>
              ))}
            </div>

            <Button className={`w-full bg-gradient-to-l ${theme.gradient} hover:opacity-90 text-white font-bold`}>
              تبرع الآن
              <ArrowLeft className="w-4 h-4 mr-2" />
            </Button>
          </CardContent>
        </Card>
      </Link>
    </motion.div>
  );
}

export default function Services() {
  const { data: services = [], isLoading } = useQuery<ManagedService[]>({
    queryKey: ["/api/services"],
    queryFn: async () => {
      const response = await fetch("/api/services");
      if (!response.ok) throw new Error("تعذر جلب الخدمات");
      return response.json();
    },
    staleTime: 30_000,
  });
  useSEO({
    title: "خدماتنا الإنسانية — كفالة حاج، كفالة يتيم، تفريج كربة",
    description: "كفالة حاج، كفالة أسر أرامل ومطلقات، كفالة يتيم، تفريج كربة — جمعية طويق للخدمات الإنسانية",
    image: "/images/og-banner1.png",
  });

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />

      <main className="flex-1">
        <div className="relative bg-gradient-to-bl from-primary via-teal-600 to-emerald-700 text-white py-20 overflow-hidden">
          <div className="absolute inset-0 opacity-10">
            <div className="absolute top-10 right-10 w-72 h-72 bg-white rounded-full blur-3xl" />
            <div className="absolute bottom-10 left-10 w-96 h-96 bg-white rounded-full blur-3xl" />
          </div>

          <div className="container mx-auto px-4 text-center relative z-10">
            <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
              <div className="inline-flex items-center gap-2 bg-white/15 backdrop-blur-sm text-white/90 text-sm font-bold px-4 py-2 rounded-full border border-white/25 mb-5">
                <Heart className="w-4 h-4 fill-white/80" />
                تبرعك يغير حياة إنسان
              </div>
              <h1 className="text-4xl md:text-5xl font-bold font-heading mb-4">أبواب الخير المستمرة</h1>
              <p className="text-xl text-white/90 max-w-2xl mx-auto">
                اختر وجهة تبرعك وكن سبباً في سعادة إنسان — كل ريال أثر لا يُمحى
              </p>
            </motion.div>
          </div>
        </div>

        <section className="py-16 bg-gradient-to-b from-gray-50 to-white">
          <div className="container mx-auto px-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {services.map((service, index) => (
                <ServiceCard key={service.slug} service={service} index={index} />
              ))}
              {!isLoading && services.length === 0 && (
                <div className="col-span-full rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
                  لا توجد خدمات منشورة حالياً.
                </div>
              )}
            </div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="mt-10 rounded-2xl overflow-hidden"
              style={{ background: "linear-gradient(135deg, hsl(152 42% 24%) 0%, hsl(152 42% 34%) 100%)" }}
            >
              <div className="flex flex-col md:flex-row items-center gap-6 p-8 md:p-10" dir="rtl">
                <div className="flex-1 text-right">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="inline-flex items-center gap-1.5 bg-white/15 text-white text-xs font-bold px-3 py-1.5 rounded-full border border-white/25">
                      <Star className="w-3 h-3 fill-yellow-300 text-yellow-300" />
                      تبرع بدون تحديد وجهة
                    </span>
                  </div>
                  <h2 className="text-3xl md:text-4xl font-black font-heading text-white mb-3">
                    تبرع عام
                  </h2>
                  <p className="text-white/80 text-base mb-5 max-w-lg">
                    تبرعك العام يذهب للأكثر احتياجاً من مشاريع كفالة الحجاج والأرامل والأيتام وتفريج الكرب — وأنت مأجور في كل ريال
                  </p>
                  <div className="flex flex-wrap gap-2 mb-6">
                    {services.slice(0, 4).map((service) => {
                      const Icon = getServiceIcon(service.icon);
                      return (
                      <span key={service.slug} className="inline-flex items-center gap-1.5 bg-white/15 text-white text-xs font-semibold px-3 py-1.5 rounded-full border border-white/20">
                        <Icon className="w-3.5 h-3.5" />
                        {service.title}
                      </span>
                      );
                    })}
                  </div>
                  <Link href="/donate">
                    <button
                      data-testid="button-general-donate"
                      className="inline-flex items-center gap-2 px-8 py-3 bg-white text-emerald-700 font-black font-heading rounded-xl shadow-lg hover:shadow-xl hover:scale-105 transition-all duration-200 text-base"
                    >
                      تبرع الآن
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                  </Link>
                </div>
                <div className="flex md:flex-col gap-4 shrink-0">
                  <div className="bg-white/15 border border-white/25 rounded-2xl px-6 py-4 text-center min-w-[110px]">
                    <Users className="w-6 h-6 text-white/80 mx-auto mb-1" />
                    <p className="text-2xl font-black text-white font-heading">{services.length}</p>
                    <p className="text-white/70 text-xs">خدمات منشورة</p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        <section className="py-16 bg-white">
          <div className="container mx-auto px-4">
            <div className="text-center mb-12">
              <h2 className="text-3xl font-bold font-heading text-gradient mb-4">إنجازاتنا بالأرقام</h2>
              <p className="text-muted-foreground">ثقتكم تُلزمنا بالمزيد</p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-8 max-w-4xl mx-auto">
              {[
                { value: "4,470+", label: "مستفيد", icon: Users },
                { value: "317+", label: "مشروع منجز", icon: CheckCircle2 },
                { value: "1,200+", label: "متبرع كريم", icon: Heart },
                { value: "50+", label: "شريك نجاح", icon: Target },
              ].map((stat, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: i * 0.1 }}
                  className="text-center"
                >
                  <div className="w-16 h-16 bg-gradient-brand rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
                    <stat.icon className="w-8 h-8 text-white" />
                  </div>
                  <h4 className="text-3xl font-bold font-heading text-gradient">{stat.value}</h4>
                  <p className="text-muted-foreground">{stat.label}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        <section className="py-16 bg-gradient-to-l from-primary to-teal-600 text-white">
          <div className="container mx-auto px-4 text-center">
            <h2 className="text-3xl font-bold font-heading mb-3">كل لحظة تأخير تفوّت أجراً</h2>
            <p className="text-xl text-white/90 mb-8 max-w-2xl mx-auto">
              تبرعك يصل لمستحقيه بأمانة وشفافية — والله يضاعف لمن يشاء
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link href="/donate">
                <Button size="lg" className="bg-white text-primary hover:bg-white/90 font-bold text-lg px-8">
                  تبرع الآن
                </Button>
              </Link>
              <Link href="/contact">
                <Button size="lg" variant="outline" className="border-white text-white hover:bg-white/10 font-bold text-lg px-8">
                  تواصل معنا
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
