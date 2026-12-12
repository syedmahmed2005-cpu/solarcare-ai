// Mirrors the WAHA/n8n WhatsApp conversation into a Chatwoot API inbox. Chatwoot is the
// support workspace only: every real WhatsApp send still goes through n8n -> Send WhatsApp -> WAHA.
import { config } from '../config/env.js';
import ChatSession from '../models/ChatSession.js';

const TIMEOUT_MS = 10000;
const MIRROR_ORIGIN = 'solarcare_whatsapp_bot';

const enabled = () => Boolean(
  config.chatwoot.url
  && config.chatwoot.accountId
  && config.chatwoot.whatsappInboxId
  && config.chatwoot.whatsappInboxIdentifier
  && config.chatwoot.whatsappAccessToken,
);

async function request(pathname, { method = 'GET', body, token = false, allow = [] } = {}) {
  const res = await fetch(`${config.chatwoot.url}${pathname}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      // Hyphenated: reverse proxies (Caddy on the server) drop header names with underscores.
      ...(token ? { 'api-access-token': config.chatwoot.whatsappAccessToken } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok && !allow.includes(res.status)) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Chatwoot HTTP ${res.status}: ${detail.slice(0, 240)}`);
  }
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

const publicBase = () => `/public/api/v1/inboxes/${encodeURIComponent(config.chatwoot.whatsappInboxIdentifier)}`;
const accountBase = () => `/api/v1/accounts/${encodeURIComponent(config.chatwoot.accountId)}`;

function sourceFromContact(contact) {
  const inboxId = String(config.chatwoot.whatsappInboxId);
  return (contact?.contact_inboxes || []).find((item) => String(item.inbox?.id || item.inbox_id) === inboxId)?.source_id || '';
}

async function findExistingContact(identifier, phone) {
  const query = encodeURIComponent(identifier || phone);
  const { data } = await request(`${accountBase()}/contacts/search?q=${query}`, { token: true });
  const contacts = Array.isArray(data?.payload) ? data.payload : Array.isArray(data) ? data : [];
  const match = contacts.find((contact) => contact.identifier === identifier)
    || contacts.find((contact) => String(contact.phone_number || '').replace(/\D/g, '') === phone);
  return sourceFromContact(match);
}

async function ensureContact(session, user) {
  if (session.externalContactId) return session.externalContactId;
  const identifier = `whatsapp:${session.phone}`;
  let sourceId = await findExistingContact(identifier, session.phone);
  if (!sourceId) {
    const result = await request(`${publicBase()}/contacts`, {
      method: 'POST',
      body: {
        identifier,
        name: user?.name || `WhatsApp +${session.phone}`,
        email: user?.email || undefined,
        phone_number: `+${session.phone}`,
        custom_attributes: { solarcare_channel: 'whatsapp' },
      },
      allow: [422],
    });
    sourceId = result.data?.source_id || result.data?.contact_inbox?.source_id || '';
    if (!sourceId && result.status === 422) sourceId = await findExistingContact(identifier, session.phone);
  }
  if (!sourceId) throw new Error('Chatwoot did not return a contact source id');
  session.externalContactId = String(sourceId);
  return session.externalContactId;
}

async function ensureConversation(session, sourceId) {
  if (session.externalConversationId) return session.externalConversationId;
  const { data } = await request(`${publicBase()}/contacts/${encodeURIComponent(sourceId)}/conversations`, {
    method: 'POST',
    body: { custom_attributes: { solarcare_channel: 'whatsapp', solarcare_phone: session.phone } },
  });
  const conversationId = data?.id || data?.conversation_id || data?.conversation?.id;
  if (!conversationId) throw new Error('Chatwoot did not return a conversation id');
  session.externalConversationId = String(conversationId);
  return session.externalConversationId;
}

async function createIncoming(sourceId, conversationId, content, messageId) {
  await request(`${publicBase()}/contacts/${encodeURIComponent(sourceId)}/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: 'POST',
    body: { content, echo_id: messageId },
  });
}

async function createBotMirror(conversationId, content) {
  await request(`${accountBase()}/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: 'POST',
    token: true,
    body: {
      content,
      message_type: 'outgoing',
      private: false,
      content_attributes: { solarcare_origin: MIRROR_ORIGIN },
    },
  });
}

// Called after the normal WhatsApp response is saved. A Chatwoot failure never blocks WAHA.
export async function mirrorWhatsAppExchange({ sessionId, messageId, incomingText, replyTexts, user }) {
  if (!enabled()) return false;
  const session = await ChatSession.findOne({ _id: sessionId, channel: 'whatsapp' });
  if (!session) return false;
  const sourceId = await ensureContact(session, user);
  const conversationId = await ensureConversation(session, sourceId);
  await session.save();
  await createIncoming(sourceId, conversationId, incomingText, messageId);
  for (const reply of replyTexts) await createBotMirror(conversationId, reply);
  return true;
}

export function isHumanWhatsAppReply(payload) {
  if (!enabled()) return false;
  if (payload?.event !== 'message_created' || payload.message_type !== 'outgoing' || payload.private) return false;
  const inboxId = payload.conversation?.inbox_id || payload.inbox?.id || payload.conversation?.meta?.channel?.id;
  if (String(inboxId || '') !== String(config.chatwoot.whatsappInboxId)) return false;
  if (payload.content_attributes?.solarcare_origin === MIRROR_ORIGIN) return false;
  if (payload.sender?.type === 'agent_bot') return false;
  return Boolean(payload.id && payload.conversation?.id && String(payload.content || '').trim());
}

async function sendThroughN8n({ to, text, messageId, conversationId }) {
  if (!config.n8nWebhookBase) throw new Error('N8N_WEBHOOK_BASE is not configured');
  const res = await fetch(`${config.n8nWebhookBase.replace(/\/$/, '')}/chatwoot-whatsapp-outbound`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Internal-Key': config.internalApiKey || '' },
    body: JSON.stringify({
      to,
      text,
      messageId,
      conversationId,
      event: 'chatwoot_human_reply',
      sourceWorkflow: 'Chatwoot WhatsApp Inbox',
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`n8n answered HTTP ${res.status}`);
}

// Handles only human outgoing messages from the WhatsApp API inbox. The website Agent Bot
// handler ignores these, and mirrored bot replies carry MIRROR_ORIGIN so they cannot echo.
export async function processChatwootWhatsAppWebhook(payload) {
  if (!isHumanWhatsAppReply(payload)) return false;
  const conversationId = String(payload.conversation.id);
  const messageId = String(payload.id);
  const session = await ChatSession.findOneAndUpdate(
    {
      channel: 'whatsapp',
      externalConversationId: conversationId,
      'recentOutbound.id': { $ne: messageId },
    },
    { $push: { recentOutbound: { $each: [{ id: messageId, at: new Date(), handled: 'chatwoot_human' }], $slice: -100 } } },
    { new: true },
  );
  if (!session) return false;
  const text = String(payload.content).trim().slice(0, 4096);
  try {
    await sendThroughN8n({ to: session.phone, text, messageId, conversationId });
  } catch (err) {
    // Release the idempotency claim so Chatwoot's webhook retry can try n8n again.
    await ChatSession.updateOne({ _id: session._id }, { $pull: { recentOutbound: { id: messageId } } });
    throw err;
  }
  session.messages.push({ role: 'agent', text });
  session.lastMessageAt = new Date();
  if (session.messages.length > 60) session.messages = session.messages.slice(-60);
  await session.save();
  return true;
}
