// Loads server/.env once and exposes a config object to the whole API.
// Stops with a clear message when a required variable is missing.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const env = process.env;

// Variables the API cannot start without.
const REQUIRED = ['MONGODB_URI', 'JWT_SECRET', 'CLIENT_URL'];
const missing = REQUIRED.filter((k) => !env[k] || !env[k].trim());
if (missing.length) {
  console.error(`Missing required variables in server/.env: ${missing.join(', ')}`);
  process.exit(1);
}

// CLIENT_URL may hold several origins separated by commas (e.g. https://solarcares.tech,https://www.solarcares.tech).
// All of them may call the API (CORS); the first one is used in email, WhatsApp and portal links.
const clientUrls = env.CLIENT_URL.split(',').map((u) => u.trim().replace(/\/$/, '')).filter(Boolean);
if (env.NODE_ENV === 'production' && clientUrls.some((u) => /localhost|127\.0\.0\.1/.test(u))) {
  console.warn('[config] CLIENT_URL contains a localhost address in production: links in emails will not work for customers.');
}

export const config = {
  nodeEnv: env.NODE_ENV || 'development',
  isProd: env.NODE_ENV === 'production',
  port: Number(env.PORT) || 5000,
  mongoUri: env.MONGODB_URI,
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: '7d',
  googleClientId: env.GOOGLE_CLIENT_ID?.trim(),
  clientUrls,
  clientUrl: clientUrls[0],
  cloudinary: {
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    apiSecret: env.CLOUDINARY_API_SECRET,
  },
  brevo: {
    apiKey: env.BREVO_API_KEY,
    senderEmail: env.BREVO_SENDER_EMAIL,
    senderName: env.BREVO_SENDER_NAME || 'SolarCare',
  },
  // Where admin alerts go when the adminNotificationEmail setting is not saved yet (never the no-reply sender).
  adminEmail: env.ADMIN_EMAIL?.trim() || '',
  paymentEmail: {
    // The Gmail check runs only where ENABLE_PAYMENT_EMAIL_CHECK=true (Railway), never on the laptops
    // that share the same database, so one bank alert is never read by two servers.
    enabled: env.ENABLE_PAYMENT_EMAIL_CHECK === 'true',
    user: env.GMAIL_IMAP_USER?.trim(),
    appPassword: env.GMAIL_APP_PASSWORD,
    meezanFrom: env.MEEZAN_EMAIL_FROM?.trim(),
    lookbackMinutes: Math.max(1, Math.min(Number(env.PAYMENT_EMAIL_LOOKBACK_MINUTES) || 30, 120)),
  },
  gemini: {
    apiKey: env.GEMINI_API_KEY,
    chatModel: 'gemini-3.6-flash',
    embeddingModel: 'gemini-embedding-001',
  },
  chatwoot: {
    url: env.CHATWOOT_URL?.trim().replace(/\/$/, ''),
    botToken: env.CHATWOOT_BOT_TOKEN?.trim(),
    identitySecret: env.CHATWOOT_IDENTITY_SECRET?.trim(),
    // Comma-separated: Chatwoot 4.x gives the Agent Bot and the account webhook different secrets.
    webhookSecrets: (env.CHATWOOT_WEBHOOK_SECRET || '').split(',').map((value) => value.trim()).filter(Boolean),
    webhookToleranceSeconds: Math.max(30, Math.min(Number(env.CHATWOOT_WEBHOOK_TOLERANCE_SECONDS) || 300, 900)),
    accountId: env.CHATWOOT_ACCOUNT_ID?.trim(),
    whatsappInboxId: env.CHATWOOT_WHATSAPP_INBOX_ID?.trim(),
    whatsappInboxIdentifier: env.CHATWOOT_WHATSAPP_INBOX_IDENTIFIER?.trim(),
    whatsappAccessToken: env.CHATWOOT_WHATSAPP_ACCESS_TOKEN?.trim(),
  },
  waha: {
    url: env.WAHA_URL,
    apiKey: env.WAHA_API_KEY,
    session: env.WAHA_SESSION || 'default',
  },
  n8nWebhookBase: env.N8N_WEBHOOK_BASE,
  // WhatsApp safety limits checked by /api/internal/whatsapp/can-send (n8n sends, not the backend). An empty allowlist means no restriction.
  whatsapp: {
    allowlist: (env.WHATSAPP_ALLOWLIST || '').split(',').map((n) => n.trim()).filter(Boolean),
    dailyCap: Math.max(1, Number(env.WHATSAPP_DAILY_CAP) || 50),
  },
  internalApiKey: env.INTERNAL_API_KEY,
  supportWhatsapp: env.SUPPORT_WHATSAPP,
  adminWhatsapp: env.ADMIN_WHATSAPP,
};
