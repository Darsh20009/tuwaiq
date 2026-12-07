import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight, Check, ChevronDown, ExternalLink, Image as ImageIcon, Layout,
  Loader2, Monitor, RotateCcw, Save, Smartphone, Upload, WandSparkles, X,
} from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest } from "@/lib/queryClient";
import ReactQuill from "react-quill";
import "react-quill/dist/quill.snow.css";
import { HOME_STATS, type HomeStat, type HomeStatId } from "@shared/site-appearance";

const contentEditorModules = {
  toolbar: [
    [{ header: [2, 3, false] }],
    ["bold", "italic", "underline"],
    [{ list: "ordered" }, { list: "bullet" }],
    [{ align: [] }, { direction: "rtl" }],
    ["link"],
    ["clean"],
  ],
};

type ContentRecord = {
  slug: string;
  title?: string | null;
  titleEn?: string | null;
  content?: string | null;
  contentEn?: string | null;
  imageUrl?: string | null;
  images?: string[] | null;
  videoUrl?: string | null;
  sections?: Record<string, string> | null;
  metaDescription?: string | null;
  metaDescriptionEn?: string | null;
};

type FormState = {
  title: string;
  titleEn: string;
  content: string;
  contentEn: string;
  imageUrl: string;
  images: string[];
  videoUrl: string;
  sections: Record<string, string>;
  metaDescription: string;
  metaDescriptionEn: string;
};
type Selection = {
  pageSlug?: string;
  field?: "title" | "content" | "imageUrl" | "section";
  sectionId?: string;
  text?: string;
  imageUrl?: string;
  label: string;
  route?: string;
  entity?: "service" | "campaign" | "slider" | "section" | "homeStat";
  entityId?: string;
};

const EMPTY_FORM: FormState = {
  title: "", titleEn: "", content: "", contentEn: "", imageUrl: "", images: [],
  videoUrl: "", sections: {}, metaDescription: "", metaDescriptionEn: "",
};

function normalizeHomeStats(value: unknown): HomeStat[] {
  const configured = Array.isArray(value) ? value : [];
  return HOME_STATS.map((defaultStat) => {
    const item = configured.find((candidate: any) => candidate?.id === defaultStat.id);
    return {
      id: defaultStat.id,
      label: typeof item?.label === "string" && item.label.trim() ? item.label : defaultStat.label,
      value: typeof item?.value === "string" ? item.value : defaultStat.value,
    };
  });
}

const ROUTES: { path: string; label: string; slug?: string }[] = [
  { path: "/", label: "الرئيسية" },
  { path: "/services", label: "الخدمات" },
  { path: "/campaigns", label: "الحملات" },
  { path: "/about", label: "عن الجمعية", slug: "about" },
  { path: "/goals", label: "الأهداف", slug: "goals" },
  { path: "/vision", label: "الرؤية والرسالة", slug: "vision" },
  { path: "/founders", label: "المؤسسون", slug: "founders" },
  { path: "/board", label: "مجلس الإدارة", slug: "board" },
  { path: "/general-assembly", label: "الجمعية العمومية", slug: "assembly" },
  { path: "/programs", label: "البرامج", slug: "programs" },
  { path: "/newsletters", label: "النشرات", slug: "newsletters" },
  { path: "/beneficiaries", label: "خدمات المستفيدين", slug: "beneficiaries" },
  { path: "/volunteer", label: "التطوع", slug: "volunteer" },
  { path: "/bylaws", label: "اللائحة الأساسية", slug: "bylaws" },
  { path: "/financials", label: "القوائم المالية", slug: "financials" },
  { path: "/policies", label: "السياسات", slug: "policies" },
  { path: "/committees", label: "اللجان", slug: "committees" },
  { path: "/satisfaction", label: "رضا أصحاب العلاقة", slug: "satisfaction" },
  { path: "/ethics", label: "الميثاق الأخلاقي", slug: "ethics" },
  { path: "/executive", label: "المسؤول التنفيذي", slug: "executive" },
  { path: "/disclosure", label: "الإفصاح", slug: "disclosure" },
];

const MANAGERS: Record<Exclude<NonNullable<Selection["entity"]>, "homeStat">, { href: string; name: string }> = {
  service: { href: "/admin/services", name: "إدارة الخدمات" },
  campaign: { href: "/admin/campaigns", name: "إدارة الحملات" },
  slider: { href: "/admin/slider", name: "إدارة الشرائح" },
  section: { href: "/admin/settings", name: "إعدادات الموقع" },
};

