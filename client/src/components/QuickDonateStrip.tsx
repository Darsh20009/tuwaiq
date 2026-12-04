import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Zap } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { ManagedService } from "@/lib/serviceCatalog";

interface Props {
  onAmountSelect?: (amount: number, serviceSlug: string) => void;
  defaultService?: string;
}

export function QuickDonateStrip({ onAmountSelect, defaultService = "general" }: Props) {
  const [activeService, setActiveService] = useState(defaultService);
  const { data: services = [] } = useQuery<ManagedService[]>({
    queryKey: ["/api/services"],
    queryFn: async () => {
      const response = await fetch("/api/services");
      return response.ok ? response.json() : [];
    },
    staleTime: 30_000,
  });
  const quickServices = [
    { id: "general", label: "تبرع عام", slug: "", amounts: [15, 50, 100, 200, 500, 1000] },
    ...services.map((service) => ({
      id: service.slug,
      label: service.title,
      slug: service.slug,
      amounts: service.amounts?.length ? service.amounts : [15, 50, 100, 200, 500],
    })),
  ];
  const selected = quickServices.find((service) => service.id === activeService) || quickServices[0];
  const amounts = selected.amounts;
  const serviceSlug = selected.slug;

  useEffect(() => {
    if (!quickServices.some((service) => service.id === activeService)) setActiveService("general");
  }, [activeService, services]);

  const donateLink = (a: number) =>
    serviceSlug
      ? `/donate?amount=${a}&service=${encodeURIComponent(serviceSlug)}`
      : `/donate?amount=${a}`;

  return (
    <div className="bg-white border-b" style={{ borderColor: "hsl(35 20% 84%)" }} dir="rtl">
      <div className="container mx-auto px-4 py-3 flex flex-col gap-2.5">

        {/* Row 1 – label + service tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-sm font-bold shrink-0 ml-1" style={{ color: "hsl(152 42% 28%)" }}>
            <Zap className="w-4 h-4" />
            <span className="hidden sm:inline">تبرع سريع:</span>
          </div>
          {quickServices.map(s => (
            <button
              key={s.id}
              onClick={() => setActiveService(s.id)}
              className="px-3 py-1 text-xs font-bold rounded-full border transition-all duration-150"
              style={
                activeService === s.id
                  ? { backgroundColor: "hsl(152 42% 28%)", color: "white", borderColor: "hsl(152 42% 28%)" }
                  : { backgroundColor: "white", color: "hsl(152 42% 36%)", borderColor: "hsl(152 42% 72%)" }
              }
              data-testid={`button-service-tab-${s.id}`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Row 2 – amount buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {amounts.map((a) => {
            const inner = (
              <button
                className="px-3.5 py-1.5 text-sm font-bold rounded-lg border-2 transition-all duration-150 hover:shadow-sm flex flex-col items-center leading-tight"
                style={{ borderColor: "hsl(152 42% 72%)", color: "hsl(152 42% 28%)", backgroundColor: "white" }}
                onMouseOver={e => {
                  const b = e.currentTarget as HTMLButtonElement;
                  b.style.backgroundColor = "hsl(152 42% 28%)";
                  b.style.color = "white";
                }}
                onMouseOut={e => {
                  const b = e.currentTarget as HTMLButtonElement;
                  b.style.backgroundColor = "white";
                  b.style.color = "hsl(152 42% 28%)";
                }}
                onClick={onAmountSelect ? () => onAmountSelect(a, serviceSlug) : undefined}
                data-testid={`button-quick-${activeService}-${a}`}
              >
                <span>{a.toLocaleString("ar-SA")} ر.س</span>
              </button>
            );

            return onAmountSelect ? (
              <div key={a}>{inner}</div>
            ) : (
              <Link key={a} href={donateLink(a)}>{inner}</Link>
            );
          })}

          {onAmountSelect ? (
            <button
              className="px-4 py-1.5 text-sm font-bold rounded-lg text-white transition-all hover:shadow-md hover:opacity-90"
              style={{ backgroundColor: "hsl(28 44% 59%)" }}
              onClick={() => onAmountSelect(0, serviceSlug)}
              data-testid="button-custom-amount"
            >
              مبلغ آخر
            </button>
          ) : (
            <Link href={serviceSlug ? `/donate?service=${encodeURIComponent(serviceSlug)}` : "/donate"}>
              <button
                className="px-4 py-1.5 text-sm font-bold rounded-lg text-white transition-all hover:shadow-md hover:opacity-90"
                style={{ backgroundColor: "hsl(28 44% 59%)" }}
                data-testid="button-custom-amount"
              >
                مبلغ آخر
              </button>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
