# SolarCare AI — Project Overview

> Presentation guide for the Web Technologies final project (COMSATS Lahore) by Syed Muhammad Ahmed (FA24-BCS-120) and Sheikh Mehdi Raza (FA24-BCS-105).
> **Keep this file updated** whenever a module is added or changed (CLAUDE.md sections 12 and 13).

**Status:** The public/customer/admin/technician interfaces, operations flows, knowledge base, portal assistant, Chatwoot adapter, WhatsApp adapter and n8n workflow definitions are built. The website and API are live on Vercel/Railway, and n8n, WAHA and Chatwoot run on an Azure VM (`n8n.solarcares.tech`, `chat.solarcares.tech`; see `docs/SERVER.md`). Cloudflare frontend configuration is prepared; remaining work is the Cloudflare cutover and connecting the WhatsApp number.

---

## 1. What the system does

SolarCare AI runs the customer journey and daily operations of a solar installation business:

1. A visitor fills in the **Smart Requirement Form** and gets a recommended system size and an approximate price.
2. They register, **save the quote** and **place an order**. Each order gets a unique ID such as `SC-2026-0001`.
3. They pay an **advance** by bank transfer and submit the exact paid amount with a screenshot.
4. A unique matching **Meezan credit email can verify the payment automatically**; otherwise the admin verifies it, which sends a receipt email.
5. A **scheduling engine** suggests the best technician and the earliest free slot, after checking stock.
6. The customer follows every step on a **timeline**, and gets an **email** at each step.

There are four interfaces: **public** (no login), **customer**, **technician** and **admin**, each protected by role. Production serves public/customer/technician on `solarcares.tech` and admin-only routes on `admin.solarcares.tech`; separate origins keep both sessions logged in simultaneously.

---

## 2. Architecture in simple words

- **The browser** runs a **React** app (built with Vite). It only shows screens; it never talks to the database directly.
- The React app calls the **Express API** (Node.js) with JSON requests. A logged-in user sends a **JWT token** in the `Authorization` header, so the API knows who they are and which role they have.
- The API reads and writes data in **MongoDB Atlas** through **Mongoose** models.
- Outside services:
  - **Cloudinary** stores uploaded images: payment screenshots and installation photos.
  - **Brevo** sends emails through its HTTP API, from `noreply@solarcares.tech` (the `solarcares.tech` domain is authenticated in Brevo). Admin alerts go to the `adminNotificationEmail` setting, or to `ADMIN_EMAIL` from `server/.env` until that setting is saved.
  - **Gmail IMAP** is used read-only to match recent Meezan credit alerts; email bodies are not stored. It runs only where `ENABLE_PAYMENT_EMAIL_CHECK=true` (the Railway API), never on the laptops that share the database; elsewhere proofs go to the admin queue.
  - **Google Gemini** powers knowledge embeddings, assistant answers, complaint classification and review analysis; safe fallbacks cover temporary service failures.
  - **Chatwoot** will be self-hosted on Railway with PostgreSQL and Redis. One workspace contains a Website Inbox (signed **Agent Bot**) and a WhatsApp API Inbox. WAHA messages and bot answers are mirrored into the WhatsApp inbox; human replies return through n8n and WAHA. The webhook rejects forged/expired calls and both channel adapters deduplicate provider message ids.
  - **WAHA** *(via n8n, Docker on the Azure automation server)* sends WhatsApp messages and connects to n8n as the WhatsApp channel (the backend never calls WAHA directly).
  - **n8n** *(Docker on the Azure automation server, `https://n8n.solarcares.tech`)* runs scheduled jobs and instant WhatsApp workflows by calling protected `/api/internal/*` endpoints and WAHA.
- The bot runs as one channel-independent service (`services/assistant.js`) with thin adapters: web portal (`assistant.controller.js`), Chatwoot Agent Bot (`POST /api/webhooks/chatwoot`), and WhatsApp via n8n + WAHA (`POST /api/internal/whatsapp/inbound`, dry-run until the number is connected).
- **Hosting:** Vercel and Railway remain live during migration. The replacement React deployment is prepared for **Cloudflare Workers Static Assets**; the API remains on Railway. n8n, WAHA and self-hosted Chatwoot run in Docker on an Azure VM behind Caddy (automatic HTTPS; only ports 22/80/443 open; WAHA, Postgres and Redis private). DNS stays at get.tech until every existing record is copied and Cloudflare preview deployment is verified.

```mermaid
flowchart LR
  subgraph Browser
    UI["React app (Vite + Tailwind)<br/>public · customer · technician · admin"]
  end
  UI -- "JSON over HTTPS<br/>+ JWT token" --> API["Express API (Node.js)<br/>/api/... routes"]
  API -- "Mongoose" --> DB[("MongoDB Atlas")]
  API -- "image uploads" --> CL["Cloudinary"]
  API -- "emails (HTTP API)" --> BR["Brevo"]
  API -- "assistant + embeddings" --> GE["Google Gemini"]
  CW["Self-hosted Chatwoot<br/>website chat + human handoff"] -- "signed Agent Bot webhook" --> API
  N8N["n8n workflows (Docker)"] -. "X-Internal-Key<br/>/api/internal/*" .-> API
  N8N -. "WhatsApp" .-> WA["WAHA (Docker)"]
```

**Inside the API**, every request flows through the same layers:

`route (URL + who may call it + input rules)` → `controller (what to do)` → `model (database)`, with shared `services` for bigger logic (estimator, scheduling, emails).

---

## 3. Folder map

```
solarcare-ai/
├── CLAUDE.md                 Project brief, rules and decisions (single source of truth)
├── docs/PROJECT_OVERVIEW.md  This document
├── automation/               Docker Compose for WAHA + n8n and exported workflows
├── client/                   React app (Vite + Tailwind CSS)
└── server/                   Express API (Node.js + MongoDB)
```

### client/ — React app

