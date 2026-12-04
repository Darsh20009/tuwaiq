import { useState } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default function InitialPasswordChange() {
  const { logout } = useAuth();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (password !== confirmation) { setError("كلمتا المرور غير متطابقتين"); return; }
    setPending(true);
    setError("");
    try {
      const response = await apiRequest("POST", "/api/auth/change-initial-password", {
        newPassword: password, confirmPassword: confirmation,
      });
      const user = await response.json();
      queryClient.clear();
      queryClient.setQueryData(["/api/auth/me"], user);
      navigate("/admin");
    } catch (err: any) {
      setError(err.message || "تعذر تغيير كلمة المرور");
    } finally { setPending(false); }
  }

  return (
    <main className="min-h-screen bg-muted/30 flex items-center justify-center p-4" dir="rtl">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>تغيير كلمة المرور لحماية حسابك</CardTitle>
          <CardDescription>يجب استبدال كلمة المرور المؤقتة قبل فتح لوحة الإدارة. اختر كلمة جديدة من 12 إلى 128 حرفاً.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="initial-password">كلمة المرور الجديدة</Label>
              <Input id="initial-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={event => setPassword(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="initial-password-confirm">تأكيد كلمة المرور الجديدة</Label>
              <Input id="initial-password-confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmation} onChange={event => setConfirmation(event.target.value)} />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" disabled={pending}>{pending ? "جارٍ الحفظ…" : "حفظ كلمة المرور ودخول الإدارة"}</Button>
            <Button type="button" variant="outline" className="w-full" disabled={pending} onClick={() => logout()}>تسجيل الخروج</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
