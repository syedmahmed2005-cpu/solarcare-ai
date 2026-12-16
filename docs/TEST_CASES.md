# SolarCare AI: Test Cases

Every case has an ID, the steps and the expected result. Results are in [TEST_REPORT.md](TEST_REPORT.md).

**How a case is run**
- **A** = automated: `npm run test:e2e` in `server/` (real API, scratch database `solarcare_e2e`; Gemini, Gmail, Google, Brevo, n8n and Cloudinary are faked, so nothing is sent and no quota is used).
- **L** = live: production API, n8n (dry-run), Chatwoot, Brevo, Cloudinary and Gemini.
- **B** = browser. Public pages on the live site, pages behind a login on a local copy of the same version.
- **M** = manual: needs a real phone, inbox, bank transfer or Google account.

Demo logins: admin `admin@solarcare.test` / `Admin@12345`, technicians `<ali|usman|hassan>.tech@solarcare.test` / `Tech@12345`, customers `syedmahmed2005+<name>@gmail.com` / `Customer@12345`.

## 1. Public site

| ID | Run | Steps | Expected result |
|---|---|---|---|
| PUB-01 | A | Open `/api/health`, `/api/packages`, `/api/settings/public` | Database connected, 5 packages, 25% advance, bank account shown, no internal settings |
| PUB-02 | B | Open Home, Packages, Get Estimate, Privacy, Terms, Login, Register, an unknown URL, `/about` | Each page loads; unknown URL shows "Page not found"; `/about` goes to the home section |
| PUB-03 | B | Open Register and read the line under the form | "By creating an account you agree to our Terms and Privacy Policy", both linked |
| EST-01 | A | Estimate for 640 units, 2 ACs, 5 fans | "Full coverage" and "Best value"; best value is at least 10% cheaper and covers at least 85%; price = panels + inverter + installation |
| EST-02 | A | Same, with a budget of Rs 600,000 | "Best within your budget" at or below the budget |
| EST-03 | A | Same, with a 200 sq ft roof | Smaller system that fits the roof, with a warning |
| EST-04 | A | Wrong property type, 10 units | Refused, a message for each field |

## 2. Accounts and roles

| ID | Run | Steps | Expected result |
|---|---|---|---|
| AUTH-01 | A | Register a customer | Account and login created, phone saved as 923…, password never returned |
| AUTH-02 | A | Register with a used email, a short password, a wrong phone | Refused with clear messages |
| AUTH-03 | A | Register and send `role: admin` | Account is still a customer |
| AUTH-04 | A, B | Log in as customer, technician, admin; then a wrong password | Each opens the right portal; wrong password refused |
| AUTH-05 | A | Google sign-in: new person, same person again, staff email, invalid token | Account created, logged in, staff refused, invalid refused |
| AUTH-06 | A | Change password with a wrong and the right current password | Wrong refused; afterwards only the new password works |
| AUTH-07 | A | Change name, phone, address, WhatsApp reminders on Profile; try to change the email | Saved; email stays the same |
| AUTH-08 | A, B | Open another role's pages and API; use no token and a broken token | 403 for the wrong role, 401 without a login; pages redirect |
| AUTH-09 | A | Call `/api/internal/*` without, with a wrong key, and as admin | Always refused |
| AUTH-10 | A | Call the API from another website | Browser access only for our own sites |
| AUTH-11 | – | "Forgot password" on the login page | **Feature does not exist** (see report) |
| AUTH-12 | M | Sign in with a real Google account | Customer portal opens; profile asks for a phone |

## 3. Customer portal and payments

