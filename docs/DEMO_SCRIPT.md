# SolarCare AI: Demo Script (about 18 minutes)

Built around the demo data for **23 Dec 2026**.

## Demo logins

Read from the live database on 23 Dec 2026, 17:45, after the reset for the demo video; every password was checked against the stored one. Admin logs in on `admin.solarcares.tech`, everyone else on `solarcares.tech`.

| Name | Email | Password | Role | What the account shows |
|---|---|---|---|---|
| SolarCare Admin | `admin@solarcare.test` | `Admin@12345` | Admin | Whole admin portal: 1 payment to review, 1 order to schedule, 3 low-stock items |
| Ali Raza | `ali.tech@solarcare.test` | `Tech@12345` | Technician | Service visit Thu 24 Dec 15:00 (Kamran); 5 ratings, all 4 or 5 stars |
| Usman Tariq | `usman.tech@solarcare.test` | `Tech@12345` | Technician | Installation Thu 24 Dec 09:00 (Ayesha), **safety visit** Thu 24 Dec 15:00 (Zainab), visit Fri 25 Dec 09:00 (Nadia) |
| Hassan Javed | `hassan.tech@solarcare.test` | `Tech@12345` | Technician | **Installation in progress** Wed 23 Dec (Hamza), WhatsApp guest visit Thu 24 Dec 12:00, installation Fri 25 Dec 09:00 (Saad); ratings 4, 3 and 2 |
| Sana Rafiq | `syedmahmed2005+sana@gmail.com` | `Customer@12345` | Customer | **New lead**: saved estimate only, no order |
| Bilal Chaudhry | `syedmahmed2005+bilal@gmail.com` | `Customer@12345` | Customer | **Order awaiting payment** (SC-2026-0018, advance Rs 218,663) |
| Hira Siddiqui | `syedmahmed2005+hira@gmail.com` | `Customer@12345` | Customer | **Payment pending admin review** (SC-2026-0017, Rs 162,500); also a saved quote |
| Imran Yaqoob | `syedmahmed2005+imran@gmail.com` | `Customer@12345` | Customer | **Payment rejected** (SC-2026-0014), can pay again |
| Maryam Iqbal | `syedmahmed2005+maryam@gmail.com` | `Customer@12345` | Customer | **Advance partly paid** (SC-2026-0015, Rs 172,500 of 287,500) |
| Usama Farooq | `syedmahmed2005+usama@gmail.com` | `Customer@12345` | Customer | **Payment verified, waiting to be scheduled** (SC-2026-0016, parts out of stock) |
| Ayesha Khan | `customer@solarcare.test` | `Customer@12345` | Customer | **Installation scheduled** Thu 24 Dec 09:00 (SC-2026-0012) |
| Hamza Sheikh | `syedmahmed2005+hamza@gmail.com` | `Customer@12345` | Customer | **Installation in progress** (SC-2026-0011) |
| Saad Malik | `syedmahmed2005+saad@gmail.com` | `Customer@12345` | Customer | Two orders: 15 kW completed (3 stars) and a second installation Fri 25 Dec 09:00 |
| Fatima Noor | `syedmahmed2005+fatima@gmail.com` | `Customer@12345` | Customer | **WhatsApp demo customer**; completed, fully paid, warranty active (SC-2026-0007), resolved ticket TK-2026-0003 |
| Danish Rafi | `syedmahmed2005+danish@gmail.com` | `Customer@12345` | Customer | **Completed with warranty**, fully paid, rated 5 stars (SC-2026-0005) |
| Rabia Anwar | `syedmahmed2005+rabia@gmail.com` | `Customer@12345` | Customer | **Warranty ending soon** (20 Feb 2027, SC-2026-0001) |
| Tariq Mehmood | `syedmahmed2005+tariq@gmail.com` | `Customer@12345` | Customer | **Overdue payment** (Rs 862,500 since 15 Dec, SC-2026-0009); 2-star review |
| Khadija Yousaf | `syedmahmed2005+khadija@gmail.com` | `Customer@12345` | Customer | **Balance not due yet** (4 Jan 2027, SC-2026-0010); open ticket TK-2026-0007 with a duplicate report |
| Zainab Qureshi | `syedmahmed2005+zainab@gmail.com` | `Customer@12345` | Customer | **Safety ticket** TK-2026-0008 (wiring), visit Thu 24 Dec 15:00 waiting for confirmation |
| Kamran Butt | `syedmahmed2005+kamran@gmail.com` | `Customer@12345` | Customer | **Rated visits**: 5 stars and 2 stars; new visit Thu 24 Dec 15:00 (TK-2026-0006) |
| Nadia Aslam | `syedmahmed2005+nadia@gmail.com` | `Customer@12345` | Customer | Two 5-star reviews, closed ticket, visit Fri 25 Dec 09:00 (TK-2026-0005, panel damage) |
| Omar Javed | `syedmahmed2005+omar@gmail.com` | `Customer@12345` | Customer | **Overdue ticket** in review (TK-2026-0004, billing) and a saved quote |

Bushra Nawaz (TK-2026-0009) is a WhatsApp guest without a password, so that account cannot log in.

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
2. **hi** → menu. **2** → booking. **6** (maintenance) → "Please clean my panels" → **1** (her system) → choose **Fri, 25 Dec** → **1** (morning).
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
npm run seed:demo -- --day=2026-12-23 --whatsapp=<demo phone, 923XXXXXXXXX> --reset
```

Add `--keep-chats=<numbers, comma-separated>` to keep the WhatsApp chats of people who are not part of the demo. The morning two days after `--day` is the full one; choose that day in WhatsApp step 2.
