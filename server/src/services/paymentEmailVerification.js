// Read-only Gmail matcher for Meezan credit alerts. It never marks messages as read and
// returns a safe outcome instead of blocking a customer's payment-proof submission.
import crypto from 'node:crypto';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { config } from '../config/env.js';

const PKR_AMOUNT = /(?:\bPKR\b|\bRs\.?|\bRupees?)\s*[:\-]?\s*([0-9][0-9,]*(?:\.\d{1,2})?)/gi;
const CREDIT_WORDS = /\b(credit(?:ed)?|received|deposit(?:ed)?|funds received|amount received)\b/i;
const DEBIT_WORDS = /\b(debit(?:ed)?|withdraw(?:n|al)?|purchase|cash withdrawal)\b/i;

const normalizeReference = (value) => String(value || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
const money = (value) => Math.round(Number(value) * 100);

// True when this server may read the payment Gmail: ENABLE_PAYMENT_EMAIL_CHECK=true and the
// Gmail address, app password and Meezan sender are set. Otherwise proofs go to the admin queue.
function configured() {
  const { enabled, user, appPassword, meezanFrom } = config.paymentEmail;
  return Boolean(enabled && user && appPassword && meezanFrom);
}

function extractAmounts(text) {
  const amounts = new Set();
  for (const match of String(text || '').matchAll(PKR_AMOUNT)) {
    const value = Number(match[1].replace(/,/g, ''));
    if (Number.isFinite(value) && value > 0) amounts.add(money(value));
  }
  return amounts;
}

function fingerprint(message) {
  const stableId = message.messageId || `${message.uid}:${message.receivedAt?.toISOString()}:${message.subject}`;
  return crypto.createHash('sha256').update(stableId).digest('hex');
}

// Finds one unique recent Meezan credit email whose PKR amount equals the submitted amount.
export async function matchMeezanPaymentEmail({ amount, reference }) {
  const checkedAt = new Date();
  if (!configured()) return { outcome: 'not_configured', checkedAt };

  const cutoff = new Date(checkedAt.getTime() - config.paymentEmail.lookbackMinutes * 60_000);
  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: { user: config.paymentEmail.user, pass: config.paymentEmail.appPassword.replace(/\s/g, '') },
    logger: false,
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 12_000,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    let messages;
    try {
      // Some Meezan alerts have a blank subject or use a different envelope/display
      // sender. Fetch only the short lookback window, then validate the parsed sender.
      const uids = await client.search({ since: cutoff }, { uid: true });
      const recentUids = uids.slice(-100);
      messages = recentUids.length
        ? await client.fetchAll(recentUids, { uid: true, envelope: true, internalDate: true, source: true }, { uid: true })
        : [];
    } finally {
      lock.release();
    }

    const target = money(amount);
    const candidates = [];
    for (const message of messages) {
      const parsed = await simpleParser(message.source, { skipHtmlToText: false, skipTextToHtml: true });
      const receivedAt = message.internalDate || message.envelope?.date || parsed.date;
      if (!receivedAt || new Date(receivedAt) < cutoff) continue;

      const fromEntries = parsed.from?.value || [];
      const configuredSender = config.paymentEmail.meezanFrom.toLowerCase();
      const isMeezan = fromEntries.some((entry) => {
        const address = String(entry.address || '').toLowerCase();
        const name = String(entry.name || '').toLowerCase();
        return address === configuredSender || address.includes('meezan') || name.includes('meezan');
      });
      if (!isMeezan) continue;
      const subject = parsed.subject || message.envelope?.subject || '';
      const content = `${subject}\n${parsed.text || ''}`;
      if (!CREDIT_WORDS.test(content) || DEBIT_WORDS.test(content)) continue;
      if (!extractAmounts(content).has(target)) continue;

      candidates.push({
        uid: message.uid,
        messageId: parsed.messageId,
        subject,
        content,
        receivedAt: new Date(receivedAt),
      });
    }

    let matches = candidates;
    const normalizedReference = normalizeReference(reference);
    if (matches.length > 1 && normalizedReference) {
      const referenceMatches = matches.filter((item) => normalizeReference(item.content).includes(normalizedReference));
      if (referenceMatches.length === 1) matches = referenceMatches;
    }
    if (matches.length !== 1) return { outcome: matches.length ? 'ambiguous' : 'no_match', checkedAt };

    const match = matches[0];
    return {
      outcome: 'matched',
      checkedAt,
      matchedEmailAt: match.receivedAt,
      emailFingerprint: fingerprint(match),
    };
  } catch (error) {
    console.error('[payment-email] Gmail check failed:', error.message);
    return { outcome: 'unavailable', checkedAt };
  } finally {
    if (client.usable) await client.logout().catch(() => undefined);
  }
}