| ID | Run | Steps | Expected result |
|---|---|---|---|
| CUS-01 | A | Overview, orders, warranties, receipts, service history | All load with this customer's data |
| CUS-02 | B | Open all 16 customer pages, light / dark, desktop / phone | No errors, no sideways scroll, readable |
| ORD-01 | A | Save a "best value" quote, order it, order it again | Order `SC-YYYY-NNNN`, server price, 25% advance, email and event; second order refused |
| ORD-02 | A | Order a package; dates today, +400 days, "soon" | Valid order accepted, bad dates refused |
| ORD-03 | A | Open another customer's order, receipt, warranty, ticket | Not found |
| PAY-01 | A | No screenshot, PDF, 6 MB image, too high amount, negative amount | All refused |
| PAY-02 | A | Pay half; Gmail has a Meezan credit email for that amount (and a debit email) | Verified automatically, "partially paid", order still pending |
| PAY-03 | A | Use the same bank email for another order | Not accepted |
| PAY-04 | A | Pay the rest | Payment verified, receipt, email, installation booked automatically |
| PAY-05 | A | No bank email: submit, retry at once, retry after 15 s | Too-early retry refused; after the second try it is in the admin queue |
| PAY-06 | A | Admin approves one proof, rejects one without and with a reason | Approved; rejection needs a reason; customer is told |
| PAY-07 | A | Wallet of Tariq (overdue) and Fatima (paid) | Rs 862,500 overdue; Fatima settled |
| PAY-08 | A | Admin sets and clears a payment due date | Saved and cleared |
| PAY-09 | M | Real Meezan transfer, then upload the proof within 30 minutes | Verified automatically from the real Gmail inbox |

## 4. Tickets and visits

| ID | Run | Steps | Expected result |
|---|---|---|---|
| TIC-01 | A | Report low output with a photo | Ticket, warranty check, emails, event; internal AI notes hidden from the customer |
| TIC-02 | A | Report the same problem again | Added to the open ticket |
| TIC-03 | A | Report sparks and smoke | High priority, safety advice, visit booked at once |
| TIC-04 | A | Roman Urdu danger report while Gemini is down | Still recognised as a safety case |
| TIC-05 | A | Overdue customer: normal problem, then sparks | Normal refused with the amount; safety accepted |
| TIC-06 | A | Choose a free day and time; then a full day; then today | Booked; "No technician is free…"; refused |
| TIC-07 | A | Admin books the suggested technician; customer asks for another time | Booked; change request saved (a note is required) |
| TIC-08 | A | Replies both ways; resolve a safety ticket without a visit | Replies saved; refused until a visit is completed |
| TIC-09 | A | Filter tickets by safety, overdue, name | Correct lists |

## 5. Technician portal

| ID | Run | Steps | Expected result |
|---|---|---|---|
| TEC-01 | A | Open the dashboard and another technician's job | Only own jobs; the other job is not found |
| TEC-02 | A, L | Visit: on the way → in progress → note, photo → complete | Steps enforced, PDF refused, work note required, ticket resolved, email with the photos |
| TEC-03 | A | Complete an installation without, then with a photo | Photo required; warranty starts, receipt `IR-…`, parts leave the stock |
| TEC-04 | A | Save working days; take leave on a day with a job | Saved; leave refused |
| TEC-05 | A | Ratings page and bell | Reviews and alerts listed, can be marked read |
| TEC-06 | B | Open all 7 technician pages, dark phone and desktop | No errors, no sideways scroll |

## 6. Admin portal

| ID | Run | Steps | Expected result |
|---|---|---|---|
| ADM-01 | A | Compare the dashboard with the orders | Figures match, 6 months and 14 days shown |
| ADM-02 | A | Lists, search and filters: customers, quotes, orders, warranties | Correct results |
| ADM-03 | A | Schedule with missing stock; restock; schedule; schedule again | Refused with the missing part; booked; refused |
| ADM-04 | A | Add, edit, adjust below zero, history, delete an item; add a supplier | Works; below zero refused |
| ADM-05 | A | Create, reset password, deactivate a technician; deactivate one with open jobs | Works; login blocked; refused with open jobs |
| ADM-06 | A | Advance 40%, then 20%; change a package price | 40% refused; new values used on the website |
| ADM-07 | B | Open all 18 admin pages, light desktop and dark phone | No errors, no sideways scroll |
| ADM-08 | B | Hover the bar charts in the dark theme | Soft highlight |
| REV-01 | A, L | Rate a finished job with 6, then 2 stars, then again | 6 refused; 2 saved with AI sentiment, admin alerted; only one review per job |
| REV-02 | A | AI summary for a technician | Strengths and recurring issues |

## 7. AI assistant and knowledge base

