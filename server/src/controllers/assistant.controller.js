// Customer Assistant controller: portal RAG chat endpoints, Chatwoot HMAC identity helper,
// and the Chatwoot Agent Bot webhook adapter delegating to services/assistant.js.
import ChatSession from '../models/ChatSession.js';
import Order from '../models/Order.js';
import { config } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { runInBackground } from '../utils/helpers.js';
import { createTicketFromBot } from '../services/tickets.js';
import { verifyChatwootWebhook } from '../utils/chatwootWebhook.js';
import { processChatwootWhatsAppWebhook } from '../services/chatwootWhatsapp.js';
import {
  MAX_CHAT_MESSAGES,
  HUMAN_PATTERN,
  buildAssistantContext,
  chatwootIdentityFor,
  generateAssistantReply,
  processChatwootWebhook,
} from '../services/assistant.js';

// Finds a customer-owned web chat session.
async function findSession(customerId, sessionId) {
  if (!sessionId) return null;
  const session = await ChatSession.findOne({ _id: sessionId, customer: customerId, channel: 'web' });
  if (!session) throw ApiError.notFound('Conversation not found');
  return session;
}

// Keeps chat documents bounded while preserving the newest conversation context.
function trimMessages(session) {
  if (session.messages.length > MAX_CHAT_MESSAGES) session.messages = session.messages.slice(-MAX_CHAT_MESSAGES);
}

// GET /api/customer/assistant — latest conversation and the customer's selectable orders.
export async function getAssistant(req, res) {
  const [session, { orders }] = await Promise.all([
    ChatSession.findOne({ customer: req.user._id, channel: 'web' }).sort({ lastMessageAt: -1 }).lean(),
    buildAssistantContext(req.user),
  ]);
  res.json({
    success: true,
    session: session ? { ...session, messages: session.messages.slice(-MAX_CHAT_MESSAGES) } : null,
    orders,
  });
}

// GET /api/customer/assistant/chatwoot-identity — signed identity for the Chatwoot website widget.
export function getChatwootIdentity(req, res) {
  res.json({
    success: true,
    enabled: Boolean(config.chatwoot.url),
    identity: chatwootIdentityFor(req.user),
  });
}

// POST /api/customer/assistant/sessions — starts a clean conversation without deleting history.
export async function startAssistantSession(req, res) {
  const greeting = req.user.role === 'admin'
    ? 'Assalam-o-Alaikum! Ask for a dated operations summary, appointments, payment backlog, tickets or low-stock inventory.'
    : req.user.role === 'technician'
      ? 'Assalam-o-Alaikum! Ask about your assigned appointments, today’s schedule, upcoming work or overdue jobs.'
      : 'Assalam-o-Alaikum! I can help with SolarCare packages, your orders, payments, warranties, maintenance and safe troubleshooting. How can I help?';
  const session = await ChatSession.create({
    customer: req.user._id,
    channel: 'web',
    messages: [{ role: 'bot', text: greeting }],
  });
  res.status(201).json({ success: true, session });
}

// POST /api/customer/assistant/messages — answers one message and saves both sides.
export async function sendAssistantMessage(req, res) {
  let session = await findSession(req.user._id, req.body.sessionId);
  if (!session) session = await ChatSession.create({ customer: req.user._id, channel: 'web', messages: [] });

  const question = req.body.message;
  const history = session.messages.slice(-10).map((m) => ({ role: m.role, text: m.text }));
  const { answer, sources, knownOrder, storedQuestion } = await generateAssistantReply({
    user: req.user,
    question,
    history,
  });

  session.messages.push({ role: 'user', text: storedQuestion }, { role: 'bot', text: answer.answer, sources });
  session.lastMessageAt = new Date();
  session.pendingEscalation = req.user.role === 'customer' && answer.escalationNeeded && !answer.outOfScope
    ? {
        category: answer.category,
        description: answer.escalationDescription || question,
        attemptedSteps: answer.attemptedSteps,
        reason: answer.escalationReason || 'The customer requested support.',
        needsTechnician: answer.needsTechnician || answer.safetyRelated,
        safetyRelated: answer.safetyRelated,
        wantsHuman: HUMAN_PATTERN.test(question),
        relatedOrderCode: knownOrder?.orderCode || '',
      }
    : undefined;
  trimMessages(session);
  await session.save();

  res.status(201).json({
    success: true,
    sessionId: session._id,
    message: session.messages.at(-1),
    escalation: session.pendingEscalation || null,
    suggestedQuestions: answer.suggestedQuestions,
  });
}

// POST /api/customer/assistant/escalate — creates a ticket only after the customer confirms.
export async function escalateAssistant(req, res) {
  const session = await findSession(req.user._id, req.body.sessionId);
  if (!session?.pendingEscalation?.description) throw ApiError.conflict('There is no pending support handoff in this conversation');
  const order = await Order.findOne({ _id: req.body.orderId, customer: req.user._id }).select('_id orderId');
  if (!order) throw ApiError.badRequest('Choose one of your orders', [{ field: 'orderId', message: 'Choose one of your orders' }]);

  const pending = session.pendingEscalation;
  const { ticket, duplicate } = await createTicketFromBot({
    customerId: req.user._id,
    orderId: order._id,
    category: pending.category || 'other',
    description: pending.description,
    attemptedSteps: pending.attemptedSteps || [],
    escalationReason: pending.reason,
    channel: 'bot',
    needsTechnician: Boolean(pending.needsTechnician),
    safetyReported: Boolean(pending.safetyRelated),
    handoff: Boolean(pending.wantsHuman),
  });
  session.escalated = true;
  session.escalationReason = pending.reason;
  session.ticket = ticket._id;
  session.pendingEscalation = undefined;
  session.messages.push({ role: 'system', text: `${duplicate ? 'Your report was added to' : 'Support ticket created:'} ${ticket.ticketId}.` });
  session.lastMessageAt = new Date();
  trimMessages(session);
  await session.save();
  res.status(duplicate ? 200 : 201).json({ success: true, duplicate, ticket: { id: ticket._id, ticketId: ticket.ticketId }, message: session.messages.at(-1) });
}

// POST /api/webhooks/chatwoot — receives Chatwoot Agent Bot events and responds asynchronously.
export function chatwootWebhook(req, res) {
  const verification = verifyChatwootWebhook({
    rawBody: req.rawBody,
    headers: req.headers,
    query: req.query,
    secret: config.chatwoot.webhookSecrets,
    toleranceSeconds: config.chatwoot.webhookToleranceSeconds,
  });
  if (!verification.ok) throw ApiError.unauthorized('Invalid Chatwoot webhook signature');
  runInBackground(processChatwootWebhook(req.body), 'chatwoot agent bot');
  runInBackground(processChatwootWhatsAppWebhook(req.body), 'chatwoot WhatsApp bridge');
  res.json({ success: true });
}
