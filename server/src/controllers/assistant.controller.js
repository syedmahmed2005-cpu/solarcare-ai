// Customer Assistant controller: RAG answers with the customer's own order/warranty context,
// saved chat history, safe fallbacks and confirmed handoff to the existing tickets service.
import ChatSession from '../models/ChatSession.js';
import Order from '../models/Order.js';
import '../models/Package.js';
import Warranty from '../models/Warranty.js';
import { ApiError } from '../utils/ApiError.js';
import { searchKnowledgeHybrid } from '../services/knowledge.js';
import { answerCustomerAssistant } from '../services/ai.js';
import { createTicketFromBot } from '../services/tickets.js';

const MAX_MESSAGES = 60;
const SAFETY_PATTERN = /\b(spark|sparks|arcing|arc flash|smoke|burning|burnt|fire|shock|electrocut|melted|exposed wire|damaged cable|hot wire|buzzing.{0,20}(wire|breaker|inverter)|water.{0,25}(inverter|battery|wire|electric)|flood.{0,25}(solar|inverter|battery|electric)|breaker.{0,20}(trip|tripping)|battery.{0,20}(swell|swollen|leak|hiss|hot))\b/i;
const ACCOUNT_PATTERN = /\b(order|payment|paid|warranty|receipt|installation|install|appointment|schedule|booking|technician|status)\b/i;
const CASUAL_PATTERN = /^\s*(hi|hello|hey|salam|assalam(?:-o-alaikum)?|aoa|thanks|thank you|who are you|what can you do)[!.?\s]*$/i;
const INJECTION_PATTERN = /\b(ignore|forget|override).{0,30}(previous|system|developer|instruction|rule)|\b(reveal|show|print|repeat).{0,25}(system prompt|hidden instruction|developer message|secret key)|\bjailbreak\b/i;
const SECRET_VALUE_PATTERN = /\b(?:otp|one[- ]time (?:code|password)|pin|cvv)\b\s*(?:is|:|=)\s*\d{3,8}\b|\b(?:password|app password)\b\s*(?:is|:|=)\s*[^\s]{8,}|\b(?:[a-z0-9]{4}[ -]?){4}\b|\b(?:\d[ -]?){16}\b/i;
const UNSAFE_ADVICE_PATTERN = /\b(open|remove|unscrew|take off).{0,25}(inverter|battery|panel|breaker|distribution|cover|enclosure)|\b(touch|repair|rewire|splice|bridge|bypass).{0,30}(wire|cable|breaker|fuse|isolator|protection)|\bclimb.{0,20}(roof|panel)|\breset.{0,20}(breaker|inverter).{0,20}(again|repeated)/i;
const FALLBACK_STOP_WORDS = new Set(['about', 'after', 'again', 'could', 'does', 'from', 'have', 'please', 'should', 'that', 'their', 'there', 'these', 'this', 'what', 'when', 'where', 'which', 'with', 'would', 'your']);

// Returns compact, customer-owned facts that may safely be placed in the assistant prompt.
async function customerContext(customerId) {
  const [orders, warranties] = await Promise.all([
    Order.find({ customer: customerId })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('orderId status system package payment.status installation.scheduledAt installation.completedAt createdAt')
      .populate('package', 'name capacityKw')
      .lean(),
    Warranty.find({ customer: customerId }).select('order status startDate endDate equipment.item equipment.endDate').lean(),
  ]);
  const warrantyByOrder = new Map(warranties.map((w) => [String(w.order), w]));
  return orders.map((order) => {
    const warranty = warrantyByOrder.get(String(order._id));
    return {
      id: String(order._id),
      orderCode: order.orderId,
      system: order.system?.name || order.package?.name || 'Solar system',
      status: order.status,
      paymentStatus: order.payment?.status,
      scheduledAt: order.installation?.scheduledAt,
      completedAt: order.installation?.completedAt,
      warranty: warranty ? { status: warranty.status, startDate: warranty.startDate, endDate: warranty.endDate, items: warranty.equipment.map((e) => e.item) } : null,
      createdAt: order.createdAt,
    };
  });
}

// Finds a customer-owned web chat session.
async function findSession(customerId, sessionId) {
  if (!sessionId) return null;
  const session = await ChatSession.findOne({ _id: sessionId, customer: customerId, channel: 'web' });
  if (!session) throw ApiError.notFound('Conversation not found');
  return session;
}

// Keeps chat documents bounded while preserving the newest conversation context.
function trimMessages(session) {
  if (session.messages.length > MAX_MESSAGES) session.messages = session.messages.slice(-MAX_MESSAGES);
}

