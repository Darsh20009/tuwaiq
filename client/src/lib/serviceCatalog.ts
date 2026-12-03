import {
  Baby, BookOpen, Droplet, Globe2, HandHeart, Heart, Home, Star, Users,
} from "lucide-react";

export const serviceIconMap = {
  heart: Heart,
  home: Home,
  users: Users,
  baby: Baby,
  "hand-heart": HandHeart,
  globe: Globe2,
  droplet: Droplet,
  book: BookOpen,
  star: Star,
} as const;

export const serviceThemeMap = {
  emerald: { gradient: "from-emerald-600 to-green-500", accent: "#059669", card: "bg-emerald-500" },
  sky: { gradient: "from-sky-600 to-blue-500", accent: "#0284c7", card: "bg-sky-500" },
  amber: { gradient: "from-amber-500 to-orange-400", accent: "#d97706", card: "bg-amber-500" },
  violet: { gradient: "from-violet-600 to-purple-500", accent: "#7c3aed", card: "bg-violet-500" },
  rose: { gradient: "from-rose-600 to-pink-500", accent: "#e11d48", card: "bg-rose-500" },
  blue: { gradient: "from-blue-600 to-cyan-500", accent: "#2563eb", card: "bg-blue-500" },
  teal: { gradient: "from-teal-600 to-cyan-500", accent: "#0d9488", card: "bg-teal-500" },
  orange: { gradient: "from-orange-600 to-amber-500", accent: "#ea580c", card: "bg-orange-500" },
} as const;

export type ManagedService = {
  id: string;
  key?: string;
  slug: string;
  title: string;
  titleEn?: string;
  description: string;
  shortDescription?: string;
  quote?: string;
  imageUrl?: string;
  image?: string;
  icon?: keyof typeof serviceIconMap;
  theme?: keyof typeof serviceThemeMap;
  amounts: number[];
  minAmount?: number;
  maxAmount?: number;
  targetAmount?: number;
  currentAmount?: number;
  sortOrder?: number;
  status: "draft" | "published" | "hidden" | "archived";
  bankName?: string;
  bankIban?: string;
  aliases?: string[];
};

export function getServiceIcon(name?: string) {
  return serviceIconMap[name as keyof typeof serviceIconMap] || Heart;
}

export function getServiceTheme(name?: string) {
  return serviceThemeMap[name as keyof typeof serviceThemeMap] || serviceThemeMap.emerald;
}
