---
name: First-login admin password change
description: User-required temporary admin access must require a new password before admin functions.
---

The user requires temporary admin access to show a mandatory password-change screen before allowing administration. Admins now establish the session with the shared WhatsApp OTP flow, then complete the required password change.

**Why:** The user explicitly requested both phone-and-code sign-in and first-login password replacement for protection.

**How to apply:** OTP sign-in may establish the session, but server middleware must continue blocking administration APIs until the temporary password is changed. Never record bootstrap passwords in project files.
