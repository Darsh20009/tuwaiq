import { useQuery } from "@tanstack/react-query";
import { contactLinks } from "@shared/contact-settings";

export function useContactSettings() {
  const { data = {} } = useQuery<Record<string, unknown>>({
    queryKey: ["/api/settings"],
    queryFn: async () => {
      const response = await fetch("/api/settings", { cache: "no-store" });
      if (!response.ok) throw new Error("تعذر تحميل بيانات التواصل");
      return response.json();
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
  return { ...contactLinks(data), settings: data };
}
