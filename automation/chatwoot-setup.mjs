// Sets up the LOCAL self-hosted Chatwoot (automation/docker-compose.yml) for the SolarCare demo.
// Creates (or reuses) the "SolarCare Website" inbox with its Agent Bot, the "SolarCare WhatsApp"
// API inbox with its own signed webhook (human replies), then writes the CHATWOOT_* values into server/.env and
// the VITE_CHATWOOT_* values into client/.env. Secrets are never printed.
// Usage (repo root): node automation/chatwoot-setup.mjs   (needs CHATWOOT_WHATSAPP_ACCESS_TOKEN in server/.env)
// Live demo:          node automation/chatwoot-setup.mjs --live   (webhooks -> https://api.solarcares.tech;
//                     the widget may also be embedded on solarcares.tech; used by start-demo.ps1)
// Server:             node automation/chatwoot-setup.mjs --server (Chatwoot on the Azure VM at
//                     https://chat.solarcares.tech; same as --live, see docs/SERVER.md)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_ENV = path.join(ROOT, 'server', '.env');
const CLIENT_ENV = path.join(ROOT, 'client', '.env');

// Local mode: the browser and the local API reach Chatwoot on localhost and Chatwoot's containers
// reach the local API through host.docker.internal. Live mode: Chatwoot calls the live API.
const SERVER = process.argv.includes('--server');
const LIVE = SERVER || process.argv.includes('--live');
const CHATWOOT_URL = SERVER ? 'https://chat.solarcares.tech' : 'http://localhost:3001';
const API_BASE = LIVE ? 'https://api.solarcares.tech' : 'http://host.docker.internal:5000';
const WEBHOOK_URL = `${API_BASE}/api/webhooks/chatwoot`;
const WEBSITE_URL = LIVE ? 'https://solarcares.tech' : 'http://localhost:5173';
// Sites allowed to embed the website widget (both modes, so local testing keeps working).
const ALLOWED_DOMAINS = 'https://solarcares.tech, https://www.solarcares.tech, http://localhost:5173';
const WEBSITE_INBOX = 'SolarCare Website';
const WHATSAPP_INBOX = 'SolarCare WhatsApp';
const BOT_NAME = 'SolarCare Assistant';