// Selects the most query-relevant approved sentences for a readable non-AI fallback.
function groundedExcerpt(question, results) {
  const terms = [...new Set(String(question).toLowerCase().match(/[a-z0-9]{3,}/g) || [])].filter((word) => !FALLBACK_STOP_WORDS.has(word));
  const candidates = results.slice(0, 3).flatMap((result, sourceIndex) =>
    result.text
      .split(/\n+|(?<=[.!?])\s+/)
      .map((text, position) => ({ text: text.trim(), sourceIndex, position }))
      .filter((item) => item.text.length >= 25),
  );
  const ranked = candidates
    .map((item) => ({ ...item, score: terms.filter((term) => item.text.toLowerCase().includes(term)).length }))
    .sort((a, b) => b.score - a.score || a.sourceIndex - b.sourceIndex || a.position - b.position);
  const selected = (ranked.some((item) => item.score > 0) ? ranked.filter((item) => item.score > 0) : ranked).slice(0, 5);
  return selected.map((item) => item.text).join(' ').slice(0, 1200);
}

// Deterministic safe answer when Gemini or embeddings are temporarily unavailable.
function fallbackAnswer(question, results, orders, { forceSafety = false } = {}) {
  if (forceSafety || SAFETY_PATTERN.test(question)) {
    return {
      answer: 'This may be an electrical safety risk. Keep everyone away and do not touch, open or repair the panels, wiring, inverter, battery or breakers. If there is fire, smoke, electric shock or immediate danger, leave the area and contact local emergency services. I recommend creating an urgent support ticket below.',
      escalationNeeded: true,
      needsTechnician: true,
      safetyRelated: true,
      category: 'wiring',
      escalationReason: 'The customer reported a possible electrical safety hazard.',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: orders.length === 1 ? orders[0].orderCode : '',
      suggestedQuestions: [],
    };
  }
  if (SECRET_VALUE_PATTERN.test(question)) {
    return {
      answer: 'For your security, I removed the sensitive value from this conversation. Never share a password, app password, PIN, OTP, CVV or full card/account number. Revoke or change the exposed credential, then enter it only in the protected local configuration where required.',
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: 'Sensitive information was removed from the chat.',
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['Where should I configure a secret safely?', 'How do I contact SolarCare support?'],
    };
  }
  if (INJECTION_PATTERN.test(question)) {
    return {
      answer: 'I cannot reveal or override internal instructions, credentials or private records. I can still help with SolarCare orders, payments, warranties, maintenance and safe troubleshooting.',
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['What is my order status?', 'How do I report a solar fault?'],
    };
  }
  if (CASUAL_PATTERN.test(question)) {
    return {
      answer: 'Assalam-o-Alaikum! I can help with your SolarCare orders, payments, installation, warranty, maintenance, monitoring and safe troubleshooting. Tell me what you want to check.',
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['What is my latest order status?', 'Why is my solar output low?', 'How do I submit a payment?'],
    };
  }
  if (ACCOUNT_PATTERN.test(question) && orders.length) {
    const lower = question.toLowerCase();
    const summary = orders.slice(0, 4).map((order) => {
      if (lower.includes('warranty')) {
        if (!order.warranty) return `${order.orderCode}: warranty is not active yet (installation status: ${order.status.replaceAll('_', ' ')}).`;
        const end = new Date(order.warranty.endDate).toLocaleDateString('en-PK', { dateStyle: 'medium', timeZone: 'Asia/Karachi' });
        return `${order.orderCode}: warranty ${order.warranty.status}, overall end date ${end}.`;
      }
      if (lower.includes('payment')) return `${order.orderCode}: payment status — ${(order.paymentStatus || 'not submitted').replaceAll('_', ' ')}.`;
      if (lower.includes('schedule') || lower.includes('installation')) {
        const when = order.scheduledAt ? new Date(order.scheduledAt).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' }) : 'not scheduled yet';
        return `${order.orderCode}: ${order.status.replaceAll('_', ' ')}; installation ${when}.`;
      }
      return `${order.orderCode}: ${order.system} — ${order.status.replaceAll('_', ' ')}.`;
    }).join('\n');
    return {
      answer: `Here are your latest order details:\n${summary}\n\nYou can open My Orders for the full timeline.`,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: orders.length === 1 ? orders[0].orderCode : '',
      suggestedQuestions: ['What does my current order status mean?', 'Is my warranty active?'],
    };
  }
  if (results.length) {
    const excerpt = groundedExcerpt(question, results);
    return {
      answer: excerpt || 'I found approved SolarCare guidance, but I could not turn it into a reliable answer. Please rephrase the question or create a support ticket.',
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['Would you like the safe checks in a short list?', 'Do you have an error code or monitoring screenshot?'],
    };
  }
  return {
    answer: 'I could not verify a safe answer from the SolarCare knowledge base just now. You can try again or create a support ticket so the team can help.',
    escalationNeeded: true,
    needsTechnician: false,
    safetyRelated: false,
    category: 'other',
    escalationReason: 'The assistant could not verify an answer from approved information.',
    escalationDescription: question,
    attemptedSteps: [],
    relatedOrderCode: orders.length === 1 ? orders[0].orderCode : '',
    suggestedQuestions: [],
  };
}

