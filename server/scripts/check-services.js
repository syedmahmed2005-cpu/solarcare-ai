// Service connection check (npm run check in server/): tests MongoDB, Cloudinary, Brevo
// and Gemini one by one and prints PASS/FAIL. Secret values are never printed.
// Note: it sends one real test email to BREVO_TEST_RECIPIENT (or BREVO_SENDER_EMAIL when unset).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { applyDnsFallback } from '../src/config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });

const env = process.env;
const TIMEOUT_MS = 20000;
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

// Collect every secret-looking value so it can be masked in any output.
const secretValues = [
  'MONGODB_URI', 'JWT_SECRET', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET',
  'BREVO_API_KEY', 'GEMINI_API_KEY', 'WAHA_API_KEY', 'INTERNAL_API_KEY',
  'CHATWOOT_BOT_TOKEN', 'CHATWOOT_IDENTITY_SECRET', 'CHATWOOT_WEBHOOK_SECRET',
]
  .map((k) => env[k])
  .filter((v) => v && v.length >= 4);

// Also mask the password inside the MongoDB URI on its own.
const mongoPassword = (env.MONGODB_URI || '').match(/^mongodb(?:\+srv)?:\/\/[^:]+:([^@]+)@/)?.[1];
if (mongoPassword) secretValues.push(mongoPassword, decodeURIComponent(mongoPassword));

// Replaces every secret value in a text with ***.
function redact(text) {
  let out = String(text);
  for (const secret of secretValues) out = out.split(secret).join('***');
  return out;
}

// Prints one PASS/FAIL line (secrets removed).
function line(status, service, detail) {
  console.log(redact(`${status.padEnd(4)}  ${service.padEnd(10)} ${detail}`));
}

// Stops a check when one of its variables is missing.
function requireVars(names) {
  const missing = names.filter((n) => !env[n] || !env[n].trim());
  if (missing.length) throw new Error(`missing in server/.env: ${missing.join(', ')}`);
}

// Fails a promise that takes longer than TIMEOUT_MS.
function withTimeout(promise, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${TIMEOUT_MS / 1000}s`)), TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Small fetch helper that returns parsed JSON or throws with the API's own error message.
async function fetchJson(url, options = {}) {
  const res = await withTimeout(fetch(url, options), url.split('?')[0]);
  const body = await res.text();
  let data;
  try { data = body ? JSON.parse(body) : {}; } catch { data = { raw: body }; }
  if (!res.ok) {
    const msg = data?.error?.message || data?.message || data?.raw || res.statusText;
    const err = new Error(`HTTP ${res.status}: ${String(msg).slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---------- MongoDB ----------
async function checkMongo() {
  requireVars(['MONGODB_URI']);
  const dnsNote = applyDnsFallback();
  if (dnsNote) console.log(`      MongoDB    note: ${dnsNote}`);
  try {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
    await mongoose.connection.db.admin().ping();
    const dbName = mongoose.connection.db.databaseName;
    const note = dbName === 'test' ? ' (no database name in the URI, so the default "test" is used)' : '';
    return `connected and ping ok, database "${dbName}"${note}`;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

// ---------- Cloudinary ----------
async function checkCloudinary() {
  requireVars(['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']);
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  try {
    const ping = await withTimeout(cloudinary.api.ping(), 'Cloudinary ping');
    const usage = await withTimeout(cloudinary.api.usage(), 'Cloudinary usage');
    return `ping "${ping.status}", cloud "${env.CLOUDINARY_CLOUD_NAME}", plan "${usage.plan}"`;
  } catch (err) {
    // The Cloudinary SDK rejects with { error: { message, http_code } } objects.
    const e = err?.error || err;
    throw new Error(`${e.http_code ? `HTTP ${e.http_code}: ` : ''}${e.message || JSON.stringify(e)}`);
  }
}

// ---------- Brevo ----------
async function checkBrevo() {
  requireVars(['BREVO_API_KEY', 'BREVO_SENDER_EMAIL']);
  // A no-reply sender has no inbox, so the test email can go to a separate test address.
  const testRecipient = env.BREVO_TEST_RECIPIENT || env.BREVO_SENDER_EMAIL;
  const data = await fetchJson('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': env.BREVO_API_KEY,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: env.BREVO_SENDER_NAME || 'SolarCare', email: env.BREVO_SENDER_EMAIL },
      to: [{ email: testRecipient }],
      subject: 'SolarCare test email',
      htmlContent: '<p>This is a connection test from the SolarCare AI service check.</p>',
    }),
  });
  return `test email accepted from ${env.BREVO_SENDER_EMAIL}, sent to ${testRecipient} (messageId ${data.messageId})`;
}

