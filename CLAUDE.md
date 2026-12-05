# SolarCare AI — Project Brief for Claude Code

This file is the single source of truth for this project. Read it fully before doing any work, and keep it updated when decisions change.

## 1. What we are building
SolarCare AI is a web application that automates the customer journey and daily operations of a solar installation and service business: requirement assessment, preliminary quotation, online ordering, advance-payment verification, installation tracking, inventory, warranty, AI-assisted support (website + WhatsApp), technician scheduling, notifications and business analytics.

It is a university final project (Web Technologies, COMSATS Lahore) by Syed Muhammad Ahmed (FA24-BCS-120) and Sheikh Mehdi Raza (FA24-BCS-105). Target: fully working and deployed in about 3 days. Prefer working, demo-ready features over perfection.

## 2. Hard rules
- **Classic MERN stack, plain JavaScript (no TypeScript).** MongoDB + Express + React + Node.
- **Windows-native.** The project lives at `F:\Projects\solarcare-ai` and runs with Windows Node/npm in PowerShell. Do not use WSL paths or bash-only scripts. npm scripts must work on Windows (use `cross-env` where needed).
- **All code comments in English.**
- **Secrets only in `.env` files**, never hard-coded, never committed. Keep `.env.example` files up to date with every variable name (no values). `.env` must be in `.gitignore`.
- Commit to git after each working module with a clear message. Never force-push or rewrite history.
- Ask the user before anything destructive (deleting data/collections, dropping indexes, resetting the WhatsApp session).
- When a step needs the user (scanning a QR code, pasting a key into `.env`, creating an account), stop and tell them exactly what to do, one step at a time.
- Do not assume external spreadsheets, document templates, technician forms or manuals exist. Build each required form, certificate, report or starter document inside the project when its module is implemented; ask the user only when exact business/legal wording is required.
- Batch optional questions until the module handoff; interrupt the user mid-task only when work cannot safely continue without an answer.
- When the user asks to commit completed work, commit it and push it to the configured GitHub branch unless they explicitly request a local-only commit. Use a clear natural title; a conventional prefix such as `feat:` is optional.
- **Commit authorship:** every commit is authored only by the user. This repo's local git config is `user.name "Syed Muhammad Ahmed"`, `user.email "syedmahmed2005@gmail.com"` (the email linked to the GitHub account); do not override it. Never add `Co-Authored-By`, `Claude-Session` or "Generated with Claude" lines to commit messages or PR descriptions. Never rewrite or force-push old commits to change their authors or trailers.