| Path | What it does |
|---|---|
| `index.html` | HTML shell; applies the saved light/dark theme before React starts |
| `vite.config.js` | Build/dev config (React + Tailwind plugins, port 5173) |
| `public/favicon.svg` | Logo mark used as the browser tab icon |
| `src/main.jsx` | Entry point: wraps the app in the theme, router and auth providers |
| `src/App.jsx` | Every page route, grouped by interface, with role protection |
| `src/index.css` | Theme colours (dark + light) and shared classes (`btn-primary`, `card`, …) |
| `src/lib/api.js` | `api()` fetch wrapper (adds the origin-scoped JWT, readable errors) and the `useApiData` hook |
| `src/lib/portal.js` | Detects the customer/admin hostname, enforces allowed roles and builds cross-portal links |
| `src/lib/format.js` | Money, date, phone and status-label helpers; estimate options (`estimateOptions`, `chosenOption`) and order system names (`systemName`) |
| `src/lib/pendingQuote.js` | Keeps a guest's estimate until they log in, then it is saved |
| `src/context/AuthContext.jsx` | Current user, email or Google customer login, register / logout, and refreshing account details after profile edits |
| `src/context/ThemeContext.jsx` | Light/dark theme (system default, saved choice) |
| `src/config/navigation.js` | Navbar links (pages and home sections), `scrollToSection`, and the sidebar items of each interface |
| `src/layouts/PublicLayout.jsx` | Rounded glass public navbar (smooth scroll to home sections, scroll-spy highlight, mobile menu), footer (hidden on `/login` and `/register`) and chat button |
| `src/layouts/DashboardLayout.jsx` | Sidebar + top bar for all portals with role-specific accents; the footer identity card links to Profile, admin action badges refresh every 15 seconds, and customer/admin/technician notification centres refresh every 30 seconds plus route/focus changes |
| `src/components/ui.jsx` | Small shared pieces: Spinner, Alert, ThemeToggle, PageHeader, badges, stat tiles, … |
| `src/components/FormField.jsx` | Input, select and textarea with label and error message |
| `src/components/Logo.jsx` | Sun + leaf logo mark and "SolarCare" wordmark |
| `src/components/ProtectedRoute.jsx` | Lets only the right role into a page; keeps logged-in users off login/register |
| `src/components/PackageCard.jsx` | One package card |
| `src/components/EstimateResult.jsx` | Responsive recommendation dashboard: solar-array illustration, system summary, real generation/savings/panel/coverage metrics, lightweight SVG generation-vs-usage chart, option comparison, assumptions and the "Preliminary" label |
| `src/components/OrderTimeline.jsx` | Pending → Payment Verified → Scheduled → In Progress → Completed |
| `src/components/Modal.jsx` | Dialog window (admin forms), rendered on `<body>` so page animations cannot move it; a bottom sheet on phones |
| `src/components/ChatWidget.jsx` | Loads the official Chatwoot website widget SDK (with HMAC customer identity sync and light/dark mode) when `VITE_CHATWOOT_*` is configured; falls back to the built-in customer chat drawer otherwise. On phones the chat button hides while a button, link or field is under it |
| `src/components/JobCard.jsx` | One job in the technician lists (time, customer, address, system or complaint, status) |
| `src/components/TicketTimeline.jsx` | Ticket steps Open → In review → Visit scheduled → Resolved → Closed, with the dated history |
| `src/components/TicketMessages.jsx` | Ticket conversation (customer, support, technician, system) with a reply box |
| `src/components/StarRating.jsx` | 1–5 stars, read-only or as a picker |
| `src/components/PrintSheet.jsx` | Printable "paper" page with letterhead and a Print button (warranty, receipts); light in both themes |
| `src/pages/public/` | `Home` (image-free, theme-aware inline SVG/HTML solar-home hero with dedicated high-contrast dark/light glass cards and monitoring UI + `#about`, `#how-it-works`, packages preview, `#faq`, `#contact` sections), `Packages`, `Estimate` (Smart Requirement Form), `Legal` (the `/privacy` and `/terms` pages, linked in the footer; their contact line reads `contactEmail` and `supportWhatsapp` from `/api/settings/public`), `NotFound`. Old `/about`, `/faq`, `/contact` URLs redirect to the home sections |
| `src/pages/auth/AuthPages.jsx` | Customer-focused split login UI, shared email/password role redirect behind the scenes, separate compact admin presentation, and customer registration/Google Identity Services |
| `src/pages/Profile.jsx` | Shared responsive customer/technician/admin page for contact details, address and password; technicians also see admin-controlled skills and service areas |
| `src/pages/customer/` | Compact customer workspace with a structured overview, responsive metric cards, latest-order progress and quick actions; pages include `QuotePage`, `NewOrder`, `Orders`, `OrderDetail`, `Payment`, `Payments`, `Wallet`, `Tickets`, `NewTicket`, `TicketDetail` (confirm a proposed visit or select an exact date/time window for automatic booking or rescheduling), `Warranty`, `PrintWarranty`, `Receipts`, `PrintReceipt`, `ServiceHistory`, `Reviews`, `Assistant` (RAG + account context + ticket handoff), and `VisitUs` (map, directions, hours and contact) |
| `src/pages/admin/` | `Dashboard` (operational queues plus Recharts analytics), `Quotations`, `Warranties`, `KnowledgeBase` (text/file ingestion, starter guides, index status and retrieval test), `Orders`, `OrderDetail` (+ `SchedulePanel`), `Payments`, `Scheduling`, `Inventory`, `Technicians` (create login email + starting password, edit, reset password, deactivate/restore), `Customers`, `CustomerDetail`, `Settings`, `Tickets`, `TicketDetail`, `Reviews`, `WhatsAppOutbox` (n8n WhatsApp log with filters), `WhatsAppSimulator` (send test WhatsApp messages through n8n and see the replies) |
| `src/pages/technician/` | Solar-accented, technician-only portal: `Dashboard` (counts, today's and upcoming jobs), `Schedule` (open jobs by day), `Jobs` (open / completed), `JobDetail` (customer/contact needed for the assigned job, map, status, notes, photos, completion), `Availability` (working days, hours, leave), `Ratings` (own reviews and average), shared Profile and in-app assignment alerts |
| `src/pages/Placeholder.jsx` | Placeholder for pages that are not built yet |

### server/ — Express API

| Path | What it does |
|---|---|
| `src/server.js` | Starts the API: connect to MongoDB, then listen on `PORT` |
| `src/app.js` | Express setup: security headers, CORS, JSON, all module routers, error handler |
| `src/config/env.js` | Reads `server/.env` into one `config` object |
| `src/config/db.js` | MongoDB connection (+ DNS fallback for some Windows networks) |
| `src/config/cloudinary.js` | Cloudinary client and in-memory upload helper |
| `src/middleware/auth.js` | `protect` (valid JWT), `requireRole`, `allow('admin')`, `signToken` |
| `src/middleware/validate.js` | Checks request bodies with zod schemas (400 with a message per field) |
| `src/middleware/upload.js` | Multer upload for images (JPG/PNG/WebP, ≤ 5 MB, kept in memory): one payment screenshot, or up to 5 job photos |
| `src/middleware/errorHandler.js` | 404 handler and one JSON error format for the whole API |
| `src/routes/*.routes.js` | One file per module: URLs, role checks and input rules |
| `src/controllers/*.controller.js` | One file per module: what each request does |
| `src/models/*.js` | Mongoose models (database collections), one per entity |
| `src/services/estimator.js` | Component-based sizing and pricing (CLAUDE.md section 7): whole panels × panel wattage, standard inverters (`INVERTERS`, `chooseInverters`), roof limit, price, parts list (`designSystem`, `systemComponents`) and the option cards |
| `src/services/scheduling.js` | Ranks technicians and finds the earliest free slot (installations, and service visits with skills from the complaint) |
| `src/services/ai.js` | The only place that calls Gemini: `generateJson` (with optional `systemInstruction`), `classifyComplaint`, `analyzeReview`, `summarizeTechnicianReviews` and `answerCustomerAssistant` (with `outOfScope` and strict grounding) |
| `src/services/knowledge.js` | Extracts PDF/TXT/Markdown text, syncs 20 starter manuals/guides/FAQs (`syncStarterDocuments`), chunks documents, generates Gemini embeddings and runs hybrid semantic+lexical retrieval (`searchKnowledgeHybrid`) |
| `src/services/assistant.js` | Channel-independent RAG + guardrail orchestration (`generateAssistantReply`, `buildCustomerContext`, `buildPublicContext`), HMAC Chatwoot identity helper (`chatwootIdentityFor`), and Chatwoot Website Agent Bot handler (`processChatwootWebhook`) |
| `src/services/chatwootWhatsapp.js` | Mirrors WAHA WhatsApp exchanges into a Chatwoot API Inbox, ignores mirrored bot echoes/private notes, deduplicates human replies and hands them to n8n for WAHA delivery |
| `src/controllers/assistant.controller.js` | Portal chat endpoints, Chatwoot identity endpoint (`GET /customer/assistant/chatwoot-identity`), and Chatwoot Agent Bot webhook (`POST /webhooks/chatwoot`) |
| `src/services/tickets.js` | Creates tickets for the website and the chatbot (`createTicket`, `createTicketFromBot`): duplicates, Gemini classification with keyword fallback, warranty check, emails; books or moves visits (`bookServiceVisit`) and books safety visits automatically (`autoBookVisit`) |
| `src/services/paymentEmailVerification.js` | Read-only Gmail IMAP check for one unique, recent, exact-amount Meezan credit alert; returns a safe pending outcome on ambiguity or failure |
| `src/services/notify.js` | The only place that sends email (Brevo). WhatsApp is sent by n8n |
| `src/services/events.js` | Tells n8n about instant events (`emitEvent` → `N8N_WEBHOOK_BASE/solarcare-events`, fire and forget) with the recipients' names, phones and message details; one emit function per event |
| `src/services/emailTemplates.js` | Themed HTML email layout |
| `src/utils/ApiError.js` | Error class for expected failures (404, 409, …) |
| `src/utils/helpers.js` | Phone numbers, Pakistan-time dates, password/phone rules, background tasks |
| `src/seed/seed.js` | `npm run seed`: demo accounts, packages, inventory, settings |
| `src/seed/demoData.js`, `src/seed/demoRecords.js` | `npm run seed:demo`: the demo story (customers, a third technician, orders in every status, warranties, tickets, reviews, quotes). `demoRecords.js` holds the data, `demoData.js` saves it; only on an empty order list, or with `--reset`, which clears the old demo data first |
| `scripts/e2e.js` | `npm run test:e2e`: end-to-end API tests on a scratch database with every outside service faked (cases in `docs/TEST_CASES.md`) |
| `src/assets/logo-mark.svg` | Logo used in emails |
| `src/routes/whatsapp.routes.js`, `src/controllers/whatsapp.controller.js` | WhatsApp module: n8n logs messages (`/api/internal/whatsapp/outbox`), asks `/api/internal/whatsapp/can-send` and `/api/internal/whatsapp/awaiting-location`; `POST /api/internal/whatsapp/inbound` answers an incoming message (customer by phone or guest, STOP / START, location pin → technician, visit confirm / change, escalation to a ticket, 20 per hour) and returns the replies for n8n; admin outbox list and WhatsApp Simulator (`/api/admin/whatsapp/simulate*`). The backend never calls WAHA |
| `src/services/whatsappFlows.js`, `src/services/whatsappMessages.js` | WhatsApp menu and step flows: the per-number state machine (state in `ChatSession.flow`), global commands (menu, back, cancel, restart, agent), 24-hour expiry, and every fixed WhatsApp text in English, Roman Urdu and Urdu (one design: emoji + *bold title*, divider, content, divider, footer; no links; `joinCards` merges the texts of one reply into one message) |
| `src/services/whatsappServiceFlows.js` | WhatsApp technician booking (menu option 2): asks the problem, system, address, day and time, then creates the ticket and the visit through the tickets service and the scheduling engine (`findFreeSlots`); offers 3 free slots when the preferred time is taken; guests get a ticket without an order. Also ratings in the chat: a reply of 1 to 5 to the rating request is saved at once, then the chat asks for a short review or "skip" |
| `src/services/reviews.js` | Reviews service: `saveReview` saves one rating per completed job for the website and WhatsApp (Gemini sentiment and themes, keyword rule as fallback) and alerts the admin about 1 or 2 stars (email + WhatsApp event `low_rating`) |
| `src/routes/notifications.routes.js`, `src/controllers/notifications.controller.js` | Notifications module (internal): `POST /api/internal/email/send { type, ...ids }` lets n8n send a branded email through `services/notify.js` (customer: `appointment_reminder`, `rating_request`, `ticket_followup`, `warranty_expiry`, `maintenance_reminder`; admin: `overdue_alert`, `ticket_nudge`, `low_stock_alert`, `daily_summary`); `POST /api/internal/followups/result` records each reminder / ETA / rating message's result; a failed one unmarks the job so only that message is resent (max 3 attempts each) |
| `scripts/check-services.js` | `npm run check`: tests MongoDB, Cloudinary, Brevo (test email to `BREVO_TEST_RECIPIENT`) and Gemini |

**Modules on the server** (each has `<module>.routes.js` + `<module>.controller.js` + its model):
`auth` (User) · `packages` (Package) · `settings` (Setting) · `quotes` (Quote) · `orders` (Order) · `inventory` (InventoryItem, StockMovement) · `technicians` (TechnicianProfile, Appointment) · `tickets` (Ticket) · `warranties` (Warranty) · `reviews` (Review) · `customers` (User) · `dashboard` (reads several models).
Internal endpoints for n8n live in the module they belong to and start with `/api/internal/` (header `X-Internal-Key`, `internalOnly` in `middleware/auth.js`), e.g. `GET /api/internal/tickets/overdue`, `GET /api/internal/technicians/today-jobs` (morning schedule), `GET /api/internal/appointments/reminders-due` / `eta-due` with `POST .../:id/reminder-sent` / `eta-sent`, `GET /api/internal/reviews/requests-due` with `POST .../requests/:id/sent`, `GET /api/internal/appointments/overdue` and `GET /api/internal/tickets/overdue` (`?alertable=1`) with `POST .../overdue/alerted`, `GET /api/internal/tickets/follow-ups-due` with `POST .../follow-ups/sent`, `GET /api/internal/warranties/reminders-due` with `POST .../reminders/sent`, `GET /api/internal/inventory/low-stock` with `POST .../low-stock/alerted`, and `GET /api/internal/reports/daily-summary` with `POST .../daily-summary/sent`. Mark endpoints re-check each item and return only what they marked, so nothing is sent twice.

### automation/ — WAHA + n8n + Chatwoot in Docker (laptop for development, Azure VM in production)

| Path | What it does |
|---|---|
| `docker-compose.yml` | WAHA Core (port 3000) and n8n (port 5678) on one Docker network with saved volumes; n8n runs with `WHATSAPP_DRY_RUN=true`; WAHA posts incoming `message` events to the n8n webhook `/webhook/waha-inbound` with the `X-Internal-Key` header |
| `docker-compose.server.yml`, `Caddyfile` | Production stack on the Azure VM (`/opt/solarcare`): Caddy on 80/443 proxies `n8n.solarcares.tech` → n8n and `chat.solarcares.tech` → chatwoot-web with automatic HTTPS; WAHA, n8n and Chatwoot web listen only on 127.0.0.1 (SSH tunnels), Postgres and Redis are not published; n8n 3.4.4 and Chatwoot v4.20.3 pinned; n8n calls `https://api.solarcares.tech`. Operations: `docs/SERVER.md` |
| `.env.example` | Names of the automation secrets (real values in the gitignored `automation/.env`) |
| `chatwoot.env` | Non-secret settings of the local Chatwoot containers (`chatwoot-web` on port 3001, `chatwoot-worker`, `chatwoot-postgres` with pgvector, `chatwoot-redis`, one-off `chatwoot-init`) defined in `docker-compose.yml` for the local demo |
| `chatwoot-setup.mjs` | `node automation/chatwoot-setup.mjs`: creates or reuses the "SolarCare Website" inbox + Agent Bot and the "SolarCare WhatsApp" API inbox (its own signed webhook URL) in the local Chatwoot (`--live`: webhooks to the live API; `--server`: the Chatwoot on `chat.solarcares.tech`), then writes the `CHATWOOT_*` values into `server/.env` and `VITE_CHATWOOT_*` into `client/.env` without printing them |
| `set-live-urls.ps1` | Points the live site at the automation server: sets the Railway api variables (`N8N_WEBHOOK_BASE`, `CHATWOOT_URL`, the `CHATWOOT_*` values, `INTERNAL_API_KEY`) and the Vercel widget variables and redeploys both (tokens and ids from `automation/.env`, never printed). `-StopTunnels` stops tunnels left by the retired `start-demo.ps1` |
| `n8n-workflows/chatwoot-whatsapp-outbound.json` | "Chatwoot - WhatsApp Human Reply": webhook `/webhook/chatwoot-whatsapp-outbound` (Header Auth) → validate number and text → "Send WhatsApp" |
| `n8n-api.mjs` | `node automation/n8n-api.mjs list / push <file> / activate <id> / deactivate <id> / export / deploy`: manages workflows through the n8n public API (`N8N_API_KEY`); the legacy-named `deploy --railway` target can copy every workflow to the configured remote n8n (e.g. a new server); `N8N_URL=https://n8n.solarcares.tech` points the other commands at the production n8n, recreate the internal-key credential and remap the Send WhatsApp sub-workflow id |
| `n8n-workflows/send-whatsapp.json` | Shared "Send WhatsApp" sub-workflow: can-send check → dry-run log, or delay + WAHA send + result log |
| `n8n-workflows/test-send-whatsapp.json` | Webhook that calls "Send WhatsApp"; activated only while testing |
| `n8n-workflows/whatsapp-inbound.json` | "WhatsApp Inbound": WAHA webhook `/webhook/waha-inbound` (Header Auth) → drop own / group / broadcast / duplicate messages → look up the phone number of an `@lid` private id in WAHA → `POST /api/internal/whatsapp/inbound` → each reply through "Send WhatsApp" |
| `n8n-workflows/events-instant-whatsapp.json` | "Events - Instant WhatsApp": webhook `/webhook/solarcare-events` (n8n Header Auth on `X-Internal-Key`, 403 otherwise) → Switch by event → one message per recipient → "Send WhatsApp" |
| `n8n-workflows/technician-morning-schedule.json` | "Technician Morning Schedule": every day 04:59 PKT → `GET /api/internal/technicians/today-jobs` → one message per technician listing the day's jobs in order (time, type, customer, address; no links) → "Send WhatsApp". Its test webhook is disabled |
| `n8n-workflows/appointment-reminders.json` | "Appointment Reminders": hourly → `reminders-due` (jobs starting in about 24 h) → mark sent → customer `appointment_reminder` email (email only: no WhatsApp, to keep the number's volume low; the customer gets the ETA WhatsApp and the technician the morning schedule) |
| `n8n-workflows/visit-eta-location-request.json` | "Visit ETA + Location Request": every 15 min → `eta-due` (starting within ~60 min, or the technician tapped "On the way") → mark sent (stores `User.awaitingLocationFor`) → customer WhatsApp with the technician's name, phone and arrival time, asking for a location pin |
| `n8n-workflows/rating-requests.json` | "Rating Requests": every 2 h → `requests-due` → mark sent → customer WhatsApp (asks for a reply of 1 to 5 in the chat) + `rating_request` email with the rating link |
| `n8n-workflows/overdue-alerts.json` | "Overdue Alerts": hourly → overdue tickets + overdue visits → mark alerted (12 h repeat) → one admin WhatsApp + `overdue_alert` email |
| `n8n-workflows/pending-ticket-follow-ups.json` | "Pending Ticket Follow-ups": every 6 h → customer follow-ups (confirm the visit time / is the resolved problem still fixed?) + one admin nudge for tickets with no update for 24 h, all by email only (no WhatsApp); once per 24 h, max 3 |
| `n8n-workflows/warranty-maintenance-reminders.json` | "Warranty & Maintenance Reminders": daily 10:00 PKT → warranty ending in 30 / 7 days and 6-monthly maintenance reminders (email only, no WhatsApp), each once |
| `n8n-workflows/low-stock-alerts.json` | "Low Stock Alerts": every 15 minutes PKT → one admin WhatsApp + email and one consolidated WhatsApp per assigned supplier with configured reorder quantities; an item again only when its level or supplier settings change, or after 3 days |
| `n8n-workflows/admin-daily-summary.json` | "Admin Daily Summary": daily 21:00 PKT → one admin WhatsApp + email with the day's numbers; once per day |
| *(reminder, ETA and rating workflows)* | Every WhatsApp / email result goes to `POST /api/internal/followups/result`; a failed message unmarks the job and the next run resends only the failed messages (max 3 attempts each) |
Shared operational models include Appointment, Warranty, Ticket, Review, ChatSession, KnowledgeDoc, KnowledgeChunk and Notification.

---

## 4. How one request travels: "customer places an order"

The customer fills in the order form and clicks **Place order**.

1. **`client/src/pages/customer/NewOrder.jsx`**
   - Checks the address and date in the browser.
   - Calls `api('/customer/orders', { method: 'POST', body: { quoteId, address, preferredDate, customerNotes } })`.
2. **`client/src/lib/api.js`**
   - Adds `Authorization: Bearer <token>` (saved at login).
   - Sends the JSON with `fetch` to `VITE_API_URL` + `/customer/orders`.
3. **`server/src/server.js` → `server/src/app.js`**
   - Helmet, CORS (only our client URL) and the JSON parser run first.
   - The request is then passed to the module routers mounted on `/api`.
4. **`server/src/routes/orders.routes.js`**
   - Matches `router.post('/customer/orders', allow('customer'), validate(createOrderSchema), createOrder)`. Two middlewares run before the controller:
   - **`server/src/middleware/auth.js`**: `protect` verifies the JWT and loads the user; `requireRole('customer')` refuses anyone else with **403**.
   - **`server/src/middleware/validate.js`**: checks the body against `createOrderSchema` (quote or package, address, a date from tomorrow up to 120 days ahead). A bad body returns **400** with a message per field.
5. **`server/src/controllers/orders.controller.js` → `createOrder`**
   - Loads the customer's **Quote** (`models/Quote.js`) and its **Package** (`models/Package.js`).
   - Reads the advance % with `Setting.getMany` (`models/Setting.js`).
   - Creates the **Order** (`models/Order.js`). Before it is saved, the Order model gives it the next readable ID `SC-2026-0001` from **`models/Counter.js`** and fills in the advance amount.
   - Marks the quote as `ordered`.
6. **`server/src/services/notify.js`**
   - Starts `notifyOrderPlaced(...)` **in the background**, so the customer does not wait for the email.
   - It builds the email with **`services/emailTemplates.js`**, sends it through the **Brevo** HTTP API, and logs it in the **Notification** collection.
7. **The response** `201 { success: true, order }` goes back to `NewOrder.jsx`. The page then opens **`pages/customer/Payment.jsx`** for the advance payment.
8. **If anything fails** (for example, the quote was already ordered), the controller throws `ApiError.conflict(...)`. **`middleware/errorHandler.js`** turns it into `409 { success: false, message }`, and the form shows the message in red.

---

## 5. Modules

| Module | What it does | Server files | Client pages | Interface |
|---|---|---|---|---|
| **Auth & profiles** | Email registration/login plus verified Google customer sign-in, "who am I", JWT + roles, own contact/address update and current-password-verified password change. A verified Google email links only to an existing customer; admin/technician Google login is refused. New Google customers complete their phone in Profile. Technician skills/service areas remain admin-controlled | `auth.routes.js`, `auth.controller.js`, `User.js`, `middleware/auth.js` | `AuthPages.jsx`, responsive `Profile.jsx`, `AuthContext.jsx`, `ProtectedRoute.jsx` | Customer, technician and admin |
| **Packages** | List/detail of solar packages; admin changes price and visibility | `packages.routes.js`, `packages.controller.js`, `Package.js` | `Packages.jsx`, `PackageCard.jsx`, admin `Settings.jsx` | Public, admin |
| **Settings** | Advance %, estimator pricing (panel wattage, max DC/AC ratio, Best value minimum saving, panel rate per kW, inverter prices, installation fee, electricity rate), bank details, WhatsApp numbers, admin email | `settings.routes.js`, `settings.controller.js`, `Setting.js` | admin `Settings.jsx` (public pages read them) | Public, admin |
| **Quotes / estimator** | Compact Smart Requirement Form with appliance icon cards and 500 ms debounced real-time preview → visual recommendation dashboard with seasonal generation-vs-usage graph and component-based "Full coverage" / budget-aware options (panels + inverter + installation), savings and payback. Live previews do not save; customers explicitly save or order an option, which is recalculated server-side | `quotes.routes.js`, `quotes.controller.js`, `Quote.js`, `services/estimator.js` | `Estimate.jsx`, `EstimateResult.jsx`, customer `QuotePage.jsx`, admin `Quotations.jsx` | Public, customer, admin |
| **Orders, wallet & payments** | Start payment from an estimator design or fixed package; a linked quote stays Awaiting advance and becomes Ordered only when approved payments cover the full advance. Includes the derived customer wallet, cumulative partial payments through full settlement, amount/proof (Cloudinary), two Meezan-email checks with a 15-second cooldown and safe admin fallback, approve/reject and receipts; complaints require a zero wallet balance | `orders.routes.js`, `orders.controller.js`, `Order.js`, `Counter.js`, `services/paymentFlow.js`, `services/wallet.js`, `services/paymentEmailVerification.js`, `services/quoteStatus.js`, `services/tickets.js` | customer `NewOrder`, `Orders`, `OrderDetail`, `Payment`, `Payments`, `Wallet`; admin `Orders`, `OrderDetail`, `Payments` | Customer, admin |
| **Scheduling** | Stock check, ranked technicians, earliest slot, appointment, stock reservation | `orders.controller.js` (schedule), `services/scheduling.js`, `Appointment.js` | admin `SchedulePanel.jsx`, `Scheduling.jsx` | Admin |
| **Inventory** | Items, reserved/available stock, adjustments with history, low-stock alerts | `inventory.routes.js`, `inventory.controller.js`, `InventoryItem.js`, `StockMovement.js` | admin `Inventory.jsx` | Admin |
| **Technicians** | Admin: create/edit/deactivate technician accounts with skills, areas, hours. Technician: dashboard, jobs, status (on the way, in progress), notes, photos, completing installations, availability | `technicians.routes.js`, `technicians.controller.js`, `TechnicianProfile.js`, `Appointment.js` | admin `Technicians.jsx`; technician `Dashboard`, `Schedule`, `Jobs`, `JobDetail`, `Availability`, `JobCard.jsx` | Admin, technician |
| **Customers** | Customer list and detail (orders, quotes, payment history) | `customers.routes.js`, `customers.controller.js` | admin `Customers.jsx`, `CustomerDetail.jsx` | Admin |
| **Dashboard** | Admin operational queues, a top-of-page low-stock attention panel with item availability/threshold cards, six-month sales/collections, daily orders, ticket resolution, technician workload and customer satisfaction charts; customer overview; lightweight live admin navigation counts for saved quotations, payment verification, scheduling, low stock, open tickets, expiring warranties and failed knowledge documents | `dashboard.routes.js`, `dashboard.controller.js` | admin `Dashboard.jsx` (Recharts), live red sidebar badges in `DashboardLayout.jsx`, customer `Overview.jsx` | Admin, customer |
| **Notifications** | Themed emails at each step; every attempt logged | `services/notify.js`, `services/emailTemplates.js`, `Notification.js` | — | All |
| **Theme & UI** | Light/dark theme, shared components | — | `ThemeContext.jsx`, `index.css`, `components/ui.jsx` | All |
| **Warranty + installation receipt** | Warranty activated automatically on completion (periods from the `warrantyYears` setting); installation receipt with the job photos emailed to the customer and a completion email with the same photos to the admin (rating requests come from n8n); admin warranty register filters active/expiring/expired records and shows equipment coverage | `Warranty.js` (`activateForOrder`, `orderEquipment`), `warranties.routes.js`, `warranties.controller.js`, `technicians.controller.js` (`completeJob`), `services/notify.js` | technician `JobDetail`; customer `Warranty`, `PrintWarranty`; admin `Warranties`, `Settings` | Technician, customer, admin |
| **Tickets + service visits** | Customer complaints (order, category, description, photos) → Gemini classification (keywords only if Gemini fails), duplicate linking, safety advice + high priority + required visit, warranty check, overdue flag; admin reply, status, visit booking with the scheduling engine; the technician completes the visit → ticket resolved + service record; emails at each step | `tickets.routes.js`, `tickets.controller.js`, `Ticket.js`, `services/tickets.js`, `services/ai.js`, `technicians.controller.js` (visits) | customer `Tickets`, `NewTicket`, `TicketDetail`; admin `Tickets`, `TicketDetail`; technician `JobDetail`, `JobCard` | Customer, admin, technician |
| **Customer records** | Warranty (equipment, dates, days left, status, printable certificate), receipts RC-/IR- (printable), service history per order (installation + visits with photos) | `warranties.routes.js`, `warranties.controller.js`, `Warranty.js`; `orders.controller.js` (`listMyReceipts`, `getMyReceipt`, `getMyServiceHistory`) | customer `Warranty`, `PrintWarranty`, `Receipts`, `PrintReceipt`, `ServiceHistory`, `PrintSheet.jsx` | Customer |
| **Advance bank transfer** | The payment screen displays the admin-editable Meezan Bank account title, account number and IBAN in a responsive branded bank card with copy actions and security guidance, followed by exact amount/reference entry and receipt screenshot upload. Empty or legacy demo settings safely fall back to the current SolarCare account, which is also included in the order email | `Setting.js` (`DEFAULT_PAYMENT_ACCOUNTS`), `settings.routes.js`, `orders.controller.js`, `services/notify.js` | customer `Payment.jsx`; admin `Settings.jsx` | Customer, admin |
| **WhatsApp + n8n runtime** | WAHA live sending waits for the production number; inbound assistant, reminders, summaries, protected `/api/internal/*` endpoints, dry-run outbox and the Chatwoot WhatsApp bridge are implemented | WhatsApp/n8n services and internal routes | admin WhatsApp outbox; Chatwoot WhatsApp inbox | Customer, support, admin |
| **Customer assistant + RAG + Chatwoot** | Channel-independent RAG assistant powering `/customer/assistant` and the self-hosted Chatwoot website widget + Agent Bot. Uses hybrid retrieval, Gemini guardrails, account/public context, HMAC customer identity, signed webhook verification with replay window, message-id deduplication, private human handoff notes and urgent safety ticket creation | `assistant.routes.js`, `assistant.controller.js`, `services/assistant.js`, `utils/chatwootWebhook.js`, `ChatSession.js`, `services/ai.js`, `services/knowledge.js`, `services/tickets.js` | customer `Assistant.jsx`; `ChatWidget.jsx` | Public, Customer, Support Agent (Chatwoot) |
| **Visit Us** | Customer office page with a compact Google Maps embed at the end, directions, working hours, visit preparation and the configured support WhatsApp contact. The project/demo Johar Town address must be replaced with a verified office address before deployment | public settings endpoint | customer `VisitUs.jsx` | Customer |
| **WhatsApp (via n8n + shared Chatwoot workspace)** | All WhatsApp is sent by n8n through the shared "Send WhatsApp" sub-workflow; the backend checks each recipient and logs every message. Incoming customer messages and bot answers are mirrored into the Chatwoot WhatsApp API Inbox. An agent's outgoing reply is deduplicated and passed to n8n workflow "Chatwoot - WhatsApp Human Reply" for WAHA delivery; the Agent Bot is attached only to the Website Inbox | `whatsapp.controller.js`, `services/chatwootWhatsapp.js`, `Notification.js`, `services/events.js`; `automation/n8n-workflows/` | admin `WhatsAppOutbox`; Chatwoot Website + WhatsApp inboxes | Customer, support agent, admin |
| **Reviews** | Customer rates each completed installation / visit (real stars + text); Gemini sentiment + themes (keyword fallback); technician average; admin filters and Gemini summary of recurring issues per technician; internal endpoints for n8n rating requests; a customer can also rate by replying 1 to 5 on WhatsApp; 1 or 2 stars alert the admin by email and WhatsApp | `reviews.routes.js`, `reviews.controller.js`, `services/reviews.js` (`saveReview`), `Review.js`, `services/ai.js` | customer `Reviews`; technician `Ratings`; admin `Reviews`; `StarRating.jsx` | Customer, technician, admin |
| **Knowledge base** | Admin creates text documents or uploads PDF/TXT/Markdown, syncs 20 project-owned SolarCare manuals/guides/FAQs, tracks indexing and tests hybrid semantic+lexical retrieval; Gemini creates 3072-dimension embeddings and MongoDB stores the chunks | `knowledge.routes.js`, `knowledge.controller.js`, `KnowledgeDoc.js`, `KnowledgeChunk.js`, `services/knowledge.js`, `services/ai.js` | admin `KnowledgeBase.jsx` | Admin |
| **Analytics charts** | Live MongoDB aggregates for sales/order value, verified advances, daily orders, ticket status and resolution time, active technician jobs and review distribution | `dashboard.controller.js` | admin `Dashboard` | Admin |

---

## 6. Likely viva questions

1. **Why the MERN stack?**
   - One language (JavaScript) on both sides.
   - MongoDB's flexible documents suit orders with nested payment and installation data.
   - React gives fast, interactive dashboards, and Express keeps the REST API simple.
2. **How does login work?**
   - The password is hashed with **bcrypt**. Login compares the hash, then issues a **JWT** (valid 7 days) signed with `JWT_SECRET`.
   - Customer Google login sends a short-lived Google ID token to the API. `google-auth-library` verifies its signature, audience and verified email before the API creates or links a customer and issues the same SolarCare JWT. It never grants an admin or technician session.
   - The client sends it in the `Authorization: Bearer` header, and `protect` verifies it on every protected route.
3. **How are the four interfaces protected?**
   - **On the server:** every route uses `allow('admin' | 'customer' | 'technician')`, which checks the JWT and the role (401 / 403). This is the real protection.
   - **In React:** `ProtectedRoute` hides pages from the wrong role. In production the main hostname mounts no admin routes and the admin hostname mounts no public/customer routes. Because browser storage is origin-scoped, admin and customer tokens do not overwrite each other.
4. **Where is input validated?**
   - Twice. First in the browser, for quick feedback. Then on the server with **zod** schemas in each `*.routes.js` file, through `validate()`.
   - The server never trusts the browser.
5. **How does the estimator work?** (component-based, `services/estimator.js`)
   - Needed kW = the larger of: monthly units ÷ 30 ÷ (5 peak sun hours × 0.8 efficiency), and the appliance load (ACs, fans, others × 60% running at the same time).
   - A system is a **whole number of panels**: panels = needed kW ÷ panel size, rounded up, and the real size = panels × panel wattage (setting, 585 W). So 1225 units → 10.21 kW → 18 panels = 10.53 kW.
   - Each system gets the **smallest standard inverter** (3, 5, 8, 10 or 12 kW) that can run its panels; if none is big enough, the **cheapest pair** of inverters.
   - Panels may exceed the inverter rating by up to 10% (`maxDcAcRatio` setting, 1.10): normal installer practice, because panels rarely produce their full rated power. So 9 panels (5.27 kW) run on a 5 kW inverter (limit 5.5 kW).
   - **Roof limit:** about 70 sq ft per kW (41 sq ft per 585 W panel). If the roof fits fewer panels, **every option is capped** and a warning gives the coverage of the capped system; otherwise a note says the roof is big enough.
   - **Price** = system kW × panel rate (panels, structure, cabling, protection) + inverter price + installation fee. All rates are admin settings.
   - **Cards** (at most two, never the same system):
     - *Full coverage*: the needed panels (or *Largest for your roof* when capped).
     - *Best value* (no budget): the most panels that fit the **next smaller inverter** (rating × 1.10), shown only if it covers at least 85% of the units **and** costs at least 10% less than full coverage (`minBestValueSavingPct` setting). 1225 units → 15 panels = 8.77 kW on an 8 kW inverter, 86%, 17% cheaper. Never a card on the same inverter.
     - *Budget*: if it covers full coverage, only that card plus a note. If it is below, the second card is *Best within your budget*: the highest coverage that fits the budget.
   - Each card shows panels, inverter, price breakdown, advance, monthly generation (kW × 5 × 0.8 × 30), % of units covered, monthly savings (covered units × electricity rate), payback (price ÷ yearly savings) and the closest fixed package for information. A note under the figures says savings are estimated at the admin's rate per unit and depend on the customer's tariff and net-metering rates.
   - An order from a quote stores the design in `order.system` (panel count and wattage, kW, inverter sizes, price breakdown, parts list). The stock check and reservation use that parts list.
   - The result is labelled *preliminary — subject to site inspection*.
6. **How is the order ID `SC-2026-0001` generated safely?**
   - A **Counter** document per prefix and year is increased with an atomic `$inc` (`findOneAndUpdate` with upsert).
   - So two orders placed at the same moment can never get the same number.
7. **How is the advance payment verified?**
   - The customer enters the exact paid amount and uploads a screenshot. Multer keeps the file in memory, and it is uploaded to **Cloudinary**. An internal submission ID is generated automatically for the audit trail.
   - The API reads Gmail through read-only IMAP and accepts the configured sender or a parsed sender name/address containing Meezan. Subject text is not required: the combined subject/body must describe a credit and contain the exact submitted PKR amount. Exactly one such recent email auto-verifies that instalment.
   - Submission performs the first check. The portal shows a live 15-second countdown before the second and final check. After both checks fail, the proof enters the admin queue, regardless of whether the cause was no match, temporary failure, ambiguity or missing configuration. A unique credit for the submitted amount is accumulated; partial approvals show the received and remaining amounts and the order proceeds only when the required advance is complete. Admin approval uses the same cumulative rule.
   - The admin then views the proof:
     - **Approve:** the instalment is added to the received balance. The order becomes Payment Verified and a receipt is issued only when the required advance is complete; otherwise the customer is emailed the remaining amount.
     - **Reject:** requires a reason, which is emailed, and the customer can resubmit.
   - Each event and entered amount is kept in `paymentHistory`; the same reference cannot be used on two orders. No email body is saved.
8. **Why is there no real payment gateway?**
   - The project scope uses a *verified transaction-reference* process (bank transfer + proof), which is common for local businesses.
   - It avoids gateway accounts and fees, while still keeping an audit trail.
9. **How does the scheduling engine choose a technician?**
   - **Stock is checked first.** Then each active technician gets a score out of 100:
     - service area match (35)
     - skills (20; `installation` is required)
     - availability (30; −3 for each day after the preferred date)
     - workload in the next 7 days (15)
   - The earliest free slot respects working days, hours, leave, the daily job limit and existing appointments.
   - The admin confirms. This creates the appointment, reserves stock and emails both the customer and the technician.
10. **How is inventory kept correct?**
    - Stock changes only through model functions (`adjustStock`, `reserveForOrder`), and every change is logged in **StockMovement**.
    - "Available" = on hand − reserved, and the low-stock alert uses available stock.
11. **How are emails sent, and what if Brevo fails?**
    - All email goes through `services/notify.js` and the Brevo **HTTP API** (SMTP ports can be blocked on hosting platforms).
    - Sending runs in the background and never throws. Every attempt (sent, failed or skipped) is saved in **Notification**, so an email problem never breaks an order.
12. **How are secrets protected?**
    - Secrets are only in `.env` files, which git ignores. `.env.example` lists the names only.
    - `npm run check` tests every service without printing any value. Helmet sets security headers, and CORS only allows our client URL.
13. **How do errors reach the user?**
    - Controllers throw `ApiError` (for example 404 or 409). Database, validation, upload and JWT errors are also caught.
    - The central `errorHandler` always returns `{ success: false, message, details }`. Forms show `message` in a red box and `details` under each field.
14. **How does the light/dark theme work?**
    - First-time visitors get the light theme (not the system setting), and a toggle saves the user's choice.
    - The light theme only overrides CSS variables, so the same Tailwind classes work in both themes. An inline script applies the theme before React loads, to avoid a flash.
15. **What happens when a technician completes an installation?** (`completeJob` in `technicians.controller.js`)
    - The job must be *In progress* and have at least one photo (uploaded to Cloudinary).
    - **Stock:** `InventoryItem.consumeForOrder` removes the reserved parts from on-hand and reserved stock, logging each line as *consumption* in StockMovement.
    - **Warranty:** `Warranty.activateForOrder` lists the equipment (panels, inverter, battery if any, installation work) with years from the `warrantyYears` setting, starting today. It runs once per order.
    - **Order:** status *Completed*, installation date, receipt number `IR-YYYY-NNNN` and the technician's notes; the job is completed and the technician's workload goes down.
    - **Email:** `notifyInstallationCompleted` sends the digital installation receipt (order ID, equipment, date, payment record, warranty periods, and the technician's installation photos) to the customer (button: "View your warranty"), plus an "installation completed" email with the same photos to the admin. The rating request is sent later by n8n.
16. **How does a complaint become a ticket?** (`services/tickets.js`)
    - The customer picks the order, a category and describes the problem (photos optional, uploaded to Cloudinary).
    - **Duplicate check:** an open ticket from the same customer for the same order and category in the last 7 days gets the report added to it (`linkedReports`) instead of a new ticket. Gemini also says if it is the same problem as another open ticket of that order.
    - **Gemini classification** (`services/ai.js`, JSON answer): suggested category, safety yes/no with a reason, a one-line summary. If Gemini fails, a keyword rule (sparks, burning, smoke, fire, shock…) decides safety. Wiring / electrical is always safety-related.
    - **Safety:** priority high, a technician visit is required (the ticket cannot be resolved without one), and the customer sees safety advice (switch off the isolator, do not touch the system).
    - **Warranty check:** the part the complaint is about (inverter, panels, installation) is compared with the warranty end date.
    - Emails: confirmation to the customer and an alert to the admin. The same function, `createTicketFromBot`, will be used by the chatbot with the steps already tried and the AI escalation reason.
17. **Why are overdue alerts not a backend timer?**
    - Rule in CLAUDE.md 8a: scheduled and follow-up automations run in **n8n**, never as hard-coded backend cron jobs.
    - The backend only computes the **overdue flag** (open / in review longer than `ticketOverdueHours`, default 48) and exposes `GET /api/internal/tickets/overdue`, protected by `X-Internal-Key`. n8n calls it on a schedule and sends the alerts.
18. **How are safety visits booked without the admin?** (`autoBookVisit` in `services/tickets.js`, proposal section 4.3)
    - A safety ticket (or a bot escalation that needs a technician) runs the **scheduling engine** at once with the skills for its category; the best eligible technician's earliest slot is booked.
    - The appointment is created, the ticket becomes *Visit scheduled*, and the customer, technician and admin are emailed.
    - On any open ticket, the customer may instead select an exact date and morning/afternoon/evening window. The scheduling engine checks qualified technicians on that date only, assigns/moves the visit immediately, or asks for another date/time if none is free. Rescheduling ignores the ticket's current appointment but still checks every other job, leave day and daily limit.
    - Admins may still move a visit. Customer and technician emails/WhatsApp events run, and the assigned technician receives an in-app job alert; a technician removed by reassignment receives a schedule-change alert.
19. **How do reviews stay honest?**
    - The customer's **stars are stored exactly as given**; the average rating is computed from them.
    - Gemini only labels the **sentiment** and extracts **themes** (keyword rule if Gemini fails), and writes the admin's per-technician summary of recurring issues.
    - Rating requests are a follow-up automation, so they are sent by **n8n** ("Rating Requests", every 2 hours) using `/api/internal/reviews/requests-due`, not by a button in backend emails.
    - Every scheduled workflow (reminders, ETA, rating requests, overdue alerts, ticket follow-ups, warranty / maintenance reminders, low stock, daily summary) marks items **before** sending and sends only what it marked, so a second run sends nothing again. Each has its own repeat rule (once, every 12 h, once per 24 h up to 3 times, on level change or after 3 days, once per day).
    - Reminder / ETA / rating messages are tracked **per message** (`Appointment.followUpMessages`): if only the email failed, the next run resends only the email, so the customer never gets the same WhatsApp twice (max 3 attempts per message).
20. **How do WhatsApp notifications work without the backend calling WhatsApp?**
    - Next to each email the backend emits an event (`services/events.js`) to an n8n webhook, with the recipients and the details. It is fire and forget: if n8n is down the request still succeeds and only a log line is written.
    - n8n ("Events - Instant WhatsApp") checks the internal key, picks the event, writes a short message per recipient and calls the shared "Send WhatsApp" sub-workflow.
    - "Send WhatsApp" asks the backend `can-send` (valid number, not a placeholder, not a made-up demo number when live, not opted out, on the allowlist when one is set, under the daily cap). In dry-run it only logs to the outbox; live it waits a few seconds, sends through WAHA and logs the result.
21. **How does the WhatsApp bot answer incoming messages?**
    - WAHA posts each incoming message to the n8n "WhatsApp Inbound" webhook (with the internal key). n8n drops our own messages, groups, status broadcasts and repeated message ids, asks WAHA for the phone number when the sender is a private `@lid` id, then calls `POST /api/internal/whatsapp/inbound`.
    - The backend finds the customer by phone (`User.phone`); an unknown number is a guest who gets only knowledge-base answers and an invitation to register. It runs the **same Gemini RAG bot** as the web assistant and replies in the customer's language.
    - A greeting or "menu" shows a numbered text menu (1 order → points to Get Estimate on the website, 2 book a technician, 3 AI assistant). The menu and its step flows are a fixed state machine (`services/whatsappFlows.js`, state in `ChatSession.flow`); Gemini only answers questions, it never decides a step. "agent" hands the chat to support at once.
    - "Book a technician" is a step-by-step chat: problem, address, preferred day and time. The backend checks the technicians' calendars (`findFreeSlots`), books the visit as already confirmed, or offers three free times when the preferred one is taken. People whose system we did not install can book too (ticket without an order; inspection charges are confirmed by the team).
    - After a job the rating request asks for a reply of 1 to 5. The stars are saved at once through the same `saveReview` function as the website, then the chat asks for a short review or "skip". One or two stars alert the admin by email and WhatsApp.
    - Before the bot it handles STOP / START (opt-out), a location pin (forwarded to the visit's technician), and "1" / "2" answers to a booked visit. A safety report or a request for a person creates a ticket with `createTicketFromBot`, which alerts support and books a visit.
    - Each number gets at most 20 answers per hour, so two bots cannot loop. A customer with an overdue payment (due date set by the admin has passed) gets a polite explanation instead of a normal ticket; "agent" and safety reports always go through. The admin **WhatsApp Simulator** (customer, any number or a private `@lid` id) sends WAHA-shaped messages through the same n8n path, so everything is tested in dry-run without a phone.
22. **How is the project organised, and how would you add a module?**
    - Each module has one routes file, one controller file and one model, named after the module.
    - Adding a module means: create those three files, mount the router in `app.js`, add the page(s) to `App.jsx` and `navigation.js`, and update this document.
