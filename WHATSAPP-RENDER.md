# WhatsApp Worker on Render

The public site and API stay on Vercel. Baileys must run as a separate, always-on Render Background Worker; do not start a WhatsApp socket in a Vercel Function.

## Render setup

1. Connect this repository to Render and create a Blueprint from `render.yaml`.
2. Use a Background Worker plan that supports a persistent disk. The disk at `/var/data` stores the linked WhatsApp session across restarts and deployments.
3. Set `MONGODB_URI` in the worker's private environment settings to the **same production MongoDB database used by Vercel**. Do not use the Replit development database.
4. Set `OPENAI_API_KEY` in Render only if the association wants to enable AI support. It is optional for OTP and donation receipts.
5. Set `WHATSAPP_SEND_ENABLED=true` on the production API host and the worker. If the API runs on Vercel, set it in Vercel Production; if the API runs on Render, set it on the Render web service too. Keep it unset in Replit and test environments; the code fails closed unless it is set together with `NODE_ENV=production`.
6. Deploy the worker and deploy the matching API/frontend changes to Vercel. The worker writes its QR and status to MongoDB; the admin page reads them through the Vercel API.
7. Sign in as an administrator, open `/admin/whatsapp`, and scan the temporary QR from the phone that owns the association's WhatsApp account using WhatsApp → Linked devices.
8. Confirm the connected number and test a staff reply before relying on customer OTPs or receipts. The assistant starts disabled and can only be enabled when the worker is connected and `OPENAI_API_KEY` is configured.

## Operation and safety

- Keep exactly one Render worker instance for this WhatsApp account. A MongoDB lease makes a second instance exit rather than open another session.
- Outgoing messages share one persistent queue and are spaced by at least two seconds. OTPs and donation receipts are queued only after the related request or donation confirmation.
- A manual staff reply pauses AI replies in that conversation for 30 minutes. Customers can request a person with “موظف” or “دعم بشري”.
- AI replies use public FAQs and published services only. Requests about a donor's private account or donation status are handed to staff.
- Baileys is unofficial. WhatsApp may log the number out or restrict it; keep a staffed support path and do not promise continuous availability.
- Do not remove the Render disk while the number is linked. If the session is logged out, reconnect by scanning a new QR.
- Do not send unsolicited marketing messages through this worker. Use explicit consent and honor opt-outs for any future campaign system.
- When the Baileys QR session is disconnected but the Render worker is healthy, outbound queue jobs can use Qirox as a fallback. Configure a **production** Qirox project key as `QIROX_WHATSAPP_API_KEY` in the Render worker's private environment settings; `QIROX_WHATSAPP_PROJECT_ID` is supplied by `render.yaml`.
- Qirox sends use the same two-second queue spacing and an idempotency key derived from the outbox deduplication key. The worker does not switch providers after an ambiguous Baileys send attempt; those jobs require review to avoid duplicate messages.
- A Qirox development key is not for production. Rotate any key pasted into chat, then add the replacement production key directly in Render. Never commit or paste the key into source files.