## 3. Tech stack
| Part | Technology |
|---|---|
| Frontend | React (Vite) + React Router + Tailwind CSS |
| Charts | Recharts |
| Backend | Node.js + Express (REST API) |
| Database | MongoDB Atlas (free M0) + Mongoose |
| Auth | JWT + bcrypt, role-based access |
| File storage | Cloudinary (payment proofs, installation photos, manuals, avatars) |
| Email | Brevo transactional email **HTTP API** (not SMTP — SMTP ports may be blocked on Render) |
| WhatsApp | WAHA Core (self-hosted in Docker on the user's laptop), reached **only through n8n** |
| Automations | n8n (self-hosted in Docker on the user's laptop) |
| Customer chat + human handoff | Chatwoot Cloud (live managed host at `https://app.chatwoot.com` — no Docker/self-hosting) |
| AI chatbot | Google Gemini API, free tier: `gemini-3.6-flash` for chat and review sentiment (verified working) |
| RAG | Gemini embeddings `gemini-embedding-001` (3072 dimensions) + MongoDB Atlas Vector Search (fallback: cosine similarity in Node if the index cannot be created) |
| Testing | Manual testing by the user + quick checks in the Claude browser pane (no automated test suite) |
| Hosting | Backend on Render, frontend on Vercel, Chatwoot live on Chatwoot Cloud (`https://app.chatwoot.com`), WAHA + n8n local via tunnel |
| Version control | Git + GitHub (repo: syedmahmed2005-cpu/solarcare-ai) |

**Chatwoot is required.** It is hosted live on **Chatwoot Cloud** (`https://app.chatwoot.com` — not self-hosted in Docker). The website chat and the human handoff run through Chatwoot (its website widget and agent inbox); our Gemini bot is connected as a Chatwoot **Agent Bot** via webhook. **Do not build our own chat widget.** Keep the bot a channel-independent service (`services/assistant.js` + `services/ai.js`) with thin adapters: Chatwoot (web) and WhatsApp (via n8n + WAHA).

**Automation & Chatwoot status:** WAHA + n8n run in Docker (`automation/docker-compose.yml`). Chatwoot runs live on Chatwoot Cloud (`https://app.chatwoot.com`), and the Chatwoot website widget (`ChatWidget.jsx`) + Agent Bot adapter (`services/assistant.js`, `POST /api/webhooks/chatwoot`) are built; connecting a real WhatsApp number waits until the number is arranged (WhatsApp flows run in dry-run mode first).

**WhatsApp architecture (decided):**
- **All WhatsApp goes through n8n. The backend never calls WAHA directly.**
- **Instant events:** the backend POSTs an event (e.g. ticket created, visit booked) to an n8n webhook under `N8N_WEBHOOK_BASE`; n8n builds and sends the WhatsApp message.
- **Scheduled automations:** n8n Schedule triggers call the backend's `/api/internal/*` endpoints (`X-Internal-Key`) and send the messages.
- **Incoming WhatsApp:** WAHA webhook (`message` event, `X-Internal-Key` header) → n8n "WhatsApp Inbound" (drops own messages, groups, status broadcasts, duplicate ids) → `POST /api/internal/whatsapp/inbound` (same Gemini bot as the web assistant) → replies through "Send WhatsApp".
- **Emails stay in the backend** via Brevo (`services/notify.js`).
- **Dry-run until the very end:** every workflow sends through one shared n8n **"Send WhatsApp"** sub-workflow. While `WHATSAPP_DRY_RUN=true` (set on the n8n container) it does not call WAHA; it POSTs the message to the backend outbox (`POST /api/internal/whatsapp/outbox`), shown on the admin **WhatsApp Outbox** page, so messages can be checked without a phone. The real number is connected only after everything is tested.
- **Going live:** the "Send WhatsApp" sub-workflow enforces an allowlist of recipient numbers, a delay between messages and a daily cap, to protect the number from being banned.

## 4. Repository layout
```
solarcare-ai/
  client/src/
    App.jsx, main.jsx, index.css
    lib/          api.js (fetch + useApiData), format.js, pendingQuote.js
    context/      AuthContext, ThemeContext
    config/       navigation.js (menus)
    layouts/      PublicLayout, DashboardLayout
    components/   ui.jsx (small shared pieces), FormField, Logo, Modal, ... (one file per bigger component)
    pages/        public/, auth/, customer/, technician/, admin/ (one file per screen)
  server/
    src/
      app.js, server.js
      config/      env.js, db.js (+ DNS fallback), cloudinary.js
      routes/      <module>.routes.js   (URLs, role checks, zod input rules)
      controllers/ <module>.controller.js
      models/      <Model>.js
      services/    estimator, scheduling, notify (email + WhatsApp), emailTemplates, ai, knowledge, assistant (Day 3)
      middleware/  auth (protect/requireRole/allow), validate, upload, errorHandler
      utils/       ApiError.js, helpers.js
      seed/        seed.js
    scripts/       check-services.js
  automation/
    docker-compose.yml   WAHA (Core) + n8n on one Docker network
    .env.example         names of the automation secrets (real values in automation/.env, gitignored)
    n8n-workflows/       exported workflow JSON files
  docs/PROJECT_OVERVIEW.md   architecture, folder map, walkthrough, modules, viva Q&A
  CLAUDE.md
```

## 5. Four interfaces (instructor requires at least public, user, admin; technician added)
**Public (no login)**
- Home page with a premium photographic solar-home hero, code-native illustrative monitoring overlay and sections (#about, #how-it-works, #faq, #contact; navbar scrolls to them with scroll-spy), plus separate Packages and Get Estimate pages. Old /about, /faq, /contact URLs redirect to the sections
- Smart Requirement Form → recommended system capacity, package specs and approximate price, clearly labelled "Preliminary — subject to site inspection"
- Chat on every page through the Chatwoot website widget (Gemini RAG bot as Agent Bot, human handoff in Chatwoot); postponed until WAHA/Chatwoot are set up
- Login / Register

**Customer (role: customer)**
- Save quote and place order (installation address, preferred date) → unique order ID
- Advance payment: enter paid amount + transaction reference + upload screenshot (Cloudinary); a unique recent Meezan credit email can auto-verify it
- Order tracking timeline: Pending → Payment Verified → Scheduled → In Progress → Completed
- Warranty page, receipts, service history
- Create complaint/ticket, view status, chat with bot (identified as this customer)
- Rate service 1–5 stars + written review after completion
- Profile

**Technician (role: technician)**
- Today's jobs and upcoming schedule (installations + service visits)
- Job detail: customer, address, map link, complaint summary, equipment
- Update job status, upload installation/service photos, add notes, mark complete
- Set availability / leave days
- Own ratings and feedback

**Admin (role: admin)**
- Dashboard: sales & revenue trends, daily orders, complaint-resolution stats, technician workload, customer satisfaction
- Customers, quotations, orders, payment verification (approve/reject with reason)
- Scheduling: suggested technician + earliest slot (availability, service area, skills, workload), confirm assignment
- Inventory with low-stock alerts
- Technicians CRUD (create technician accounts)
- Tickets & escalations, overdue alerts, duplicate-complaint merging
- Warranties, reviews with AI sentiment summary per technician
- Knowledge base: upload manuals/FAQ/policy docs → indexed for RAG
- Settings: advance-payment percentage, package prices, support WhatsApp number, admin WhatsApp number

## 6. Data models (Mongoose, starting point)
User (name, email, phone, passwordHash, role: customer|technician|admin, address, avatarUrl) ·
TechnicianProfile (user ref, skills[], serviceAreas[], availability, leaveDays[], activeJobs) ·
Package (name, capacityKw, panels, inverter, battery, price, specs, active) ·
Quote (customer optional, inputs: property type, location, roof area, monthly units, ACs, fans, other appliances, budget; result: recommended kW, package ref, estimated price) ·
Order (orderId like SC-2026-0001, customer, package, quote, address, preferredDate, status, statusHistory[], advancePercent, advanceAmount, payment {amount, reference, proofUrl, status, verification, verifiedBy, verifiedAt, rejectReason}, installation {technician, scheduledAt, completedAt, photos[]}) ·
InventoryItem (name, category, sku, quantity, lowStockThreshold, lowStockAlert) ·
Warranty (order, customer, equipment[], startDate, endDate, status, remindersSent[]) ·
Ticket (ticketId, customer, order, category, description, severity, safetyRelated, status, assignedTechnician, appointment, attemptedSteps[], aiSummary, duplicateOf, history[], overdueAlertedAt, followUps[]) ·
Appointment (ticket or order, technician, customer, scheduledAt, status, reminderSent(At), etaSent(At), ratingRequestSentAt, followUpMessages[], location) ·
Review (customer, technician, order/ticket, stars, text, sentiment, themes[]) ·
ChatSession (customer optional, channel: web|whatsapp|chatwoot, phone, messages[], escalated, ticket, recentInbound[], whatsappOptOut) ·
KnowledgeDoc (title, sourceUrl, type) + KnowledgeChunk (doc ref, text, embedding[]) ·
Notification (user, channel, type, payload, status) ·
Setting (key/value).

## 7. Key business logic
- **Estimator (component-based):** daily units = monthly units / 30; needed kW = max(daily units / (peak sun hours ≈ 5 × 0.8 efficiency), appliance load); system = whole panels (needed kW ÷ panel kW, rounded up) and its kW = panels × `panelWattage`; smallest standard inverter (3/5/8/10/12 kW) whose rating × `maxDcAcRatio` (1.10) ≥ system kW, else the cheapest pair; the roof caps every option (70 sq ft per kW) with a warning; price = system kW × panel rate + inverter price + installation fee (admin settings). Cards: "Full coverage"; plus "Best value" only when it uses a smaller inverter, covers ≥ 85% and is ≥ `minBestValueSavingPct` (10%) cheaper (no budget); with a budget, only full coverage + note if it fits, otherwise "Best within your budget". Show assumptions on screen. Fixed packages (3, 5, 8, 10, 15 kW) stay for the Packages page and are shown on estimate cards as information only.
- **Payment:** verified transaction-reference process (no real gateway). Admin verifies → status Payment Verified → receipt email.
- **Scheduling engine:** score technicians by availability on date, service area match, required skill, current workload; suggest earliest suitable slot; check inventory before scheduling.
- **Completion:** when the technician marks an installation complete → activate warranty, send digital receipt (order ID, equipment, date, payment, warranty period), request rating.
- **Bot:** identify customer (logged-in user on web, phone number on WhatsApp) → fetch orders, equipment, warranty → RAG over knowledge base → suggest only safe steps. Safety keywords (wiring, sparks, burning smell, shock, fire, inverter fault, etc.) → stop self-service and escalate to technician scheduling. Unresolved non-safety → create ticket + WhatsApp alert to support number with: customer name & number, order ID, warranty link/status, installed system, service history, steps tried, AI escalation reason.
- **Reviews:** keep the customer's real star rating; Gemini only classifies sentiment and extracts themes.

## 8. Notifications & automations
- `services/notify.js` is the only place that sends email (Brevo). The backend sends **no** WhatsApp itself: WhatsApp messages are sent by n8n (see "WhatsApp architecture" in section 3).
- **Instant events (backend):** registration, order placed, payment verified/rejected, scheduled, completed + receipt, ticket created, escalation alert.
- **Instant WhatsApp events:** next to each of those emails the backend calls an emit function from `services/events.js`, which POSTs `{ event, occurredAt, data }` to `N8N_WEBHOOK_BASE/solarcare-events` (header `X-Internal-Key`; fire and forget, 5 s timeout, failures only logged as `[events] ...`). Events: `order_placed`, `payment_verified`, `payment_rejected`, `installation_scheduled` (customer + technician), `installation_completed`, `ticket_created` (+ support alert for website safety tickets), `bot_escalation` (support alert), `visit_scheduled` / `visit_moved` (customer + technician), `visit_auto_booked` (admin), `ticket_resolved`. `data.recipients` = `[{ role, name, phone }]` (support/admin numbers from the `supportWhatsapp` / `adminWhatsapp` settings); the support alert carries customer name and number, order ID, warranty status, installed system, service history summary, steps tried and the AI escalation reason. n8n workflow "Events - Instant WhatsApp" rejects a missing or wrong key before running (n8n Header Auth credential "SolarCare internal key" on the webhook; n8n answers 403), switches on the event name, writes one message per recipient and calls "Send WhatsApp".
- **n8n workflows (scheduled/multi-step):** technician morning schedule (WhatsApp), admin daily sales/ops summary (WhatsApp), appointment reminders, ETA message before visit + ask customer to share location and forward to technician, overdue visits/tickets alerts, warranty-expiry and preventive-maintenance reminders, feedback request after completion, follow-ups on pending tickets.
- n8n talks to the backend through `/api/internal/*` endpoints protected by an `X-Internal-Key` header. Export every workflow to `automation/n8n-workflows/` so it is versioned in git.

## 8a. Proposal automation & AI checklist
**Rule:** every automation and AI feature in the proposal is built **with automation/AI**, never replaced by manual admin steps or hard-coded backend cron jobs.
- **Instant transactional emails** (order placed, payment, receipts, ticket events) stay in the backend (`services/notify.js`, Brevo) for reliability.
- **All scheduled and follow-up automations run in n8n.** The backend only exposes `/api/internal/*` endpoints (header `X-Internal-Key`) and emits events for n8n. No `setInterval`/cron in the backend.
- **All WhatsApp runs in n8n** through the shared "Send WhatsApp" sub-workflow (dry-run to the backend outbox while `WHATSAPP_DRY_RUN=true`; allowlist, delay and daily cap when live). The backend never calls WAHA.
- **AI features use Gemini** (`services/ai.js`). A rule-based fallback is allowed only when the Gemini call fails.

Keep this list updated as we build (status: done / partial / pending).

| Feature | Tool | Status |
|---|---|---|
| Order placed, payment proof received / verified / rejected emails | Backend + Brevo | done |
| Installation scheduled (customer + technician) emails | Backend + Brevo | done |
| Installation receipt + warranty email (with the technician's job photos) + admin "installation completed" email with the same photos | Backend + Brevo | done |
| Ticket created (customer + admin), visit scheduled / moved (customer + technician), ticket resolved emails (with the visit photos when a technician resolves it) + admin "service visit completed" email with the photos | Backend + Brevo | done |
| Automatic visit booking for safety tickets and bot escalations needing a technician (best technician + earliest slot, emails to customer, technician and admin; customer confirms or asks for another time in the portal; admin can change it) | Scheduling engine (backend, instant event) + Brevo | done |
| Shared "Send WhatsApp" sub-workflow: can-send check (number format, placeholder numbers, opt-out, live allowlist, daily cap), dry-run log to the outbox, delay + WAHA send + result log when live; admin WhatsApp Outbox page | n8n + backend | done — dry-run tested end to end; live path untested until the number is connected |
| Instant WhatsApp notifications for order placed, payment verified / rejected, installation scheduled / completed, ticket created, bot escalation, visit booked / moved / auto-booked, ticket resolved (customer, technician, support, admin) | Backend events (`services/events.js`) → n8n "Events - Instant WhatsApp" → "Send WhatsApp" | done — all 11 events tested in dry-run; the app keeps working when n8n is down |
| Overdue tickets and visits alerts | n8n | done in dry-run — "Overdue Alerts" (hourly): `GET /api/internal/tickets/overdue?alertable=1` + `GET /api/internal/appointments/overdue?alertable=1` (not started 1 h after start, or in progress past the expected end) → one admin WhatsApp + `overdue_alert` email with IDs, customer, hours overdue and links; each item at most every 12 h (`overdueAlertedAt`) |
| Pending ticket follow-ups | n8n | done in dry-run — "Pending Ticket Follow-ups" (every 6 h): customer WhatsApp + `ticket_followup` email when a visit time is not confirmed or a resolved ticket is not closed; one admin nudge (WhatsApp + `ticket_nudge` email) for open / in-review tickets with no update for 24 h; each at most once per 24 h, max 3 (`Ticket.followUps`) |
| Appointment reminders (customer + technician) | n8n | done in dry-run — "Appointment Reminders" (hourly): jobs starting in about 24 h (`GET /api/internal/appointments/reminders-due`) → customer WhatsApp + `appointment_reminder` email, technician WhatsApp; `POST /api/internal/appointments/:id/reminder-sent` marks each once |
| Technician morning schedule | n8n (+ WAHA) | done in dry-run — "Technician Morning Schedule" (07:30 PKT) reads `GET /api/internal/technicians/today-jobs` and sends one message per technician (time, job type, customer, address, map link, job link); disabled test webhook `/webhook/test-technician-morning-schedule` |
| ETA message + location request forwarded to the technician | n8n + WAHA | done in dry-run — "Visit ETA + Location Request" (every 15 min) done in dry-run: jobs starting within ~60 min or "On the way" (`GET /api/internal/appointments/eta-due`) → customer WhatsApp with technician name/phone/ETA and a location-pin request; `eta-sent` marks once and stores `User.awaitingLocationFor`; the customer's location pin ("WhatsApp Inbound") is forwarded to the technician as a Google Maps link and saved on the visit |
| Rating request after installation / service | n8n | done in dry-run — "Rating Requests" (every 2 h): `GET /api/internal/reviews/requests-due` → mark sent once → customer WhatsApp + `rating_request` email with the rating link |
| Retry of failed follow-up sends (reminder, ETA, rating) | n8n + backend | done — per message: each WhatsApp / email result is recorded (`POST /api/internal/followups/result`, `Appointment.followUpMessages`); a failed message unmarks the job and the next run resends **only the failed messages** (mark endpoints return `send`), max 3 attempts each; tested with `simulateFailure` (`true` or a message name) in dry-run |
| Warranty-expiry and preventive-maintenance reminders | n8n | done in dry-run — "Warranty & Maintenance Reminders" (daily 10:00 PKT): a part's warranty ends in 30 / 7 days → customer WhatsApp + `warranty_expiry` email; every 6 months after installation → panel cleaning + system check reminder with a prefilled maintenance-visit link (`maintenance_reminder`); each once (`Warranty.remindersSent`) |
| Admin daily summary | n8n | done in dry-run — "Admin Daily Summary" (daily 21:00 PKT): `GET /api/internal/reports/daily-summary` → one admin WhatsApp + `daily_summary` email (orders, revenue, payments, jobs done, tickets with safety highlighted, overdue, low stock, average rating); once per day |
| Low-stock alerts | n8n | done in dry-run — "Low Stock Alerts" (daily 09:00 PKT): `GET /api/internal/inventory/low-stock` → one admin WhatsApp + `low_stock_alert` email; an item again only when its level changes or after 3 days (`InventoryItem.lowStockAlert`) |
| RAG chatbot on Chatwoot (website) and WhatsApp | Gemini + Chatwoot Agent Bot / WAHA | done (WhatsApp in dry-run) — signed-in web assistant + Chatwoot website SDK & Agent Bot webhook; WhatsApp: n8n "WhatsApp Inbound" → `POST /api/internal/whatsapp/inbound` (same `generateAssistantReply`), replies in the customer's language (English / Roman Urdu / Urdu), 20 messages per number per hour |
| WhatsApp STOP / START, visit confirmation by reply, location pins | n8n + backend | done in dry-run — STOP / START set `whatsappOptOut` (user, or the chat session for unknown numbers) and confirm (the STOP confirmation is the one message can-send lets through); "1" / "confirm" or "2" / "another time" answers the soonest visit waiting for a confirmation (`recordVisitResponse`, same as the portal); a location pin goes to the technician of the visit in `awaitingLocationFor` |
| Admin WhatsApp Simulator | backend + n8n | done — `/admin/whatsapp-simulator` posts a WAHA-shaped message event to the n8n inbound webhook (whole real path) and shows how it was handled, the bot replies, outbox entries and emails |
| Knowledge base ingestion, Gemini embeddings and retrieval test | Gemini + MongoDB | done — admin text/PDF/TXT/Markdown documents, 20 synced starter manuals/guides/FAQs, chunking, embeddings and hybrid semantic+lexical search |
| Customer identification with order / equipment / warranty lookup | Gemini bot | done for signed-in web assistant (orders, payments, warranties, tickets, quotes, packages & settings); WhatsApp identifies the customer by `User.phone` (unknown numbers are guests: knowledge-base answers + an invitation to register, no account data) |
| Safe troubleshooting steps only | Gemini bot | done — `systemInstruction` domain/safety/out-of-scope guardrails + local hazard/leak/injection overrides + deterministic fallback |
| Ticket creation for unresolved cases | Gemini bot → `createTicketFromBot` | done — web assistant after explicit customer confirmation; WhatsApp at once (channel `whatsapp`) when the bot escalates or the customer asks for a person, on the installed system's order, so the `bot_escalation` support alert fires and safety / technician cases get an auto-booked visit |
| AI escalation reason in the support WhatsApp alert | Gemini + n8n ("Events - Instant WhatsApp") | done in dry-run — `bot_escalation` and website safety tickets send the support alert (customer, order, warranty, system, service history, steps tried, AI reason); live waits for the WhatsApp number |
| Safety classification of complaints | Gemini (keyword rule only as fallback) | done |
| Duplicate complaint check | Rule (same order + category, 7 days) + Gemini (same problem, other category) | done |
| Review sentiment and themes (keyword rule only as fallback) | Gemini | done |
| Per-technician summary of recurring issues and strengths (admin) | Gemini (review themes as fallback) | done |

## 9. UI theme (from the proposal cover page) — light AND dark
Two themes; **every page must work in both.** Default follows the system setting; the toggle (sun/moon) in the public navbar and every dashboard top bar saves the choice in `localStorage` (`solarcare_theme`, always wrapped in try/catch). An inline script in `client/index.html` applies the theme before React renders (no flash).

**Dark theme**
- Backgrounds: black / near-black (`#0A0A0A` page, `#1A1A1A` cards, `#121212` sidebar and inputs, borders around `#262626`)
- Accent 1: sunset orange / solar yellow (around `#F59E0B` to `#FBBF24`)
- Accent 2: green gradient (around `#22C55E` → `#10B981`), used for the "Care" wordmark and primary buttons
- Text: white and soft grey; thin teal-green underline accents

**Light theme**
- Backgrounds: warm white (`#FFFBF5` page, `#FFFFFF` cards with a soft warm border `#F3E6D0`, `#FFF7EC` sidebar and inputs)
- Text: navy (`#0B1A2B` headings, `#1F3445` body, slate greys for muted text)
- Same solar-orange and green gradient buttons and the same logo mark; accent *text* uses deeper shades for contrast (orange `#B45309`, green `#047857`)

**Both themes**
- Headings: clean geometric sans (Poppins); body Inter; small labels in wide letter-spaced uppercase (like "INTELLIGENT SOLAR SOLUTIONS")
- Logo: "SolarCare" with a sun + leaf mark; tagline "Intelligent Solar Solutions for a Sustainable Tomorrow"
- Fully responsive, polished, consistent; dashboards may use a slightly lighter surface for cards.

**How to build pages for both themes** (`client/src/index.css`): the light theme only overrides CSS variables, so use the palette as *roles*, never raw hex or Tailwind default colours:
- `bg-navy-900/800/950` = page / card / inset surfaces (the colour names stay "navy" although the dark theme is black; printable pages use the fixed `.paper` colours); `text-white` = strongest text (navy in light); `text-mist-100/300/400/500` = body → faint text; `border-white/8`, `bg-white/5` = lines and hover tints (navy-tinted in light).
- Accent text: `text-solar-fg`, `text-solar-fg-soft`, `text-leaf-fg`, `text-leaf-fg-soft`, `text-sky-fg`, `text-danger-fg`, `text-danger-fg-strong`. Text on orange/green fills: `text-ink` (always dark).
- Accent fills and gradients stay `from-leaf-500 to-leaf-600`, `from-solar-400 to-solar-500`, `bg-leaf-500/10`, etc.
- Shared pieces: `btn-primary`, `btn-solar`, `btn-ghost`, `card`, `input`, `label-caps`, `accent-underline`, `text-gradient-care/solar`, `<Alert>`, `<Badge>`, `components/ui.jsx`. Use the `light:` / `dark:` variants only for rare one-off tweaks.

## 10. Environment variables (names only)
**Automation & Chatwoot status:** WAHA + n8n run in Docker (`automation/docker-compose.yml`). Chatwoot runs live on Chatwoot Cloud (`https://app.chatwoot.com`), and the Chatwoot website widget (`ChatWidget.jsx`) + Agent Bot adapter (`services/assistant.js`, `POST /api/webhooks/chatwoot`) are built; connecting a real WhatsApp number waits until the number is arranged (WhatsApp flows run in dry-run mode first).

server/.env: `NODE_ENV, PORT, MONGODB_URI, JWT_SECRET, CLIENT_URL, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME, BREVO_TEST_RECIPIENT (optional, only for `npm run check`), ADMIN_EMAIL, GMAIL_IMAP_USER, GMAIL_APP_PASSWORD, MEEZAN_EMAIL_FROM, PAYMENT_EMAIL_LOOKBACK_MINUTES, GEMINI_API_KEY, CHATWOOT_URL, CHATWOOT_BOT_TOKEN, CHATWOOT_IDENTITY_SECRET, CHATWOOT_WEBHOOK_SECRET, WAHA_URL, WAHA_API_KEY, WAHA_SESSION, N8N_WEBHOOK_BASE, WHATSAPP_ALLOWLIST, WHATSAPP_DAILY_CAP, INTERNAL_API_KEY, SUPPORT_WHATSAPP, ADMIN_WHATSAPP`
client/.env: `VITE_API_URL, VITE_CHATWOOT_BASE_URL, VITE_CHATWOOT_WEBSITE_TOKEN`
automation/.env (Docker, gitignored; names in `automation/.env.example`): `WAHA_API_KEY` (same value as in server/.env), `WAHA_DASHBOARD_USERNAME`, `WAHA_DASHBOARD_PASSWORD`, `N8N_ENCRYPTION_KEY`, `N8N_API_KEY` (n8n public API, used by `automation/n8n-api.mjs`), `INTERNAL_API_KEY` (same value as in server/.env). `WHATSAPP_DRY_RUN=true`, `WHATSAPP_DELAY_SECONDS` (8), `BACKEND_URL`, `WAHA_URL` and `WAHA_SESSION` are set for n8n in `docker-compose.yml`.
The backend's `WAHA_URL`, `WAHA_API_KEY` and `WAHA_SESSION` are not used by backend code, because only n8n talks to WAHA. `WHATSAPP_ALLOWLIST` (comma-separated 923XXXXXXXXX numbers allowed in live mode) and `WHATSAPP_DAILY_CAP` (default 50 per mode) are read by `/api/internal/whatsapp/can-send`.

## 10a. Setup notes (verified)
- `npm run check` in `server/` tests MongoDB, Cloudinary, Brevo and Gemini, printing one PASS/FAIL line each without secrets.
- **WAHA + n8n:** `docker compose -f automation/docker-compose.yml up -d` (stop with `... down`; data stays in named volumes). WAHA dashboard `http://localhost:3000/dashboard`, n8n `http://localhost:5678`. WAHA posts incoming `message` events to `http://n8n:5678/webhook/waha-inbound` with the `X-Internal-Key` header (`WHATSAPP_HOOK_URL`, `WHATSAPP_HOOK_EVENTS`, `WHATSAPP_HOOK_CUSTOM_HEADERS` from `INTERNAL_API_KEY` in `automation/.env`). Inside Docker, n8n reaches WAHA at `http://waha:3000` and the local API at `http://host.docker.internal:5000`.
- **DNS fallback:** on the user's laptop Node's DNS resolver only sees `127.0.0.1`, so Atlas `mongodb+srv://` lookups fail with `querySrv ECONNREFUSED`. `connectDB()` in `src/config/db.js` calls `applyDnsFallback()` (same file) before `mongoose.connect()`. It switches to public DNS only when Node has nothing but loopback servers, so it is a no-op on Render.
- **Gemini models:** `gemini-3.6-flash` (chat, sentiment) and `gemini-embedding-001` (RAG, 3072-dimension vectors; the Atlas Vector Search index must use `numDimensions: 3072`).
- **Brevo:** emails are sent from `noreply@solarcares.tech`; the domain `solarcares.tech` is authenticated in Brevo, so mail is no longer sent from a Gmail address. Still check the spam folder while testing. `noreply@` has no inbox, so `npm run check` sends its test email to `BREVO_TEST_RECIPIENT` (a `syedmahmed2005+` alias) when it is set.

## 10b. Conventions in the code (Day 1)
- **Versions:** Express 5 (async errors reach the error handler without wrappers), Mongoose 9, Zod 4, React 19, React Router 8 (import from `react-router`), Vite 8, Tailwind 4 (theme in `client/src/index.css` via `@theme`; shared classes like `btn-primary`, `card`, `label-caps` are `@utility` blocks).
- **Auth:** JWT (7 days) sent as `Authorization: Bearer <token>`; the client stores it in `localStorage` (`solarcare_token`). Public register always creates a `customer`; technicians are created by the admin. Phone numbers are stored normalised as `923XXXXXXXXX` (`normalizePkPhone` in `utils/helpers.js`).
- **Profiles:** customer `/customer/profile`, technician `/technician/profile` and admin `/admin/profile` share the responsive `pages/Profile.jsx`. Every portal's sidebar footer (customer, technician and admin) shows the logged-in user's initial avatar (role colour) and name; this identity card is the only sidebar access to Profile, so no main navigation has a Profile item. Built pages without a sidebar item (such as Profile) still get routes in `App.jsx`. `PATCH /api/auth/profile` updates the logged-in user's name, Pakistani mobile and address; email stays read-only. `POST /api/auth/password` checks the current password before hashing the new one. Technician skills/service areas are displayed on the profile but remain admin-controlled; technicians manage only their availability separately.
- **Public home:** `pages/public/Home.jsx` renders its house, roof, solar panels, windows, landscape and ambient glow as an inline theme-aware SVG/HTML scene. There is no raster hero download: the illustration scales with the viewport and follows the shared light/dark palette. The light hero uses a restrained warm-white/green background and darker solar heading gradient. Because the light theme maps the `white` colour role to navy, any intentionally dark hero card/button must use an explicit high-contrast light-mode text colour (`light:text-[#f8fafc]` or a muted companion) instead of relying on `text-white`. Headline, actions, KPI cards and the illustrative monitoring preview remain real HTML/SVG for accessibility and responsiveness. `PublicLayout.jsx` provides the rounded glass navigation shell and keeps the existing scroll-spy/mobile menu behavior.
- **API responses:** success `{ success: true, ... }`; errors `{ success: false, message, details?: [{ field, message }] }` from `middleware/errorHandler.js`. Validate bodies with `validate(zodSchema)`; each module's zod schemas are defined at the top of its `routes/<module>.routes.js`.
- **Modules & URLs:** each module router (`routes/<module>.routes.js`) is mounted on `/api` in `app.js` and writes full paths: public (`/packages`, `/settings/public`, `/estimator/*`), customer (`/customer/...`), technician (`/technician/...`), admin (`/admin/...`). Protect a route with `allow('customer' | 'technician' | 'admin')` from `middleware/auth.js`. Client routes mirror them (`/customer/*`, `/technician/*`, `/admin/*`); the sidebar is `client/src/config/navigation.js` and built pages are registered in `BUILT_PAGES` / `EXTRA_ROUTES` in `client/src/App.jsx` (anything else shows a placeholder). Background tasks such as emails use `runInBackground()` from `utils/helpers.js`.
- **Admin quotations:** `/api/admin/quotes` lists saved and ordered quotes with status counts and customer/location search. `/admin/quotations` expands each quote's requirements and selected component-based design, and links to its customer and order.
- **Admin warranties:** `/api/admin/warranties` is the searchable warranty register with active, expiring-within-90-days, expired and void counts. `/admin/warranties` expands equipment-level periods and links to the customer and completed order; warranty certificates remain generated from the same database record.
- **Admin analytics:** `/api/admin/dashboard` returns six-month order value and verified advances, 14-day order volume, ticket status and average resolution time, active technician workload, customer star/sentiment totals, and detailed low-stock items. `/admin` places the low-stock attention panel directly below the greeting (before stat tiles and analytics), with compact availability/threshold cards and a filtered Inventory action; it then renders analytics with Recharts. All series include zero-value dates so charts stay continuous without spreadsheets.
- **Admin sidebar alerts:** `/api/admin/navigation-counts` is a lightweight actionable-count endpoint. `DashboardLayout.jsx` refreshes it on admin load, every route change, window focus and every 15 seconds while visible. Red badges appear only for saved quotations, submitted payments awaiting verification, payment-verified orders awaiting scheduling, low-stock inventory items, tickets in `open`/`in_review`, active warranties expiring within 90 days, and failed Knowledge Base documents. Do not hard-code badge values or show counts for non-actionable modules.
- **Knowledge base:** admin `/api/admin/knowledge-base/*` creates pasted-text or PDF/TXT/Markdown documents, syncs 20 project-owned starter manuals/guides/FAQs (`syncStarterDocuments`, covering portal tracking, advance payment retries, installation readiness, inverter monitoring, low output, no power, panel/battery care, net metering, tickets/visits, packages & estimator sizing, on-grid vs hybrid, scheduling, Lahore service areas/office hours, receipts/reviews and safe symptom triage), chunks and indexes text with `gemini-embedding-001`, and tests hybrid retrieval (`searchKnowledgeHybrid`). Source files go to Cloudinary `solarcare/knowledge-base`; editable source text and 3072-dimension chunk vectors stay in MongoDB. `searchKnowledge()` uses cosine similarity in Node until an Atlas Vector Search index is configured, combined with title-weighted lexical matching. Never invent manufacturer-specific manual content.
- **Customer assistant & Chatwoot:** `services/assistant.js` holds the channel-independent RAG + guardrail orchestration shared by `/customer/assistant` (`assistant.controller.js`) and Chatwoot (`POST /api/webhooks/chatwoot`). `buildCustomerContext` supplies tailored customer facts (orders with advance/reject/retry/technician details, warranties with equipment breakdown, tickets with visit appointments, saved quotes) plus live active packages and public business settings, while `buildPublicContext` exposes only safe catalog/business facts to unauthenticated Chatwoot visitors. Queries route through focused hybrid RAG (blending the previous turn only on short follow-ups) + Gemini (`services/ai.js` `systemInstruction` + JSON schema); deterministic short-circuits are reserved for electrical hazards, credential leaks, prompt injections and casual greetings. Strict `outOfScope` guardrails reject off-topic requests without offering a support ticket, and local hazard/leak checks override unsafe output. When `VITE_CHATWOOT_BASE_URL` and `VITE_CHATWOOT_WEBSITE_TOKEN` are set, `ChatWidget.jsx` mounts the official Chatwoot website SDK (syncing signed-in customer HMAC identity from `GET /api/customer/assistant/chatwoot-identity` and theme mode, falling back to the built-in drawer otherwise). In Chatwoot Agent Bot mode, `processChatwootWebhook` replies to `pending` incoming contact messages, escalates unresolved cases to `open` with a private agent triage note, and logs urgent safety tickets via `createTicketFromBot`. The WhatsApp adapter is `handleInbound` in `whatsapp.controller.js` (see WhatsApp inbound below). The unsafe-advice output check ignores negated sentences ("Do not open the inverter cover"), and bot answers are checked only for OTP / PIN / password values and card numbers (the 4x4 app-password shape is checked in customer messages only, as it matched ordinary words).
- **Visit Us:** `/customer/visit-us` is the responsive customer office page with a compact Google Maps embed at the end, directions, working hours, visit guidance and the public `supportWhatsapp` setting. The current Johar Town address is project/demo content and must be replaced with SolarCare's verified office address before a real deployment.
- **Settings:** read with `Setting.getMany([...keys])` from `models/Setting.js` (DB value or default). Keys: `advancePaymentPercent`, `peakSunHours`, `systemEfficiency`, `electricityRatePerUnit` (default 60 PKR), `panelWattage` (585), `maxDcAcRatio` (1.10), `minBestValueSavingPct` (10), `panelRatePerKw`, `inverterPrices` (`{ "3": …, "12": … }`), `installationFee`, `supportWhatsapp`, `adminWhatsapp`, `adminNotificationEmail`, `paymentAccounts`, `warrantyYears` (`{ panels, inverter, battery, installation }`), `ticketOverdueHours` (48).
- **Estimator:** `services/estimator.js` is the single source of the formula, appliance list and assumptions text; the client only displays its result. The public `/estimate` page uses a compact responsive energy-details panel and recommendation dashboard with SolarCare gradients, per-appliance icon cards, a code-native solar-array illustration, real result metrics and a lightweight SVG seasonal generation-vs-usage chart. Once monthly usage is valid, a 500 ms debounced preview recalculates after every form change; stale responses are ignored and live previews never save database records. Quotes remain explicit: only the existing Save/Order actions persist a server-recalculated quote. Saved quotes reuse the same option cards without the large chart. The result has `options` (keys `full`, `value`, `budget`); each is a design from `designSystem(panelCount, pricing)` (panel count, inverter sizes, price breakdown, parts list from `systemComponents`). A quote stores the chosen card in `selectedOption`; an order from a quote stores `system { name, capacityKw, custom: true, panelCount, inverters, inverterLabel, breakdown, components }` (no package) and is priced again from current rates; its stock check uses `system.components`. Direct package orders keep `package`. Standard inverter SKUs: `INV-HY-3K/5K/8K/10K/12K`. Show order names with `systemName(order)` from `lib/format.js`.
- **Orders & payment:** order IDs `SC-YYYY-NNNN`; advance % is copied from settings onto each order. Payment proof = paid amount + transaction reference + image (JPG/PNG/WebP ≤ 5 MB) uploaded via multer memory storage to Cloudinary folder `solarcare/payment-proofs`; a reference cannot be reused on another order.
- **Emails:** only `services/notify.js` sends (Brevo HTTP API), using `services/emailTemplates.js` (table-based, inline styles, PNG logo uploaded once to Cloudinary as `solarcare/brand/logo-mark`). Sending never throws and is fire-and-forget from controllers; every attempt is logged in `Notification`. Addresses ending in `.test` are skipped. Admin alerts go to the `adminNotificationEmail` setting; until it is saved, they fall back to `ADMIN_EMAIL` (the seed also uses it). Never use the no-reply sender as a recipient.
- **Payment verification:** after proof submission, `services/paymentEmailVerification.js` opens Gmail through read-only IMAP and filters only the exact configured Meezan sender. Email subjects are deliberately ignored as a filter; the matcher checks the combined subject/body for credit wording and the exact PKR amount. Auto-verification requires the submitted amount to equal the order advance and exactly one credit email with that amount in the last 30 minutes. The submission performs one check. After a `no_match` or temporary Gmail failure, the customer may press **Retry verification** after a server-enforced 30-second cooldown; no timer performs retries automatically. There are three total customer-triggered checks, and the proof appears in the admin queue only after the third unsuccessful attempt. Duplicate/ambiguous/config/amount errors go directly to admin because retrying cannot resolve them. Message bodies are never stored and fetching uses IMAP `BODY.PEEK`, so messages are not marked read. Only a SHA-256 email fingerprint, attempt count, cooldown and timestamps are retained to prevent one alert verifying two orders. Admin can then approve (→ `payment_verified`, receipt no. `RC-YYYY-NNNN`, receipt email) or reject with a reason. Every event and entered amount is kept in `order.paymentHistory`.
- **Inventory:** `quantity` = on hand, `reserved` = set aside for scheduled installations, available = quantity − reserved (low-stock when available ≤ `lowStockThreshold`). Change stock only through the `InventoryItem` model functions (`InventoryItem.adjustStock`, `InventoryItem.reserveForOrder`; `InventoryItem.checkStock` compares a parts list with stock), which log every change in `StockMovement`. Each package has a `components` bill of materials (SKU + quantity) used for the stock check.
- **Scheduling engine:** `services/scheduling.js`. Installations take 6 h. Score /100 = service area 35 + skills 20 (requires `installation`; bonus for wiring/inverter/battery/net-metering) + availability 30 (−3 per day after the preferred date) + workload 15 (jobs in the next 7 days). Earliest slot respects working days, hours, leave days, max jobs per day and existing appointments (searches 30 days, Pakistan time). Confirming creates an `Appointment`, reserves stock (refused when short unless the admin ticks "schedule anyway"), sets the order to `scheduled`, and emails the customer and technician.
- **Test emails:** while testing, send only to `syedmahmed2005+<alias>@gmail.com` addresses (the admin alert setting is currently `syedmahmed2005+admin@gmail.com`).
- **Technician interface:** `/api/technician/*` in `technicians.routes.js` / `technicians.controller.js`. Job = `Appointment`; status flow scheduled → `en_route` (On the way) → `in_progress` → completed (the order becomes `in_progress` when work starts). Notes in `appointment.workNotes`, photos (≤ 5 per upload, ≤ 20 per job) in Cloudinary `solarcare/installation-photos` on the appointment and `order.installation.photos`. Completing needs `in_progress` + at least one photo, then: `InventoryItem.consumeForOrder` (reserved parts used up), `Warranty.activateForOrder` (years from `warrantyYears`), order `completed` with receipt `IR-YYYY-NNNN`, and `notifyInstallationCompleted` (receipt + rating request). Technicians edit their working days, hours and leave days (a leave day with an open job is refused); max jobs per day stays with the admin. Job-completion emails include the job photos (thumbnail grid via the `photos` option of `renderEmail`, each linking to the full Cloudinary image, max 12 shown): installation → customer receipt + admin `notifyInstallationCompleted`; service visit → customer `notifyTicketResolved` + admin `notifyServiceVisitCompleted`.
- **Tickets:** `services/tickets.js` creates tickets for the website and the bot (`createTicketFromBot`). Order: duplicate rule (open, same customer + order + category, 7 days → `linkedReports`), Gemini `classifyComplaint` (`services/ai.js`; category check, safety, summary, same-problem duplicate), keyword rule only if Gemini fails; wiring is always safety. Safety → priority high, `requiresVisit` (cannot be resolved without a completed visit), safety advice. Statuses open → in_review → visit_scheduled → resolved → closed; overdue = open/in_review longer than `ticketOverdueHours` (flag + `GET /api/internal/tickets/overdue` for n8n; no backend alerts). Visits are `Appointment` type `service` (3 h) booked with the scheduling engine (skills per category, `VISIT_SKILLS`); completing one needs a work note, resolves the ticket and pushes `order.serviceHistory`. Safety tickets and bot escalations with `needsTechnician` are booked automatically (`autoBookVisit`: best eligible technician, earliest slot; admin emailed; if nobody is free the ticket waits for the admin). `bookServiceVisit` books or moves a visit (admin too); the customer answers in the portal (`visitConfirmation`: pending / confirmed / change_requested → admin email). Ticket emails: created (customer + admin), visit booked / moved (customer + technician, + admin when automatic), resolved; the rating request is an n8n follow-up.
- **Customer records:** warranties (`warranties` module: list + one for the printable certificate, days left computed), receipts `RC-` (payment) and `IR-` (installation) and the service history (installation + `order.serviceHistory`) in the orders module. Printable pages live outside the dashboard frame (`/customer/warranty/:id/print`, `/customer/receipts/:no/print`) inside `components/PrintSheet.jsx`, whose `.paper` class reuses the light-theme colours so documents print the same in both themes.
- **n8n scheduled workflows (follow-ups and admin alerts):** each workflow reads a due list from the backend, then calls a mark endpoint **before** sending and sends only what that call marked (mark endpoints re-check and answer `alreadySent` / the marked ids), so overlapping runs never send twice. Due lists accept `?now=ISO` (`requestNow` in `utils/helpers.js`; used by the test webhooks). Throttles: reminder / ETA / rating once per job, with per-message retries (each message's result goes to `POST /api/internal/followups/result`; a failed one is resent alone on the next run, max 3 attempts each); overdue alerts per item every 12 h (`ALERT_REPEAT_HOURS`); ticket follow-ups once per 24 h, max 3 per waiting period; warranty reminders once per key; low stock again on level change or after 3 days; daily summary once per day (internal setting `lastDailySummaryDate`). n8n sends emails only through `POST /api/internal/email/send { type, ...ids }` (`notifications` module, `INTERNAL_EMAIL_TYPES`): `appointment_reminder`, `rating_request`, `ticket_followup`, `warranty_expiry`, `maintenance_reminder` (customer) and `overdue_alert`, `ticket_nudge`, `low_stock_alert`, `daily_summary` (admin, to `adminNotificationEmail`); the backend loads the records and the recipient, so n8n never picks an address. Admin WhatsApp goes to the `adminWhatsapp` setting (returned by the due lists as `admin`). Email rows may be `[label, value, url]` (linked value). Every workflow has a sticky note and a disabled test webhook (`/webhook/test-<name>`, POST `{"now": "..."}`; reminder / ETA / rating also accept `"simulateFailure": true` or a message name such as `"customer_email"`).
- **Reviews:** one `Review` per completed `Appointment` (installation or service visit). The customer's stars are stored as given; Gemini `analyzeReview` adds sentiment + themes (keyword rule only if Gemini fails). `TechnicianProfile.ratingAvg/ratingCount` are recalculated after each review. Admin summary per technician: `summarizeTechnicianReviews` (Gemini), saved in `TechnicianProfile.reviewSummary`. Rating requests are sent by n8n through `/api/internal/reviews/*`.
- **WhatsApp outbox:** every WhatsApp message is a `Notification` with `channel: 'whatsapp'` (`type` = event, `to`, `chatId` `923…@c.us`, `text`, `mediaUrl`, `mode` dry-run/live, `status` queued/sent/failed/skipped, `error`, `sourceWorkflow`, `providerId` = WAHA message id). n8n logs them through `POST /api/internal/whatsapp/outbox`; in dry-run a logged message has `status: 'sent'` and `mode: 'dry-run'` (nothing reached a phone). `GET /api/internal/whatsapp/can-send?to=&mode=` refuses invalid numbers, placeholders (`923000000xxx`, one repeated digit, `123456789`), users with `whatsappOptOut`, numbers outside `WHATSAPP_ALLOWLIST` in live mode (an unknown mode counts as live) and anything over `WHATSAPP_DAILY_CAP` sent messages per Pakistan day and mode. Admin page `/admin/whatsapp-outbox` (masked numbers, filters by event/status/mode, click for the full message). n8n workflows live in `automation/n8n-workflows/` and are pushed/exported with `node automation/n8n-api.mjs` (list, push, activate, deactivate, export); n8n 3.x requires a sub-workflow to be published (active) before a workflow that calls it can be published. "Send WhatsApp" (inputs: to, text, mediaUrl, event, sourceWorkflow) stays published; "Test - Send WhatsApp" (webhook `/webhook/test-send-whatsapp`) is activated only while testing. can-send also takes `event` so the STOP confirmation (`whatsapp_opt_out`) still reaches an opted-out number.
- **WhatsApp inbound:** n8n "WhatsApp Inbound" (webhook `/webhook/waha-inbound`, Header Auth "SolarCare internal key") keeps only new `@c.us` messages from people (last 300 ids in workflow static data) and posts `{ messageId, from, type, text, location, media }` to `POST /api/internal/whatsapp/inbound` (`handleInbound`). The backend keeps one `ChatSession` (channel `whatsapp`, `phone`) per number, stores the last 100 message ids in `recentInbound` (duplicates ignored, 20 per hour answered, one notice, then silence) and handles in order: STOP / START → silence while opted out → location pin → media without text → visit answer (1 / 2) → Gemini bot (customer context by `User.phone`, else guest + register invite). Escalation (bot escalation, safety, or "talk to a person") → `createTicketFromBot` channel `whatsapp`. It returns `replies [{ to, text, event }]` (the technician too for a location pin) and n8n sends each through "Send WhatsApp". Fixed replies exist in English, Roman Urdu and Urdu (`REPLIES`, `detectLanguage`). Admin `/admin/whatsapp-simulator` (`/api/admin/whatsapp/simulate*`) posts WAHA-shaped events to the same webhook and polls the result.
- **Guest → customer handoff:** a guest's estimate is kept in `sessionStorage` (`lib/pendingQuote.js`) and saved by `/customer/quote` after login/register; login/register keep `location.state.from` so users return where they were.
- **Readable IDs:** `nextReadableId('SC')` / `('TK')` in `models/Counter.js` gives `SC-2026-0001` style IDs.
- **Seed:** `npm run seed` never deletes data; it upserts demo accounts (resetting their passwords) and only inserts missing packages, inventory and settings. Demo emails use the `solarcare.test` domain, so emails to them cannot be delivered.

## 11. Build order (about 3 days)
- **Day 1:** project scaffolding, env loading + connection checks for every service (MongoDB, Cloudinary, Brevo test email, Gemini test call), models, auth + roles, public site + estimator, packages, order + payment upload, customer dashboard, email notifications.
- **Day 2:** admin panel (orders, payment verification, inventory, technicians, settings), technician interface, scheduling engine, warranty + receipts, tickets, n8n workflows + internal endpoints. *(Postponed until a WhatsApp number is arranged: Docker setup for WAHA + Chatwoot, WhatsApp notifications.)*
- **Day 3:** knowledge base upload + RAG, bot service with Chatwoot Agent Bot and WhatsApp adapters (postponed with WAHA/Chatwoot), escalation flows, review sentiment, analytics charts, seed realistic demo data, manual end-to-end testing, deploy (Render + Vercel + tunnel for WAHA/n8n/Chatwoot), README with setup and demo accounts.

## 12. Definition of done for each module
Works end to end in the browser, errors handled with clear messages, protected by the right role, tested manually in the browser (happy path at least), committed to git, `.env.example` updated, and `docs/PROJECT_OVERVIEW.md` updated.

## 13. Code clarity
- Keep the folder structure simple and predictable: one route, one controller and one model file per module, named after the module (`orders.routes.js`, `orders.controller.js`, `Order.js`). No extra layers, wrappers or abstractions unless clearly needed.
- Do not create unnecessary files. Prefer one clear file over several tiny ones.
- Every file starts with a short English comment (2–4 lines) saying what the file does and which interface or module it belongs to.
- Every important function gets a one-line English comment saying what it does.
- Use simple, descriptive names. No clever tricks or very compact code.
- Keep `docs/PROJECT_OVERVIEW.md` (architecture, folder map, request walkthrough, modules, viva questions) up to date as modules are built.
