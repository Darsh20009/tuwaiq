---
name: First-login admin password change
description: User-required temporary admin access must require a new password before admin functions.
---

The user requires temporary admin access to show a mandatory password-change screen on the first login, before allowing administration.

**Why:** The user explicitly requested first-login password replacement for protection.

**How to apply:** Never describe a temporary-account reset as complete until the deployed version enforces the change on the server as well as in the interface. Never record bootstrap passwords in project files.