// ---------- Gemini ----------
const geminiHeaders = () => ({ 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' });

// Lists all Gemini models the API key can use.
async function listGeminiModels() {
  const models = [];
  let pageToken = '';
  do {
    const url = `${GEMINI_BASE}/models?pageSize=1000${pageToken ? `&pageToken=${pageToken}` : ''}`;
    const data = await fetchJson(url, { headers: geminiHeaders() });
    models.push(...(data.models || []));
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return models;
}

// Rank text models so cheap, free-tier friendly "flash" models are tried first.
function rankTextModels(models) {
  const skip = /(image|tts|audio|live|vision|thinking-exp|learnlm|aqa|robotics|computer-use|veo|imagen|native)/i;
  const candidates = models.filter(
    (m) => m.supportedGenerationMethods?.includes('generateContent') && !skip.test(m.name),
  );
  const score = (name) => {
    let s = 0;
    if (/gemini/.test(name)) s += 100;
    if (/flash-lite/.test(name)) s += 40;
    else if (/flash/.test(name)) s += 50;
    if (/pro/.test(name)) s -= 30;
    if (/preview|exp/.test(name)) s -= 20;
    if (/-\d{3}$|-\d{2}-\d{4}$/.test(name)) s -= 5; // pinned versions after the alias
    const version = parseFloat(name.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] || '0');
    return s + version;
  };
  return candidates.sort((a, b) => score(b.name) - score(a.name));
}

// Puts gemini-embedding models first.
function rankEmbeddingModels(models) {
  const candidates = models.filter((m) => m.supportedGenerationMethods?.includes('embedContent'));
  const score = (name) =>
    (/gemini-embedding/.test(name) ? 50 : 0) + (/text-embedding/.test(name) ? 30 : 0) - (/exp|preview/.test(name) ? 20 : 0);
  return candidates.sort((a, b) => score(b.name) - score(a.name));
}

// Tries models in order until one call works.
async function tryModels(models, call, maxTries = 6) {
  const failures = [];
  for (const m of models.slice(0, maxTries)) {
    try {
      const result = await call(m.name);
      return { name: m.name.replace('models/', ''), result, failures };
    } catch (err) {
      failures.push(`${m.name.replace('models/', '')} -> ${err.message.slice(0, 120)}`);
    }
  }
  return { name: null, failures };
}

// Lists models, then makes one tiny text call and one embedding call.
async function checkGemini() {
  requireVars(['GEMINI_API_KEY']);
  const models = await listGeminiModels();
  if (!models.length) throw new Error('model list is empty for this key');

  const text = await tryModels(rankTextModels(models), async (name) => {
    const data = await fetchJson(`${GEMINI_BASE}/${name}:generateContent`, {
      method: 'POST',
      headers: geminiHeaders(),
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Reply with exactly one word: OK' }] }],
        generationConfig: { maxOutputTokens: 200 },
      }),
    });
    const reply = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
    if (!data.candidates?.length) throw new Error('no candidates returned');
    return reply || '(empty reply)';
  });

  const embed = await tryModels(rankEmbeddingModels(models), async (name) => {
    const data = await fetchJson(`${GEMINI_BASE}/${name}:embedContent`, {
      method: 'POST',
      headers: geminiHeaders(),
      body: JSON.stringify({ model: name, content: { parts: [{ text: 'solar panel warranty' }] } }),
    });
    const dims = data.embedding?.values?.length;
    if (!dims) throw new Error('no embedding values returned');
    return dims;
  });

  const parts = [`${models.length} models listed`];
  const problems = [];
  if (text.name) parts.push(`text model "${text.name}" replied "${text.result.slice(0, 20)}"`);
  else problems.push(`no text model worked: ${text.failures.join(' | ')}`);
  if (embed.name) parts.push(`embedding model "${embed.name}" returned ${embed.result} dimensions`);
  else problems.push(`no embedding model worked: ${embed.failures.join(' | ')}`);

  if (problems.length) throw new Error(`${parts.join(', ')}; ${problems.join('; ')}`);
  return parts.join(', ');
}

// ---------- Runner ----------
const checks = [
  ['MongoDB', checkMongo],
  ['Cloudinary', checkCloudinary],
  ['Brevo', checkBrevo],
  ['Gemini', checkGemini],
];

console.log('SolarCare service check\n');
let failed = 0;
for (const [name, fn] of checks) {
  try {
    line('PASS', name, await fn());
  } catch (err) {
    failed += 1;
    line('FAIL', name, err?.message || String(err));
  }
}
console.log(`\n${checks.length - failed}/${checks.length} services passed.`);
process.exit(failed ? 1 : 0);
