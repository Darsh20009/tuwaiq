# جمعية طويق للخدمات الإنسانية — منصة متكاملة

## Running on Replit
- The workspace preview runs only the `Start application` workflow; it never starts a live WhatsApp worker. Current production stays on Vercel and Render until the Replit cutover is approved.
- `.replit` prepares a Reserved VM deployment that runs the website/API and a supervised WhatsApp worker. The worker uses Replit App Storage for QR authentication state; publishing and domain/payment-callback changes remain separate cutover steps.
- Vercel multi-service deployment remains configured in `vercel.json`; see `VERCEL.md` while it is the active production service.
- Install dependencies using the existing `package-lock.json`.
- Required Replit Secrets: `MONGODB_URI` and `SESSION_SECRET`. Use a dedicated development MongoDB database, not the live donations database: startup enables recurring-payment jobs and donation-status maintenance.
- Run the existing **Start application** workflow (`npm run dev` equivalent). Express serves the API and Vite frontend together on `0.0.0.0:5000`; Vite already allows Replit preview hosts.
- Verify `/api/health` returns `status: "ok"` after database initialization.
- `npm run build` builds the frontend and server; `npm start` serves that production build.
- Email, external login providers, AI, push notifications, and payment gateways require their corresponding existing service credentials. Do not enable live payment/email credentials for development testing.

## نظرة عامة
منصة متكاملة لجمعية طويق للخدمات الإنسانية (ترخيص رقم: **1000820300**) تتضمن:
- **موقع عام**: التبرعات، التطوع، الأخبار، خدمات الجمعية
- **لوحة إدارة شاملة**: ERP كامل للإدارة والمالية والموارد البشرية
- **نظام إدارة الموظفين**: لوحات تحكم حسب الدور، شات داخلي، بريد داخلي

