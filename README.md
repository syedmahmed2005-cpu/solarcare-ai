# solarcare-ai

## Automation (WAHA + n8n)

WAHA (WhatsApp HTTP API, free Core) and n8n run in Docker on the laptop. Secrets go in `automation/.env` (copy `automation/.env.example`; `WAHA_API_KEY` and `INTERNAL_API_KEY` must match `server/.env`). Chatwoot is hosted live on **Chatwoot Cloud** (`https://app.chatwoot.com`, no Docker).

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
- Chatwoot (live cloud): https://app.chatwoot.com (set `CHATWOOT_*` in `server/.env` and `VITE_CHATWOOT_*` in `client/.env` after creating the Website Inbox and Agent Bot)
- WhatsApp stays in dry-run mode (`WHATSAPP_DRY_RUN=true`) until every workflow is tested; dry-run messages appear on the admin **WhatsApp Outbox** page.

n8n workflows (needs `N8N_API_KEY` in `automation/.env`):

```powershell
node automation/n8n-api.mjs list
node automation/n8n-api.mjs push automation/n8n-workflows/send-whatsapp.json
node automation/n8n-api.mjs export
```
