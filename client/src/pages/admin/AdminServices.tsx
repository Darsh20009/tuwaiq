import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Eye, EyeOff, History, Loader2, Pencil, Plus, RotateCcw, Save, Trash2, Upload } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { getServiceIcon, getServiceTheme, type ManagedService } from "@/lib/serviceCatalog";
import { SERVICE_ICONS, SERVICE_STATUSES, SERVICE_THEMES, type ServiceInput } from "@shared/service-catalog";

const emptyForm: ServiceInput = {
  title: "",
  titleEn: "",
  slug: "",
  shortDescription: "",
  description: "",
  quote: "",
  imageUrl: "",
  icon: "heart",
  theme: "emerald",
  amounts: [15, 50, 100],
  minAmount: 1,
  maxAmount: 1_000_000,
  targetAmount: 0,
  sortOrder: 100,
  status: "draft",
  bankName: "",
  bankIban: "",
};

const statusLabels: Record<string, string> = {
  draft: "مسودة",
  published: "منشورة",
  hidden: "مخفية",
  archived: "مؤرشفة",
};

function formFromService(service: ManagedService): ServiceInput {
  return {
    title: service.title || "",
    titleEn: service.titleEn || "",
    slug: service.slug || "",
    shortDescription: service.shortDescription || "",
    description: service.description || "",
    quote: service.quote || "",
    imageUrl: service.imageUrl || service.image || "",
    icon: service.icon || "heart",
    theme: service.theme || "emerald",
    amounts: Array.isArray(service.amounts) && service.amounts.length ? service.amounts : [15, 50, 100],
    minAmount: service.minAmount || 1,
    maxAmount: service.maxAmount || 1_000_000,
    targetAmount: service.targetAmount || 0,
    sortOrder: service.sortOrder ?? 100,
    status: service.status || "published",
    bankName: service.bankName || "",
    bankIban: service.bankIban || "",
  };
}

