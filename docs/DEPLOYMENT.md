# SolarCare production deployment

## Where everything runs

| Address | Runs on | Purpose |
|---|---|---|
| `solarcares.tech`, `www.solarcares.tech` | Vercel | React website for the public, customers and technicians |
| `admin.solarcares.tech` | Vercel (same build) | Admin-only login and portal, with its own browser session |
| `api.solarcares.tech` | Railway, Singapore region | Express API: database access, Gemini, email and webhooks |
| `n8n.solarcares.tech` | Azure VM | n8n workflow editor and webhooks |
| `chat.solarcares.tech` | Azure VM | Chatwoot: website widget, website inbox and WhatsApp inbox |
| WAHA (no public address) | Azure VM, private Docker network | WhatsApp transport, used only by n8n |
| Database (no public website) | MongoDB Atlas | All application data |

On the Azure VM, Caddy is the only public entry point. It provides HTTPS and forwards requests to n8n and Chatwoot. DNS is managed at get.tech. SSH access, start and stop commands, logs and backups are in [SERVER.md](SERVER.md).

## Frontend (Vercel)

- Root directory: `client`
- Build command: `npm run build`, output folder `dist` (set in `client/vercel.json`, with the page rewrites and security headers)
- Build variables (change them in Vercel, then redeploy, because Vite writes them into the build):

```text
VITE_API_URL=https://api.solarcares.tech/api
VITE_PUBLIC_URL=https://solarcares.tech
VITE_ADMIN_URL=https://admin.solarcares.tech
VITE_GOOGLE_CLIENT_ID=<Google Web client ID>
VITE_CHATWOOT_BASE_URL=https://chat.solarcares.tech
VITE_CHATWOOT_WEBSITE_TOKEN=<website inbox token>
```

The website inbox token is public by design. No secret belongs in a `VITE_` variable.

## Backend (Railway)

- Service `api`, root directory `server`, start command `npm start`, health check `/api/health`
- A push to `main` that changes `server/` deploys it automatically
- All variable names are in `server/.env.example`. These connect the API to the other parts:

```text
NODE_ENV=production
CLIENT_URL=https://solarcares.tech,https://www.solarcares.tech,https://admin.solarcares.tech
GOOGLE_CLIENT_ID=<Google Web client ID>
INTERNAL_API_KEY=<same value as on the Azure VM>
N8N_WEBHOOK_BASE=https://n8n.solarcares.tech/webhook
WHATSAPP_DAILY_CAP=60
ENABLE_PAYMENT_EMAIL_CHECK=true
CHATWOOT_URL=https://chat.solarcares.tech
CHATWOOT_BOT_TOKEN=<agent bot access token>
CHATWOOT_IDENTITY_SECRET=<website inbox identity secret>
CHATWOOT_WEBHOOK_SECRET=<agent bot secret>,<WhatsApp API inbox secret>
CHATWOOT_WEBHOOK_TOLERANCE_SECONDS=300
CHATWOOT_ACCOUNT_ID=<numeric Chatwoot account id>
CHATWOOT_WHATSAPP_INBOX_ID=<numeric API inbox id>
CHATWOOT_WHATSAPP_INBOX_IDENTIFIER=<API inbox identifier>
CHATWOOT_WHATSAPP_ACCESS_TOKEN=<Chatwoot user access token>
```

`automation/set-live-urls.ps1` sets the n8n and Chatwoot values on Railway and Vercel, then redeploys both.

## Automation server (Azure VM)

`automation/docker-compose.server.yml` runs Caddy, n8n, WAHA and Chatwoot with its PostgreSQL and Redis. The files are in `/opt/solarcare` on the VM.

### Chatwoot

One workspace has two inboxes:

- **SolarCare Website**: the website widget, with the **SolarCare Assistant** Agent Bot attached.
- **SolarCare WhatsApp**: an API inbox that shows WhatsApp chats. Do not attach the Agent Bot, because the backend already writes the automatic answer.

Both send signed webhooks to `https://api.solarcares.tech/api/webhooks/chatwoot`. The WhatsApp inbox uses its own webhook URL, not an account webhook: an account webhook fires for every inbox, so each website message would reach the API twice.

To create or repair this setup (needs `CHATWOOT_WHATSAPP_ACCESS_TOKEN` in `server/.env`), run from the project folder:

```powershell
node automation/chatwoot-setup.mjs --server
```

### n8n and WhatsApp

- The backend never calls WAHA. Every WhatsApp message goes through the n8n workflow **Send WhatsApp**.
- WhatsApp is live, with a daily cap of 60 messages. [SERVER.md](SERVER.md) explains how to stop all sending.
- Human replies written in Chatwoot go through the workflow **Chatwoot - WhatsApp Human Reply**.
- Do not run `n8n-api.mjs deploy` against the production n8n, and do not push `low-stock-alerts.json` or `technician-morning-schedule.json` to it. The live versions of these two are different on purpose.

## Go-live check

1. `https://api.solarcares.tech/api/health` reports `status: ok` and `db: connected`.
2. `https://solarcares.tech` loads, and refreshing a nested page still works.
3. `https://admin.solarcares.tech` opens the admin login. An admin and a customer can stay logged in at the same time in two tabs, and a wrong-role login links to the correct portal.
4. The chat button appears and a guest can send a message.
5. A normal solar question gets one bot reply. Repeating the same webhook does not create a duplicate.
6. "Talk to a person" opens the Chatwoot conversation and adds a private note for the team.
7. A signed-in customer is identified in Chatwoot without showing account data to another contact.
8. Invalid or expired webhook signatures get HTTP 401.
9. A WhatsApp message appears in **SolarCare WhatsApp** with the bot's answer, and a human reply reaches the phone exactly once.
10. The Vercel, Railway and Azure logs contain no secret values.

## Optional later: Cloudflare

A Cloudflare Worker version of the frontend is prepared but not live (`client/wrangler.jsonc`, `client/public/_headers`, `npm run deploy:cloudflare`). Before moving the domain, copy every DNS record to Cloudflare first, including the `api`, `n8n`, `chat` and Brevo email records. Changing the nameservers earlier would interrupt the live site and email.
