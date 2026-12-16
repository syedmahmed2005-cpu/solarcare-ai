# SolarCare AI: Test Report

Full test before the instructor demo, 16 Dec 2026. The cases are described in [TEST_CASES.md](TEST_CASES.md).

## Result

| How | Cases | Passed | Failed |
|---|---|---|---|
| Automated end-to-end (`npm run test:e2e`) | 80 | 80 | 0 |
| Unit tests (`npm test`) | 71 | 71 | 0 |
| Live and browser checks (list below) | 31 | 31 | 0 |
| Manual, needs a person | 5 | not run | – |

28 of the 31 live and browser checks use the number of an automated case or of a live / browser case in TEST_CASES.md; several repeat an automated case with the real services.

**One planned case has no feature behind it:** AUTH-11, "Forgot password". See Known limits.

## How it was tested

- The automated cases run the real API on a separate scratch database. Gemini, Gmail, Google, Brevo, n8n and Cloudinary are faked, so these cases prove our own code, not those services.
- The live checks used the production API, n8n, Chatwoot, Brevo, Cloudinary and Gemini. n8n was in dry-run, so **no WhatsApp message reached a phone**. WhatsApp messages came in through the Simulator path (n8n webhook → backend → n8n → Outbox).
- Public pages were opened on `solarcares.tech` and `admin.solarcares.tech`. Pages behind a login were opened on a local copy of the same version with the same database, so **nobody has logged in through the live website in this test** (manual list, item 1).

## Live and browser evidence

| Cases | Evidence |
|---|---|
| PUB-02, PUB-03 | All public pages, the 404 page and the redirects open; terms line visible under the register form |
| AUTH-04, AUTH-08, UI-03 | A technician opening `/admin` or `/customer` is sent back; `/customer` without a login goes to the login page; the admin domain shows only the admin login |
| CUS-02, TEC-06, ADM-07 | 16 customer, 7 technician and 18 admin pages: no API errors |
| UI-01, UI-02 | Light and dark, desktop and 375 px: no sideways scroll, no unreadable blocks |
| ADM-08, AI-06 | Chart hover fixed; staff assistant answers payments and stock together |
| TEC-02, FILE-01 | TK-2026-0008 and TK-2026-0006 completed with a photo on Cloudinary and the completion email |
| REV-01 | 2-star review: Gemini marked it negative, low-rating email sent |
| WA-01, 02, 04, 05, 06, 09, 10, 12, 14 | Rating, menu, guest booking, `agent`, burning-smell report in Roman Urdu with an automatic visit, STOP / START, Roman Urdu and Urdu answers, location pin, private `@lid` sender |
| N8N-01, 02, 04 to 12 | Each scheduled workflow was started through its test webhook on the production n8n; messages were in the Outbox or email log |
| CW-01 | Website widget: the bot answered "price of your 5 kW package" with the real prices |
| CW-02, CW-03 | Conversation visible in Chatwoot; a human reply produced exactly one WhatsApp message, with its link removed |
| MAIL-01 | Emails to test aliases have the status "sent", `.test` addresses are skipped |
| AI-05 | Gemini was too slow twice: the bot answered by itself from the catalogue / the customer's warranty |

The demo script was also rehearsed on fresh data: order → payment → approval → automatic installation, job completion, restocking and scheduling, and the whole WhatsApp conversation.

## Bugs found and fixed

| # | Problem | Fix |
|---|---|---|
| 1 | WhatsApp booking suggested a date in the past ("15 Dec") as the example | The example is always 5 days ahead |
| 2 | Admin charts showed a bright white band on hover in the dark theme | Soft highlight |
| 3 | The staff assistant answered only the stock half of "How many payments and low-stock items need attention?", one of its own suggested questions | Both parts are answered |
| 4 | The staff assistant and the admin daily summary counted waiting payments by an old rule and showed 0 while one was waiting; the summary also left fully paid orders out of the day's payments | They use the same rule as the admin sidebar badge |

## Known limits

- **Gemini's free tier was slow during this test:** 5 to 23 seconds for a one-word answer, once 77 seconds. After 25 seconds the bot gives its built-in answer. Plan for a pause in the demo.
- **There is no "Forgot password".** A customer can change the password only while logged in; an admin can reset a technician's password.
- The demo customer, support and admin use the same WhatsApp number, so that phone also receives the support and admin alerts, and the Outbox shows them under the customer's name.
- WhatsApp messages to the made-up demo numbers (923451140xxx) are blocked in live mode and show as "skipped".

## Manual checklist

1. **Live login (AUTH-04):** log in on `solarcares.tech` as a customer and a technician, and on `admin.solarcares.tech` as admin.
2. **Google (AUTH-12):** "Sign in with Google" on `solarcares.tech`.
3. **Emails (MAIL-02):** open the test emails in the inbox and check the logo, photos and buttons. Look in spam too.
4. **Real phone (WA-15):** send "hi" from a phone that is *not* the demo number, so that the rating step of the demo stays unused. Then answer it once from Chatwoot and check that the reply arrives.
5. **Bank (PAY-09), optional:** a small real Meezan transfer, then upload the proof within 30 minutes.