export default function AdminServices() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [form, setForm] = useState<ServiceInput>(emptyForm);
  const [amountsText, setAmountsText] = useState("15, 50, 100");
  const [showHistory, setShowHistory] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const { data: services = [], isLoading } = useQuery<ManagedService[]>({
    queryKey: ["/api/admin/services"],
    queryFn: async () => {
      const response = await fetch("/api/admin/services", { credentials: "include" });
      if (!response.ok) throw new Error("تعذر جلب الخدمات");
      return response.json();
    },
  });

  const { data: revisions = [] } = useQuery<any[]>({
    queryKey: ["/api/admin/services", editingId, "revisions"],
    enabled: Boolean(editingId && showHistory),
    queryFn: async () => {
      const response = await fetch(`/api/admin/services/${editingId}/revisions`, { credentials: "include" });
      if (!response.ok) throw new Error("تعذر جلب سجل التعديلات");
      return response.json();
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const amounts = amountsText.split(",").map((value) => Number(value.trim())).filter(Number.isFinite);
      const payload = { ...form, amounts };
      const response = await apiRequest(editingId ? "PUT" : "POST", editingId ? `/api/admin/services/${editingId}` : "/api/admin/services", payload);
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || "تعذر حفظ الخدمة");
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/services"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/services"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/services/"] });
      toast({ title: "تم حفظ الخدمة" });
      setEditingId(null);
      setIsEditorOpen(false);
      setForm(emptyForm);
      setAmountsText("15, 50, 100");
    },
    onError: (error: Error) => toast({ title: "لم يتم الحفظ", description: error.message, variant: "destructive" }),
  });

  const importMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/admin/services/import-defaults", {});
      if (!response.ok) throw new Error("تعذر استيراد الخدمات الحالية");
      return response.json();
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/services"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/services"] });
      toast({
        title: `تم استيراد ${result.imported.length} خدمة`,
        description: result.skipped.length ? `تم تجاوز ${result.skipped.length} خدمة موجودة دون تغييرها` : "الخدمات الحالية جاهزة للتعديل",
      });
    },
    onError: (error: Error) => toast({ title: "تعذر الاستيراد", description: error.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (service: ManagedService) => {
      const response = await apiRequest("DELETE", `/api/admin/services/${service.id}`);
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || "تعذر حذف الخدمة");
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/services"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/services"] });
      toast({ title: "تم حذف الخدمة" });
    },
    onError: (error: Error) => toast({ title: "تعذر الحذف", description: error.message, variant: "destructive" }),
  });

  const restoreMutation = useMutation({
    mutationFn: async (revisionId: string) => {
      const response = await apiRequest("POST", `/api/admin/services/${editingId}/restore/${revisionId}`, {});
      if (!response.ok) throw new Error("تعذرت استعادة النسخة");
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/services"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/services", editingId, "revisions"] });
      toast({ title: "تمت استعادة النسخة" });
    },
    onError: (error: Error) => toast({ title: "تعذرت الاستعادة", description: error.message, variant: "destructive" }),
  });

  const previewIcon = useMemo(() => getServiceIcon(form.icon), [form.icon]);
  const PreviewIcon = previewIcon;
  const previewTheme = getServiceTheme(form.theme);

  useEffect(() => {
    setAmountsText(form.amounts.join(", "));
  }, [editingId]);

  const beginCreate = () => {
    setEditingId(null);
    setIsEditorOpen(true);
    setForm(emptyForm);
    setAmountsText(emptyForm.amounts.join(", "));
    setShowHistory(false);
  };

  const beginEdit = (service: ManagedService) => {
    setIsEditorOpen(true);
    setEditingId(service.id);
    const nextForm = formFromService(service);
    setForm(nextForm);
    setAmountsText(nextForm.amounts.join(", "));
    setShowHistory(false);
  };

  const update = <K extends keyof ServiceInput>(key: K, value: ServiceInput[K]) => setForm((current) => ({ ...current, [key]: value }));

  const uploadImage = async (file?: File) => {
    if (!file) return;
    setIsUploadingImage(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/upload", { method: "POST", body, credentials: "include" });
      const result = await response.json();
      if (!response.ok || !result.url) throw new Error(result.message || "تعذر رفع الصورة");
      update("imageUrl", result.url);
      toast({ title: "تم رفع الصورة" });
    } catch (error) {
      toast({ title: "تعذر رفع الصورة", description: error instanceof Error ? error.message : "حاول مرة أخرى", variant: "destructive" });
    } finally {
      setIsUploadingImage(false);
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  };

  const setStatusAndSave = (service: ManagedService, status: ServiceInput["status"]) => {
    const nextForm = { ...formFromService(service), status };
    const amounts = nextForm.amounts;
    const response = apiRequest("PUT", `/api/admin/services/${service.id}`, { ...nextForm, amounts });
    response.then(async (result) => {
      if (!result.ok) throw new Error("تعذر تحديث حالة الخدمة");
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/services"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/services"] });
      toast({ title: status === "published" ? "تم نشر الخدمة" : status === "hidden" ? "تم إخفاء الخدمة" : "تمت أرشفة الخدمة" });
    }).catch((error: Error) => toast({ title: "تعذر تحديث الحالة", description: error.message, variant: "destructive" }));
  };

  return (
    <div className="p-4 md:p-8 space-y-6" dir="rtl">
      <div className="flex items-center gap-3">
        <SidebarTrigger />
        <div className="flex-1">
          <h1 className="text-2xl font-black">إدارة الخدمات الإنسانية</h1>
          <p className="text-sm text-muted-foreground mt-1">أضف الخدمات وعدّلها ورتّبها وانشرها أو أخفها دون تعديل الكود.</p>
        </div>
        <Button variant="outline" onClick={() => importMutation.mutate()} disabled={importMutation.isPending}>
          {importMutation.isPending ? <Loader2 className="w-4 h-4 ml-2 animate-spin" /> : <RotateCcw className="w-4 h-4 ml-2" />}
          استيراد الخدمات الحالية
        </Button>
        <Button onClick={beginCreate}><Plus className="w-4 h-4 ml-2" /> خدمة جديدة</Button>
      </div>

      <Card>
        <CardHeader><CardTitle>الخدمات ({services.length})</CardTitle></CardHeader>
        <CardContent>
          {isLoading ? <div className="py-12 text-center"><Loader2 className="w-6 h-6 mx-auto animate-spin" /></div> : services.length === 0 ? (
            <div className="rounded-xl border border-dashed p-8 text-center">
              <p className="font-bold">لا توجد خدمات مُدارة بعد</p>
              <p className="text-sm text-muted-foreground mt-1">استورد الخدمات الحالية لتعديلها، أو أنشئ خدمة جديدة.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {services.map((service) => {
                const Icon = getServiceIcon(service.icon);
                const theme = getServiceTheme(service.theme);
                return (
                  <div key={service.id} className="flex flex-col md:flex-row md:items-center gap-4 p-4 border rounded-xl">
                    <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${theme.gradient} text-white flex items-center justify-center shrink-0`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold">{service.title}</h3>
                        <Badge variant={service.status === "published" ? "default" : "secondary"}>{statusLabels[service.status] || statusLabels.published}</Badge>
                        <span className="text-xs text-muted-foreground" dir="ltr">/{service.slug}</span>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1 line-clamp-1">{service.shortDescription || service.description}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        الترتيب {service.sortOrder ?? 100} · مبالغ {service.amounts?.join("، ") || "—"} ر.س
                        {service.targetAmount ? ` · الهدف ${service.targetAmount.toLocaleString("ar-SA")} ر.س` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => beginEdit(service)}><Pencil className="w-4 h-4 ml-1" /> تعديل</Button>
                      {service.status === "published" ? (
                        <Button size="sm" variant="outline" onClick={() => setStatusAndSave(service, "hidden")}><EyeOff className="w-4 h-4 ml-1" /> إخفاء</Button>
                      ) : service.status !== "archived" ? (
                        <Button size="sm" variant="outline" onClick={() => setStatusAndSave(service, "published")}><Eye className="w-4 h-4 ml-1" /> نشر</Button>
                      ) : null}
                      {service.status !== "archived" && <Button size="sm" variant="outline" onClick={() => setStatusAndSave(service, "archived")}><Archive className="w-4 h-4 ml-1" /> أرشفة</Button>}
                      <Button size="sm" variant="destructive" onClick={() => {
                        if (window.confirm(`حذف خدمة «${service.title}»؟ إذا كانت مرتبطة بتبرعات، سيمنع النظام الحذف ويوصي بالأرشفة.`)) deleteMutation.mutate(service);
                      }} disabled={deleteMutation.isPending}><Trash2 className="w-4 h-4 ml-1" /> حذف</Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {isEditorOpen && (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>{editingId ? "تعديل الخدمة" : "إنشاء خدمة"}</CardTitle>
              {editingId && <Button variant="ghost" size="sm" onClick={() => setShowHistory((value) => !value)}><History className="w-4 h-4 ml-1" /> سجل التغييرات</Button>}
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="اسم الخدمة" value={form.title} onChange={(value) => update("title", value)} required />
                <Field label="اسم إنجليزي اختياري" value={form.titleEn || ""} onChange={(value) => update("titleEn", value)} />
                <Field label="رابط الخدمة" value={form.slug} onChange={(value) => update("slug", value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} hint="أحرف إنجليزية صغيرة وأرقام وشرطة" required dir="ltr" />
                <div className="space-y-2">
                  <Label>صورة الخدمة</Label>
                  <Input value={form.imageUrl || ""} dir="ltr" placeholder="/posters/example.png أو https://..." onChange={(event) => update("imageUrl", event.target.value)} />
                  <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => uploadImage(event.target.files?.[0])} />
                  <Button type="button" variant="outline" size="sm" onClick={() => imageInputRef.current?.click()} disabled={isUploadingImage}>
                    {isUploadingImage ? <Loader2 className="w-4 h-4 ml-2 animate-spin" /> : <Upload className="w-4 h-4 ml-2" />}
                    رفع صورة
                  </Button>
                </div>
                <Field label="المبالغ المقترحة بالريال" value={amountsText} onChange={setAmountsText} hint="افصل المبالغ بفاصلة، مثال: 50, 100, 500" dir="ltr" />
                <Field label="الحد الأدنى" type="number" value={String(form.minAmount)} onChange={(value) => update("minAmount", Number(value))} />
                <Field label="الحد الأعلى" type="number" value={String(form.maxAmount)} onChange={(value) => update("maxAmount", Number(value))} />
                <Field label="الهدف المالي" type="number" value={String(form.targetAmount)} onChange={(value) => update("targetAmount", Number(value))} hint="اتركه 0 إذا لم يوجد هدف" />
                <Field label="ترتيب الظهور" type="number" value={String(form.sortOrder)} onChange={(value) => update("sortOrder", Number(value))} />
                <Field label="اسم البنك للتحويل" value={form.bankName || ""} onChange={(value) => update("bankName", value)} />
                <Field label="الآيبان للتحويل" value={form.bankIban || ""} onChange={(value) => update("bankIban", value)} dir="ltr" />
                <label className="space-y-2">
                  <Label>الأيقونة</Label>
                  <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={form.icon} onChange={(event) => update("icon", event.target.value as ServiceInput["icon"])}>
                    {SERVICE_ICONS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
                  </select>
                </label>
                <label className="space-y-2">
                  <Label>لون الخدمة</Label>
                  <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={form.theme} onChange={(event) => update("theme", event.target.value as ServiceInput["theme"])}>
                    {SERVICE_THEMES.map((theme) => <option key={theme} value={theme}>{theme}</option>)}
                  </select>
                </label>
                <label className="space-y-2">
                  <Label>حالة النشر</Label>
                  <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={form.status} onChange={(event) => update("status", event.target.value as ServiceInput["status"])}>
                    {SERVICE_STATUSES.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
                  </select>
                </label>
              </div>
              <label className="block space-y-2"><Label>وصف مختصر</Label><Input value={form.shortDescription || ""} maxLength={240} onChange={(event) => update("shortDescription", event.target.value)} /></label>
              <label className="block space-y-2"><Label>الوصف الكامل</Label><Textarea value={form.description} maxLength={3000} rows={5} onChange={(event) => update("description", event.target.value)} /></label>
              <label className="block space-y-2"><Label>الحديث أو العبارة الاختيارية</Label><Textarea value={form.quote || ""} maxLength={500} rows={2} onChange={(event) => update("quote", event.target.value)} /></label>
              {showHistory && <div className="space-y-2 border-t pt-4">
                <h3 className="font-bold">آخر النسخ المحفوظة</h3>
                {revisions.length ? revisions.map((revision) => (
                  <div key={revision.id} className="flex items-center justify-between gap-3 text-sm border rounded-lg p-3">
                    <span>{new Date(revision.createdAt).toLocaleString("ar-SA")} · {revision.reason}</span>
                    <Button size="sm" variant="outline" onClick={() => {
                      if (window.confirm("استعادة هذه النسخة؟ سيتم حفظ الحالة الحالية كسجل جديد.")) restoreMutation.mutate(revision.id);
                    }} disabled={restoreMutation.isPending}><RotateCcw className="w-3.5 h-3.5 ml-1" /> استعادة</Button>
                  </div>
                )) : <p className="text-sm text-muted-foreground">لا توجد نسخ سابقة بعد.</p>}
              </div>}
              <div className="flex gap-2">
                <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !form.title || !form.slug || !form.description}>
                  {saveMutation.isPending ? <Loader2 className="w-4 h-4 ml-2 animate-spin" /> : <Save className="w-4 h-4 ml-2" />}
                  حفظ التغييرات
                </Button>
                <Button variant="outline" onClick={() => { setIsEditorOpen(false); setEditingId(null); }}>إلغاء</Button>
              </div>
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <div className={`h-36 bg-gradient-to-br ${previewTheme.gradient} relative`}>
              {form.imageUrl && <img src={form.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-70" />}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
              <PreviewIcon className="absolute top-4 right-4 w-8 h-8 text-white" />
              <h3 className="absolute bottom-4 right-4 left-4 text-white text-xl font-black">{form.title || "معاينة الخدمة"}</h3>
            </div>
            <CardContent className="p-5 space-y-4">
              <Badge>{statusLabels[form.status]}</Badge>
              <p className="text-sm leading-7 text-muted-foreground">{form.shortDescription || form.description || "سيظهر وصف الخدمة هنا."}</p>
              {form.quote && <blockquote className="border-r-2 pr-3 text-xs text-amber-700">{form.quote}</blockquote>}
              <div className="flex flex-wrap gap-2">{amountsText.split(",").map((value) => value.trim()).filter(Boolean).map((value) => <Badge key={value} variant="secondary">{value} ر.س</Badge>)}</div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function Field({ label, value, onChange, type = "text", hint, required, dir, placeholder }: {
  label: string; value: string; onChange: (value: string) => void; type?: string; hint?: string; required?: boolean; dir?: "ltr" | "rtl"; placeholder?: string;
}) {
  return <label className="block space-y-2">
    <Label>{label}{required ? " *" : ""}</Label>
    <Input type={type} value={value} dir={dir} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
  </label>;
}
