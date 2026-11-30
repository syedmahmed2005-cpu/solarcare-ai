// Customer Assistant controller: RAG answers with the customer's own order/warranty context,
// saved chat history, safe fallbacks and confirmed handoff to the existing tickets service.
import ChatSession from '../models/ChatSession.js';
import Order from '../models/Order.js';
import '../models/Package.js';
import Warranty from '../models/Warranty.js';
import { ApiError } from '../utils/ApiError.js';
import { searchKnowledge, searchKnowledgeLexical } from '../services/knowledge.js';
import { answerCustomerAssistant } from '../services/ai.js';
import { createTicketFromBot } from '../services/tickets.js';

const MAX_MESSAGES = 60;
const SAFETY_PATTERN = /\b(spark|sparks|smoke|burning|burnt|fire|shock|electrocut|melted|exposed wire|hot wire|water.{0,20}(inverter|wire|electric)|breaker.{0,20}(trip|tripping))\b/i;
const ACCOUNT_PATTERN = /\b(order|payment|warranty|receipt|installation|schedule|status)\b/i;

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

// Deterministic safe answer when Gemini or embeddings are temporarily unavailable.
function fallbackAnswer(question, results, orders) {
  if (SAFETY_PATTERN.test(question)) {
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
    return {
      answer: `From the SolarCare guide: ${results[0].text.slice(0, 900)}`,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: [],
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
  let knowledge = [];
  try {
    knowledge = (await searchKnowledge(question, 4)).filter((item) => item.score >= 0.5);
  } catch {
    knowledge = await searchKnowledgeLexical(question, 4);
  }

  const history = session.messages.slice(-10).map((m) => ({ role: m.role, text: m.text }));
  let answer = SAFETY_PATTERN.test(question) || (ACCOUNT_PATTERN.test(question) && orders.length) ? fallbackAnswer(question, knowledge, orders) : null;
  if (!answer) {
    try {
      answer = await answerCustomerAssistant({ question, history, knowledge, account: { customerName: req.user.name, orders } });
    } catch (error) {
      console.warn('[assistant] answer fallback:', error.message);
      answer = fallbackAnswer(question, knowledge, orders);
    }
  }
  const knownOrder = orders.find((order) => order.orderCode === answer.relatedOrderCode);
  const sources = [...new Set(knowledge.map((item) => item.document.title))];
  session.messages.push({ role: 'user', text: question }, { role: 'bot', text: answer.answer, sources });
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
