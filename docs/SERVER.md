# SolarCare automation server (Azure VM)

The production n8n, WAHA and Chatwoot run in Docker on one Azure VM. The website (Vercel) and the API (Railway, Singapore region, `https://api.solarcares.tech`) are hosted elsewhere and talk to this server over HTTPS.

| | |
|---|---|
| Host | `104.211.93.47`, Ubuntu 24.04, 2 vCPU, 8 GB RAM, 64 GB disk, 2 GB swap |
| Public URLs | `https://n8n.solarcares.tech` (n8n editor + webhooks), `https://chat.solarcares.tech` (Chatwoot) |
| Folder | `/opt/solarcare`: `docker-compose.yml` (= `automation/docker-compose.server.yml`), `Caddyfile`, `chatwoot.env`, `.env` (secrets, mode 600, never committed) |
| Firewall | ufw: only 22, 80, 443. Only Caddy publishes ports; WAHA (3000), n8n (5678) and Chatwoot web (3001) listen on 127.0.0.1 only, Postgres and Redis are not published |
| Updates | unattended security updates; Docker starts on boot and every container has `restart: unless-stopped` |
| WhatsApp | **Live** since 16 Dec 2026: `WHATSAPP_DRY_RUN=false` on n8n, at most 30 messages a day (`WHATSAPP_DAILY_CAP` on Railway). To stop all sending, set it back to `"true"` in `docker-compose.yml` and run `sudo docker compose up -d n8n`; messages then only go to the admin WhatsApp Outbox |

## SSH

```powershell
ssh -i "$HOME\.ssh\solarcare-azure.key" azureuser@104.211.93.47
```

Private dashboards through an SSH tunnel (then open `http://localhost:3000/dashboard` for WAHA):

```powershell
ssh -i "$HOME\.ssh\solarcare-azure.key" -L 3000:127.0.0.1:3000 azureuser@104.211.93.47
```

## Start, stop, status

All commands on the server:

```bash
cd /opt/solarcare
sudo docker compose ps              # status
sudo docker compose up -d           # start (or apply a changed compose file)
sudo docker compose stop            # stop everything (data stays in the volumes)
sudo docker compose restart n8n     # restart one service
```

After changing `automation/docker-compose.server.yml` or `automation/Caddyfile` in the repo, copy it up and apply:

```powershell
scp -i "$HOME\.ssh\solarcare-azure.key" automation\docker-compose.server.yml azureuser@104.211.93.47:/opt/solarcare/docker-compose.yml
scp -i "$HOME\.ssh\solarcare-azure.key" automation\Caddyfile azureuser@104.211.93.47:/opt/solarcare/Caddyfile
```

```bash
cd /opt/solarcare && sudo docker compose up -d && sudo docker compose restart caddy
```

n8n (3.4.4) and Chatwoot (v4.20.3) are pinned to the versions of the migrated databases. To upgrade, back up first, change the tag, then `sudo docker compose pull && sudo docker compose up -d` (Chatwoot migrates its database in `chatwoot-init`).

## Logs

```bash
sudo docker compose logs -f --tail 100 n8n
sudo docker compose logs -f --tail 100 chatwoot-web chatwoot-worker
sudo docker compose logs --tail 50 caddy      # certificates and proxy errors
sudo docker stats --no-stream                 # memory per container
```

Container logs are capped at 3 × 10 MB per container.

## Backups

The data lives in Docker volumes named `solarcare-automation_*`: `n8n_data` (owner account, credentials, workflows, executions), `chatwoot_postgres`, `chatwoot_redis`, `chatwoot_storage`, `waha_sessions`, `waha_media`, plus `caddy_data` (certificates).

Back up a consistent copy (stops the stack for about a minute):

```bash
cd /opt/solarcare
sudo docker compose stop
mkdir -p ~/backups/$(date +%F)
for v in n8n_data chatwoot_postgres chatwoot_redis chatwoot_storage waha_sessions waha_media; do
  sudo docker run --rm -v solarcare-automation_$v:/data:ro -v ~/backups/$(date +%F):/backup alpine \
    tar czf /backup/$v.tgz -C /data .
done
sudo docker compose up -d
```

Copy the backup to the laptop:

```powershell
scp -i "$HOME\.ssh\solarcare-azure.key" -r azureuser@104.211.93.47:backups ./server-backups
```

Restore one volume (with the stack stopped): `sudo docker run --rm -v solarcare-automation_<name>:/data -v ~/backups/<date>:/backup:ro alpine sh -c "cd /data && tar xzpf /backup/<name>.tgz"`. The archives contain data that is decrypted with the keys in `/opt/solarcare/.env`; keep both private, and never commit them.

A quick Chatwoot-only database dump without stopping anything:

```bash
sudo docker exec solarcare-chatwoot-postgres pg_dump -U postgres -Fc chatwoot_production > ~/backups/chatwoot-$(date +%F).dump
```

## Connected settings

- Railway api: `N8N_WEBHOOK_BASE=https://n8n.solarcares.tech/webhook`, `CHATWOOT_URL=https://chat.solarcares.tech`; Vercel: `VITE_CHATWOOT_BASE_URL=https://chat.solarcares.tech`. `automation/set-live-urls.ps1` (on the laptop) sets them and redeploys both.
- Chatwoot webhooks (Agent Bot and WhatsApp API inbox) go to `https://api.solarcares.tech/api/webhooks/chatwoot`; `node automation/chatwoot-setup.mjs --server` checks and repairs them.
- n8n workflows: `N8N_URL=https://n8n.solarcares.tech node automation/n8n-api.mjs list` (same `N8N_API_KEY` as before the migration).
- The laptop stack (`automation/docker-compose.yml`) stays stopped; its volumes are the pre-migration backup. Running it would execute the scheduled workflows a second time against the same database.
