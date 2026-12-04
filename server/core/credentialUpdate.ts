import type { Request, Response, NextFunction } from "express";

const permittedPaths = new Set([
  "/api/auth/me", "/api/auth/logout", "/api/auth/change-initial-password",
]);

export function enforceCredentialUpdate(req: Request, res: Response, next: NextFunction) {
  if (req.path.startsWith("/api/") && (req.user as any)?.mustChangePassword === true && !permittedPaths.has(req.path)) {
    return res.status(403).json({
      message: "يجب تغيير كلمة المرور المؤقتة قبل استخدام النظام",
      code: "CREDENTIAL_UPDATE_REQUIRED",
    });
  }
  next();
}
