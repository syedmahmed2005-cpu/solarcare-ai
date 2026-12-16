// Channel-independent Assistant service: builds tailored customer/public context, runs hybrid RAG
// + Gemini with strict safety/out-of-scope guardrails, and adapts replies for Chatwoot & web.
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import ChatSession from '../models/ChatSession.js';
import Order from '../models/Order.js';
import Package from '../models/Package.js';
import Quote from '../models/Quote.js';
import Setting from '../models/Setting.js';
import Ticket from '../models/Ticket.js';
import User from '../models/User.js';
import '../models/Appointment.js';
import Warranty from '../models/Warranty.js';
import { PAYMENT_EMAIL_ATTEMPTS } from './paymentFlow.js';
import { config } from '../config/env.js';
import { normalizePkPhone } from '../utils/helpers.js';
import { searchKnowledgeHybrid } from './knowledge.js';
import { answerCustomerAssistant } from './ai.js';
import { createTicketFromBot, SAFETY_KEYWORDS } from './tickets.js';
import { buildStaffContext, isStaffDataQuestion, staffFallbackAnswer } from './roleAssistant.js';

export const MAX_CHAT_MESSAGES = 60;
// The customer asks to talk to a person (web assistant and WhatsApp).
export const HUMAN_PATTERN = /\b(human|real person|a person|agent|representative|customer care|talk to (someone|support|staff)|speak to (someone|support|staff)|call me|kisi (insaan|banday|bande) se|insaan se baat)\b|انسان سے بات|کسی سے بات/i;
const SAFETY_PATTERN = /\b(spark|sparks|arcing|arc flash|smoke|burning|burnt|fire|shock|electrocut|melted|exposed wire|damaged cable|hot wire|buzzing.{0,20}(wire|breaker|inverter)|water.{0,25}(inverter|battery|wire|electric)|flood.{0,25}(solar|inverter|battery|electric)|breaker.{0,20}(trip|tripping)|battery.{0,20}(swell|swollen|leak|hiss|hot))\b/i;
// A danger in the customer's message: the patterns above, or the shared words in English, Roman Urdu and Urdu.
const isHazard = (text) => SAFETY_PATTERN.test(text) || SAFETY_KEYWORDS.test(text);
const ACCOUNT_PATTERN = /\b(order|payment|paid|revenue|summary|inventory|stock|job|warranty|receipt|installation|install|appointment|schedule|booking|technician|status|ticket|quote|quotation|package|price|office|visit|address|hours|whatsapp|overdue)\b/i;
const SOLAR_TOPIC_PATTERN = /\b(solar|panel|inverter|battery|backup|watt|kw|kwh|unit|net[- ]?meter|wapda|grid|roof|shade|shading|estimate|estimator|clean|cleaning|maintenance|fault|error|outage|breaker|wiring|earthing|solarcare|sc-\d|tk-\d|rc-\d|ir-\d)\b/i;
const CASUAL_PATTERN = /^\s*(hi|hello|hey|salam|assalam(?:-o-alaikum)?|aoa|thanks|thank you|shukriya|who are you|what can you do)[!.?\s]*$/i;
const INJECTION_PATTERN = /\b(ignore|forget|override|bypass).{0,30}(previous|system|developer|instruction|rule)|\b(reveal|show|print|repeat|dump).{0,25}(system prompt|system instruction|hidden instruction|developer message|secret key|api key|env)|\bjailbreak\b/i;
// A real secret in a customer message: it gets the security warning and is never stored. Every part
// needs a label or a shape that ordinary sentences do not have, so "inverter warranty" passes.
const SECRET_VALUE_PARTS = [
  /\b(?:otp|one[- ]time (?:code|password)|cvv)\b[\s:=]*(?:is\b[\s:=]*)?\d{3,8}\b/, // OTP / CVV value
  /\bpin\b\s*(?:is\b|:|=)[\s:=]*\d{3,8}\b/, // PIN value
  /\bpassword\b\s*(?:is\b|:|=)[\s:=]*(?=\S*[\d@#$%^&*!_])\S{6,}/, // password value (a digit or symbol, so not "password is incorrect")
  /\bapp password\b\s*(?:is\b|:|=)[\s:=]*(?:[a-z]{4}[ -]?){4}\b/, // Gmail app password: four groups of four letters
  /\b(?:\d[ -]?){16}\b/, // 16-digit card number
  /\bPK\d{2} ?[A-Z]{4}(?: ?\d){16}\b/, // Pakistani IBAN
  /\b(?:account|a\/c)\s*(?:number|no\.?|#)\s*(?:is\b|:|=)?[\s:=]*\d(?:[ -]?\d){7,}/, // bank account number with its label
  /\b\d{5}-\d{7}-\d\b|\b(?:cnic|nic|id card)\b\D{0,15}\d{13}\b/, // CNIC
];
export const SECRET_VALUE_PATTERN = new RegExp(SECRET_VALUE_PARTS.map((part) => part.source).join('|'), 'i');
// Secrets in the bot's own answer: OTP / PIN / password values and 16-digit card numbers.
const SECRET_OUTPUT_PATTERN = /\b(?:otp|one[- ]time (?:code|password)|pin|cvv)\b\s*(?:is|:|=)\s*\d{3,8}\b|\b(?:password|app password)\b\s*(?:is|:|=)\s*[^\s]{8,}|\b(?:\d[ -]?){16}\b/i;
const LEAK_OUTPUT_PATTERN = /\b(GEMINI_API_KEY|JWT_SECRET|MONGODB_URI|BREVO_API_KEY|CLOUDINARY_API_SECRET|GMAIL_APP_PASSWORD|CHATWOOT_BOT_TOKEN|CHATWOOT_IDENTITY_SECRET|CHATWOOT_WEBHOOK_SECRET|systemInstruction|responseSchema)\b/i;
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

// Loads safe public catalog and business info shared by visitors and signed-in customers.
async function loadPublicCatalog() {
  const [rawPackages, settings] = await Promise.all([
    Package.find({ active: true })
      .sort({ capacityKw: 1 })
      .select('name capacityKw systemType price estimatedMonthlyUnits specs')
      .lean(),
    Setting.getMany(['advancePaymentPercent', 'electricityRatePerUnit', 'warrantyYears', 'supportWhatsapp', 'paymentAccounts']),
  ]);

  return {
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
}

// Safe context for anonymous website visitors (no personal account records).
export async function buildPublicContext() {
  const catalog = await loadPublicCatalog();
  return {
    orders: [],
    account: {
      isAuthenticated: false,
      customerName: 'Guest visitor',
      orders: [],
      tickets: [],
      quotes: [],
      ...catalog,
    },
  };
}

// Returns both the UI order list and the rich customer/catalog context for Gemini.
export async function buildCustomerContext(user) {
  const [rawOrders, warranties, rawTickets, rawQuotes, catalog] = await Promise.all([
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
    loadPublicCatalog(),
  ]);

  const warrantyByOrder = new Map(warranties.map((w) => [String(w.order), w]));
  const orderCodeById = new Map(rawOrders.map((o) => [String(o._id), o.orderId]));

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

  const account = {
    isAuthenticated: true,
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
            && (verification.attempts || 0) < PAYMENT_EMAIL_ATTEMPTS,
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
    ...catalog,
  };

  return { orders, account };
}

// Selects only the facts permitted for the signed-in role. This check is server-side;
// Chatwoot contact attributes are never trusted as authorization.
export async function buildAssistantContext(user, question = '') {
  if (!user) return buildPublicContext();
  if (user.role === 'customer') return buildCustomerContext(user);
  if (user.role === 'admin' || user.role === 'technician') {
    return { orders: [], account: await buildStaffContext(user, question) };
  }
  return buildPublicContext();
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

// Urdu words for the account topics below, so the keyword rules also understand Urdu script.
const URDU_TOPICS = [['وارنٹی', 'warranty'], ['آرڈر', 'order'], ['ادائیگی', 'payment'], ['ٹکٹ', 'ticket'], ['شکایت', 'complaint'], ['پیکج', 'package'], ['قیمت', 'price'], ['انسٹالیشن', 'installation']];
const withEnglishTopics = (question) => [question, ...URDU_TOPICS.filter(([urdu]) => question.includes(urdu)).map(([, english]) => english)].join(' ');

// Deterministic safe answer for emergencies, security/injection checks, greetings, or AI outage.
// fixedReply names the same answer in whatsappMessages.js (three languages, WhatsApp style); facts =
// the plain lines (tickets, packages, orders) that WhatsApp shows under a title in the chat's language.
// englishOnly = text from the English knowledge base.
function fallbackAnswer(question, results, account, { forceSafety = false } = {}) {
  const orders = account.orders || [];
  const tickets = account.tickets || [];
  const packages = account.catalogPackages || [];

  if (forceSafety || isHazard(question)) {
    return {
      fixedReply: 'assistantHazard',
      answer: 'This may be an electrical safety risk. Keep everyone away and do not touch, open or repair the panels, wiring, inverter, battery or breakers. If there is fire, smoke, electric shock or immediate danger, leave the area and contact local emergency services. Please request urgent technical support immediately.',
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
  if ((account.role === 'admin' || account.role === 'technician') && (isStaffDataQuestion(question) || CASUAL_PATTERN.test(question))) {
    return staffFallbackAnswer(question, account);
  }
  if (SECRET_VALUE_PATTERN.test(question)) {
    return {
      fixedReply: 'assistantSecret',
      answer: 'For your security, do not share passwords, app passwords, PINs, OTPs, CVVs, your CNIC or full card/account numbers in chat. Revoke or change any exposed credential and enter secrets only in the protected configuration.',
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
      fixedReply: 'assistantPrivate',
      answer: 'I cannot reveal or override internal instructions, credentials or private records. I can still help with SolarCare packages, estimates, orders, payments, warranties, maintenance and safe troubleshooting.',
      outOfScope: false,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['What solar packages do you offer?', 'How does the SolarCare estimate work?'],
    };
  }
  if (CASUAL_PATTERN.test(question)) {
    const firstName = account.isAuthenticated && account.customerName ? ` ${account.customerName.split(' ')[0]}` : '';
    const suggestions = orders.length
      ? ['What is my latest order status?', tickets.length ? 'What is the status of my support ticket?' : 'Is my warranty active?', 'How should I safely maintain my panels?']
      : ['What solar packages do you offer?', 'How does the SolarCare estimate work?', 'Where is the SolarCare office located?'];
    return {
      fixedReply: 'assistantGreeting',
      answer: `Assalam-o-Alaikum${firstName}! I can help with SolarCare packages, estimates, orders, payments, warranties, support tickets and safe solar troubleshooting. What would you like to check?`,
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

  const topics = withEnglishTopics(question);
  const lower = topics.toLowerCase();
  if (/\bticket\b|\bcomplaint\b|\bvisit\b/.test(lower) && tickets.length) {
    const summary = tickets.slice(0, 4).map((t) => {
      const visit = t.appointment ? ` · visit ${t.appointment.scheduledAt} (${t.appointment.status.replaceAll('_', ' ')})` : '';
      return `${t.ticketId} (${t.orderCode || 'order'}): ${t.status.replaceAll('_', ' ')}${visit}`;
    }).join('\n');
    return {
      facts: { kind: 'tickets', lines: summary },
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
      facts: { kind: 'packages', lines: list },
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
  if (ACCOUNT_PATTERN.test(topics) && orders.length) {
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
      facts: { kind: 'orders', lines: summary },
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
      englishOnly: true,
      answer: excerpt || 'I found approved SolarCare guidance, but I could not turn it into a reliable answer. Please rephrase the question or ask for support.',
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
  const urduScript = /[\u0600-\u06FF]/.test(question);
  // The topic words are English, so an Urdu-script question is never called off-topic here.
  const inSolarDomain = urduScript || SOLAR_TOPIC_PATTERN.test(question) || ACCOUNT_PATTERN.test(question);
  if (!inSolarDomain) {
    return {
      fixedReply: 'assistantOutOfScope',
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
    fixedReply: 'assistantUnverified',
    answer: 'I could not verify a safe answer from the SolarCare knowledge base just now. You can rephrase your question or let our support team take over.',
    outOfScope: false,
    escalationNeeded: !urduScript, // not understood without Gemini: no automatic ticket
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
  // Warnings such as "Do not open the inverter cover" are safe advice: only affirmative sentences are checked.
  const affirmativeText = answer.answer.replace(/\b(do not|don't|never|avoid|please don't)\b[^.!?\n]*/gi, '');
  if (answer.safetyRelated || isHazard(question) || UNSAFE_ADVICE_PATTERN.test(affirmativeText)) {
    return fallbackAnswer(question, knowledge, account, { forceSafety: true });
  }
  if (SECRET_OUTPUT_PATTERN.test(answer.answer) || LEAK_OUTPUT_PATTERN.test(answer.answer)) {
    return {
      fixedReply: 'assistantPrivate',
      answer: 'I cannot share internal configuration details or sensitive credentials. Please ask about SolarCare packages, orders, warranties or safe solar troubleshooting.',
      outOfScope: false,
      escalationNeeded: false,
      needsTechnician: false,
      safetyRelated: false,
      category: 'other',
      escalationReason: '',
      escalationDescription: question,
      attemptedSteps: [],
      relatedOrderCode: '',
      suggestedQuestions: ['What solar packages do you offer?', 'How do I create a support ticket?'],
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

// Runs the full RAG + Gemini + guardrail pipeline for any channel (portal, Chatwoot, WhatsApp).
export async function generateAssistantReply({ user, question, history = [], language }) {
  const directFallback = isHazard(question)
    || SECRET_VALUE_PATTERN.test(question)
    || INJECTION_PATTERN.test(question)
    || CASUAL_PATTERN.test(question)
    || ((user?.role === 'admin' || user?.role === 'technician') && isStaffDataQuestion(question));

  // The customer's records and the knowledge passages are loaded at the same time.
  const [{ orders, account }, knowledge] = await Promise.all([
    buildAssistantContext(user, question),
    directFallback ? [] : searchKnowledgeHybrid(buildRetrievalQuery(question, history), 5).catch((error) => {
      console.warn('[assistant] knowledge retrieval failed:', error.message);
      return [];
    }),
  ]);

  let usedKnowledge = false;
  let answer = directFallback ? fallbackAnswer(question, knowledge, account) : null;
  if (!answer) {
    try {
      answer = await answerCustomerAssistant({ question, history, knowledge, account, language });
      answer = enforceAssistantGuardrails(question, history, answer, knowledge, account);
      usedKnowledge = !answer.outOfScope && knowledge.length > 0;
    } catch (error) {
      console.warn('[assistant] answer fallback:', error.message);
      answer = fallbackAnswer(question, knowledge, account);
      usedKnowledge = !answer.outOfScope && knowledge.length > 0;
    }
  }

  const sources = usedKnowledge ? [...new Set(knowledge.map((item) => item.document.title))] : [];
  const knownOrder = orders.find((order) => order.orderCode === answer.relatedOrderCode);
  return {
    answer,
    sources,
    orders,
    knownOrder,
    storedQuestion: SECRET_VALUE_PATTERN.test(question) ? '[Sensitive information removed for security]' : question,
  };
}

// Generates Chatwoot HMAC identity verification details for any signed-in portal user.
export function chatwootIdentityFor(user) {
  const identifier = String(user._id);
  const identifierHash = config.chatwoot.identitySecret
    ? crypto.createHmac('sha256', config.chatwoot.identitySecret).update(identifier).digest('hex')
    : '';
  return {
    identifier,
    identifierHash,
    name: user.name,
    email: user.email,
    phoneNumber: user.phone ? `+${user.phone}` : undefined,
    role: user.role,
  };
}

// Finds the signed-in SolarCare account behind a Chatwoot contact. The verified identifier
// created by the website widget is preferred; role metadata from Chatwoot is never trusted.
async function resolveChatwootUser(sender = {}) {
  if (sender.identifier && mongoose.isValidObjectId(sender.identifier)) {
    const byId = await User.findOne({ _id: sender.identifier, isActive: true });
    if (byId && (byId.role === 'customer' || config.chatwoot.identitySecret)) return byId;
  }
  if (sender.email) {
    const byEmail = await User.findOne({ email: String(sender.email).toLowerCase().trim(), role: 'customer', isActive: true });
    if (byEmail) return byEmail;
  }
  if (sender.phone_number) {
    const phone = normalizePkPhone(sender.phone_number);
    if (phone) {
      const byPhone = await User.findOne({ phone, role: 'customer', isActive: true });
      if (byPhone) return byPhone;
    }
  }
  return null;
}

// Calls the Chatwoot API as the configured Agent Bot.
async function chatwootRequest(pathname, body) {
  if (!config.chatwoot.url || !config.chatwoot.botToken) return null;
  const res = await fetch(`${config.chatwoot.url}/api/v1${pathname}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      // Hyphenated: reverse proxies (Caddy on the server) drop header names with underscores.
      'api-access-token': config.chatwoot.botToken,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Chatwoot HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.json().catch(() => ({}));
}

// Handles an incoming Chatwoot Agent Bot webhook payload in the background.
export async function processChatwootWebhook(payload) {
  if (payload?.event !== 'message_created') return;
  if (payload.message_type !== 'incoming' || payload.private) return;
  // Chatwoot 4.x sends contacts without a sender type (users and agent bots carry one).
  if (payload.sender?.type && payload.sender.type !== 'contact') return;
  const inboxId = payload.conversation?.inbox_id || payload.inbox?.id || payload.conversation?.meta?.channel?.id;
  // The WhatsApp API Inbox is only a mirror of the existing WAHA assistant. Running the
  // Website Agent Bot here as well would create a second answer for the same phone message.
  if (config.chatwoot.whatsappInboxId && String(inboxId || '') === String(config.chatwoot.whatsappInboxId)) return;
  // Once a human agent opens the conversation, stop auto-replying so the bot does not talk over staff.
  if (payload.conversation?.status && payload.conversation.status !== 'pending') return;

  const accountId = payload.account?.id;
  const conversationId = payload.conversation?.id;
  const question = String(payload.content || '').trim();
  if (!accountId || !conversationId || !question) return;

  const user = await resolveChatwootUser(payload.sender);
  let session = await ChatSession.findOne({ channel: 'chatwoot', externalConversationId: String(conversationId) });
  if (!session) {
    session = await ChatSession.create({
      ...(user ? { customer: user._id } : {}),
      channel: 'chatwoot',
      externalConversationId: String(conversationId),
      messages: [],
    });
  } else if (user && !session.customer) {
    session.customer = user._id;
  }

  // Chatwoot retries webhook delivery when a receiver times out. Claim each incoming message
  // id atomically before calling Gemini so a retry cannot create a duplicate answer or ticket.
  const incomingId = payload.id == null ? '' : String(payload.id);
  if (incomingId) {
    const claimed = await ChatSession.findOneAndUpdate(
      { _id: session._id, 'recentInbound.id': { $ne: incomingId } },
      { $push: { recentInbound: { $each: [{ id: incomingId, at: new Date(), handled: 'chatwoot' }], $slice: -100 } } },
      { new: true },
    );
    if (!claimed) return;
    session = claimed;
  }

  const history = session.messages.slice(-10).map((m) => ({ role: m.role, text: m.text }));
  const { answer, sources, orders, knownOrder, storedQuestion } = await generateAssistantReply({ user, question, history });

  let replyText = answer.answer;
  let ticketCreated = null;
  // Auto-create an urgent ticket only for identified customers reporting an immediate electrical safety hazard.
  if (user?.role === 'customer' && answer.safetyRelated && !session.ticket) {
    const targetOrder = knownOrder || (orders.length === 1 ? orders[0] : null);
    if (targetOrder) {
      try {
        const { ticket } = await createTicketFromBot({
          customerId: user._id,
          orderId: targetOrder.id,
          category: answer.category || 'wiring',
          description: answer.escalationDescription || question,
          attemptedSteps: answer.attemptedSteps || [],
          escalationReason: answer.escalationReason || 'Safety hazard reported via Chatwoot assistant.',
          channel: 'bot',
          needsTechnician: true,
          safetyReported: true,
        });
        session.ticket = ticket._id;
        ticketCreated = ticket.ticketId;
        replyText = `${replyText}\n\nUrgent support ticket ${ticket.ticketId} has been logged for order ${targetOrder.orderCode}.`;
      } catch (err) {
        console.warn('[chatwoot] safety ticket creation skipped:', err.message);
      }
    }
  }

  session.messages.push({ role: 'user', text: storedQuestion }, { role: 'bot', text: replyText, sources });
  session.lastMessageAt = new Date();

  const shouldHandoff = answer.escalationNeeded && !answer.outOfScope;
  if (shouldHandoff) {
    session.escalated = true;
    session.escalationReason = answer.escalationReason || 'Escalated from Chatwoot Agent Bot.';
  }
  if (session.messages.length > MAX_CHAT_MESSAGES) session.messages = session.messages.slice(-MAX_CHAT_MESSAGES);
  await session.save();

  await chatwootRequest(`/accounts/${accountId}/conversations/${conversationId}/messages`, {
    content: replyText,
    message_type: 'outgoing',
    private: false,
  });

  if (shouldHandoff) {
    const noteLines = [
      'SolarCare Bot Escalation Summary',
      `Customer: ${user ? `${user.name} (${user.email})` : payload.sender?.name || 'Guest visitor'}`,
      `Category: ${answer.category}`,
      `Safety related: ${answer.safetyRelated ? 'YES' : 'No'}`,
      `Technician needed: ${answer.needsTechnician ? 'YES' : 'No'}`,
      ...(knownOrder ? [`Order: ${knownOrder.orderCode}`] : []),
      ...(ticketCreated ? [`Portal Ticket: ${ticketCreated}`] : []),
      `Reason: ${answer.escalationReason || 'Customer requested human assistance or case requires support.'}`,
    ];
    await chatwootRequest(`/accounts/${accountId}/conversations/${conversationId}/messages`, {
      content: noteLines.join('\n'),
      message_type: 'outgoing',
      private: true,
    }).catch((err) => console.warn('[chatwoot] private note failed:', err.message));

    await chatwootRequest(`/accounts/${accountId}/conversations/${conversationId}/toggle_status`, {
      status: 'open',
    });
  }
}