// Reads KEY=value lines from a .env file (no expansion, quotes removed).
function readEnv(file) {
  const values = {};
  if (!fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (match) values[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
  }
  return values;
}

// Replaces or appends KEY=value lines, keeping every other line of the file as it is.
function writeEnv(file, updates) {
  const original = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const lines = original ? original.split(/\r?\n/) : [];
  const pending = new Map(Object.entries(updates));
  const next = lines.map((line) => {
    const key = line.match(/^\s*([A-Z0-9_]+)\s*=/)?.[1];
    if (key && pending.has(key)) {
      const value = pending.get(key);
      pending.delete(key);
      return `${key}=${value}`;
    }
    return line;
  });
  while (next.length && next[next.length - 1] === '') next.pop();
  for (const [key, value] of pending) next.push(`${key}=${value}`);
  fs.writeFileSync(file, `${next.join(eol)}${eol}`);
}

const token = readEnv(SERVER_ENV).CHATWOOT_WHATSAPP_ACCESS_TOKEN;
if (!token) {
  console.error('CHATWOOT_WHATSAPP_ACCESS_TOKEN is missing in server/.env (Chatwoot: Profile settings > Access Token).');
  process.exit(1);
}

// Calls the Chatwoot API as the signed-in administrator.
async function api(pathname, { method = 'GET', body } = {}) {
  const res = await fetch(`${CHATWOOT_URL}${pathname}`, {
    method,
    // Hyphenated header name: reverse proxies (Caddy on the server) drop names with underscores.
    headers: { 'api-access-token': token, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${pathname} -> HTTP ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : {};
}

const list = (data) => (Array.isArray(data) ? data : Array.isArray(data.payload) ? data.payload : data.payload?.webhooks || []);

const profile = await api('/api/v1/profile');
const account = profile.accounts?.find((item) => item.role === 'administrator') || profile.accounts?.[0];
if (!account) throw new Error('This access token has no Chatwoot account');
const base = `/api/v1/accounts/${account.id}`;
console.log(`Account: ${account.name} (#${account.id})`);

// 1. Website inbox (widget for http://localhost:5173)
let inboxes = list(await api(`${base}/inboxes`));
let website = inboxes.find((inbox) => inbox.name === WEBSITE_INBOX);
if (!website) {
  website = await api(`${base}/inboxes`, {
    method: 'POST',
    body: {
      name: WEBSITE_INBOX,
      channel: {
        type: 'web_widget',
        website_url: WEBSITE_URL,
        widget_color: '#22C55E',
        welcome_title: 'SolarCare support',
        welcome_tagline: 'Ask about your solar system, order or warranty.',
      },
    },
  });
  console.log(`Created inbox "${WEBSITE_INBOX}" (#${website.id})`);
} else console.log(`Reusing inbox "${WEBSITE_INBOX}" (#${website.id})`);
await api(`${base}/inboxes/${website.id}`, {
  method: 'PATCH',
  body: { channel: { website_url: WEBSITE_URL, allowed_domains: ALLOWED_DOMAINS } },
});
console.log(`Website inbox: site ${WEBSITE_URL}, allowed domains set`);

// 2. WhatsApp API inbox (mirror of the WAHA conversations; no Agent Bot). Its own webhook URL is set in step 4.
let whatsapp = inboxes.find((inbox) => inbox.name === WHATSAPP_INBOX);
if (!whatsapp) {
  whatsapp = await api(`${base}/inboxes`, {
    method: 'POST',
    body: { name: WHATSAPP_INBOX, channel: { type: 'api', webhook_url: '' } },
  });
  console.log(`Created inbox "${WHATSAPP_INBOX}" (#${whatsapp.id})`);
} else console.log(`Reusing inbox "${WHATSAPP_INBOX}" (#${whatsapp.id})`);

// Re-read so the admin-only fields (website token, HMAC token, API inbox identifier) are present.
inboxes = list(await api(`${base}/inboxes`));
website = inboxes.find((inbox) => inbox.id === website.id);
whatsapp = inboxes.find((inbox) => inbox.id === whatsapp.id);
if (!website?.website_token || !website?.hmac_token) throw new Error('Website inbox token or HMAC token missing');
if (!whatsapp?.inbox_identifier) throw new Error('WhatsApp API inbox identifier missing');

// 3. Agent Bot -> local API, attached only to the Website inbox
let bot = list(await api(`${base}/agent_bots`)).find((item) => item.name === BOT_NAME);
if (!bot) {
  bot = await api(`${base}/agent_bots`, {
    method: 'POST',
    body: { name: BOT_NAME, description: 'Gemini RAG assistant (SolarCare API)', outgoing_url: WEBHOOK_URL },
  });
  console.log(`Created Agent Bot "${BOT_NAME}" (#${bot.id})`);
} else {
  if (bot.outgoing_url !== WEBHOOK_URL) await api(`${base}/agent_bots/${bot.id}`, { method: 'PATCH', body: { outgoing_url: WEBHOOK_URL } });
  console.log(`Reusing Agent Bot "${BOT_NAME}" (#${bot.id})`);
}
bot = await api(`${base}/agent_bots/${bot.id}`);
if (!bot.access_token || !bot.secret) throw new Error('Agent Bot access token or secret missing');
await api(`${base}/inboxes/${website.id}/set_agent_bot`, { method: 'POST', body: { agent_bot: bot.id } });
console.log(`Agent Bot attached to "${WEBSITE_INBOX}"`);

// 4. Webhook for the WhatsApp inbox only (human replies go back through n8n). Chatwoot 4.x account
// webhooks fire for EVERY inbox (their inbox_id does not filter), which would deliver each website
// message a second time beside the Agent Bot, so the API inbox's own signed webhook URL is used.
if (whatsapp.webhook_url !== WEBHOOK_URL) {
  await api(`${base}/inboxes/${whatsapp.id}`, { method: 'PATCH', body: { channel: { webhook_url: WEBHOOK_URL } } });
  console.log(`Set the webhook URL of "${WHATSAPP_INBOX}"`);
} else console.log(`Webhook URL of "${WHATSAPP_INBOX}" already set`);
for (const old of list(await api(`${base}/webhooks`)).filter((item) => item.url === WEBHOOK_URL)) {
  await api(`${base}/webhooks/${old.id}`, { method: 'DELETE' });
  console.log(`Removed account webhook #${old.id} (replaced by the inbox webhook)`);
}
whatsapp = list(await api(`${base}/inboxes`)).find((inbox) => inbox.id === whatsapp.id);
if (!whatsapp?.secret) throw new Error('WhatsApp inbox webhook secret missing');

// 5. Write the values (never printed)
writeEnv(SERVER_ENV, {
  CHATWOOT_URL,
  CHATWOOT_BOT_TOKEN: bot.access_token,
  CHATWOOT_IDENTITY_SECRET: website.hmac_token,
  CHATWOOT_WEBHOOK_SECRET: `${bot.secret},${whatsapp.secret}`,
  CHATWOOT_WEBHOOK_TOLERANCE_SECONDS: '300',
  CHATWOOT_ACCOUNT_ID: String(account.id),
  CHATWOOT_WHATSAPP_INBOX_ID: String(whatsapp.id),
  CHATWOOT_WHATSAPP_INBOX_IDENTIFIER: whatsapp.inbox_identifier,
});
writeEnv(CLIENT_ENV, {
  VITE_CHATWOOT_BASE_URL: CHATWOOT_URL,
  VITE_CHATWOOT_WEBSITE_TOKEN: website.website_token,
});
console.log(`Webhooks -> ${WEBHOOK_URL}`);
console.log('server/.env: CHATWOOT_* values written. client/.env: VITE_CHATWOOT_* values written.');
console.log('Restart the API and the Vite dev server so they read the new values.');