## UI Design System — Light Mode Only
- **ThemeProvider REMOVED** — no dark mode; always light mode
- **CSS Variables** in `client/src/index.css`: HSL variables for `:root` only (emerald #2E8B57, teal, gold accent) with glassmorphism utilities (`.glass-card`, `.btn-premium`, `.luxury-card`, `.text-gradient`)
- **Premium Navbar** at `client/src/components/Navbar.tsx`: top info bar, glassmorphism scroll effect, "تبرع الآن" gradient CTA (no dark toggle), Arabic RTL layout with clean white dropdowns
- **الخدمات العامة** تُحمّل من كتالوج الخدمات المنشور وتُدار من `/admin/services`؛ لا تضف خدمات ثابتة داخل الواجهة
- **Wave Dividers**: SVG wave dividers added to StatsSection and CTASection for premium visual flow
- **Dotted Pattern Backgrounds**: Radial dot patterns on green sections for subtle texture
- **Biometric login**: disabled until complete WebAuthn attestation and assertion verification is implemented; register/authenticate routes return 410.

## Admin System — Power Features
### تخصيص الموقع والخدمات
- `/admin/services`: إضافة وتعديل وترتيب ونشر وإخفاء وأرشفة الخدمات، مع مبالغ التبرع والحدود البنكية والصور وسجل الاستعادة.
- `/admin/settings`: بيانات الجمعية والألوان وترتيب/إظهار أقسام الصفحة الرئيسية؛ نسخ الاستعادة لا تغيّر الإعدادات المالية.
- `/admin/campaigns`: إدارة الحملات وأهدافها وفئات التبرع؛ إزالة الحملة تحفظها كأرشيف إذا ارتبطت بتبرعات.
- راجع `CUSTOMIZATION.md` لخطوات الاستخدام واستعادة الخدمات والحملات الافتراضية دون تكرار الموجود.

### إدارة التبرعات (`/admin/donations`)
- **مسار**: `GET /api/admin/donations` — كل التبرعات مع فلاتر (حالة، نوع، تاريخ، بحث)
- **تأكيد/رفض يدوي**: `PATCH /api/admin/donations/:id` — تغيير الحالة + ملاحظة إدارية
- **حذف**: `DELETE /api/admin/donations/:id`
- **تصدير CSV**: `GET /api/admin/donations/export` — CSV بترميز UTF-8 مع BOM

### إدارة التحويلات البنكية (`/admin/transfers`)
- **تصدير CSV**: `GET /api/bank-transfers/export`
- **حذف**: `DELETE /api/bank-transfers/:id`
- **رفض مع ملاحظة**: تمرير notes عند PATCH

### إدارة الأخبار (`/admin/news`) — نظام مستقل في MongoDB
- **Collection**: `news` في MongoDB — مستقلة عن collection المحتوى
- **GET /api/news**: قائمة الأخبار المنشورة للعموم (مع cache 2 دقيقة)
- **GET /api/news?all=1**: كل الأخبار للأدمن (مع الخاصة) — cache 30 ثانية
- **GET /api/news/:id**: خبر واحد بالـ id أو slug
- **POST /api/news**: إضافة خبر جديد (admin/manager/editor)
- **PUT /api/news/:id**: تعديل خبر (admin/manager/editor)
- **PATCH /api/news/:id/publish**: نشر/إخفاء سريع
- **DELETE /api/news/:id**: حذف خبر
- **الحقول**: title, titleEn, summary, summaryEn, content, contentEn, imageUrl, category, isPublished, slug, createdAt, updatedAt
- **صفحة الأخبار `/news`**: تصميم رسمي — لوجو في الهيرو + أرقام رسمية + breadcrumb + كروت احترافية

## نظام الإشعارات الكامل (3 طبقات)
- **NotificationModel** محدّث: حقول type/body/link/icon مضافة
- **PushSubscriptionModel**: تخزين اشتراكات Web Push (endpoint + keys)
- **WebSocket**: `server/core/websocket.ts` — إشعارات فورية عبر `/ws?userId=`
- **Web Push (VAPID)**: `server/core/pushNotifications.ts` — `web-push` — مفاتيح VAPID من env
- **fireNotify / fireNotifyAdmins**: `server/core/notifications.ts` — دالة موحّدة تُرسل للـ 3 طبقات
- **Routes**: `GET/PATCH/DELETE /api/notifications` + `POST /subscribe` + `GET /vapid-key`
- **Frontend**: hook `use-notifications.ts` (WebSocket listener + mutations) + صفحة `/notifications`
- **Navbar Bell**: 🔔 مع badge للإشعارات غير المقروءة — في Desktop وMobile
- **Service Worker**: `public/sw.js` — يستقبل Push notifications ويفتح الرابط عند الضغط

## صفحة طويق للخير (`/tuwaiq-khair`)
- **4 تبويبات**: مواقيت الصلاة — القبلة — القرآن الكريم — الأذكار
- **مواقيت الصلاة**: تحديد موقع تلقائي + AlAdhan API — يبرز الصلاة القادمة + عداد تنازلي
- **القبلة**: حساب جيودسي دقيق + بوصلة ديناميكية من orientation الجهاز + المسافة للكعبة
- **القرآن**: مشغّل صوتي — 4 قراء (العفاسي، السديس، الحذيفي، المنشاوي) — 11 سورة
- **الأذكار**: عداد تفاعلي لـ 6 أذكار مع progress bar + reset

## User Preferences
Preferred communication style: Simple, everyday language (Arabic).

## System Architecture

### Frontend
- **Framework**: React 18 + TypeScript
- **Routing**: Wouter
- **State Management**: TanStack React Query v5
- **UI**: shadcn/ui + Radix UI + Tailwind CSS
- **Forms**: React Hook Form + Zod
- **Language**: Arabic RTL, Cairo/Tajawal fonts

### Backend — Modular Monolith Architecture
- **Runtime**: Node.js + Express 5 + TypeScript (ESM)
- **Database**: MongoDB — dual connection:
  - Native driver (legacy CMS/HR/Admin routes in `server/routes.ts`)
  - Mongoose ODM (new modules in `server/modules/`)
- **Auth**: Dual system (backward-compatible):
  - Passport.js session auth (existing CMS/Admin pages)
  - JWT access token (15min) + refresh token (7 days, httpOnly cookie) for new API modules
- **Security**: helmet (CSP for Rajhi iframes), express-rate-limit (100/15min general, 10/15min auth, 30/15min donations)
- **Email**: SMTP2GO HTTP API (primary) + SMTP fallback
- **Modules** (`server/modules/`):
  - `auth/` — JWT register/login/refresh/me
  - `users/` — CRUD with role-based access
  - `campaigns/` — Campaign CRUD + progress tracking
  - `donations/` — Create donation, link campaign, generate certificates, gamification
  - `payments/` — Neoleap/Al Rajhi, bank transfer integrations (PayMob removed)
  - `beneficiaries/` — Beneficiary case management
  - `deliveries/` — Delivery assignment and tracking
  - `reports/` — Daily/monthly aggregations, top donors, campaign performance
- **Core** (`server/core/`):
  - `database.ts` — Mongoose connection
  - `auth.middleware.ts` — JWT middleware (requireAuth, requireRole, optionalAuth)
  - `errors.ts` — AppError, NotFoundError, ValidationError, UnauthorizedError
  - `logger.ts` — Structured logger
  - `rateLimiter.ts` — Rate limit configs
- **Models** (`server/models/`): User, Campaign, Donation, Payment, Beneficiary, Delivery, Notification, AuditLog

## Employee System — Role-Based Dashboards

### تسجيل الدخول الموحد
- صفحة `/login` تجعل رمز واتساب المسار الأساسي، وتوفر دخولاً بديلاً برقم الجوال وكلمة المرور للحسابات التي لديها كلمة مرور.
- بعد التحقق برمز واتساب، يُطلب الاسم الكريم لإنشاء حساب جديد؛ لا يُنشأ حساب جديد عبر خيار كلمة المرور. الاسم ورقم الجوال مطلوبان في كل طلب تبرع.
- يمكن لصاحب الحساب إضافة كلمة مرور أو تغييرها من الملف الشخصي؛ تغيير كلمة موجودة يتطلب كلمة المرور الحالية.
- لا تطلب الواجهة بريدًا إلكترونيًا من المتبرع؛ إشعارات التبرع وروابط الدفع الدورية تُرسل عبر واتساب.
- الحساب الإداري المؤقت يستطيع بدء الجلسة برمز واتساب، لكن تظل واجهات الإدارة محجوبة حتى إكمال تغيير كلمة المرور الإلزامي.

### Roles & Dashboards
| Role | Dashboard URL | Features |
|------|--------------|---------|
| admin/manager | /admin | Full ERP admin panel |
| accountant | /employee → AccountantDashboard | Transfer approvals, donation tracking |
| programmer | /employee → ProgrammerDashboard | System tasks management |
| sales | /employee → SalesDashboard | Poster tools, Canva link |
| delivery | /delivery | Delivery orders |
| employee | /employee → Dashboard | General employee view |

### Employee Onboarding Flow
1. Admin approves job application with role assignment
2. System creates user account + generates setup token (48h expiry)
3. Branded email sent to employee with setup link
4. Employee visits `/setup-password?token=...` to set password
5. Employee logs in with their registered Saudi mobile + WhatsApp OTP; temporary admin accounts still complete the required password-change screen before admin APIs unlock

### Employee IDs
Format: `TQ-0001`, `TQ-0002`, etc.
Stored as `employeeId` field on user documents.

## Key API Endpoints

### Auth & Setup
- `POST /api/auth/setup-password` — Set initial password via token
- `GET /api/auth/verify-setup-token?token=...` — Verify setup token

### Admin
- `PATCH /api/admin/users/:id/role` — Change employee role
- `POST /api/admin/users/:id/resend-setup` — Resend setup email
- `PATCH /api/job-applications/:id/status` — Approve/reject + create account

### Internal Chat
- `GET /api/chat/contacts` — List employee contacts
- `GET /api/chat/messages?with=:userId` — Chat messages
- `POST /api/chat/messages` — Send message
- `GET /api/chat/unread-count` — Unread count

### Internal Mail
- `GET /api/internal-mail?box=inbox|sent`
- `POST /api/internal-mail` — Send mail (addressed by employeeId)
- `PATCH /api/internal-mail/:id/read`
- `GET /api/internal-mail/unread-count`

### System Tasks
- `GET /api/system-tasks` — All tasks (programmer/admin)
- `POST /api/system-tasks` — Create task (admin)
- `PATCH /api/system-tasks/:id/status` — Update status

## MongoDB Collections
- `users` — All users (employees + donors)
- `donations` — Donation records
- `bank_transfers` — Bank transfer verifications
- `job_applications` — Job applications
- `chat_messages` — Internal chat messages
- `internal_mail` — Internal mail messages
- `system_tasks` — Developer task management
- `pages`, `news_articles`, `jobs`, etc.

## Payment Gateway — Neoleap / Al Rajhi Bank (iPayPipe AES-256-CBC)
Integration file: `server/rajhi.ts`

**Integration Mode: Hosted payment redirect**
- Encrypts the provider request with AES-256-CBC and sends it server-to-server.
- The gateway returns a `PaymentID`; the browser is redirected to its hosted payment page.
- The gateway callback must contain encrypted `trandata`; plain success fields are not trusted.
- Live Rajhi credentials belong only in the active production environment. Keep the current credentials on Vercel until the bank registers and verifies the Replit callback; do not copy them into Replit Shared, Development, or Preview. Rotate credentials exposed in chat, then add the rotated set to Replit Production only when the cutover is approved. Non-production payment initiation is blocked unless `RAJHI_ENVIRONMENT=test` and a separate complete `RAJHI_TEST_*` credential set is configured.

Payment gateway credentials are private and must be stored only in protected
environment settings or the authorized admin settings flow. Credentials that
were previously written in this document or pushed to Git must be rotated with
the payment provider; removing them from the latest version does not erase Git
history.

For production, configure `RAJHI_TRANPORTAL_ID`, `RAJHI_TRANPORTAL_PASSWORD`,
and `RAJHI_RESOURCE_KEY` together in the active production environment. A complete environment set takes
priority over admin-database values; if any environment value is present but
the set is incomplete, payment fails closed instead of mixing sources. Admin
settings are a fallback only when no Rajhi environment values are configured.

Production credential priority: complete production environment set first; admin settings only when no Rajhi environment values are configured.
Current production callback URL: `https://tuwaiq.tuwaiqassociation.sa/api/donations/rajhi-callback`. Keep it until the payment provider registers and verifies the Replit production callback.
Set `APP_URL` and `BASE_URL` to the active production host. Register and verify the new callback with the payment provider before publishing the host redirect.

Flow: POST /api/donations → buildRajhiPayment() → build redirect URL → frontend redirects donor →
Al Rajhi gateway page → Neoleap POSTs to /api/donations/rajhi-callback → verifyRajhiCallback() → redirect /payment-result

## Environment Variables
- `MONGODB_URI` — MongoDB connection string
- `SESSION_SECRET` — Session secret key
- `SMTP2GO_API_KEY` — Email API key (primary)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` — SMTP fallback
- `APP_URL` — Base URL for links (production: https://tuwaiq.tuwaiqassociation.sa)
- `RAJHI_TRANPORTAL_ID`, `RAJHI_TRANPORTAL_PASSWORD`, `RAJHI_RESOURCE_KEY` — production gateway secrets; configure all three together in Vercel
- `RAJHI_TEST_TRANPORTAL_ID`, `RAJHI_TEST_TRANPORTAL_PASSWORD`, `RAJHI_TEST_RESOURCE_KEY` — optional test-only credentials for non-production with `RAJHI_ENVIRONMENT=test`

## File Structure
```
client/src/
├── pages/
│   ├── admin/         # Admin panel pages
│   ├── employee/      # Employee dashboards & tools
│   │   ├── AccountantDashboard.tsx
│   │   ├── ProgrammerDashboard.tsx
│   │   ├── SalesDashboard.tsx
│   │   ├── Chat.tsx
│   │   ├── InternalMail.tsx
│   │   └── ...
│   ├── delivery/      # Delivery agent pages
│   └── SetupPassword.tsx
├── components/
│   ├── AppSidebar.tsx    # Role-based sidebar
│   ├── DeliverySidebar.tsx
│   └── ...
server/
├── routes.ts    # All API routes
├── mail.ts      # Email templates + sending (improved formal Arabic templates)
├── pdf.ts       # PDF generation — certificate + invoice (pdfkit + Amiri Arabic font)
├── fonts/       # Amiri-Regular.ttf + Amiri-Bold.ttf (Arabic RTL font for PDFs)
├── storage.ts   # MongoDB storage interface
└── index.ts     # Server entry point
```

## PDF Generation & Guest Email Receipt
- **`server/pdf.ts`**: Generates professional A4 Arabic PDFs using `pdfkit` + Amiri font
  - `generateCertificatePDF(opts)` — donation certificate with green header, verse, ornaments, stamp
  - `generateInvoicePDF(opts)` — formal invoice/receipt with table, payment details, totals
- Legacy email endpoints remain for compatibility; the donor payment flow does not ask for or depend on email.
- Confirmed donations send a WhatsApp receipt message to the required donor mobile number.

## WhatsApp Baileys — Production migration
- Owner chose Baileys for customer phone-login codes, confirmed-donation receipts, and inbound support replies, with a global outbound queue spacing messages by at least two seconds.
- Current production remains on the Vercel API and Render worker until the Replit cutover is approved. Do not run both production workers at once.
- Replit's Reserved VM supervisor runs the web/API process and the separate worker process. The worker starts only when production messaging is enabled and MongoDB is configured.
- Replit production stores Baileys authentication state in private App Storage. The Render disk remains the current session source until cutover; the Replit session will need a new QR pairing after the worker is moved.
- Never commit or log authentication state or QR codes. The Replit workspace preview does not start the live worker, and tests must never send live messages.
- If the Baileys QR session is disconnected while the worker is healthy, queued jobs may use the Qirox fallback. Rotate any Qirox key exposed in chat and keep the replacement in the active production environment only.
- Pin each queued message to its first delivery provider. Do not switch to Qirox after an ambiguous Baileys send attempt; send it to review to prevent duplicates. Qirox retries reuse the same idempotency key.
- Send only transactional OTP/receipt messages and replies to inbound conversations. Do not send unsolicited donor campaigns; require explicit consent and honor opt-out before adding marketing.
- AI support must use approved public association information only, reveal no donor/payment data, and hand off uncertain requests to staff.
- Baileys is unofficial and can disconnect or lead to number restrictions; do not promise production reliability. Never send live messages from development or tests.
- Until cutover, keep production `MONGODB_URI` and WhatsApp credentials in the active Vercel/Render production environments. Configure Replit's production-scoped `MONGODB_URI`, `WHATSAPP_SEND_ENABLED`, and rotated service keys only after approval; never place production values in Shared, Development, or Preview.
- See `WHATSAPP-RENDER.md` for the current Render deployment, QR pairing, and rollback procedures.
