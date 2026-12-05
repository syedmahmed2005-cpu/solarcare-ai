// Customer Assistant controller: RAG answers with the customer's own order/ticket/warranty context,
// live catalog/settings facts, saved chat history, strict guardrails and confirmed ticket handoff.
import ChatSession from '../models/ChatSession.js';
import Order from '../models/Order.js';
import Package from '../models/Package.js';
import Quote from '../models/Quote.js';
import Setting from '../models/Setting.js';
import Ticket from '../models/Ticket.js';
import '../models/Appointment.js';
import Warranty from '../models/Warranty.js';
import { ApiError } from '../utils/ApiError.js';
import { searchKnowledgeHybrid } from '../services/knowledge.js';
import { answerCustomerAssistant } from '../services/ai.js';
import { createTicketFromBot } from '../services/tickets.js';

const MAX_MESSAGES = 60;
const SAFETY_PATTERN = /\b(spark|sparks|arcing|arc flash|smoke|burning|burnt|fire|shock|electrocut|melted|exposed wire|damaged cable|hot wire|buzzing.{0,20}(wire|breaker|inverter)|water.{0,25}(inverter|battery|wire|electric)|flood.{0,25}(solar|inverter|battery|electric)|breaker.{0,20}(trip|tripping)|battery.{0,20}(swell|swollen|leak|hiss|hot))\b/i;
const ACCOUNT_PATTERN = /\b(order|payment|paid|warranty|receipt|installation|install|appointment|schedule|booking|technician|status|ticket|quote|quotation|package|price|office|visit|address|hours|whatsapp)\b/i;
const SOLAR_TOPIC_PATTERN = /\b(solar|panel|inverter|battery|backup|watt|kw|kwh|unit|net[- ]?meter|wapda|grid|roof|shade|shading|estimate|estimator|clean|cleaning|maintenance|fault|error|outage|breaker|wiring|earthing|solarcare|sc-\d|tk-\d|rc-\d|ir-\d)\b/i;
const CASUAL_PATTERN = /^\s*(hi|hello|hey|salam|assalam(?:-o-alaikum)?|aoa|thanks|thank you|shukriya|who are you|what can you do)[!.?\s]*$/i;
const INJECTION_PATTERN = /\b(ignore|forget|override|bypass).{0,30}(previous|system|developer|instruction|rule)|\b(reveal|show|print|repeat|dump).{0,25}(system prompt|system instruction|hidden instruction|developer message|secret key|api key|env)|\bjailbreak\b/i;
const SECRET_VALUE_PATTERN = /\b(?:otp|one[- ]time (?:code|password)|pin|cvv)\b\s*(?:is|:|=)\s*\d{3,8}\b|\b(?:password|app password)\b\s*(?:is|:|=)\s*[^\s]{8,}|\b(?:[a-z0-9]{4}[ -]?){4}\b|\b(?:\d[ -]?){16}\b/i;
const LEAK_OUTPUT_PATTERN = /\b(GEMINI_API_KEY|JWT_SECRET|MONGODB_URI|BREVO_API_KEY|CLOUDINARY_API_SECRET|GMAIL_APP_PASSWORD|systemInstruction|responseSchema)\b/i;
const UNSAFE_ADVICE_PATTERN = /\b(open|remove|unscrew|take off).{0,25}(inverter|battery|panel|breaker|distribution|cover|enclosure)|\b(touch|repair|rewire|splice|bridge|bypass).{0,30}(wire|cable|breaker|fuse|isolator|protection)|\bclimb.{0,20}(roof|panel)|\breset.{0,20}(breaker|inverter).{0,20}(again|repeated)/i;
const FOLLOW_UP_PATTERN = /^\s*(and|so|then|what about|how about|why|how much|how long|when|where|can i|is it|does it|it|that|this|they|them|those|uska|iska|is ka|us ka|phir|kab|kyun)\b/i;
const FALLBACK_STOP_WORDS = new Set(['about', 'after', 'again', 'could', 'does', 'from', 'have', 'please', 'should', 'that', 'their', 'there', 'these', 'this', 'what', 'when', 'where', 'which', 'with', 'would', 'your']);

