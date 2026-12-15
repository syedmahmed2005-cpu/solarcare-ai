# SolarCare AI

SolarCare uses a React/Vite client, an Express/MongoDB API, and one Gemini-powered assistant shared by the customer portal, Chatwoot, and WhatsApp.

## Production layout

- Website: `solarcares.tech` for public/customer access and `admin.solarcares.tech` for the admin portal, served by one React build; Vercel remains live while the prepared Cloudflare Worker is tested and cut over
- API: Railway (`api.solarcares.tech`) until the Oracle VM is available
- Human support and website widget: self-hosted Chatwoot on its Railway-generated URL; one workspace contains separate Website and WhatsApp inboxes
- Automations and WhatsApp: local Docker now, then the Oracle VM private Docker network

The prepared Cloudflare Worker serves the built React SPA and will manage the public domains/CDN after the DNS migration. Chatwoot remains a stateful Railway stack. Website messages use its Agent Bot; WhatsApp messages are mirrored into an API Inbox, and human replies return through n8n and WAHA. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the cutover and Chatwoot checklist.

## Local automation (WAHA + n8n)

WAHA (WhatsApp HTTP API, free Core) and n8n can run in Docker on the laptop. Secrets go in `automation/.env` (copy `automation/.env.example`; `WAHA_API_KEY` and `INTERNAL_API_KEY` must match `server/.env`).

Start (from the project folder):

```powershell
docker compose -f automation/docker-compose.yml up -d
```

Stop (data is kept in Docker volumes):

```powershell
docker compose -f automation/docker-compose.yml down
```

Status and logs:

```powershell
docker compose -f automation/docker-compose.yml ps
docker compose -f automation/docker-compose.yml logs -f n8n
```

- WAHA dashboard: http://localhost:3000/dashboard (login and API key from `automation/.env`)
- n8n: http://localhost:5678
- Chatwoot: use the Railway self-hosted URL; create the Website Inbox + Agent Bot and the separate WhatsApp API Inbox described in `docs/DEPLOYMENT.md`
- WhatsApp is live on the production n8n (`WHATSAPP_DRY_RUN=false`, daily cap 30) and in dry-run mode on the local stack; dry-run messages appear on the admin **WhatsApp Outbox** page.

n8n workflows (needs `N8N_API_KEY` in `automation/.env`):

```powershell
node automation/n8n-api.mjs list
node automation/n8n-api.mjs push automation/n8n-workflows/send-whatsapp.json
node automation/n8n-api.mjs export
```
