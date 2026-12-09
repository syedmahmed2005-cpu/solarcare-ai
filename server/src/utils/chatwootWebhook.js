// Authenticates Chatwoot webhook deliveries. Self-hosted Chatwoot 4.x signs the exact
// bytes as HMAC-SHA256("<unix timestamp>.<raw body>"). A constant-time shared-secret
// header is retained for manual connectivity tests and older Agent Bot installations.
// `secret` may be one string or a list (the Agent Bot and the account webhook each have their own).
import crypto from 'node:crypto';

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyChatwootWebhook({
  rawBody,
  headers = {},
  query = {},
  secret,
  toleranceSeconds = 300,
  now = Date.now(),
}) {
  const secrets = (Array.isArray(secret) ? secret : [secret]).filter(Boolean);
  if (!secrets.length) return { ok: false, reason: 'not_configured' };

  const signatureHeader = headers['x-chatwoot-signature'];
  const timestampHeader = headers['x-chatwoot-timestamp'];
  if (signatureHeader || timestampHeader) {
    if (!signatureHeader || !timestampHeader || !rawBody) return { ok: false, reason: 'incomplete_signature' };

    const timestamp = Number(timestampHeader);
    if (!Number.isFinite(timestamp)) return { ok: false, reason: 'invalid_timestamp' };
    const ageSeconds = Math.abs(Math.floor(now / 1000) - timestamp);
    if (ageSeconds > toleranceSeconds) return { ok: false, reason: 'expired_signature' };

    const signedPayload = Buffer.concat([
      Buffer.from(`${timestampHeader}.`),
      Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody),
    ]);
    const matches = secrets.some((value) => constantTimeEqual(
      signatureHeader,
      `sha256=${crypto.createHmac('sha256', value).update(signedPayload).digest('hex')}`,
    ));
    return matches
      ? { ok: true, method: 'signature' }
      : { ok: false, reason: 'invalid_signature' };
  }

  // Useful for a manual curl test and for Chatwoot versions that do not sign Agent Bot
  // callbacks. Prefer the header; query-string secrets can appear in proxy access logs.
  const provided = headers['x-chatwoot-webhook-secret'] || headers['x-chatwoot-secret'] || query.secret;
  return secrets.some((value) => constantTimeEqual(provided, value))
    ? { ok: true, method: provided === query.secret ? 'query_secret' : 'header_secret' }
    : { ok: false, reason: 'missing_or_invalid_secret' };
}
