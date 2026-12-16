# SolarCare AI: Demo Script (about 18 minutes)

Built around the demo data for **17 Dec 2026**.

## Before you start (10 minutes earlier)

1. Open these in separate tabs or browsers, already logged in:

   | Tab | Address | Account | Password |
   |---|---|---|---|
   | Customer | `solarcares.tech` | `syedmahmed2005+sana@gmail.com` | `Customer@12345` |
   | Admin | `admin.solarcares.tech` | `admin@solarcare.test` | `Admin@12345` |
   | Technician (private window) | `solarcares.tech` | `hassan.tech@solarcare.test` | `Tech@12345` |
   | Chatwoot | `chat.solarcares.tech` | your own login | – |
   | n8n | `n8n.solarcares.tech` | your own login | – |

2. Keep these two pictures ready: `server/src/seed/photos/receipt.jpg` (payment proof) and `roof-panels.jpg` (job photo).
3. Phone with the demo WhatsApp number (Fatima's account). **Do not type "menu" before the demo**: the first answer must be the rating "5".
4. Ask the website chat one question, to see how fast Gemini is today. If it needs more than 15 seconds, use the backup plan for AI.

## Walkthrough

### 1. Public site and estimator (2 min) – *requirement assessment, preliminary quotation*
- Home page → switch light / dark.
- **Get Estimate**: 640 units, 2 ACs, 5 fans. Show **Full coverage** next to **Best value** and the note "Preliminary, subject to site inspection".
- Enter a budget of 600000: the card changes to "Best within your budget".

### 2. Customer orders and pays (3 min) – *online ordering, advance payment*
- Customer tab (Sana, a new lead) → **Quote & Order** → order the saved quote: address, preferred date.
- Payment page: bank card, 25% advance. Enter the advance amount and upload `receipt.jpg`.
- Say: "The system looks for the bank's credit email in Gmail. If it finds the exact amount, it approves by itself." Here there is none: wait 15 seconds, **retry**, and the proof goes to the admin.

### 3. Admin (5 min) – *payment verification, scheduling, inventory, analytics*
- **Dashboard**: stock warning, sales and daily orders, ticket and rating charts.
- **Payment Verification**: approve Sana's proof. The installation is booked automatically when the parts are in stock.
- **Scheduling**: Usama (SC-2026-0016) is waiting because the 10 kW inverter is out of stock. **Inventory** → add 4 to `INV-HY-10K` and 200 to `CBL-AC-10` → back to **Scheduling** → show the scores (area, skills, availability, workload) → confirm.
- **Tickets**: TK-2026-0008 is a safety ticket: AI summary, high priority, visit booked automatically.
- **Ratings & Complaints**: AI summary of one technician.
- Open the assistant (round button): "How many payments and low-stock items need attention?"

### 4. Technician finishes a job (2 min) – *installation tracking, technician portal*
- Technician tab (Hassan) → **My Jobs** → SC-2026-0011 (Hamza, in progress).
- Upload `roof-panels.jpg` → **Complete**. This starts the warranty, creates the receipt, takes the parts from stock and sends the email with the photos.

### 5. Warranty, receipts, overdue rule (2 min) – *warranty, digital receipts*
- Log in as `syedmahmed2005+hamza@gmail.com`: timeline is Completed, then **Warranty** → print view, **Receipts**.
- Log in as `syedmahmed2005+tariq@gmail.com` (Rs 862,500 overdue) → new ticket "low output": refused with the reason. Safety problems are always accepted.

### 6. WhatsApp on the real phone (3 min) – *AI support on WhatsApp, booking, feedback*
1. Reply **5**, then "Very neat work" → rating and review saved.
2. **hi** → menu. **2** → booking. **6** (maintenance) → "Please clean my panels" → **1** (her system) → choose **Sat, 19 Dec** → **1** (morning).
3. **confirm** → the morning is full, so it offers 3 free times → **1** → booked.
4. **menu** → **3** → "Mere panels ki warranty kab tak hai?" → answer in Roman Urdu from her own account.
5. **agent** → ticket and support alert (it arrives on the same phone).

The bot answers at most 20 messages per number per hour, and 60 WhatsApp messages go out per day in total.

### 7. Human handoff and automations (1 min) – *human support, automation*
- Chatwoot → the WhatsApp conversation → type a reply → it arrives on the phone.
- n8n: show "Visit ETA + Location Request" and the list of scheduled workflows.
- Admin → **WhatsApp Outbox**: every message with its status. Messages to made-up demo numbers show as "skipped": that is the protection working.

## Backup plan

| Problem | What to do |
|---|---|
| Phone or WhatsApp does not work | Admin → **WhatsApp Simulator** → choose **Nadia** (not Fatima: her replies go to the real phone). Same n8n and bot; the reply is shown on the page |
| Gemini is slow or down | Wait: after 25 seconds the assistant answers from the knowledge base by itself. Safety, menu, booking, ratings and staff figures do not use Gemini at all |
| n8n is down | The website keeps working and emails still go out. Show the Outbox with earlier messages |
| Gmail check finds nothing | That is the planned path: the admin approves the proof |
| Chatwoot is down | Customer portal → **AI Assistant** |
| No internet | Show the results in [TEST_REPORT.md](TEST_REPORT.md) and the architecture in [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) |

## Reset after a rehearsal

In `server/`. This deletes all orders, tickets, visits, reviews and chats and loads the demo data again:

```powershell
npm run seed:demo -- --day=2026-12-17 --whatsapp=<demo phone, 923XXXXXXXXX> --reset
```