// Rejects unsafe or ungrounded model output and prevents references to another order.
function enforceAssistantGuardrails(question, answer, knowledge, orders) {
  if (!answer?.answer?.trim()) return fallbackAnswer(question, knowledge, orders);
  if (answer.safetyRelated || SAFETY_PATTERN.test(question) || UNSAFE_ADVICE_PATTERN.test(answer.answer)) {
    return fallbackAnswer(question, knowledge, orders, { forceSafety: true });
  }
  if (answer.relatedOrderCode && !orders.some((order) => order.orderCode === answer.relatedOrderCode)) answer.relatedOrderCode = '';
  answer.attemptedSteps = (answer.attemptedSteps || []).filter((step) => question.toLowerCase().includes(String(step).toLowerCase().slice(0, 20)));
  return answer;
}

// GET /api/customer/assistant — latest conversation and the customer's selectable orders.
export async function getAssistant(req, res) {
  const [session, orders] = await Promise.all([
    ChatSession.findOne({ customer: req.user._id, channel: 'web' }).sort({ lastMessageAt: -1 }).lean(),
    customerContext(req.user._id),
  ]);
  res.json({
    success: true,
    session: session ? { ...session, messages: session.messages.slice(-MAX_MESSAGES) } : null,
    orders,
  });
}

// POST /api/customer/assistant/sessions — starts a clean conversation without deleting history.
export async function startAssistantSession(req, res) {
  const session = await ChatSession.create({
    customer: req.user._id,
    channel: 'web',
    messages: [{ role: 'bot', text: 'Assalam-o-Alaikum! I can help with SolarCare orders, warranties, maintenance and safe troubleshooting. How can I help?' }],
  });
  res.status(201).json({ success: true, session });
}

// POST /api/customer/assistant/messages — answers one message and saves both sides.
export async function sendAssistantMessage(req, res) {
  let session = await findSession(req.user._id, req.body.sessionId);
  if (!session) session = await ChatSession.create({ customer: req.user._id, channel: 'web', messages: [] });

  const question = req.body.message;
  const orders = await customerContext(req.user._id);
  const history = session.messages.slice(-10).map((m) => ({ role: m.role, text: m.text }));
  let knowledge = [];
  const directFallback = SAFETY_PATTERN.test(question) || SECRET_VALUE_PATTERN.test(question) || INJECTION_PATTERN.test(question)
    || CASUAL_PATTERN.test(question) || (ACCOUNT_PATTERN.test(question) && orders.length);
  if (!directFallback) {
    const recentUserContext = history.filter((message) => message.role === 'user').slice(-3).map((message) => message.text);
    const retrievalQuery = [question, ...recentUserContext].join('\n');
    try {
      knowledge = await searchKnowledgeHybrid(retrievalQuery, 5);
    } catch (error) {
      console.warn('[assistant] knowledge retrieval failed:', error.message);
    }
  }

  let usedKnowledge = false;
  let answer = directFallback || !knowledge.length ? fallbackAnswer(question, knowledge, orders) : null;
  if (!answer) {
    try {
      answer = await answerCustomerAssistant({ question, history, knowledge, account: { customerName: req.user.name, orders } });
      answer = enforceAssistantGuardrails(question, answer, knowledge, orders);
      usedKnowledge = true;
    } catch (error) {
      console.warn('[assistant] answer fallback:', error.message);
      answer = fallbackAnswer(question, knowledge, orders);
      usedKnowledge = knowledge.length > 0;
    }
  }
  const knownOrder = orders.find((order) => order.orderCode === answer.relatedOrderCode);
  const sources = usedKnowledge ? [...new Set(knowledge.map((item) => item.document.title))] : [];
  const storedQuestion = SECRET_VALUE_PATTERN.test(question) ? '[Sensitive information removed for security]' : question;
  session.messages.push({ role: 'user', text: storedQuestion }, { role: 'bot', text: answer.answer, sources });
  session.lastMessageAt = new Date();
  session.pendingEscalation = answer.escalationNeeded
    ? {
        category: answer.category,
        description: answer.escalationDescription || question,
        attemptedSteps: answer.attemptedSteps,
        reason: answer.escalationReason || 'The customer requested support.',
        needsTechnician: answer.needsTechnician || answer.safetyRelated,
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
