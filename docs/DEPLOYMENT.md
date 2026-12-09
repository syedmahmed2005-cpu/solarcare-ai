# SolarCare production deployment

## Target architecture and current transition

| Public name | Runs on | Purpose |
|---|---|---|
| `solarcares.tech`, `www.solarcares.tech` | Cloudflare Worker `solarcare-web` | React/Vite SPA and CDN |
| `admin.solarcares.tech` | Same Cloudflare Worker `solarcare-web` | Admin-only login and portal; separate browser session |
| `api.solarcares.tech` | Railway now; Oracle VM later | Express, MongoDB, Gemini, email and webhooks |
| Railway-generated Chatwoot URL | Railway Chatwoot stack | Website widget plus website and WhatsApp support inboxes |
| `n8n.solarcares.tech` | Oracle VM later | Admin-only workflow editor |
| WAHA | Oracle private Docker network later | WhatsApp transport |

Vercel and Railway remain live during migration. Chatwoot requires a persistent Ruby service, PostgreSQL, Redis and background workers, so it is not deployed as a Cloudflare Worker. The existing Express API stays on Railway until Oracle capacity is available; migrating it to Workers would require a separate rewrite of uploads, Gmail IMAP, Mongoose and background integrations.

## What the user must do

1. In Railway, deploy the self-hosted Chatwoot template and create the first admin account. Do not share the admin password in chat or commit it.
2. Keep the Railway-generated public Chatwoot URL for now. A `chat.solarcares.tech` custom domain is optional and can be added later without changing the bridge design.
3. In Chatwoot, create a **Website Inbox** named `SolarCare Website`. Copy:
   - website token → Cloudflare `VITE_CHATWOOT_WEBSITE_TOKEN`
   - Railway Chatwoot URL → Cloudflare `VITE_CHATWOOT_BASE_URL`
   - identity validation secret → Railway API `CHATWOOT_IDENTITY_SECRET`
4. Create an **Agent Bot**, point it to `https://api.solarcares.tech/api/webhooks/chatwoot`, attach it to the Website Inbox, then copy its API access token and webhook secret to Railway as `CHATWOOT_BOT_TOKEN` and `CHATWOOT_WEBHOOK_SECRET`.
5. If the installed Chatwoot version signs Agent Bot callbacks, use the clean webhook URL above. If it does not, configure the explicit `X-Chatwoot-Webhook-Secret` header at a reverse proxy; the `?secret=` compatibility form works but is discouraged because URLs appear in logs.
6. Create an **API Inbox** named `SolarCare WhatsApp`. Do not attach the Agent Bot to this inbox: the existing WhatsApp backend already generates the automated answer. Copy the account id, numeric inbox id, API inbox identifier and a self-hosted Chatwoot user access token into the four Railway variables below.
7. Set the **API inbox's own webhook URL** (Inbox settings → Webhook URL) to the same signed API callback, and add its secret after the Agent Bot secret in `CHATWOOT_WEBHOOK_SECRET` (comma-separated). Do not use an account webhook: in Chatwoot 4.x it fires for every inbox, so each website message would reach the API twice. Human outgoing replies from only the WhatsApp inbox are forwarded to n8n; mirrored bot replies and private notes are ignored.
8. Deploy the n8n workflow `Chatwoot - WhatsApp Human Reply`. It receives the API handoff and calls the existing `Send WhatsApp` workflow, so Chatwoot never connects to WAHA directly.
9. Move the `solarcares.tech` zone from get.tech/Namify to Cloudflare only after all current records have been copied, especially the four Brevo records. Changing nameservers before that can interrupt email authentication and the live Vercel/Railway records.

## Cloudflare Worker build settings

- Repository: the SolarCare GitHub repository
- Root directory: `client`
- Production branch: `main`
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Build variables:
  - `VITE_API_URL=https://api.solarcares.tech/api`
  - `VITE_PUBLIC_URL=https://solarcares.tech`
  - `VITE_ADMIN_URL=https://admin.solarcares.tech`
  - `VITE_GOOGLE_CLIENT_ID=<Google Web client ID>`
  - `VITE_CHATWOOT_BASE_URL=<Railway Chatwoot URL>`
  - `VITE_CHATWOOT_WEBSITE_TOKEN=<website inbox token>`

`client/wrangler.jsonc` serves `dist` and returns `index.html` for React Router paths. `client/public/_headers` supplies the security and cache headers.

## Railway API variables for Chatwoot

```text
CLIENT_URL=https://solarcares.tech,https://www.solarcares.tech,https://admin.solarcares.tech
GOOGLE_CLIENT_ID=<Google Web client ID>
CHATWOOT_URL=<Railway Chatwoot URL>
CHATWOOT_BOT_TOKEN=<agent bot access token>
CHATWOOT_IDENTITY_SECRET=<website inbox identity secret>
CHATWOOT_WEBHOOK_SECRET=<agent bot secret>,<WhatsApp API inbox secret>
CHATWOOT_WEBHOOK_TOLERANCE_SECONDS=300
CHATWOOT_ACCOUNT_ID=<numeric Chatwoot account id>
CHATWOOT_WHATSAPP_INBOX_ID=<numeric API inbox id>
CHATWOOT_WHATSAPP_INBOX_IDENTIFIER=<API inbox identifier>
CHATWOOT_WHATSAPP_ACCESS_TOKEN=<self-hosted Chatwoot user access token>
```

The browser receives only the Website Inbox token, which is intentionally public. Bot, identity and webhook secrets stay only in Railway.

## Go-live verification

1. `https://api.solarcares.tech/api/health` reports `status: ok` and `db: connected`.
2. `https://solarcares.tech` loads, and refreshing a nested route still opens the SPA.
3. `https://admin.solarcares.tech` opens the admin login; an admin and customer remain logged in simultaneously in two tabs, and wrong-role logins link to the correct portal.
4. The Chatwoot launcher appears and a guest can send a message.
5. A normal solar question receives one bot reply; retrying the same webhook does not produce a duplicate.
6. “Talk to a person” opens the Chatwoot conversation and adds a private triage note.
7. A signed-in customer is identified in Chatwoot without exposing account data to another contact.
8. Invalid or expired webhook signatures receive HTTP 401.
9. Cloudflare, Railway and later Oracle logs contain no secret values.
10. A WhatsApp message appears in `SolarCare WhatsApp` with the bot response, and one human agent reply reaches the same phone exactly once through n8n/WAHA.