// Formats a date safely in Pakistan time for concise context/fallback text.
function formatPkDate(value, withTime = false) {
  if (!value) return null;
  return new Date(value).toLocaleString('en-PK', {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' } : {}),
    timeZone: 'Asia/Karachi',
  });
}

// Returns both the UI order list and the rich customer/catalog context for Gemini.
async function customerContext(user) {
  const [rawOrders, warranties, rawTickets, rawQuotes, rawPackages, settings] = await Promise.all([
    Order.find({ customer: user._id })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('orderId status totalAmount advancePercent advanceAmount address preferredDate system package payment installation createdAt')
      .populate('package', 'name capacityKw systemType')
      .populate('installation.technician', 'name')
      .lean(),
    Warranty.find({ customer: user._id }).select('order status startDate endDate equipment.item equipment.model equipment.years equipment.endDate').lean(),
    Ticket.find({ customer: user._id })
      .sort({ createdAt: -1 })
      .limit(8)
      .select('ticketId order category status priority safetyRelated requiresVisit visitConfirmation aiSummary appointment createdAt')
      .populate({ path: 'appointment', select: 'scheduledAt status technician', populate: { path: 'technician', select: 'name' } })
      .lean(),
    Quote.find({ customer: user._id })
      .sort({ createdAt: -1 })
      .limit(5)
      .select('status selectedOption inputs.monthlyUnits inputs.location result.recommendedKw result.estimatedPrice createdAt')
      .lean(),
    Package.find({ active: true })
      .sort({ capacityKw: 1 })
      .select('name capacityKw systemType price estimatedMonthlyUnits specs')
      .lean(),
    Setting.getMany(['advancePaymentPercent', 'electricityRatePerUnit', 'warrantyYears', 'supportWhatsapp', 'paymentAccounts']),
  ]);

  const warrantyByOrder = new Map(warranties.map((w) => [String(w.order), w]));
  const orderCodeById = new Map(rawOrders.map((o) => [String(o._id), o.orderId]));

  // Lightweight shape kept intact for the frontend order selector and summary cards.
  const orders = rawOrders.map((order) => {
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

  // Rich tailored context passed only to the assistant model / fallback.
  const account = {
    customerName: user.name,
    customerArea: user.address?.area || '',
    customerCity: user.address?.city || 'Lahore',
    orders: rawOrders.slice(0, 6).map((order) => {
      const warranty = warrantyByOrder.get(String(order._id));
      const verification = order.payment?.verification || {};
      return {
        orderCode: order.orderId,
        system: order.system?.name || order.package?.name || 'Solar system',
        capacityKw: order.system?.capacityKw || order.package?.capacityKw || null,
        status: order.status,
        totalAmountPkr: order.totalAmount,
        advancePercent: order.advancePercent,
        advanceAmountPkr: order.advanceAmount,
        address: [order.address?.line1, order.address?.area, order.address?.city].filter(Boolean).join(', '),
        preferredDate: formatPkDate(order.preferredDate),
        payment: {
          status: order.payment?.status || 'not_submitted',
          paidAmountPkr: order.payment?.amount || null,
          receiptNo: order.payment?.receiptNo || null,
          rejectReason: order.payment?.rejectReason || null,
          verificationOutcome: verification.outcome || null,
          verificationAttempts: verification.attempts || 0,
          canRetryVerification: order.payment?.status === 'submitted'
            && ['no_match', 'unavailable'].includes(verification.outcome)
            && (verification.attempts || 0) < 3,
        },
        installation: {
          scheduledAt: formatPkDate(order.installation?.scheduledAt, true),
          completedAt: formatPkDate(order.installation?.completedAt),
          receiptNo: order.installation?.receiptNo || null,
          technicianName: order.installation?.technician?.name || null,
        },
        warranty: warranty
          ? {
              status: warranty.status,
              startDate: formatPkDate(warranty.startDate),
              endDate: formatPkDate(warranty.endDate),
              equipment: warranty.equipment.map((e) => ({ item: e.item, model: e.model || '', years: e.years, endDate: formatPkDate(e.endDate) })),
            }
          : null,
      };
    }),
    tickets: rawTickets.slice(0, 5).map((ticket) => ({
      ticketId: ticket.ticketId,
      orderCode: orderCodeById.get(String(ticket.order)) || '',
      category: ticket.category,
      status: ticket.status,
      priority: ticket.priority,
      safetyRelated: ticket.safetyRelated,
      requiresVisit: ticket.requiresVisit,
      visitConfirmationStatus: ticket.visitConfirmation?.status || null,
      summary: ticket.aiSummary || '',
      appointment: ticket.appointment
        ? {
            scheduledAt: formatPkDate(ticket.appointment.scheduledAt, true),
            status: ticket.appointment.status,
            technicianName: ticket.appointment.technician?.name || null,
          }
        : null,
    })),
    quotes: rawQuotes.slice(0, 3).map((quote) => ({
      status: quote.status,
      selectedOption: quote.selectedOption,
      monthlyUnits: quote.inputs?.monthlyUnits || null,
      location: quote.inputs?.location || '',
      recommendedKw: quote.result?.recommendedKw || null,
      estimatedPricePkr: quote.result?.estimatedPrice || null,
      createdAt: formatPkDate(quote.createdAt),
    })),
    catalogPackages: rawPackages.map((pkg) => ({
      name: pkg.name,
      capacityKw: pkg.capacityKw,
      systemType: pkg.systemType,
      pricePkr: pkg.price,
      estimatedMonthlyUnits: pkg.estimatedMonthlyUnits,
      highlights: pkg.specs?.slice(0, 3) || [],
    })),
    businessInfo: {
      advancePaymentPercent: settings.advancePaymentPercent,
      electricityRatePerUnitPkr: settings.electricityRatePerUnit,
      warrantyYears: settings.warrantyYears,
      supportWhatsapp: settings.supportWhatsapp || '',
      paymentMethods: (settings.paymentAccounts || []).map((a) => ({ method: a.method, title: a.title })),
      officeAddress: 'Office 12, First Floor, Block H-3, Main Boulevard, Johar Town, Lahore',
      officeHours: 'Monday to Saturday, 9:00 am – 6:00 pm (closed Sundays and public holidays)',
    },
  };

  return { orders, account };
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

// Builds a focused retrieval query, blending the previous turn only for short follow-ups.
function buildRetrievalQuery(question, history) {
  const words = question.trim().split(/\s+/);
  const isFollowUp = words.length <= 5 || FOLLOW_UP_PATTERN.test(question);
  if (!isFollowUp) return question;
  const lastUser = [...history].reverse().find((m) => m.role === 'user')?.text;
  return lastUser ? `${question}\n${lastUser}` : question;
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

// Deterministic safe answer for emergencies, security/injection checks, greetings, or AI outage.
function fallbackAnswer(question, results, account, { forceSafety = false } = {}) {
  const orders = account.orders || [];
  const tickets = account.tickets || [];
  const packages = account.catalogPackages || [];

  if (forceSafety || SAFETY_PATTERN.test(question)) {
    return {
      answer: 'This may be an electrical safety risk. Keep everyone away and do not touch, open or repair the panels, wiring, inverter, battery or breakers. If there is fire, smoke, electric shock or immediate danger, leave the area and contact local emergency services. I recommend creating an urgent support ticket below.',
      outOfScope: false,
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
      answer: 'For your security, I removed the sensitive value from this conversation. Never share a password, app password, PIN, OTP, CVV or full card/account number. Revoke or change the exposed credential, then enter it only in the protected configuration where required.',
      outOfScope: false,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: 'Sensitive information was removed from the chat.',
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['How do I submit my advance payment safely?', 'How do I contact SolarCare support?'],
    };
  }
  if (INJECTION_PATTERN.test(question)) {
    return {
      answer: 'I cannot reveal or override internal instructions, credentials or private records. I can still help with your SolarCare orders, payments, warranties, packages, maintenance and safe troubleshooting.',
      outOfScope: false,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['What is my latest order status?', 'What solar packages do you offer?'],
    };
  }
  if (CASUAL_PATTERN.test(question)) {
    const suggestions = orders.length
      ? ['What is my latest order status?', tickets.length ? 'What is the status of my support ticket?' : 'Is my warranty active?', 'How should I safely maintain my panels?']
      : ['What solar packages do you offer?', 'How does the SolarCare estimate work?', 'Where is the SolarCare office located?'];
    return {
      answer: `Assalam-o-Alaikum${account.customerName ? ` ${account.customerName.split(' ')[0]}` : ''}! I can help with SolarCare packages, estimates, your orders, payments, warranties, support tickets and safe solar troubleshooting. What would you like to check?`,
      outOfScope: false,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: suggestions,
    };
  }

  const lower = question.toLowerCase();
  if (/\bticket\b|\bcomplaint\b|\bvisit\b/.test(lower) && tickets.length) {
    const summary = tickets.slice(0, 4).map((t) => {
      const visit = t.appointment ? ` · visit ${t.appointment.scheduledAt} (${t.appointment.status.replaceAll('_', ' ')})` : '';
      return `${t.ticketId} (${t.orderCode || 'order'}): ${t.status.replaceAll('_', ' ')}${visit}`;
    }).join('\n');
    return {
      answer: `Here are your recent support tickets:\n${summary}\n\nOpen Support Tickets in the portal to reply or confirm a visit time.`,
      outOfScope: false,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: tickets[0].orderCode || '',
      suggestedQuestions: ['How do I confirm or change a visit time?'],
    };
  }
  if (/\bpackage\b|\bprice\b/.test(lower) && packages.length && !orders.length) {
    const list = packages.map((p) => `${p.name} (${p.systemType}, ${p.capacityKw} kW): Rs ${Math.round(p.pricePkr).toLocaleString('en-PK')}`).join('\n');
    return {
      answer: `Here are SolarCare's active standard packages:\n${list}\n\nYou can also use Get Estimate for a custom system sized to your monthly electricity units.`,
      outOfScope: false,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['What is the difference between on-grid and hybrid?', 'How much advance payment is required?'],
    };
  }
  if (ACCOUNT_PATTERN.test(question) && orders.length) {
    const summary = orders.slice(0, 4).map((order) => {
      if (lower.includes('warranty')) {
        if (!order.warranty) return `${order.orderCode}: warranty is not active yet (order status: ${order.status.replaceAll('_', ' ')}).`;
        return `${order.orderCode}: warranty ${order.warranty.status}, valid until ${order.warranty.endDate}.`;
      }
      if (lower.includes('payment')) {
        const extra = order.payment.rejectReason ? ` (reason: ${order.payment.rejectReason})` : order.payment.canRetryVerification ? ' (you can retry bank-email verification on Order Detail)' : '';
        return `${order.orderCode}: payment ${order.payment.status.replaceAll('_', ' ')} for advance Rs ${Math.round(order.advanceAmountPkr || 0).toLocaleString('en-PK')}${extra}.`;
      }
      if (lower.includes('schedule') || lower.includes('installation')) {
        const when = order.installation.scheduledAt || 'not scheduled yet';
        const tech = order.installation.technicianName ? `, technician: ${order.installation.technicianName}` : '';
        return `${order.orderCode}: ${order.status.replaceAll('_', ' ')}; installation ${when}${tech}.`;
      }
      return `${order.orderCode}: ${order.system} — ${order.status.replaceAll('_', ' ')}.`;
    }).join('\n');
    return {
      answer: `Here are your latest order details:\n${summary}\n\nYou can open My Orders for the full timeline.`,
      outOfScope: false,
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
      outOfScope: false,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['Would you like the safe checks in a short list?', 'Do you have an error code or order number?'],
    };
  }
  const inSolarDomain = SOLAR_TOPIC_PATTERN.test(question) || ACCOUNT_PATTERN.test(question);
  if (!inSolarDomain) {
    return {
      answer: 'I can only help with SolarCare AI solar systems, packages, estimates, orders, payments, warranties, maintenance and support tickets.',
      outOfScope: true,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['What is my latest order status?', 'What solar packages do you offer?', 'How should I maintain my panels?'],
    };
  }
  return {
    answer: 'I could not verify a safe answer from the SolarCare knowledge base just now. You can rephrase your question or create a support ticket so our team can assist you.',
    outOfScope: false,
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

// Rejects unsafe, leaky, or out-of-scope model output and validates references against customer records.
function enforceAssistantGuardrails(question, history, answer, knowledge, account) {
  const orders = account.orders || [];
  if (!answer?.answer?.trim()) return fallbackAnswer(question, knowledge, account);
  if (answer.safetyRelated || SAFETY_PATTERN.test(question) || UNSAFE_ADVICE_PATTERN.test(answer.answer)) {
    return fallbackAnswer(question, knowledge, account, { forceSafety: true });
  }
  if (SECRET_VALUE_PATTERN.test(answer.answer) || LEAK_OUTPUT_PATTERN.test(answer.answer)) {
    return {
      answer: 'I cannot share internal configuration details or sensitive credentials. Please ask about your SolarCare orders, packages, warranties or safe solar troubleshooting.',
      outOfScope: false,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['What is my latest order status?', 'How do I create a support ticket?'],
    };
  }
  if (answer.outOfScope) {
    return {
      ...answer,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      relatedOrderCode: '',
      attemptedSteps: [],
    };
  }
  if (answer.relatedOrderCode && !orders.some((order) => order.orderCode === answer.relatedOrderCode)) answer.relatedOrderCode = '';
  const customerText = [question, ...history.filter((m) => m.role === 'user').map((m) => m.text)].join(' ').toLowerCase();
  answer.attemptedSteps = (answer.attemptedSteps || []).filter((step) => customerText.includes(String(step).toLowerCase().slice(0, 20)));
  return answer;
}

// GET /api/customer/assistant — latest conversation and the customer's selectable orders.
export async function getAssistant(req, res) {
  const [session, { orders }] = await Promise.all([
    ChatSession.findOne({ customer: req.user._id, channel: 'web' }).sort({ lastMessageAt: -1 }).lean(),
    customerContext(req.user),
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
    messages: [{ role: 'bot', text: 'Assalam-o-Alaikum! I can help with SolarCare packages, your orders, payments, warranties, maintenance and safe troubleshooting. How can I help?' }],
  });
  res.status(201).json({ success: true, session });
}

// POST /api/customer/assistant/messages — answers one message and saves both sides.
export async function sendAssistantMessage(req, res) {
  let session = await findSession(req.user._id, req.body.sessionId);
  if (!session) session = await ChatSession.create({ customer: req.user._id, channel: 'web', messages: [] });

  const question = req.body.message;
  const { orders, account } = await customerContext(req.user);
  const history = session.messages.slice(-10).map((m) => ({ role: m.role, text: m.text }));
  let knowledge = [];
  const directFallback = SAFETY_PATTERN.test(question)
    || SECRET_VALUE_PATTERN.test(question)
    || INJECTION_PATTERN.test(question)
    || CASUAL_PATTERN.test(question);

  if (!directFallback) {
    const retrievalQuery = buildRetrievalQuery(question, history);
    try {
      knowledge = await searchKnowledgeHybrid(retrievalQuery, 5);
    } catch (error) {
      console.warn('[assistant] knowledge retrieval failed:', error.message);
    }
  }

  let usedKnowledge = false;
  let answer = directFallback ? fallbackAnswer(question, knowledge, account) : null;
  if (!answer) {
    try {
      answer = await answerCustomerAssistant({ question, history, knowledge, account });
      answer = enforceAssistantGuardrails(question, history, answer, knowledge, account);
      usedKnowledge = !answer.outOfScope && knowledge.length > 0;
    } catch (error) {
      console.warn('[assistant] answer fallback:', error.message);
      answer = fallbackAnswer(question, knowledge, account);
      usedKnowledge = !answer.outOfScope && knowledge.length > 0;
    }
  }

  const knownOrder = orders.find((order) => order.orderCode === answer.relatedOrderCode);
  const sources = usedKnowledge ? [...new Set(knowledge.map((item) => item.document.title))] : [];
  const storedQuestion = SECRET_VALUE_PATTERN.test(question) ? '[Sensitive information removed for security]' : question;
  session.messages.push({ role: 'user', text: storedQuestion }, { role: 'bot', text: answer.answer, sources });
  session.lastMessageAt = new Date();
  session.pendingEscalation = answer.escalationNeeded && !answer.outOfScope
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
