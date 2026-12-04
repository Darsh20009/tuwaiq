import { Router } from "express";
import { randomBytes } from "crypto";
import { usersCollection } from "../../db";
import { ObjectId } from "mongodb";

const router = Router();

// Challenge endpoint
router.get("/challenge", (req, res) => {
  const challenge = randomBytes(32).toString("base64");
  (req.session as any).webauthnChallenge = challenge;
  res.json({ challenge });
});

// The old implementation stored client-provided keys without validating attestation.
router.post("/register", (_req, res) => {
  res.status(410).json({ message: "تسجيل الدخول بالبصمة غير متاح حالياً" });
});

// Never create a session from a credential ID alone; use password login until
// a complete WebAuthn assertion verification flow is implemented.
router.post("/authenticate", (_req, res) => {
  res.status(410).json({ message: "تسجيل الدخول بالبصمة غير متاح حالياً" });
});

// Delete a credential (remove a device)
router.delete("/credentials/:credentialId", async (req, res) => {
  if (!req.isAuthenticated()) {
    return res.status(401).json({ message: "يجب تسجيل الدخول" });
  }

  const { credentialId } = req.params;
  const user = req.user as any;

  try {
    const existing = user.webauthnCredentials || [];
    const updated = existing.filter((c: any) => c.id !== credentialId);

    if (updated.length === existing.length) {
      return res.status(404).json({ message: "الجهاز غير موجود" });
    }

    await usersCollection.updateOne(
      { _id: new ObjectId(String(user.id)) },
      { $set: { webauthnCredentials: updated, updatedAt: new Date() } }
    );

    res.json({ success: true, message: "تم حذف الجهاز بنجاح" });
  } catch (err) {
    console.error("WebAuthn delete error:", err);
    res.status(500).json({ message: "خطأ في الخادم" });
  }
});

export default router;