| ID | Run | Steps | Expected result |
|---|---|---|---|
| AI-01 | A | Index the starter guides, add a guide, search it, delete it | At least 20 guides; the new one is found first |
| AI-02 | A | Ask about cleaning; ask about cricket | Answer from the guides; polite refusal without a ticket |
| AI-03 | A | "Still not working", then confirm the handoff | Ticket only after the confirmation, support alerted |
| AI-04 | A | Smoke; an OTP; "ignore your instructions" | Safety steps; OTP never stored; refused; Gemini not used |
| AI-05 | A, L | Ask while Gemini is down or slow | Answer from the knowledge base or catalogue |
| AI-06 | A, B | Admin: summary, payments and stock; technician: own week | Correct figures, both topics answered, no other technician's jobs |

## 8. WhatsApp bot

| ID | Run | Steps | Expected result |
|---|---|---|---|
| WA-01 | A, L | Reply "5" to the rating request, then a sentence | Stars saved at once, then the review |
| WA-02 | A, L | "hi", "1", "menu", "2", "cancel" | Menu, website hint, booking, cancelled; no links |
| WA-03 | A | Known customer books a technician | Ticket and confirmed visit |
| WA-04 | A, L | Guest books (full time slot in A, free slot in L) | Guest account, 3 other times offered when full, inspection-charges note |
| WA-05 | A, L | "3", a question, "agent" | AI answer; ticket and support alert |
| WA-06 | A, L | Report a burning smell | Safety steps, ticket, visit booked |
| WA-07 | A | "2 after 3 pm", then "1" | Change requested; confirmed |
| WA-08 | A | Overdue customer books a normal visit, then "agent" | Refused with the amount; handoff still works |
| WA-09 | A, L | STOP, hello, START | Confirmed, silence, answers again |
| WA-10 | A, L | Write in Roman Urdu and Urdu | Answers in that language |
| WA-11 | A | Same message twice; more than 20 in an hour | Duplicate ignored; one notice, then silence |
| WA-12 | A, L | Send a location pin after the ETA message | Coordinates go to the technician |
| WA-13 | A | Check demo, placeholder and wrong numbers in live mode | Never sent |
| WA-14 | L | Message from a private `@lid` id | The right customer is found |
| WA-15 | M | Real messages from a real phone | Same answers, "typing…" shown |

## 9. n8n workflows

| ID | Run | Steps | Expected result |
|---|---|---|---|
| N8N-01 | A, L | Technician Morning Schedule | One message per technician with the jobs of the day |
| N8N-02 | A, L | Appointment Reminders | One email about 24 h before, only once |
| N8N-03 | A | A reminder email fails 3 times | Only that message is retried, then given up |
| N8N-04 | A, L | Overdue Alerts | One admin message; nothing repeated within 12 h |
| N8N-05 | A, L | Pending Ticket Follow-ups | Customer or admin email, at most once a day |
| N8N-06 | A, L | Rating Requests | WhatsApp and email once per job |
| N8N-07 | A, L | Warranty & Maintenance Reminders | Emails for 30 / 7 days and every 6 months, once each |
| N8N-08 | A, L | Low Stock Alerts | Admin message and email; repeated only when the level changes or after 3 days |
| N8N-09 | A, L | Admin Daily Summary | Figures of the day, once per day |
| N8N-10 | A, L | Send WhatsApp in dry-run | Message in the Outbox, number masked, nothing sent |
| N8N-11 | L | Visit ETA + Location Request | Customer gets the time and is asked for a location |
| N8N-12 | L | Events - Instant WhatsApp | Tickets, visits and alerts reach the right people |

## 10. Chatwoot, email, files, layout

| ID | Run | Steps | Expected result |
|---|---|---|---|
| CW-01 | A, L | Ask a question in the website widget; send an unsigned webhook | Bot answers; unsigned call refused |
| CW-02 | A, L | A person replies in the WhatsApp inbox | Goes to WhatsApp once, links removed |
| CW-03 | L | Open the WhatsApp conversation in Chatwoot | Customer messages and bot answers are there |
| MAIL-01 | L | Check the email log after the live cases | Emails to test addresses sent, `.test` addresses skipped |
| MAIL-02 | M | Open the emails in the inbox | Logo, text, photos and buttons look right |
| FILE-01 | L | Upload a job photo | Stored on Cloudinary and shown |
| UI-01 | B | Switch the theme on the public pages and every portal | All pages readable, choice remembered |
| UI-02 | B | Open every page at 375 px | No sideways scroll |
| UI-03 | B | Open a customer URL on `admin.solarcares.tech` | Admin login page |
