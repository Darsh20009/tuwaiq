import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, Heart, Zap } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { ManagedService } from "@/lib/serviceCatalog";
import { cn } from "@/lib/utils";

interface Props {
  onAmountSelect?: (amount: number, serviceSlug: string) => void;
  defaultService?: string;
}

export function QuickDonateStrip({ onAmountSelect, defaultService = "general" }: Props) {
  const [activeService, setActiveService] = useState(defaultService);
  const { data: services = [], isLoading } = useQuery<ManagedService[]>({
    queryKey: ["/api/services"],
    queryFn: async () => {
      const response = await fetch("/api/services");
      return response.ok ? response.json() : [];
    },
    staleTime: 30_000,
  });
  const quickServices = useMemo(() => [
    { id: "general", label: "تبرع عام", slug: "", amounts: [15, 50, 100, 200, 500, 1000] },
    ...services.map((service) => ({
      id: service.slug,
      label: service.title,
      slug: service.slug,
      amounts: service.amounts?.length ? service.amounts : [15, 50, 100, 200, 500],
    })),
  ], [services]);
  const selected = quickServices.find((service) => service.id === activeService) || quickServices[0];

  useEffect(() => {
    if (!quickServices.some((service) => service.id === activeService)) setActiveService("general");
  }, [activeService, quickServices]);

  const donateLink = (amount?: number) => {
    const params = new URLSearchParams();
    if (amount) params.set("amount", String(amount));
    if (selected.slug) params.set("service", selected.slug);
    return `/donate${params.size ? `?${params.toString()}` : ""}`;
  };

  return (
    <section className="border-y border-[#e7e2d6] bg-[#fffefa]" dir="rtl" aria-label="تبرع سريع">
      <div className="mx-auto max-w-6xl px-4 py-4 md:px-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div className="flex shrink-0 items-center gap-3 md:w-40">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e7f0e9] text-[#245641]"><Zap className="h-4 w-4" /></span>
            <div><p className="text-sm font-black text-[#254638]">عطاء سريع</p><p className="text-[11px] text-[#8b8e83]">اختر المبلغ وابدأ</p></div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="وجهة التبرع">
              {isLoading && quickServices.length === 1 ? [0, 1].map((item) => <span key={item} className="h-8 w-20 shrink-0 animate-pulse rounded-full bg-[#efeee7]" />) : quickServices.map((service) => (
                <button key={service.id} type="button" role="tab" aria-selected={activeService === service.id} onClick={() => setActiveService(service.id)} className={cn("h-8 shrink-0 rounded-full border px-3.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a98652]", activeService === service.id ? "border-[#245641] bg-[#245641] text-white" : "border-[#e4e0d6] bg-transparent text-[#6f796f] hover:border-[#a7b9a8] hover:bg-[#f5f6ef]") } data-testid={`button-service-tab-${service.id}`}>
                  {service.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {selected.amounts.map((amount) => (
                onAmountSelect ? <button key={amount} type="button" onClick={() => onAmountSelect(amount, selected.slug)} className="group min-w-[82px] rounded-xl border border-[#d9e2d7] bg-[#f8faf6] px-3 py-2 text-center transition hover:border-[#245641] hover:bg-[#245641] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a98652]" data-testid={`button-quick-${activeService}-${amount}`}>
                  <span className="block text-sm font-black tabular-nums text-[#245641] group-hover:text-white">{amount.toLocaleString("ar-SA")}</span><span className="text-[10px] font-bold text-[#8b9188] group-hover:text-white/70">ريال</span>
                </button> : <Link key={amount} href={donateLink(amount)} className="group min-w-[82px] rounded-xl border border-[#d9e2d7] bg-[#f8faf6] px-3 py-2 text-center transition hover:border-[#245641] hover:bg-[#245641] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a98652]" data-testid={`button-quick-${activeService}-${amount}`}>
                  <span className="block text-sm font-black tabular-nums text-[#245641] group-hover:text-white">{amount.toLocaleString("ar-SA")}</span><span className="text-[10px] font-bold text-[#8b9188] group-hover:text-white/70">ريال</span>
                </Link>
              ))}
              {onAmountSelect ? <button type="button" onClick={() => onAmountSelect(0, selected.slug)} className="inline-flex min-w-[108px] items-center justify-center gap-2 rounded-xl bg-[#b58b50] px-4 text-xs font-bold text-white transition hover:bg-[#9d733b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a98652]" data-testid="button-custom-amount"><Heart className="h-3.5 w-3.5" /> مبلغ آخر</button> : <Link href={donateLink()} className="inline-flex min-w-[108px] items-center justify-center gap-2 rounded-xl bg-[#b58b50] px-4 text-xs font-bold text-white transition hover:bg-[#9d733b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a98652]" data-testid="button-custom-amount"><Heart className="h-3.5 w-3.5" /> مبلغ آخر <ArrowLeft className="h-3 w-3" /></Link>}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