function normalizeRecord(record?: ContentRecord): FormState {
  if (!record) return { ...EMPTY_FORM, images: [] };
  return {
    title: record.title || "",
    titleEn: record.titleEn || "",
    content: record.content || "",
    contentEn: record.contentEn || "",
    imageUrl: record.imageUrl || "",
    images: Array.isArray(record.images) ? record.images : [],
    videoUrl: record.videoUrl || "",
    sections: record.sections && typeof record.sections === "object" ? record.sections : {},
    metaDescription: record.metaDescription || "",
    metaDescriptionEn: record.metaDescriptionEn || "",
  };
}

function getImageUrl(item: any): string {
  return typeof item === "string" ? item : (item?.imageUrl || item?.image || "");
}

export default function PlatformVisualEditor() {
  const { toast } = useToast();
  const { user, isLoading: isAuthLoading } = useAuth();
  const queryClient = useQueryClient();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [route, setRoute] = useState("/");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [form, setForm] = useState<FormState>({ ...EMPTY_FORM, images: [] });
  const [activeSlug, setActiveSlug] = useState("home-hero");
  const [homeStats, setHomeStats] = useState<HomeStat[]>(() => normalizeHomeStats(HOME_STATS));
  const [mediaOpen, setMediaOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewSize, setPreviewSize] = useState<"desktop" | "mobile">("desktop");
  const [saved, setSaved] = useState(false);

  const contentQuery = useQuery<ContentRecord[]>({
    queryKey: ["/api/admin/content"],
    queryFn: async () => {
      const response = await fetch("/api/admin/content", { credentials: "include" });
      if (!response.ok) throw new Error("تعذر تحميل محتوى الموقع");
      const data = await response.json();
      return Array.isArray(data) ? data : [];
    },
  });
  const servicesQuery = useQuery<any[]>({
    queryKey: ["/api/admin/services"],
    queryFn: async () => {
      const response = await fetch("/api/admin/services", { credentials: "include" });
      if (!response.ok) throw new Error("تعذر تحميل صور الخدمات");
      const data = await response.json();
      return Array.isArray(data) ? data : [];
    },
  });
  const campaignsQuery = useQuery<any[]>({
    queryKey: ["/api/admin/campaigns"],
    queryFn: async () => {
      const response = await fetch("/api/admin/campaigns", { credentials: "include" });
      if (!response.ok) throw new Error("تعذر تحميل صور الحملات");
      const data = await response.json();
      return Array.isArray(data) ? data : [];
    },
  });
  const sliderQuery = useQuery<any[]>({
    queryKey: ["/api/admin/slider"],
    queryFn: async () => {
      const response = await fetch("/api/admin/slider", { credentials: "include" });
      if (!response.ok) throw new Error("تعذر تحميل صور البانر");
      const data = await response.json();
      return Array.isArray(data) ? data : [];
    },
  });
  const settingsQuery = useQuery<any>({
    queryKey: ["/api/admin/settings"],
    queryFn: async () => {
      const response = await fetch("/api/admin/settings", { credentials: "include" });
      if (!response.ok) throw new Error("تعذر تحميل إعدادات المنصة");
      return response.json();
    },
    enabled: user?.role === "admin",
  });

  useEffect(() => {
    if (settingsQuery.data) setHomeStats(normalizeHomeStats(settingsQuery.data.homeStats));
  }, [settingsQuery.data]);

  const currentRecord = useMemo(
    () => contentQuery.data?.find((item) => item.slug === activeSlug),
    [contentQuery.data, activeSlug],
  );
  const assets = useMemo(() => {
    const urls = [
      ...(contentQuery.data || []).flatMap((item) => [item.imageUrl, ...(Array.isArray(item.images) ? item.images : [])]),
      ...(servicesQuery.data || []).map(getImageUrl),
      ...(campaignsQuery.data || []).map(getImageUrl),
      ...(sliderQuery.data || []).filter((item) => item.mediaType === "image").map((item) => item.mediaUrl),
    ].filter((url): url is string => typeof url === "string" && Boolean(url.trim()));
    return Array.from(new Set(urls));
  }, [contentQuery.data, servicesQuery.data, campaignsQuery.data, sliderQuery.data]);

  useEffect(() => {
    if (currentRecord) setForm(normalizeRecord(currentRecord));
    else if (selection?.pageSlug !== activeSlug) setForm({ ...EMPTY_FORM, images: [] });
    setSaved(false);
  }, [activeSlug, currentRecord]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data;
      if (!data || data.type !== "platform-editor-selection" || !data.selection || typeof data.selection.label !== "string") return;
      const next = data.selection as Selection;
      setSelection(next);
      if (next.route && ROUTES.some((item) => item.path === next.route)) setRoute(next.route);
      if (!next.entity && next.pageSlug) {
        const record = contentQuery.data?.find((item) => item.slug === next.pageSlug);
        const changingPage = next.pageSlug !== activeSlug;
        if (changingPage) setActiveSlug(next.pageSlug);
        const nextForm = normalizeRecord(record);
        if (next.field === "section" && next.sectionId) {
          nextForm.sections[next.sectionId] = record?.sections?.[next.sectionId] ?? next.text ?? "";
        }
        if (!record && next.field === "title") nextForm.title = next.text || "";
        if (!record && next.field === "content") nextForm.content = next.text || "";
        if (!record && next.field === "imageUrl") nextForm.imageUrl = next.imageUrl || "";
        if (changingPage) {
          setForm(nextForm);
        } else if (next.field === "section" && next.sectionId) {
          setForm((previous) => ({
            ...previous,
            sections: {
              ...previous.sections,
              [next.sectionId!]: previous.sections[next.sectionId!] ?? record?.sections?.[next.sectionId!] ?? next.text ?? "",
            },
          }));
        } else if (!record && JSON.stringify(form) === JSON.stringify(EMPTY_FORM)) {
          setForm(nextForm);
        }
      } else if (!next.entity && !next.pageSlug) {
        const matchingRoute = ROUTES.find((item) => item.path === (next.route || route));
        if (matchingRoute?.slug && contentQuery.data?.some((item) => item.slug === matchingRoute.slug)) {
          if (matchingRoute.slug !== activeSlug) {
            setActiveSlug(matchingRoute.slug);
            setForm(normalizeRecord(contentQuery.data.find((item) => item.slug === matchingRoute.slug)));
          }
        }
      }
      setSaved(false);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [activeSlug, contentQuery.data, route]);

  useEffect(() => {
    const target = iframeRef.current?.contentWindow;
    if (!target) return;
    if (selection?.entity === "homeStat" && selection.entityId) {
      const stat = homeStats.find((item) => item.id === selection.entityId);
      if (!stat) return;
      for (const field of ["label", "value"] as const) {
        target.postMessage({
          type: "platform-editor-preview-update",
          entity: "homeStat",
          entityId: stat.id,
          field,
          value: stat[field],
        }, window.location.origin);
      }
      return;
    }
    if (!selection?.pageSlug) return;
    if (selection.field === "section" && selection.sectionId) {
      target.postMessage({
        type: "platform-editor-preview-update",
        pageSlug: selection.pageSlug,
        field: "section",
        sectionId: selection.sectionId,
        value: form.sections[selection.sectionId] ?? "",
      }, window.location.origin);
      return;
    }
    for (const [field, value] of Object.entries({
      title: form.title,
      content: form.content,
      imageUrl: form.imageUrl,
    })) {
      target.postMessage({
        type: "platform-editor-preview-update",
        pageSlug: selection.pageSlug,
        field,
        value,
      }, window.location.origin);
    }
  }, [form.title, form.content, form.imageUrl, form.sections, homeStats, selection]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        slug: activeSlug,
        title: form.title,
        titleEn: form.titleEn,
        content: form.content,
        contentEn: form.contentEn,
        imageUrl: form.imageUrl,
        images: form.images,
        videoUrl: form.videoUrl,
        sections: form.sections,
        metaDescription: form.metaDescription,
        metaDescriptionEn: form.metaDescriptionEn,
      };
      if (currentRecord) await apiRequest("PUT", `/api/admin/content/${encodeURIComponent(activeSlug)}`, payload);
      else await apiRequest("POST", "/api/admin/content", payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/content"] });
      queryClient.invalidateQueries({ queryKey: ["/api/content", activeSlug] });
      setSaved(true);
      toast({ title: "تم حفظ التغييرات", description: "تم تحديث محتوى الصفحة بنجاح." });
    },
    onError: (error: Error) => toast({ title: "تعذر الحفظ", description: error.message || "حاول مرة أخرى.", variant: "destructive" }),
  });
  const saveHomeStatsMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("PUT", "/api/admin/settings", { homeStats });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/settings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/settings/revisions"] });
      setSaved(true);
      toast({ title: "تم حفظ الإحصائيات", description: "تم تحديث إحصائيات الصفحة الرئيسية." });
    },
    onError: (error: Error) => toast({ title: "تعذر الحفظ", description: error.message || "حاول مرة أخرى.", variant: "destructive" }),
  });

  const changeRoute = (nextRoute: string) => {
    setRoute(nextRoute);
    const page = ROUTES.find((item) => item.path === nextRoute);
    if (page?.slug) {
      const record = contentQuery.data?.find((item) => item.slug === page.slug);
      setActiveSlug(page.slug);
      if (record) {
        setForm(normalizeRecord(record));
        setSelection({ pageSlug: page.slug, field: "content", label: "محتوى الصفحة" });
      } else {
        setForm({ ...EMPTY_FORM, images: [] });
        setSelection(null);
      }
    } else {
      setSelection(null);
    }
  };

  const uploadImage = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "نوع ملف غير مدعوم", description: "اختر ملف صورة فقط.", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/upload", { method: "POST", body, credentials: "include" });
      if (!response.ok) throw new Error("فشل رفع الصورة");
      const result = await response.json();
      if (!result?.url) throw new Error("لم يصل رابط الصورة بعد الرفع");
      setForm((previous) => ({ ...previous, imageUrl: result.url }));
      setMediaOpen(false);
      setSaved(false);
      toast({ title: "تم رفع الصورة", description: "ستظهر الصورة بعد حفظ التغييرات." });
    } catch (error) {
      toast({ title: "تعذر رفع الصورة", description: error instanceof Error ? error.message : "حاول مرة أخرى.", variant: "destructive" });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const selectedHomeStat = selection?.entity === "homeStat"
    ? homeStats.find((item) => item.id === selection.entityId)
    : undefined;
  const selectedUnsupported = selection?.entity && selection.entity !== "homeStat" ? MANAGERS[selection.entity] : null;
  const selectedEditable = Boolean(selection && !selection.entity && ["title", "content", "imageUrl", "section"].includes(selection.field || ""));
  const activeRoute = ROUTES.find((item) => item.path === route);
  const homeStatsDirty = JSON.stringify(homeStats) !== JSON.stringify(normalizeHomeStats(settingsQuery.data?.homeStats));
  const dirty = selection?.entity === "homeStat"
    ? homeStatsDirty
    : Boolean(selection?.pageSlug && JSON.stringify(form) !== JSON.stringify(normalizeRecord(currentRecord)));
  const isSaving = saveMutation.isPending || saveHomeStatsMutation.isPending;

  if (isAuthLoading) {
    return <div className="flex min-h-[60vh] items-center justify-center text-sm text-muted-foreground" dir="rtl">جارٍ التحقق من الصلاحية…</div>;
  }
  if (!user || !["admin", "manager"].includes(user.role)) {
    return <div className="flex min-h-[60vh] items-center justify-center p-6 text-center" dir="rtl"><div><h1 className="text-xl font-bold">لا تملك صلاحية إدارة المنصة</h1><p className="mt-2 text-sm text-muted-foreground">تواصل مع مدير النظام لمنحك الصلاحية المناسبة.</p></div></div>;
  }

  return (
    <main dir="rtl" className="min-h-[100dvh] bg-[#f3f6f0] text-[#193b2c]">
      <div className="mx-auto max-w-[1700px] px-4 py-5 sm:px-6 lg:px-8">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-[#dce6d9] pb-5">
          <div className="flex items-center gap-3">
            <SidebarTrigger />
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#174c38] text-[#e9c978] shadow-sm">
              <WandSparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#7b8e7f]">إدارة المنصة / تحرير بصري</p>
              <h1 className="mt-0.5 text-xl font-bold tracking-tight sm:text-2xl">حرّر الموقع كما يراه زوّاره</h1>
            </div>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <a href="/admin/services" className="hidden h-9 items-center justify-center rounded-xl px-3 text-xs font-semibold text-[#41624a] hover:bg-[#edf2e9] sm:inline-flex">الخدمات</a>
            <a href="/admin/campaigns" className="hidden h-9 items-center justify-center rounded-xl px-3 text-xs font-semibold text-[#41624a] hover:bg-[#edf2e9] sm:inline-flex">الحملات</a>
            <Button
              variant="outline"
              className="flex-1 border-[#cbd9cd] bg-[#fbfcf8] text-[#28523e] sm:flex-none"
              onClick={() => {
                if (selection?.entity === "homeStat") setHomeStats(normalizeHomeStats(settingsQuery.data?.homeStats));
                else setForm(normalizeRecord(currentRecord));
                setSaved(false);
              }}
              disabled={!dirty}
            >
              <RotateCcw className="h-4 w-4" /> تراجع عن التعديلات
            </Button>
            <Button
              className="flex-1 bg-[#174c38] text-[#fffdf7] hover:bg-[#103d2d] sm:flex-none"
              onClick={() => selection?.entity === "homeStat" ? saveHomeStatsMutation.mutate() : saveMutation.mutate()}
              disabled={
                !dirty ||
                isSaving ||
                (!selection?.pageSlug && selection?.entity !== "homeStat") ||
                (selection?.entity === "homeStat" && user?.role !== "admin")
              }
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              {isSaving ? "جارٍ الحفظ" : saved ? "تم الحفظ" : "حفظ التغييرات"}
            </Button>
          </div>
        </header>

        <div className="mb-4 flex flex-col justify-between gap-3 rounded-2xl border border-[#dce6d9] bg-[#fbfcf8] px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e7efe4] text-[#337454]"><Layout className="h-4 w-4" /></span>
            <div className="min-w-0">
              <p className="text-sm font-bold">معاينة مباشرة</p>
              <p className="truncate text-xs text-[#718276]">اختر صفحة، ثم انقر على عنصر داخل الموقع لتحديده.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="اختيار صفحة المعاينة"
              value={route}
              onChange={(event) => changeRoute(event.target.value)}
              className="h-9 max-w-48 rounded-xl border border-[#dce6d9] bg-white px-3 text-xs font-semibold text-[#41624a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b38d3d]"
            >
              {ROUTES.map((item) => <option key={item.path} value={item.path}>{item.label}</option>)}
            </select>
            <div className="flex rounded-xl border border-[#dce6d9] bg-white p-1">
              <button type="button" aria-label="معاينة على شاشة سطح المكتب" aria-pressed={previewSize === "desktop"} onClick={() => setPreviewSize("desktop")} className={`rounded-lg p-2 ${previewSize === "desktop" ? "bg-[#e8f0e7] text-[#174c38]" : "text-[#849187]"}`}><Monitor className="h-4 w-4" /></button>
              <button type="button" aria-label="معاينة على شاشة الهاتف" aria-pressed={previewSize === "mobile"} onClick={() => setPreviewSize("mobile")} className={`rounded-lg p-2 ${previewSize === "mobile" ? "bg-[#e8f0e7] text-[#174c38]" : "text-[#849187]"}`}><Smartphone className="h-4 w-4" /></button>
            </div>
            <a href={route} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[#52705b] hover:bg-[#edf2e9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b38d3d]">
              فتح الصفحة <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <Card className="overflow-hidden rounded-2xl border-[#dce6d9] bg-[#e8ede5] shadow-[0_12px_38px_rgba(27,62,43,0.07)]">
            <div className="flex items-center justify-between border-b border-[#d5dfd2] bg-[#f8faf5] px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="flex gap-1" aria-hidden="true"><i className="h-2.5 w-2.5 rounded-full bg-[#d77968]" /><i className="h-2.5 w-2.5 rounded-full bg-[#d8b457]" /><i className="h-2.5 w-2.5 rounded-full bg-[#76a780]" /></span>
                <span className="rounded-md bg-[#edf2e9] px-3 py-1 text-[11px] text-[#738476]" dir="ltr">{window.location.origin}{route}</span>
              </div>
              <span className="text-xs font-semibold text-[#718276]">{activeRoute?.label || "الموقع"}</span>
            </div>
            <CardContent className="flex min-h-[540px] justify-center p-3 sm:p-5">
              {contentQuery.isLoading ? (
                <div className="w-full animate-pulse rounded-xl bg-[#dbe4d9]" aria-label="جارٍ تحميل المعاينة" />
              ) : contentQuery.isError ? (
                <div className="m-auto max-w-sm rounded-2xl border border-[#e4cbc2] bg-[#fffaf7] p-6 text-center">
                  <p className="font-bold text-[#744738]">تعذّر تحميل بيانات التحرير</p>
                  <p className="mt-2 text-sm text-[#88776e]">تحقق من الاتصال ثم أعد المحاولة.</p>
                  <Button variant="outline" className="mt-4" onClick={() => contentQuery.refetch()}>إعادة المحاولة</Button>
                </div>
              ) : (
                <div className={`overflow-hidden rounded-xl border border-[#d6ded3] bg-white shadow-[0_8px_26px_rgba(33,58,38,0.1)] transition-[width] duration-300 ${previewSize === "mobile" ? "w-full max-w-[390px]" : "w-full"}`}>
                  <iframe
                    ref={iframeRef}
                    key={route}
                    title={`معاينة موقع الجمعية - ${activeRoute?.label || ""}`}
                    src={`${route}${route.includes("?") ? "&" : "?"}platform-editor-preview=1`}
                    className="h-[70vh] min-h-[520px] w-full border-0 bg-white"
                    loading="lazy"
                    referrerPolicy="same-origin"
                  />
                </div>
              )}
            </CardContent>
          </Card>

          <aside className="space-y-4">
            <Card className="rounded-2xl border-[#dce6d9] bg-[#fbfcf8] shadow-[0_8px_24px_rgba(27,62,43,0.04)]">
              <CardContent className="p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#8a9b8c]">عنصر محدد</p>
                    <h2 className="mt-1 text-lg font-bold">{selection?.label || "لم يتم تحديد عنصر"}</h2>
                  </div>
                  {selection && <button type="button" aria-label="إلغاء تحديد العنصر" onClick={() => setSelection(null)} className="rounded-lg p-2 text-[#7c8b7e] hover:bg-[#edf2e9]"><X className="h-4 w-4" /></button>}
                </div>

                {selectedHomeStat ? (
                  <div className="space-y-4">
                    <div className="rounded-xl bg-[#edf3ea] px-3 py-2 text-xs leading-5 text-[#617563]">
                      عدّل هذه الإحصائية مباشرةً من هنا؛ ستظهر النتيجة في المعاينة قبل الحفظ.
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="home-stat-label">عنوان الإحصائية</Label>
                      <Input
                        id="home-stat-label"
                        value={selectedHomeStat.label}
                        disabled={user?.role !== "admin"}
                        onChange={(event) => {
                          const label = event.target.value;
                          setHomeStats((current) => current.map((item) => item.id === selectedHomeStat.id ? { ...item, label } : item));
                          setSaved(false);
                        }}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="home-stat-value">القيمة المعروضة</Label>
                      <Input
                        id="home-stat-value"
                        value={selectedHomeStat.id === "donations"
                          ? "تُحسب تلقائياً من التبرعات المؤكدة والإجمالي التاريخي"
                          : selectedHomeStat.value}
                        disabled={selectedHomeStat.id === "donations" || user?.role !== "admin"}
                        onChange={(event) => {
                          const value = event.target.value;
                          setHomeStats((current) => current.map((item) => item.id === selectedHomeStat.id ? { ...item, value } : item));
                          setSaved(false);
                        }}
                      />
                    </div>
                    {selectedHomeStat.id === "donations" && (
                      <p className="text-xs leading-5 text-[#819084]">قيمة التبرعات لا تُعدّل يدوياً حتى لا تختلف عن السجلات الفعلية.</p>
                    )}
                    {user?.role !== "admin" && (
                      <p className="text-xs leading-5 text-[#819084]">حفظ إحصائيات الموقع متاح لمدير النظام فقط.</p>
                    )}
                  </div>
                ) : selectedUnsupported ? (
                  <div className="rounded-xl border border-[#e7dcc0] bg-[#fbf7ec] p-4">
                    <p className="text-sm leading-6 text-[#6f6448]">هذا العنصر يُدار من شاشة مخصصة، للحفاظ على إعداداته وربطه الصحيح.</p>
                    <a href={selectedUnsupported.href} className="mt-3 inline-flex items-center gap-2 text-sm font-bold text-[#345c3c] underline decoration-[#c9b36e] underline-offset-4">
                      {selectedUnsupported.name}<ArrowUpRight className="h-4 w-4" />
                    </a>
                  </div>
                ) : selectedEditable ? (
                  <div className="space-y-4">
                    <div className="rounded-xl bg-[#edf3ea] px-3 py-2 text-xs leading-5 text-[#617563]">
                      تم اختيار {selection?.label}. التعديل أدناه يخص صفحة <strong className="text-[#315440]">{activeRoute?.label}</strong>.
                    </div>
                    {selection?.field === "section" && selection.sectionId && (
                      <div className="space-y-1.5">
                        <Label htmlFor="page-section-text">نص الجزء المحدد</Label>
                        <Textarea
                          id="page-section-text"
                          className="min-h-28"
                          value={form.sections[selection.sectionId] ?? ""}
                          onChange={(event) => {
                            const value = event.target.value;
                            setForm((previous) => ({
                              ...previous,
                              sections: { ...previous.sections, [selection.sectionId!]: value },
                            }));
                            setSaved(false);
                          }}
                        />
                      </div>
                    )}
                    {selection?.field === "title" && (
                      <div className="space-y-3">
                        <div className="space-y-1.5"><Label htmlFor="page-title">العنوان بالعربية</Label><Input id="page-title" value={form.title} onChange={(event) => { setForm({ ...form, title: event.target.value }); setSaved(false); }} /></div>
                        <div className="space-y-1.5"><Label htmlFor="page-title-en">العنوان بالإنجليزية</Label><Input id="page-title-en" dir="ltr" value={form.titleEn} onChange={(event) => { setForm({ ...form, titleEn: event.target.value }); setSaved(false); }} /></div>
                      </div>
                    )}
                    {selection?.field === "content" && (
                      <div className="space-y-3">
                        <div className="space-y-1.5"><Label htmlFor="page-content">المحتوى بالعربية</Label><div id="page-content" className="overflow-hidden rounded-md border bg-white text-[#193b2c]" dir="rtl"><ReactQuill theme="snow" value={form.content} onChange={(value) => { setForm({ ...form, content: value }); setSaved(false); }} modules={contentEditorModules} /></div></div>
                        <div className="space-y-1.5"><Label htmlFor="page-content-en">المحتوى بالإنجليزية</Label><Textarea id="page-content-en" dir="ltr" className="min-h-24" value={form.contentEn} onChange={(event) => { setForm({ ...form, contentEn: event.target.value }); setSaved(false); }} /></div>
                      </div>
                    )}
                    {selection?.field === "imageUrl" && (
                      <div className="space-y-3">
                        <div className="overflow-hidden rounded-xl border border-[#dce6d9] bg-[#f1f3ee]">
                          {form.imageUrl ? <img src={form.imageUrl} alt="الصورة المختارة للصفحة" className="h-44 w-full object-cover" /> : <div className="flex h-36 items-center justify-center text-[#8b998a]"><ImageIcon className="h-8 w-8" /></div>}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <Button variant="outline" className="border-[#cbd9cd]" onClick={() => setMediaOpen(true)}><ImageIcon className="h-4 w-4" /> اختيار صورة</Button>
                          <Button variant="outline" className="border-[#e2d0c6] text-[#805846]" onClick={() => { setForm({ ...form, imageUrl: "" }); setSaved(false); }} disabled={!form.imageUrl}>إزالة الصورة</Button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#cbd9cd] bg-[#f7f9f4] px-4 py-5 text-center">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#e8f0e7] text-[#558065]"><WandSparkles className="h-4 w-4" /></div>
                    <p className="mt-3 text-sm font-semibold">انقر على النص الذي تريد تعديله</p>
                    <p className="mt-1 text-xs leading-5 text-[#819084]">العناصر المحددة بإطار أخضر قابلة للتعديل، وسيظهر حقلها هنا.</p>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-[#dce6d9] bg-[#fbfcf8] shadow-[0_8px_24px_rgba(27,62,43,0.04)]">
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div><h2 className="font-bold">مساحة التحرير</h2><p className="mt-1 text-xs leading-5 text-[#819084]">التغييرات محلية حتى تضغط «حفظ التغييرات».</p></div>
                  <span className={`mt-1 h-2.5 w-2.5 rounded-full ${dirty ? "bg-[#c79c3d]" : "bg-[#83a88a]"}`} aria-label={dirty ? "تغييرات غير محفوظة" : "لا توجد تغييرات"} />
                </div>
                <div className="mt-4 space-y-3">
                  <div className="space-y-1.5"><Label htmlFor="slug-select">صفحة المحتوى</Label>
                    <div className="relative">
                      <select id="slug-select" value={activeSlug} onChange={(event) => { setActiveSlug(event.target.value); setSelection(null); }} className="h-10 w-full appearance-none rounded-md border border-input bg-background px-3 py-2 pl-9 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        {ROUTES.filter((item) => item.slug).map((item) => <option key={item.slug} value={item.slug}>{item.label}</option>)}
                        {(contentQuery.data || []).filter((item) => !ROUTES.some((routeItem) => routeItem.slug === item.slug)).map((item) => <option key={item.slug} value={item.slug}>{item.title || item.slug}</option>)}
                      </select>
                      <ChevronDown className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#849187]" />
                    </div>
                  </div>
                  {!currentRecord && !contentQuery.isLoading && <p className="rounded-lg bg-[#fbf5e8] p-3 text-xs leading-5 text-[#7b6841]">لا يوجد سجل محفوظ لهذه الصفحة بعد؛ سيُنشأ عند حفظ المحتوى المحدد.</p>}
                  {dirty && <p className="text-xs font-semibold text-[#9b7834]">لديك تغييرات غير محفوظة</p>}
                  {saved && <p className="text-xs font-semibold text-[#3e7853]">تم حفظ آخر التغييرات.</p>}
                </div>
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>

      <Dialog open={mediaOpen} onOpenChange={setMediaOpen}>
        <DialogContent dir="rtl" className="max-h-[88vh] overflow-y-auto rounded-2xl border-[#dce6d9] bg-[#fbfcf8] sm:max-w-3xl">
          <DialogHeader><DialogTitle className="text-right text-xl">اختيار صورة للموقع</DialogTitle></DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#edf3ea] p-4">
            <div><p className="text-sm font-bold">مكتبة الصور</p><p className="mt-1 text-xs text-[#748576]">صور المحتوى والخدمات والحملات المنشورة في المنصة.</p></div>
            <input ref={fileInputRef} type="file" accept="image/*" className="sr-only" aria-label="رفع صورة جديدة" onChange={(event) => uploadImage(event.target.files?.[0])} />
            <Button onClick={() => fileInputRef.current?.click()} disabled={uploading} className="bg-[#174c38] text-white hover:bg-[#103d2d]">
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {uploading ? "جارٍ رفع الصورة" : "رفع صورة جديدة"}
            </Button>
          </div>
          {contentQuery.isLoading || servicesQuery.isLoading || campaignsQuery.isLoading || sliderQuery.isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><div className="h-32 animate-pulse rounded-xl bg-[#e5ebe2]" /><div className="h-32 animate-pulse rounded-xl bg-[#e5ebe2]" /><div className="h-32 animate-pulse rounded-xl bg-[#e5ebe2]" /></div>
          ) : assets.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {assets.map((url) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => { setForm((previous) => ({ ...previous, imageUrl: url })); setMediaOpen(false); setSaved(false); }}
                  className={`group relative overflow-hidden rounded-xl border bg-[#f1f3ee] text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b38d3d] ${form.imageUrl === url ? "border-[#397751] ring-2 ring-[#397751]/25" : "border-[#dce6d9]"}`}
                  aria-label="اختيار هذه الصورة"
                  aria-pressed={form.imageUrl === url}
                >
                  <img src={url} alt="" loading="lazy" className="h-32 w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                  {form.imageUrl === url && <span className="absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-[#174c38] text-white"><Check className="h-4 w-4" /></span>}
                  <span className="block truncate px-2 py-1.5 text-[10px] text-[#768477]" dir="ltr">{url.split("/").pop()}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#cbd9cd] px-5 py-10 text-center">
              <ImageIcon className="mx-auto h-8 w-8 text-[#88a18d]" />
              <p className="mt-3 text-sm font-bold">لا توجد صور في المكتبة بعد</p>
              <p className="mt-1 text-xs text-[#819084]">ارفع صورة جديدة للبدء.</p>
            </div>
          )}
          {(servicesQuery.isError || campaignsQuery.isError || sliderQuery.isError) && <p className="text-xs text-[#8c5446]">تعذّر تحميل بعض صور المكتبة. يمكنك إعادة المحاولة بإغلاق النافذة وفتحها مجدداً.</p>}
        </DialogContent>
      </Dialog>
    </main>
  );
}
